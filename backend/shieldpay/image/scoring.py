"""Chấm điểm rủi ro cho ảnh và video, theo rules.json cùng thư mục.

Tiện ích đổi những gì đã tra thành dấu hiệu (image-signals.js), máy chủ chỉ cộng điểm. Trong
bảng quy tắc và trong check, "photos" là các nguồn đã xem: "ok" là đã xem, "missing" là chưa.
"""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_image(check: dict) -> dict:
    kind = kind_of(check)
    return {**scoring.score(RULES, "image", kind, check), "account_type": kind}


def read_answers(sent: dict) -> dict:
    kind = kind_of(sent)
    return {"kind": kind, **scoring.read_answers(RULES, kind, sent)}


def kind_of(sent: dict) -> str:
    """stock: hàng có sẵn. preorder: hàng đặt trước, gom chung."""
    kind = sent.get("kind")
    if not isinstance(kind, str) or kind not in RULES["required_photos"]:
        raise scoring.InvalidCheck("Cần biết món hàng có sẵn hay đặt trước")
    return kind
