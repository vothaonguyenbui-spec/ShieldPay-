"""Đọc các hồ sơ giả lập và đổi chúng thành dữ liệu gửi cho phần chấm điểm."""

import json
from pathlib import Path

from shieldpay.social.scoring import RULES

PROFILES = json.loads(Path(__file__).with_name("mock_profiles.json").read_text(encoding="utf-8"))


def to_check(profile: dict) -> dict:
    """Ảnh bắt buộc mặc định là đọc được, dấu hiệu không nhắc đến mặc định là "no"."""
    kind = profile["account_type"]
    signals = {k: {"state": "no"} for k, r in RULES["signals"].items() if kind in r["points"]}
    for signal_id in profile.get("unreadable", []):
        signals[signal_id] = {"state": "unreadable"}
    for signal_id, quote in profile["yes"].items():
        signals[signal_id] = {"state": "yes", "quote": quote, "confirmed_by_buyer": True}
    # Không có ảnh bài cũ thì không thể nói nội dung cũ và mới là "no".
    if kind == "personal" and "old_posts" not in profile["photos"]:
        signals["content_change"] = {"state": "unreadable"}
    return {
        "account_type": kind,
        "photos": {**{p: "ok" for p in RULES["required_photos"][kind]}, **profile["photos"]},
        "signals": signals,
        "reached_page_end": profile.get("reached_page_end", False),
    }
