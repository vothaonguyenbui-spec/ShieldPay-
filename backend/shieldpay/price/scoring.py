"""Chấm điểm rủi ro cho giá, theo rules.json cùng thư mục.

Không có AI. Tiện ích so giá ngay trên máy người mua (ShieldPay/price-compare.js), nên lệnh chấm điểm
không nhận tên món hay số tiền. Trong bảng quy tắc và trong check, "photos" chỉ có "reference":
"ok" là đã có giá ở nơi khác để so, "missing" là chưa có.
"""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_price(check: dict) -> dict:
    return scoring.score(RULES, "price", "price", check)


def read_answers(sent: dict) -> dict:
    return scoring.read_answers(RULES, "price", sent)
