"""Gửi ảnh cho AI. Khóa chỉ đọc từ biến môi trường, không ghi trong mã hay nhật ký."""

from __future__ import annotations

import base64
import json
import os
import urllib.error
import urllib.request

TIMEOUT_SECONDS = 120
MAX_OUTPUT_TOKENS = 2500


class AiError(RuntimeError):
    """AI không trả lời được. retry_after là số giây nên chờ, nếu AI có báo."""

    def __init__(self, message: str, status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.status, self.retry_after = status, retry_after


class BadAnswer(AiError):
    """AI có trả lời nhưng không đúng khuôn JSON."""


def _setting(name: str) -> str:
    if not os.environ.get(name):
        raise AiError(f"Thiếu biến môi trường {name}")
    return os.environ[name]


def gemma(request: dict, temperature: float = 0) -> tuple:
    account = _setting("CLOUDFLARE_ACCOUNT_ID")
    return _chat(
        f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions",
        _setting("CLOUDFLARE_API_TOKEN"), "@cf/google/gemma-4-26b-a4b-it", request,
        {"chat_template_kwargs": {"enable_thinking": False}}, temperature,
    )


def qwen(request: dict, temperature: float = 0) -> tuple:
    return _chat(
        "https://api.groq.com/openai/v1/chat/completions",
        _setting("GROQ_API_KEY"), "qwen/qwen3.8-27b", request, {"reasoning_effort": "none"}, temperature,
    )


PROVIDERS = {"gemma": gemma, "qwen": qwen}


def ask(provider: str, request: dict) -> tuple:
    """Hỏi AI, và hỏi lại một lần nếu câu trả lời sai khuôn.

    Ở nhiệt độ 0, hỏi lại y hệt sẽ ra đúng lỗi cũ, nên lần hai tăng nhẹ.
    """
    try:
        return PROVIDERS[provider](request)
    except BadAnswer:
        return PROVIDERS[provider](request, 0.4)


def _chat(url: str, key: str, model: str, request: dict, extra: dict, temperature: float = 0) -> tuple:
    """Trả về (dữ liệu AI đọc được, số token đã dùng)."""
    content = [{"type": "text", "text": request["prompt"]}]
    for image in request["images"]:
        data = base64.b64encode(image).decode()
        content.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{data}"}})
    body = {
        "model": model,
        "temperature": temperature,
        "max_completion_tokens": MAX_OUTPUT_TOKENS,
        "messages": [{"role": "system", "content": request["system"]}, {"role": "user", "content": content}],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "reading", "strict": True, "schema": request["schema"]},
        },
        **extra,
    }
    call = urllib.request.Request(url, json.dumps(body).encode(), {
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "shieldpay/0.1",
    })
    try:
        with urllib.request.urlopen(call, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except urllib.error.HTTPError as error:
        wait = error.headers.get("retry-after")
        detail = error.read(500).decode(errors="replace")
        raise AiError(f"AI trả lỗi {error.code}: {detail}", error.code,
                      float(wait) if wait and wait.replace(".", "", 1).isdigit() else None) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise AiError(f"Không gọi được AI: {error}") from None

    try:
        reading = json.loads(answer["choices"][0]["message"]["content"])
    except (KeyError, IndexError, TypeError, json.JSONDecodeError):
        raise BadAnswer("AI trả lời sai khuôn") from None
    if not isinstance(reading, dict):
        raise BadAnswer("AI trả lời sai khuôn")
    return reading, answer.get("usage", {})
