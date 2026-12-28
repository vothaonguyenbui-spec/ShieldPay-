"""Chấm điểm rủi ro theo một bảng quy tắc, dùng chung cho mọi cách kiểm tra.

Phần này chỉ cộng điểm. Nó không đọc ảnh, không gọi AI và không lưu gì. Dấu hiệu
được tính điểm ngay cả khi người mua chưa xác nhận, nhưng kết quả ghi rõ dấu hiệu
nào chưa được xác nhận.

Bảng quy tắc (rules.json của từng cách kiểm tra) gồm:
  version, thresholds, levels   mốc điểm và câu chữ từng mức
  photos                        {tên ảnh: tên hiển thị}
  required_photos               {loại: [ảnh bắt buộc]}; cách kiểm tra không cần ảnh thì để []
  optional_photos               [ảnh không bắt buộc]
  missing_titles                {unclear, missing}: tiêu đề lời nhắc khi thiếu dữ liệu, null thì không nhắc; không ghi thì nhắc chụp ảnh
  signals                       {mã: {label, unclear, advice, strength, points: {loại: điểm},
                                needs_all hoặc needs_any, optional, must_confirm, replaced_by}}
"""

from __future__ import annotations

import json
from pathlib import Path

PHOTO_STATES = ("ok", "missing", "unreadable")
SIGNAL_STATES = ("yes", "no", "unreadable")


class InvalidCheck(ValueError):
    """Dữ liệu gửi lên sai khuôn hoặc tự mâu thuẫn, nên không được chấm."""


