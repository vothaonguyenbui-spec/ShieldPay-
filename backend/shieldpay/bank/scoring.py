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
    result = scoring.score(RULES, "bank", "bank", check)
    # Phần không bắt buộc mà thiếu nguồn thì bộ chấm chung bỏ qua. Ở đây câu "có" không được mất lặng lẽ.
    for signal_id in result["not_checked"]:
        if check["signals"].get(signal_id, {}).get("state") == "yes":
            raise scoring.InvalidCheck(f"{signal_id} ghi là có, nhưng chưa xem nguồn của dấu hiệu này")
    return result


def read_answers(sent: dict) -> dict:
    return scoring.read_answers(RULES, "bank", sent)
