"""Chấm điểm rủi ro cho một đoạn chat, theo rules.json cùng thư mục.

Tiện ích đọc đoạn chat ngay trên máy người mua, nên lệnh chấm điểm không nhận chữ nào của đoạn chat.
Trong bảng quy tắc và trong check, "photos" là các điều kiện đã có:
  chat       đọc được tin nhắn
  enough     đủ dài và có nhắc tới tiền
  confirmed  người mua đã xem danh sách dấu hiệu và trả lời
  paid       đã chuyển tiền; các dấu hiệu chỉ có sau khi chuyển tiền cần điều kiện này
"""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_chat(check: dict) -> dict:
    result = scoring.score(RULES, "chat", "chat", check)
    # Phần không bắt buộc mà thiếu điều kiện thì bộ chấm chung bỏ qua. Ở đây câu "có" không được mất lặng lẽ.
    for signal_id in result["not_checked"]:
        if check.get("signals", {}).get(signal_id, {}).get("state") == "yes":
            raise scoring.InvalidCheck(f"{signal_id} ghi là có, nhưng chưa chọn là đã chuyển tiền")
    return result


def read_answers(sent: dict) -> dict:
    return scoring.read_answers(RULES, "chat", sent)
