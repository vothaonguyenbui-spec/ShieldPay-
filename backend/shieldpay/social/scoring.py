"""Chấm điểm rủi ro cho tài khoản Facebook của người bán, theo rules.json cùng thư mục."""

from __future__ import annotations

from pathlib import Path

from shieldpay.shared import scoring
from shieldpay.shared.scoring import InvalidCheck

RULES = scoring.load_rules(Path(__file__).with_name("rules.json"))


def score_account(check: dict) -> dict:
    """Chấm một tài khoản. Ngoài các trường của shared/scoring.py, check còn có:

      account_type  "personal" hoặc "page"
      reached_page_end  True khi biết chắc trang không còn bài nào cũ hơn. Chỉ cần cho
                    câu "có" của dấu hiệu chỉ có bài gần đây, không cần cho câu "không".
    """
    account_type = check.get("account_type")
    if account_type not in RULES["required_photos"]:
        raise InvalidCheck(f"Loại tài khoản không hợp lệ: {account_type!r}")
    doubted = ()
    if check.get("reached_page_end", False) is not True:
        doubted = tuple(k for k, r in RULES["signals"].items() if r.get("yes_needs_page_end"))
    return {**scoring.score(RULES, "social", account_type, check, doubted), "account_type": account_type}
