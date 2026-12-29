"""Gộp nhiều mục nói về một người bán thành một kết quả, theo rules.json cùng thư mục.

Mỗi mục vẫn chấm bằng bảng điểm của mục đó, rồi mới gộp:

  1. Hai mục nói về cùng một việc (rules["same_fact"]) thì lấy số lớn hơn, không cộng.
  2. Dấu hiệu nhẹ tính đủ ở một mục. Mỗi mục khác có dấu hiệu nhẹ chỉ thêm other_part_weak điểm, vì càng
     kiểm tra nhiều mục thì càng dễ gặp vài dấu hiệu nhẹ ở người bán thật.
  3. Dấu hiệu dễ có ở người bán thật (rules["not_for_red"]) được cộng điểm nhưng không góp vào điểm để ra đỏ.
  4. Mức chung không bao giờ nhẹ hơn mức của một mục, và mục đã nhập mà không đọc được thì không có đèn xanh.

Nhờ vậy một mục cho ra đúng kết quả của mục đó, và thêm mục không bao giờ làm giảm điểm.
"""

from __future__ import annotations

from itertools import product
from pathlib import Path

from shieldpay.bank.scoring import RULES as BANK_RULES
from shieldpay.bank.scoring import score_bank
from shieldpay.chat.scoring import RULES as CHAT_RULES
from shieldpay.chat.scoring import score_chat
from shieldpay.image.scoring import RULES as IMAGE_RULES
from shieldpay.image.scoring import score_image
from shieldpay.phone.scoring import RULES as PHONE_RULES
from shieldpay.phone.scoring import score_phone
from shieldpay.price.scoring import RULES as PRICE_RULES
from shieldpay.price.scoring import score_price
from shieldpay.shared import scoring
from shieldpay.shared.scoring import InvalidCheck
from shieldpay.social.scoring import RULES as SOCIAL_RULES
from shieldpay.social.scoring import score_account

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))
PARTS = {
    "bank": (score_bank, BANK_RULES), "phone": (score_phone, PHONE_RULES), "social": (score_account, SOCIAL_RULES),
    "chat": (score_chat, CHAT_RULES), "image": (score_image, IMAGE_RULES), "price": (score_price, PRICE_RULES),
}
LINKS = "links"  # các dấu hiệu chỉ thấy khi so hai mục với nhau

LEVELS = ("none_seen", "few_signs", "too_new", "insufficient", "caution", "high")  # từ nhẹ tới nặng
GROUP_OF = {(part, signal_id): group for group, rule in RULES["same_fact"].items()
            for part, ids in rule["signals"].items() for signal_id in ids}


def score_full(check: dict) -> dict:
    """check gồm:
      parts    {mục: check của mục đó}, chỉ các mục người mua đã nhập và đọc được
      failed   [mục đã nhập nhưng không đọc được]
      links    {mã dấu hiệu: "yes" | "no" | "unreadable"}; không ghi = chưa so được
    """
    given, failed, links = _check_shape(check)
    parts = {name: PARTS[name][0](part) for name, part in given.items()}
    found = [_signal(name, s, PARTS[name][1]["signals"][s["id"]]) for name, result in parts.items() for s in result["signals"]]
    found += _links_found(links, found)

    kept, dropped = _once_per_fact(found)
    counted, light = _weigh_weak(kept)
    total = _total(kept)
    counted.sort(key=lambda s: -s["points"])

    level = _choose_level(total, _is_red(kept, found), [r["level"] for r in parts.values()], failed)
    text = RULES["levels"][level]
    return {
        "method": "full",
        "rules_version": RULES["version"],
        "read_by": "buyer" if any(r["read_by"] == "buyer" for r in parts.values()) else "ai",
        "account_type": parts.get("social", {}).get("account_type"),
        "level": level,
        "label": text["label"],
        "score": min(total, RULES["thresholds"]["max_shown"]),
        "verdict": text["verdict"],
        "signals": [{k: v for k, v in s.items() if k != "advice"} for s in counted],
        "light_parts": light,   # mục khác có dấu hiệu nhẹ, mỗi mục cộng một ít
        "same_fact": dropped,   # đã tính ở mục khác
        "advice": _advice(text["advice"], counted),
        "failed": failed,
        "unfinished": [n for n, r in parts.items() if r["level"] in ("insufficient", "too_new")],
        "parts": parts,
    }


def flat(check: dict) -> dict:
    """Đổi check của nhiều mục về khuôn của một mục, để lưu chung một kiểu bản ghi. Mã có dạng "bank.one_report"."""
    parts = check["parts"].items()
    return {
        "photos": {f"{name}.{photo}": state for name, part in parts for photo, state in part.get("photos", {}).items()},
        "signals": {
            **{f"{name}.{signal_id}": answer for name, part in parts for signal_id, answer in part.get("signals", {}).items()},
            **{f"{LINKS}.{signal_id}": {"state": state} for signal_id, state in check.get("links", {}).items()},
        },
    }


