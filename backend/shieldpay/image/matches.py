"""Tìm các trang trên mạng đang có đúng ảnh này, bằng Google Cloud Vision (Web Detection).

Khóa chỉ đọc từ biến môi trường GOOGLE_VISION_KEY. Không có khóa thì phần này tự tắt. Ảnh và
kết quả chỉ nằm trong bộ nhớ khi đang xử lý, không ghi ra đĩa hay nhật ký.

Gần một nửa số trang Google trả về không thật sự có ảnh đó, nên máy không kết luận gì ở đây;
người mua mở trang, xem của ai rồi mới tính.
"""

from __future__ import annotations

import base64
import html
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from http.client import HTTPException

URL = "https://vision.googleapis.com/v1/images:annotate"
TIMEOUT_SECONDS = 30
MAX_RESULTS = 20
MAX_PAGES = 5
MAX_PER_SITE = 2


class SearchError(RuntimeError):
    def __init__(self, status: int | None, reason: str = ""):
        super().__init__(f"Google Vision lỗi {status} {reason}".strip())
        self.status, self.reason = status, reason


def used_up(error: SearchError) -> bool:
    return error.status == 429


def bad_key(error: SearchError) -> bool:
    """Khóa sai, chưa bật Vision hoặc chưa mở thanh toán: thử lại cũng không được."""
    return error.status in (401, 403) or error.reason == "API_KEY_INVALID"


def enabled() -> bool:
    return bool(os.environ.get("GOOGLE_VISION_KEY"))


def find_pages(pictures: list) -> list:
    """Với mỗi ảnh JPEG, trả về [{url, title, image, part}], hoặc None khi riêng ảnh đó không tra được.

    image là địa chỉ ảnh trên trang đó, có thể là None. part là True khi trang chỉ có một phần của ảnh.
    """
    answer = _post({"requests": [{
        "image": {"content": base64.b64encode(picture).decode()},
        "features": [{"type": "WEB_DETECTION", "maxResults": MAX_RESULTS}],
    } for picture in pictures]})
    found = answer.get("responses") if isinstance(answer, dict) else None
    if not isinstance(found, list) or len(found) != len(pictures):
        raise SearchError(None, "trả lời sai khuôn")
    return [pick_pages(one) for one in found]


def pick_pages(found) -> list | None:
    if not isinstance(found, dict) or found.get("error"):
        return None
    web = found.get("webDetection")
    web = web if isinstance(web, dict) else {}
    pages, seen, per_site = [], set(), {}
    # Có khi Google chỉ thấy địa chỉ của ảnh mà không biết trang nào chứa nó.
    for page in _dicts(web, "pagesWithMatchingImages") or _dicts(web, "fullMatchingImages"):
        url = str(page.get("url") or "")
        site = _site(url)
        if not site or url in seen or per_site.get(site, 0) >= MAX_PER_SITE:
            continue
        whole, part = _dicts(page, "fullMatchingImages"), _dicts(page, "partialMatchingImages")
        image = next((str(i.get("url")) for i in whole + part if str(i.get("url") or "").startswith("https://")), None)
        seen.add(url)
        per_site[site] = per_site.get(site, 0) + 1
        pages.append({"url": url, "title": _clean(page.get("pageTitle"))[:150] or site, "image": image, "part": not whole and bool(part)})
    pages.sort(key=lambda p: p["part"])
    return pages[:MAX_PAGES]


def _dicts(part: dict, name: str) -> list:
    items = part.get(name)
    return [i for i in items if isinstance(i, dict)] if isinstance(items, list) else []


def _site(url: str) -> str | None:
    try:
        parts = urllib.parse.urlsplit(url)
        return parts.hostname if parts.scheme in ("http", "https") else None
    except ValueError:
        return None


def _clean(text) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]*>", "", str(text or ""))).split())


def _post(body: dict) -> dict:
    request = urllib.request.Request(URL, json.dumps(body).encode(), {
        "Content-Type": "application/json", "X-Goog-Api-Key": os.environ["GOOGLE_VISION_KEY"]})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise SearchError(error.code, _reason(error)) from None
    except (OSError, HTTPException, ValueError):
        raise SearchError(None) from None


def _reason(error: urllib.error.HTTPError) -> str:
    """Chỉ lấy mã lỗi ngắn như BILLING_DISABLED, vì lời báo lỗi có thể nhắc lại khóa."""
    try:
        details = json.load(error)["error"]
        reasons = [d.get("reason") for d in details.get("details", []) if isinstance(d, dict) and d.get("reason")]
        return str((reasons or [details.get("status", "")])[0])[:60]
    except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
        return ""
