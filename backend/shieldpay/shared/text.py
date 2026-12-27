"""So chữ AI chép ra với chữ có thật."""

from __future__ import annotations

import re
import unicodedata


def words(text) -> str:
    """Chữ thường, bỏ dấu câu và khoảng trắng thừa. Giữ dấu tiếng Việt."""
    text = unicodedata.normalize("NFC", str(text or "")).lower()
    return " ".join(re.findall(r"\w+", text))


def quote_in_text(quote: str, text: str) -> bool:
    """So nguyên văn, chỉ bỏ qua hoa thường, dấu câu và khoảng trắng. Giữ dấu tiếng Việt."""
    wanted, have = words(quote), words(text)
    return bool(wanted) and f" {wanted} " in f" {have} "
