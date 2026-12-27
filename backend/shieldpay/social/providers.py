"""Gửi ảnh cho AI. Khóa chỉ đọc từ biến môi trường, không ghi trong mã hay nhật ký."""

from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request

TIMEOUT_SECONDS = 120
MAX_OUTPUT_TOKENS = 2500
# Z.ai bản miễn phí mỗi lúc chỉ nhận một yêu cầu, và hay báo bận trong chốc lát.
GLM_WAITS = (3, 8, 15)
GLM_BUSY = {"1302", "1305"}
ONE_AT_A_TIME = threading.Lock()
# Chữ trong lỗi cho biết đã hết lượt miễn phí: "neurons" của Cloudflare, còn lại là mã của Z.ai.
USED_UP = re.compile(r'neurons|"(?:1308|1310)"')


class AiError(RuntimeError):
    """AI không trả lời được. retry_after là số giây nên chờ, nếu AI có báo."""

    def __init__(self, message: str, status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.status, self.retry_after = status, retry_after


def used_up(error: AiError) -> bool:
    return error.status == 429 and bool(USED_UP.search(str(error)))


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


def glm(request: dict, temperature: float = 0) -> tuple:
    """GLM-4.6V-Flash trên Z.ai. AI này không tự giữ đúng khuôn, nên khuôn nằm trong câu hỏi và mã kiểm tra lại."""
    key = _setting("ZAI_API_KEY")
    content = _content(request["prompt"] + "\n\nChỉ trả lời bằng một JSON đúng JSON Schema sau, không viết gì khác:\n"
                       + json.dumps(request["schema"], ensure_ascii=False), request["images"])
    body = {
        "model": "glm-4.6v-flash",
        "messages": [{"role": "system", "content": request["system"]}, {"role": "user", "content": content}],
        "thinking": {"type": "disabled"},
        "max_tokens": MAX_OUTPUT_TOKENS,
        **({"temperature": temperature} if temperature else {"do_sample": False}),
    }
    with ONE_AT_A_TIME:
        for wait in (*GLM_WAITS, None):
            try:
                answer = _post("https://api.z.ai/api/paas/v4/chat/completions", key, body)
                break
            except AiError as error:
                code = re.search(r'"code"\s*:\s*"?(\d+)', str(error))
                if wait is None or error.status != 429 or not code or code[1] not in GLM_BUSY:
                    raise
                time.sleep(wait)
    text = _text(answer)
    try:
        reading = json.loads(text[text.index("{"):text.rindex("}") + 1])
    except ValueError:
        raise BadAnswer("AI trả lời sai khuôn") from None
    return _fit(reading, request["schema"]), answer.get("usage", {})


PROVIDERS = {"gemma": gemma, "qwen": qwen, "glm": glm}


def chosen() -> str:
    """AI mà máy chủ đang dùng, chọn bằng biến SHIELDPAY_AI."""
    name = os.environ.get("SHIELDPAY_AI") or "gemma"
    if name not in PROVIDERS:
        raise AiError(f"SHIELDPAY_AI phải là một trong: {', '.join(PROVIDERS)}")
    return name


def ask(provider: str, request: dict) -> tuple:
    """Hỏi AI, và hỏi lại một lần nếu câu trả lời sai khuôn.

    Ở nhiệt độ 0, hỏi lại y hệt sẽ ra đúng lỗi cũ, nên lần hai tăng nhẹ.
    """
    try:
        return PROVIDERS[provider](request)
    except BadAnswer:
        return PROVIDERS[provider](request, 0.4)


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


def _chat(url: str, key: str, model: str, request: dict, extra: dict, temperature: float = 0) -> tuple:
    """Trả về (dữ liệu AI đọc được, số token đã dùng)."""
    content = _content(request["prompt"], request["images"])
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
    answer = _post(url, key, body)
    try:
        reading = json.loads(_text(answer))
    except json.JSONDecodeError:
        raise BadAnswer("AI trả lời sai khuôn") from None
    if not isinstance(reading, dict):
        raise BadAnswer("AI trả lời sai khuôn")
    return reading, answer.get("usage", {})


def _text(answer: dict) -> str:
    try:
        text = answer["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        text = None
    if not isinstance(text, str):
        raise BadAnswer("AI trả lời sai khuôn")
    return text


def _post(url: str, key: str, body: dict) -> dict:
    call = urllib.request.Request(url, json.dumps(body).encode(), {
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "shieldpay/0.1",
    })
    try:
        with urllib.request.urlopen(call, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        wait = error.headers.get("retry-after")
        detail = error.read(500).decode(errors="replace")
        raise AiError(f"AI trả lỗi {error.code}: {detail}", error.code,
                      float(wait) if wait and wait.replace(".", "", 1).isdigit() else None) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise AiError(f"Không gọi được AI: {error}") from None