def _check_shape(check: dict) -> tuple:
    given, failed, links = check.get("parts"), check.get("failed", []), check.get("links", {})
    if not isinstance(given, dict) or not all(n in PARTS and isinstance(part, dict) for n, part in given.items()):
        raise InvalidCheck("parts phải là một nhóm mục và câu trả lời")
    if not isinstance(failed, list) or not all(isinstance(n, str) and n in PARTS and n not in given for n in failed):
        raise InvalidCheck("failed phải là các mục đã nhập mà không đọc được")
    if not isinstance(links, dict) or not all(k in RULES["links"] and v in scoring.SIGNAL_STATES for k, v in links.items()):
        raise InvalidCheck("links phải là một nhóm mã dấu hiệu và trạng thái")
    if not given and not failed and "yes" not in links.values():
        raise InvalidCheck("Cần ít nhất một mục")
    return given, failed, links


def _signal(part: str, found: dict, rule: dict) -> dict:
    return {"part": part, "id": found["id"], "label": found["label"], "strength": found["strength"], "points": found["points"],
            "direct": bool(rule.get("direct")), "advice": rule["advice"]}


def _links_found(links: dict, found: list) -> list:
    reported = {s["part"] for s in found if GROUP_OF.get((s["part"], s["id"])) == "reports"}
    signals = []
    for signal_id, state in links.items():
        rule = RULES["links"][signal_id]
        if state != "yes":
            continue
        if len(reported) < rule.get("needs_reports_in", 0):
            raise InvalidCheck(f"{signal_id} ghi là có, nhưng không đủ mục có lời tố")
        signals.append(_signal(LINKS, {"id": signal_id, **rule}, rule))
    return signals


def _once_per_fact(found: list) -> tuple:
    """Trong một nhóm "cùng một việc" chỉ giữ một mục. Trả về (dấu hiệu được tính, dấu hiệu đã tính ở mục khác).

    Thử mọi cách chọn và giữ cách nặng nhất. Chọn riêng từng nhóm thì có khi thêm một mục lại làm giảm điểm, vì dấu
    hiệu nhẹ được tính theo mục.
    """
    groups = {}
    for s in found:
        group = GROUP_OF.get((s["part"], s["id"]))
        if group:
            groups.setdefault(group, set()).add(s["part"])
    own = {name: sum(s["points"] for s in found if s["part"] == name) for name in {s["part"] for s in found}}

    def is_kept(s: dict, choice: dict) -> bool:
        return choice.get(GROUP_OF.get((s["part"], s["id"])), s["part"]) == s["part"]

    def weight(choice: dict) -> tuple:
        kept = [s for s in found if is_kept(s, choice)]
        # Bằng điểm thì giữ dấu hiệu trực tiếp, rồi tới mục có nhiều điểm hơn.
        return _is_red(kept, found), _total(kept), sum(s["direct"] for s in kept), sum(own[part] for part in choice.values())

    choices = [dict(zip(groups, parts)) for parts in product(*(sorted(parts) for parts in groups.values()))]
    best = max(choices, key=weight)
    dropped = []
    for s in found:
        if not is_kept(s, best):
            group = GROUP_OF[(s["part"], s["id"])]
            dropped.append({"part": s["part"], "id": s["id"], "counted_in": best[group], "note": RULES["same_fact"][group]["note"]})
    return [s for s in found if is_kept(s, best)], dropped


def _total(kept: list) -> int:
    counted, light = _weigh_weak(kept)
    return sum(s["points"] for s in counted) + sum(p["points"] for p in light)


def _is_red(kept: list, found: list) -> bool:
    """Một dấu hiệu mạnh, hoặc đủ điểm từ ít nhất hai dấu hiệu vừa và có bằng chứng trực tiếp."""
    limits = RULES["thresholds"]
    if any(s["strength"] == "strong" for s in found):
        return True
    for_red = [s for s in kept if s["id"] not in RULES["not_for_red"].get(s["part"], [])]
    mediums = sum(s["strength"] == "medium" for s in for_red)
    return _total(for_red) >= limits["high"] and mediums >= limits["high_min_medium"] and any(s["direct"] for s in found)


def _weigh_weak(counted: list) -> tuple:
    """Trả về (dấu hiệu tính đủ điểm, các mục khác chỉ có thêm điểm dấu hiệu nhẹ)."""
    weak = {}
    for s in counted:
        if s["strength"] == "weak":
            weak.setdefault(s["part"], []).append(s)
    main = max(weak, key=lambda part: sum(s["points"] for s in weak[part]), default=None)
    kept = [s for s in counted if s["strength"] != "weak" or s["part"] == main]
    light = [{"part": part, "ids": [s["id"] for s in signals], "labels": [s["label"] for s in signals],
              "points": min(RULES["other_part_weak"], sum(s["points"] for s in signals))}
             for part, signals in weak.items() if part != main]
    return kept, light


def _choose_level(total: int, is_red: bool, part_levels: list, failed: list) -> str:
    if is_red:
        level = "high"
    elif total >= RULES["thresholds"]["caution"]:
        level = "caution"
    elif failed:
        level = "insufficient"
    else:
        level = "few_signs" if total else "none_seen"
    return max([level, *part_levels], key=LEVELS.index)


def _advice(first: dict, counted: list) -> list:
    advice = [first]
    for s in counted:
        if s["advice"] not in advice:
            advice.append(s["advice"])
    return advice[:RULES["max_advice"]]
