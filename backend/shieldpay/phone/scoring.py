"""Chấm điểm rủi ro cho số điện thoại, theo rules.json cùng thư mục.

Không có AI. Tiện ích nhận loại số ngay trên máy người mua, người mua trả lời đã thấy gì ở
các trang tra cứu, và máy chủ chỉ nhận câu trả lời, không nhận số điện thoại. Trong bảng quy
tắc và trong check, "photos" là các nguồn đã xem: "ok" là đã xem, "missing" là chưa xem.
"""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_phone(check: dict) -> dict:
    return scoring.score(RULES, "phone", "phone", check)


def read_answers(sent: dict) -> dict:
    """Chỉ chép ra những trường máy chủ cần. Bên gửi có lỡ kèm số điện thoại thì nó dừng ở đây."""
    signals, photos = sent.get("signals"), sent.get("photos")
    if not isinstance(signals, dict) or not isinstance(photos, dict):
        raise scoring.InvalidCheck("Dữ liệu gửi lên sai khuôn")
    check = scoring.blank_check(RULES, "phone", [])
    for name, answer in signals.items():
        state = answer.get("state") if isinstance(answer, dict) else None
        check["signals"][name] = {"state": state, "quote": "", "confirmed_by_buyer": state == "yes"}
    check["photos"].update(photos)
    return check
