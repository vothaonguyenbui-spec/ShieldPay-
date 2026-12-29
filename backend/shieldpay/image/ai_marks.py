"""Dò xem ảnh có phải do AI tạo không, bằng Sightengine (Pháp).

Khóa chỉ đọc từ biến môi trường SIGHTENGINE_USER và SIGHTENGINE_SECRET. Không có thì phần này
tự tắt. Sightengine xóa ảnh sau khi xử lý. Máy dò có thể nhầm cả hai chiều, nên điểm cao chỉ là
"nghi", còn điểm thấp không có nghĩa là ảnh thật.
"""

from __future__ import annotations

import json
import os
import secrets
import time
import urllib.error
import urllib.request
from http.client import HTTPException

URL = "https://api.sightengine.com/1.0/check.json"
TIMEOUT_SECONDS = 30
# Gói miễn phí nhận một yêu cầu mỗi giây.
PAUSE_SECONDS = 1.1
TOO_FAST = 33
USED_UP = (30, 32, 35)
BAD_PICTURE = (10, 14, 16)


class DetectError(RuntimeError):
    def __init__(self, status: int | None, code: int | None = None):
        super().__init__(f"Sightengine lỗi {status} mã {code}")
        self.status, self.code = status, code
        self.found = []   # các ảnh đã dò xong trước khi lỗi, để không phải tốn lượt dò lại


def used_up(error: DetectError) -> bool:
    return error.code in USED_UP


def bad_key(error: DetectError) -> bool:
    return error.status == 401


def enabled() -> bool:
    return bool(os.environ.get("SIGHTENGINE_USER") and os.environ.get("SIGHTENGINE_SECRET"))


def scores(pictures: list) -> list:
    """Với mỗi ảnh JPEG, trả về khả năng do AI tạo từ 0 đến 1, hoặc None khi riêng ảnh đó không dò được."""
    found = []
    for i, picture in enumerate(pictures):
        if i:
            time.sleep(PAUSE_SECONDS)
        try:
            found.append(_score(picture))
        except DetectError as error:
            if error.code not in BAD_PICTURE:
                error.found = found
                raise
            found.append(None)
    return found


def _score(picture: bytes) -> float:
    try:
        answer = _post(picture)
    except DetectError as error:
        if error.code != TOO_FAST:
            raise
        time.sleep(PAUSE_SECONDS)
        answer = _post(picture)
    try:
        score = answer["type"]["ai_generated"]
    except (KeyError, TypeError):
        score = None
    if isinstance(score, bool) or not isinstance(score, (int, float)) or not 0 <= score <= 1:
        raise DetectError(None)
    return float(score)


def _post(picture: bytes) -> dict:
    mark = secrets.token_hex(16)
    fields = {"models": "genai", "api_user": os.environ["SIGHTENGINE_USER"], "api_secret": os.environ["SIGHTENGINE_SECRET"]}
    body = b"".join(f'--{mark}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode() for name, value in fields.items())
    body += f'--{mark}\r\nContent-Disposition: form-data; name="media"; filename="photo.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode()
    body += picture + f"\r\n--{mark}--\r\n".encode()
    request = urllib.request.Request(URL, body, {"Content-Type": f"multipart/form-data; boundary={mark}"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except urllib.error.HTTPError as error:
        raise DetectError(error.code, _code(error)) from None
    except (OSError, HTTPException, ValueError):
        raise DetectError(None) from None
    if not isinstance(answer, dict) or answer.get("status") != "success":
        raise DetectError(200, _error_code(answer))
    return answer


def _code(error: urllib.error.HTTPError) -> int | None:
    try:
        return _error_code(json.load(error))
    except (OSError, HTTPException, ValueError):
        return None


def _error_code(answer) -> int | None:
    details = answer.get("error") if isinstance(answer, dict) else None
    code = details.get("code") if isinstance(details, dict) else None
    return code if isinstance(code, int) else None
