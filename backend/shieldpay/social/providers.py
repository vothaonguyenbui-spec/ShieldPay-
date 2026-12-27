"""Gửi ảnh cho Gemini của Google. Khóa chỉ đọc từ biến môi trường, không ghi trong mã hay nhật ký."""

from __future__ import annotations

import base64
import json
import os
import time
import urllib.error
import urllib.request

URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
MODEL = "gemini-3.5-flash-lite"
TIMEOUT_SECONDS = 120
MAX_OUTPUT_TOKENS = 2500
# Số giây chờ trước mỗi lần gọi lại khi AI báo bận trong chốc lát.
WAITS = (3, 8, 15)


class AiError(RuntimeError):
    """AI không trả lời được. retry_after là số giây nên chờ, nếu AI có báo."""

    def __init__(self, message: str, status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.status, self.retry_after = status, retry_after


def used_up(error: AiError) -> bool:
    """Hết lượt miễn phí trong ngày, khác với lỗi gọi quá nhanh trong một phút."""
    return error.status == 429 and "PerDay" in str(error)


class BadAnswer(AiError):
    """AI có trả lời nhưng không đúng khuôn JSON."""


def ask(request: dict) -> tuple:
    """Trả về (dữ liệu AI đọc được, số token đã dùng). Hỏi lại một lần nếu câu trả lời sai khuôn."""
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        raise AiError("Thiếu biến môi trường GEMINI_API_KEY")
    body = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": request["system"]},
            {"role": "user", "content": _content(request["prompt"], request["images"])},
        ],
        "max_tokens": MAX_OUTPUT_TOKENS,
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "reading", "strict": True, "schema": request["schema"]},
        },
    }
    try:
        return _checked(_post_patiently(key, body), request["schema"])
    except BadAnswer:
        return _checked(_post_patiently(key, body), request["schema"])


def _checked(answer: dict, schema: dict) -> tuple:
    text = _text(answer)
    try:
        reading = json.loads(text[text.index("{"):text.rindex("}") + 1])
    except ValueError:
        raise BadAnswer("AI trả lời sai khuôn") from None
    return _fit(reading, schema), answer.get("usage", {})


def _fit(value, schema: dict):
    """Kiểm tra câu trả lời theo khuôn. Chỉ sửa những chỗ lệch không làm đổi nghĩa."""
    kind = schema["type"]
    if kind == "object" and isinstance(value, dict) and set(schema["required"]) <= set(value):
        return {name: _fit(value[name], part) for name, part in schema["properties"].items()}
    if kind == "array" and isinstance(value, list):
        return [_fit(item, schema["items"]) for item in value]
    if kind == "boolean" and isinstance(value, bool):
        return value
    if kind == "string":
        allowed = schema.get("enum")
        if isinstance(value, bool) and allowed and {"yes", "no"} <= set(allowed):
            return "yes" if value else "no"
        if not allowed and (value is None or type(value) in (int, float)):
            return "" if value is None else str(value)
        if isinstance(value, str) and (not allowed or value in allowed):
            return value
    raise BadAnswer("AI trả lời sai khuôn")


def _content(prompt: str, images: list) -> list:
    content = [{"type": "text", "text": prompt}]
    for image in images:
        data = base64.b64encode(image).decode()
        content.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{data}"}})
    return content


def _text(answer: dict) -> str:
    try:
        text = answer["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        text = None
    if not isinstance(text, str):
        raise BadAnswer("AI trả lời sai khuôn")
    return text


def _post_patiently(key: str, body: dict) -> dict:
    """Gọi lại vài lần khi AI đang bận. Hết lượt trong ngày thì chờ cũng vô ích nên báo ngay."""
    for wait in WAITS:
        try:
            return _post(key, body)
        except AiError as error:
            if error.status not in (429, 503) or used_up(error):
                raise
        time.sleep(wait)
    return _post(key, body)


def _post(key: str, body: dict) -> dict:
    call = urllib.request.Request(URL, json.dumps(body).encode(), {
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "shieldpay/0.1",
    })
    try:
        with urllib.request.urlopen(call, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        wait = error.headers.get("retry-after")
        detail = error.read(3000).decode(errors="replace")
        raise AiError(f"AI trả lỗi {error.code}: {detail}", error.code,
                      float(wait) if wait and wait.replace(".", "", 1).isdigit() else None) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise AiError(f"Không gọi được AI: {error}") from None
