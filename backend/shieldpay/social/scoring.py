"""Chấm điểm rủi ro cho tài khoản Facebook của người bán.

Phần này chỉ cộng điểm theo rules.json. Nó không đọc ảnh, không gọi AI và không
lưu gì. Dấu hiệu được tính điểm ngay cả khi người mua chưa xác nhận, nhưng kết quả ghi rõ
dấu hiệu nào chưa được xác nhận.
"""

from __future__ import annotations

import json
from pathlib import Path

RULES = json.loads(Path(__file__).with_name("rules.json").read_text(encoding="utf-8"))

PHOTO_STATES = ("ok", "missing", "unreadable")
SIGNAL_STATES = ("yes", "no", "unreadable")


class InvalidCheck(ValueError):
    """Dữ liệu gửi lên sai khuôn hoặc tự mâu thuẫn, nên không được chấm."""


def score_account(check: dict) -> dict:
    """Chấm một tài khoản.

    check gồm:
      account_type  "personal" hoặc "page"
      photos        {tên ảnh: "ok" | "missing" | "unreadable"}; không ghi = missing
      signals       {mã dấu hiệu: {"state", "quote", "confirmed_by_buyer"}};
                    không ghi = unreadable, không bao giờ được hiểu là "no"
      reached_page_end  True khi biết chắc trang không còn bài nào cũ hơn. Chỉ cần cho
                    câu "có" của dấu hiệu chỉ có bài gần đây, không cần cho câu "không".
      read_by       "ai" (mặc định), hoặc "buyer" khi AI lỗi và người mua tự chọn.
                    Khi "buyer", ảnh người mua xem được vẫn ghi là "ok".
    """
    account_type = check.get("account_type")
    if account_type not in RULES["required_photos"]:
        raise InvalidCheck(f"Loại tài khoản không hợp lệ: {account_type!r}")
    read_by = check.get("read_by", "ai")
    if read_by not in ("ai", "buyer"):
        raise InvalidCheck(f"read_by không hợp lệ: {read_by!r}")

    photos = _check_photos(account_type, check.get("photos", {}))
    answers = _check_answers(account_type, check.get("signals", {}))
    page_end = check.get("reached_page_end", False) is True

    found, unreadable, not_checked = [], [], []
    for signal_id, rule in _rules_for(account_type).items():
        answer = answers.get(signal_id, {"state": "unreadable"})
        state = answer["state"]

        if state == "yes" and rule.get("yes_needs_page_end") and not page_end:
            state = "unreadable"
        if not _has_evidence(rule, photos):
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
                "points": rule["points"][account_type],
                "state": "yes",
                "quote": answer.get("quote"),
                "must_confirm": bool(rule.get("must_confirm")),
                "confirmed_by_buyer": answer.get("confirmed_by_buyer") is True,
            })

    # "Một người tố" không cộng cùng "từ hai người tố".
    found_ids = {s["id"] for s in found}
    found = [s for s in found if RULES["signals"][s["id"]].get("replaced_by") not in found_ids]

    photos_to_retake = [p for p in RULES["required_photos"][account_type] if photos[p] != "ok"]
    total = sum(s["points"] for s in found)
    level = _choose_level(total, found, photos_to_retake, unreadable)

    found.sort(key=lambda s: -s["points"])

    return {
        "method": "social",
        "rules_version": RULES["version"],
        "account_type": account_type,
        "read_by": read_by,
        "level": level,
        "label": RULES["levels"][level]["label"],
        "score": min(total, RULES["thresholds"]["max_shown"]),
        "verdict": RULES["levels"][level]["verdict"],
        "signals": found,
        "unreadable": unreadable,
        "not_checked": not_checked,
        "photos_to_retake": photos_to_retake,
        "advice": _advice(level, found, photos_to_retake, unreadable),
    }


def _advice(level: str, found: list, photos_to_retake: list, unreadable: list) -> list:
    """Lời khuyên soạn sẵn cho từng dấu hiệu tìm thấy, dấu hiệu nặng điểm đứng trước."""
    advice = [RULES["levels"][level]["advice"]]
    if level == "insufficient":
        unclear = {p for s in unreadable if RULES["signals"][s]["strength"] != "weak"
                   for p in RULES["signals"][s]["needs_all"]} - set(photos_to_retake)
        for title, photos in (("Chụp lại rõ hơn", unclear), ("Chụp thêm", photos_to_retake)):
            if photos:
                names = ", ".join(label for p, label in RULES["photos"].items() if p in photos)
                advice.insert(0, {"title": title, "text": names + "."})
    return advice + [RULES["signals"][s["id"]]["advice"] for s in found]


def _choose_level(total: int, found: list, photos_to_retake: list, unreadable: list) -> str:
    """Xét lần lượt từ trên xuống, dừng ở điều kiện đầu tiên đúng."""
    limits = RULES["thresholds"]
    strengths = [s["strength"] for s in found]
    if "strong" in strengths:
        return "high"
    if total >= limits["high"] and strengths.count("medium") >= limits["high_min_medium"]:
        return "high"
    if total >= limits["caution"]:
        return "caution"
    if photos_to_retake or any(RULES["signals"][s]["strength"] != "weak" for s in unreadable):
        return "insufficient"
    if total > 0:
        return "few_signs"
    return "none_seen"


def _rules_for(account_type: str) -> dict:
    return {k: r for k, r in RULES["signals"].items() if account_type in r["points"]}


def _has_evidence(rule: dict, photos: dict) -> bool:
    if "needs_any" in rule:
        return any(photos[p] == "ok" for p in rule["needs_any"])
    return all(photos[p] == "ok" for p in rule["needs_all"])


def _check_photos(account_type: str, given: dict) -> dict:
    if not isinstance(given, dict):
        raise InvalidCheck("photos phải là một nhóm tên ảnh và trạng thái")
    known = RULES["required_photos"][account_type] + RULES["optional_photos"]
    for name, state in given.items():
        if name not in known:
            raise InvalidCheck(f"Loại ảnh không hợp lệ: {name!r}")
        if state not in PHOTO_STATES:
            raise InvalidCheck(f"Trạng thái ảnh {name} không hợp lệ: {state!r}")
    return {name: given.get(name, "missing") for name in known}


def _check_answers(account_type: str, given: dict) -> dict:
    if not isinstance(given, dict):
        raise InvalidCheck("signals phải là một nhóm mã dấu hiệu và câu trả lời")
    known = _rules_for(account_type)
    for signal_id, answer in given.items():
        if signal_id not in known:
            raise InvalidCheck(f"Dấu hiệu không áp dụng cho loại tài khoản này: {signal_id!r}")
        if not isinstance(answer, dict) or answer.get("state") not in SIGNAL_STATES:
            raise InvalidCheck(f"Trạng thái dấu hiệu {signal_id} không hợp lệ")
    return given
