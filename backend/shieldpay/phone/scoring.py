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
    return scoring.read_answers(RULES, "phone", sent)
