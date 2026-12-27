"""Đọc chữ lần hai bằng Tesseract, độc lập với AI, để bắt những gì AI tự bịa.

AI giỏi hiểu nội dung nhưng có thể viết ra chữ không có trong ảnh. Tesseract chỉ
đọc chữ, không hiểu gì. Ảnh nào mà chỉ AI thấy chữ thì được coi là không đọc được.
"""

from __future__ import annotations

import copy
import io
import os
import shutil
import subprocess

from PIL import Image
from rapidfuzz import fuzz

from shieldpay.social.reading import PRESSURE_KINDS, _words

SUPPORT_RATIO = 80
LISTS = ("posts", "items", "info_items")
TIMEOUT_SECONDS = 20


def available() -> bool:
    return shutil.which("tesseract") is not None


def read_text(image: bytes) -> str | None:
    """None khi Tesseract hỏng hoặc quá chậm. Khi đó giữ nguyên câu trả lời của AI."""
    try:
        return _run(image)
    except (OSError, subprocess.SubprocessError):
        return None


def _run(image: bytes) -> str:
    done = subprocess.run(
        ["tesseract", "-", "-", "-l", "vie", "--psm", "11"],
        input=_enlarge(image), capture_output=True, timeout=TIMEOUT_SECONDS, check=True,
        # Nhiều luồng làm Tesseract chậm hẳn khi đọc vài ảnh cùng lúc.
        env={**os.environ, "OMP_THREAD_LIMIT": "1"},
    )
    return done.stdout.decode(errors="replace")


def _enlarge(image: bytes) -> bytes:
    """Tesseract đọc dấu tiếng Việt tốt hơn khi chữ lớn."""
    picture = Image.open(io.BytesIO(image)).convert("L")
    out = io.BytesIO()
    picture.resize((picture.width * 2, picture.height * 2), Image.Resampling.LANCZOS).save(out, "PNG")
    return out.getvalue()


def cross_check(raw: dict, texts: dict) -> dict:
    """Trả về bản sao của raw, đã loại những ảnh AI bịa nội dung. texts là {tên ảnh: chữ}.

    Chỉ khi không câu nào của AI có trong chữ đọc lại thì cả ảnh mới bị coi là không
    đọc được. Đã thử bỏ riêng từng câu không khớp, nhưng với ảnh xấu Tesseract đọc
    kém hơn AI nên loại nhầm rất nhiều câu đúng.
    """
    checked = copy.deepcopy(raw)
    for name, text in texts.items():
        part = checked.get(name)
        if text is None or not isinstance(part, dict):
            continue
        found = [supported(quote, text) for quote in _quotes(part)]
        if found and not any(found):
            part["readable"] = "none"
    return checked


def supported(quote, text: str) -> bool:
    wanted, have = _words(quote), _words(text)
    return bool(wanted) and len(wanted) <= len(have) * 1.2 and fuzz.partial_ratio(wanted, have) >= SUPPORT_RATIO


def _quotes(part: dict) -> list:
    """Mọi câu AI nói là chép từ ảnh, trừ tên tài khoản vì chữ quá ngắn để kết luận."""
    quotes = [_text_of(v) for f in LISTS for v in part.get(f) or [] if isinstance(part.get(f), list)]
    quotes += [v["quote"] for v in part.values() if _is_claim(v)]
    if part.get("created_date"):
        quotes.append(part["created_date"])
    return [q for q in quotes if q]


def _is_claim(value) -> bool:
    return isinstance(value, dict) and (value.get("state") == "yes" or value.get("kind") in PRESSURE_KINDS) and bool(value.get("quote"))


def _text_of(item) -> str:
    if isinstance(item, dict):
        return str(item.get("quote") or item.get("text") or item.get("date") or "")
    return str(item)