def load_rules(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def score(rules: dict, method: str, kind: str, check: dict, doubted: tuple = ()) -> dict:
    """Chấm một lần kiểm tra. kind là một loại có trong required_photos.

    check gồm:
      photos        {tên ảnh: "ok" | "missing" | "unreadable"}; không ghi = missing
      signals       {mã dấu hiệu: {"state", "quote", "confirmed_by_buyer"}};
                    không ghi = unreadable, không bao giờ được hiểu là "no"
      read_by       "ai" (mặc định), hoặc "buyer" khi AI lỗi và người mua tự chọn.
                    Khi "buyer", ảnh người mua xem được vẫn ghi là "ok".
    doubted là các dấu hiệu mà câu "có" chưa đủ căn cứ, nên được coi là không đọc được.
    """
    read_by = check.get("read_by", "ai")
    if read_by not in ("ai", "buyer"):
        raise InvalidCheck(f"read_by không hợp lệ: {read_by!r}")

    photos = _check_photos(rules, kind, check.get("photos", {}))
    answers = _check_answers(rules, kind, check.get("signals", {}))

    found, unreadable, not_checked = [], [], []
    for signal_id, rule in rules_for(rules, kind).items():
        answer = answers.get(signal_id, {"state": "unreadable"})
        state = answer["state"]

        if state == "yes" and signal_id in doubted:
            state = "unreadable"
        if not has_evidence(rule, photos):
            if rule.get("optional"):
                not_checked.append(signal_id)
                continue
            if state == "yes":
                raise InvalidCheck(f"{signal_id} ghi là có, nhưng ảnh làm bằng chứng bị thiếu hoặc không đọc được")
            state = "unreadable"

        if state == "unreadable":
            (not_checked if rule.get("optional") else unreadable).append(signal_id)
        elif state == "yes":
            found.append({
                "id": signal_id,
                "label": rule["label"],
                "strength": rule["strength"],
                "points": rule["points"][kind],
                "state": "yes",
                "quote": answer.get("quote"),
                "must_confirm": bool(rule.get("must_confirm")),
                "confirmed_by_buyer": answer.get("confirmed_by_buyer") is True,
            })

    # Ví dụ: "một người tố" không cộng cùng "từ hai người tố".
    found_ids = {s["id"] for s in found}
    found = [s for s in found if rules["signals"][s["id"]].get("replaced_by") not in found_ids]

    photos_to_retake = [p for p in rules["required_photos"][kind] if photos[p] != "ok"]
    total = sum(s["points"] for s in found)
    level = _choose_level(rules, total, found, photos_to_retake, unreadable)

    found.sort(key=lambda s: -s["points"])

    return {
        "method": method,
        "rules_version": rules["version"],
        "read_by": read_by,
        "level": level,
        "label": rules["levels"][level]["label"],
        "score": min(total, rules["thresholds"]["max_shown"]),
        "verdict": rules["levels"][level]["verdict"],
        "signals": found,
        "unreadable": unreadable,
        "not_checked": not_checked,
        "photos_to_retake": photos_to_retake,
        "advice": _advice(rules, level, found, photos_to_retake, unreadable),
    }


def blank_check(rules: dict, kind: str, given: list) -> dict:
    """Bảng dấu hiệu trống để người mua tự chọn khi AI không đọc được."""
    return {
        "read_by": "buyer",
        "photos": {n: "ok" if n in given else "missing" for n in known_photos(rules, kind)},
        "signals": {k: {"state": "unreadable", "quote": "", "confirmed_by_buyer": False} for k in rules_for(rules, kind)},
    }


def read_answers(rules: dict, kind: str, sent: dict) -> dict:
    """Dùng khi tiện ích tự tra. Chỉ chép ra những trường máy chủ cần, nên số hay tên lỡ gửi kèm sẽ dừng ở đây."""
    signals, photos = sent.get("signals"), sent.get("photos")
    if not isinstance(signals, dict) or not isinstance(photos, dict):
        raise InvalidCheck("Dữ liệu gửi lên sai khuôn")
    check = blank_check(rules, kind, [])
    for name, answer in signals.items():
        state = answer.get("state") if isinstance(answer, dict) else None
        check["signals"][name] = {"state": state, "quote": "", "confirmed_by_buyer": state == "yes"}
    check["photos"].update(photos)
    return check


def questions(rules: dict, check: dict) -> list:
    """Những gì extension cần để hỏi lại người mua về từng dấu hiệu."""
    rows = []
    for signal_id in check["signals"]:
        rule = rules["signals"][signal_id]
        rows.append({
            "id": signal_id, "label": rule["label"], "unclear": rule.get("unclear", rule["label"]),
            "photos": evidence_photos(rule),
            "can_answer": has_evidence(rule, check["photos"]),
        })
    return rows


def known_photos(rules: dict, kind: str) -> list:
    return rules["required_photos"][kind] + rules["optional_photos"]


def rules_for(rules: dict, kind: str) -> dict:
    return {k: r for k, r in rules["signals"].items() if kind in r["points"]}


def evidence_photos(rule: dict) -> list:
    return rule.get("needs_any") or rule["needs_all"]


def has_evidence(rule: dict, photos: dict) -> bool:
    if "needs_any" in rule:
        return any(photos.get(p) == "ok" for p in rule["needs_any"])
    return all(photos.get(p) == "ok" for p in rule["needs_all"])


def _advice(rules: dict, level: str, found: list, photos_to_retake: list, unreadable: list) -> list:
    """Lời khuyên soạn sẵn cho từng dấu hiệu tìm thấy, dấu hiệu nặng điểm đứng trước."""
    advice = [rules["levels"][level]["advice"]]
    if level == "insufficient":
        unclear = {p for s in unreadable if rules["signals"][s]["strength"] != "weak"
                   for p in evidence_photos(rules["signals"][s])} - set(photos_to_retake)
        titles = rules.get("missing_titles", {"unclear": "Chụp lại rõ hơn", "missing": "Chụp thêm"})
        for title, photos in ((titles["unclear"], unclear), (titles["missing"], photos_to_retake)):
            if title and photos:
                names = ", ".join(label for p, label in rules["photos"].items() if p in photos)
                advice.insert(0, {"title": title, "text": names + "."})
    return advice + [rules["signals"][s["id"]]["advice"] for s in found]


def _choose_level(rules: dict, total: int, found: list, photos_to_retake: list, unreadable: list) -> str:
    """Xét lần lượt từ trên xuống, dừng ở điều kiện đầu tiên đúng."""
    limits = rules["thresholds"]
    strengths = [s["strength"] for s in found]
    if "strong" in strengths:
        return "high"
    if total >= limits["high"] and strengths.count("medium") >= limits["high_min_medium"]:
        return "high"
    if total >= limits["caution"]:
        return "caution"
    if photos_to_retake or any(rules["signals"][s]["strength"] != "weak" for s in unreadable):
        return "insufficient"
    if total > 0:
        return "few_signs"
    return "none_seen"


def _check_photos(rules: dict, kind: str, given: dict) -> dict:
    if not isinstance(given, dict):
        raise InvalidCheck("photos phải là một nhóm tên ảnh và trạng thái")
    known = known_photos(rules, kind)
    for name, state in given.items():
        if name not in known:
            raise InvalidCheck(f"Loại ảnh không hợp lệ: {name!r}")
        if state not in PHOTO_STATES:
            raise InvalidCheck(f"Trạng thái ảnh {name} không hợp lệ: {state!r}")
    return {name: given.get(name, "missing") for name in known}


def _check_answers(rules: dict, kind: str, given: dict) -> dict:
    if not isinstance(given, dict):
        raise InvalidCheck("signals phải là một nhóm mã dấu hiệu và câu trả lời")
    known = rules_for(rules, kind)
    for signal_id, answer in given.items():
        if signal_id not in known:
            raise InvalidCheck(f"Dấu hiệu không áp dụng cho loại tài khoản này: {signal_id!r}")
        if not isinstance(answer, dict) or answer.get("state") not in SIGNAL_STATES:
            raise InvalidCheck(f"Trạng thái dấu hiệu {signal_id} không hợp lệ")
    return given
