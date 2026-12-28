"""Chấm điểm rủi ro cho tài khoản ngân hàng, theo rules.json cùng thư mục.

Không có AI. Tiện ích so tên và đếm bài tố ngay trên máy người mua, nên lệnh chấm điểm không
nhận số tài khoản hay tên. Trong bảng quy tắc và trong check, "photos" là các nguồn đã xem:
"ok" là đã xem, "missing" là chưa xem.
"""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_bank(check: dict) -> dict:
    return scoring.score(RULES, "bank", "bank", check)


def read_answers(sent: dict) -> dict:
    return scoring.read_answers(RULES, "bank", sent)
