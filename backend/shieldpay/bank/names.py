"""Lấy tên chủ tài khoản qua API VietQR của Casso.

Khóa chỉ đọc từ biến môi trường CASSO_APP_ID và CASSO_APP_SECRET. Không có khóa thì phần này tự tắt.
Số tài khoản và tên chỉ nằm trong bộ nhớ khi đang xử lý, không ghi ra đĩa hay nhật ký.

Casso cho cá nhân 500 lượt, chỉ cấp một lần. Mỗi lần gọi lookup trừ một lượt, kể cả khi không thấy tài khoản.
Tài liệu: https://open.casso.vn/docs/general/api/product-paykit/paykit-lookup/
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.error
import urllib.request

URL = "https://openapi.casso.vn"
TIMEOUT_SECONDS = 15
TOKEN_SECONDS = 13 * 60  # token sống khoảng 15 phút

_token = {"value": "", "until": 0.0}
_lock = threading.Lock()


class LookupFailed(RuntimeError):
    def __init__(self, status: int | None, code: str = ""):
        super().__init__(f"VietQR lỗi {status} {code}".strip())
        self.status, self.code = status, code


def used_up(error: LookupFailed) -> bool:
    return error.code == "quota_exceeded"


def is_sample(error: LookupFailed) -> bool:
    return error.code == "sample_data"


def enabled() -> bool:
    return bool(os.environ.get("CASSO_APP_ID") and os.environ.get("CASSO_APP_SECRET"))


def find_name(bank_bin: str, digits: str) -> str | None:
    """Trả về tên chủ tài khoản, hoặc None khi VietQR không thấy tài khoản này."""
    try:
        answer = _lookup(bank_bin, digits)
    except LookupFailed as error:
        if error.status != 401:
            raise
        with _lock:
            _token["until"] = 0.0
        answer = _lookup(bank_bin, digits)  # token hết hạn sớm, lần bị từ chối không trừ lượt

    data = answer.get("data") if isinstance(answer.get("data"), dict) else {}
    # Khóa công khai của VietQR trả tên mẫu. Không bao giờ được coi đó là tên thật.
    if answer.get("isSample") or data.get("isSample"):
        raise LookupFailed(200, "sample_data")
    if answer.get("code") == "42":
        return None
    name = data.get("accountName")
    if answer.get("code") != "00" or not isinstance(name, str) or not name.strip():
        raise LookupFailed(200, _short(answer.get("code")))
    return " ".join(name.split())[:140]


def token() -> str:
    """Lấy token, không trừ lượt tra tên."""
    with _lock:
        if time.monotonic() >= _token["until"]:
            answer = _post("/oauth/token", {"app_id": os.environ["CASSO_APP_ID"], "app_secret": os.environ["CASSO_APP_SECRET"]})
            value = answer.get("access_token")
            if not isinstance(value, str) or not value:
                raise LookupFailed(200, "no_token")
            _token.update(value=value, until=time.monotonic() + TOKEN_SECONDS)
        return _token["value"]


def _lookup(bank_bin: str, digits: str) -> dict:
    return _post("/paykit/v1/lookup", {"bin": int(bank_bin), "accountNumber": digits}, {"Authorization": "Bearer " + token()})


def _post(path: str, data: dict, headers: dict | None = None) -> dict:
    request = urllib.request.Request(URL + path, json.dumps(data).encode(), method="POST", headers={
        "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "ShieldPay", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except urllib.error.HTTPError as error:
        raise LookupFailed(error.code, _error_code(error)) from None
    except (OSError, ValueError):
        raise LookupFailed(None) from None
    if not isinstance(answer, dict):
        raise LookupFailed(200, "bad_answer")
    return answer


def _error_code(error: urllib.error.HTTPError) -> str:
    try:
        return _short(json.load(error)["error"])
    except (OSError, ValueError, KeyError, TypeError):
        return ""


def _short(code) -> str:
    """Chỉ giữ mã lỗi, vì lời báo lỗi có thể nhắc lại số tài khoản."""
    return code if isinstance(code, str) and re.fullmatch(r"[a-zA-Z_]{1,40}|[0-9]{1,3}", code) else ""
