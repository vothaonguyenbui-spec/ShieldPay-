"""Tìm bài tố một số điện thoại hoặc số tài khoản trên web bằng Brave Search.

Khóa chỉ đọc từ biến môi trường BRAVE_API_KEY. Không có khóa thì phần này tự tắt. Số được tra
và kết quả tìm chỉ nằm trong bộ nhớ khi đang xử lý, không ghi ra đĩa hay nhật ký.

Máy chỉ giữ kết quả ghi đúng số đó, và đánh dấu bài nào có lời tố. Đoạn trích ngắn nên vẫn có thể nhầm, vì vậy
tiện ích để người mua xem từng bài rồi chọn Đúng hoặc Sai.
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

URL = "https://api.search.brave.com/res/v1/web/search"
# Cùng khóa và cùng giá một lượt với lệnh trên, nhưng trả về cả đoạn dài trong từng trang thay vì hai dòng mô tả.
PAGES_URL = "https://api.search.brave.com/res/v1/llm/context"
MAX_TOKENS = 16384
TIMEOUT_SECONDS = 15
MAX_POSTS = 8

# Dòng cuối là cách hội mua bán merch hay viết: cbgd (cảnh báo giao dịch), phốt, ôm cọc, bùng kèo, né shop này.
ACCUSES = re.compile(
    r"\blừa\b(?! dối)|scam|qu[ỵị]t|chiếm đoạt|tố cáo|mạo danh|giả mạo"
    r"|\bcbgd\b|cảnh báo giao dịch|phốt\b|\blùa gà|\bné (?:bạn|shop|người|acc|nick|gom)"
    r"|\bbùng (?:hàng|tiền|slot|kèo|cọc|đơn)|\bôm (?:hàng|tiền|slot|cọc)|\bchiếm (?:tiền|cọc)")
# "Số này có lừa đảo không?" có ở mọi trang tra cứu số, kể cả khi chưa ai tố.
ASKS = re.compile(r"(?:có |phải |là |số )*(?:lừa đảo|scam)(?: hay| hoặc)? (?:không|ko|chưa)\b|(?:lừa đảo|scam)\s*\?")
CLEARS = re.compile(r"chưa (?:ghi nhận|có|bị)[^.]{0,20}(?:cảnh báo|báo cáo|tố cáo|lừa đảo)|không (?:có cảnh báo|lừa đảo|phải lừa đảo)")
# Trang kết quả tra cứu tự tạo cho mọi số được gõ vào, không phải bài tố.
LOOKUP_PAGE = re.compile(r"/(?:thongtin|search|tim-kiem|tra-cuu)(?:/|$)")


class SearchError(RuntimeError):
    def __init__(self, status: int | None, code: str = ""):
        super().__init__(f"Brave Search lỗi {status} {code}".strip())
        self.status, self.code = status, code


def used_up(error: SearchError) -> bool:
    return error.status == 402 or error.code == "QUOTA_LIMITED"


def enabled() -> bool:
    return bool(os.environ.get("BRAVE_API_KEY"))


def find_reports(digits: str, foreign: bool) -> list:
    """Trả về [{url, title, text, date, accuses}]. date là YYYY-MM-DD, hoặc None khi Brave không biết ngày.
    accuses là False khi trang có nhắc số nhưng máy không nhận ra lời tố."""
    shown = "+" + digits if foreign else digits
    return pick_reports(search(f'"{shown}" lừa đảo'), digits, foreign)


def find_account_reports(digits: str) -> list:
    """Như find_reports, cho số tài khoản: chỉ khớp đúng dãy số đó, không thử đầu +84."""
    return pick_reports(search(f'"{digits}" lừa đảo'), digits, True)


def search(query: str) -> list:
    web = _ask(URL, {"q": query, "count": 20, "spellcheck": "false", "text_decorations": "false"}).get("web")
    results = web.get("results") if isinstance(web, dict) else None
    return [r for r in results or [] if isinstance(r, dict)]


def read_pages(query: str) -> list:
    """Tìm và lấy luôn các đoạn liên quan trong từng trang: [{url, title, snippets, page_age}]."""
    answer = _ask(PAGES_URL, {"q": query, "count": 20, "spellcheck": "false", "maximum_number_of_tokens": MAX_TOKENS})
    found, sources = answer.get("grounding"), answer.get("sources")
    pages = found.get("generic") if isinstance(found, dict) else None
    return [{**page, "page_age": _page_day(sources, page.get("url"))} for page in pages or [] if isinstance(page, dict)]


def _page_day(sources, url) -> str | None:
    """Ngày của trang nằm lẫn trong vài cách viết, chỉ lấy cách viết YYYY-MM-DD."""
    source = sources.get(url) if isinstance(sources, dict) and isinstance(url, str) else None
    ages = source.get("age") if isinstance(source, dict) else None
    return next((a for a in ages if isinstance(a, str) and re.fullmatch(r"\d{4}-\d\d-\d\d", a)), None) if isinstance(ages, list) else None


def _ask(url: str, params: dict) -> dict:
    try:
        return _get(url, {**params, "search_lang": "vi", "country": "ALL"})
    except SearchError as error:
        if error.status != 422 or error.code == "SUBSCRIPTION_TOKEN_INVALID":
            raise
        # Tài liệu của Brave không liệt kê đủ mã nước và ngôn ngữ. Bị từ chối thì tìm không lọc.
        return _get(url, params)


def _get(url: str, params: dict) -> dict:
    request = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={
        "Accept": "application/json", "X-Subscription-Token": os.environ["BRAVE_API_KEY"]})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except urllib.error.HTTPError as error:
        raise SearchError(error.code, _error_code(error)) from None
    except (OSError, ValueError):
        raise SearchError(None) from None
    return answer if isinstance(answer, dict) else {}


def _error_code(error: urllib.error.HTTPError) -> str:
    try:
        return str(json.load(error)["error"]["code"])
    except (OSError, ValueError, KeyError, TypeError):
        return ""


def number_pattern(digits: str, foreign: bool) -> re.Pattern:
    """Khớp đúng số đó dù viết liền, viết cách, có dấu chấm hay đầu +84. Không khớp khi nằm trong một số dài hơn."""
    gap = r"[\s.()-]{0,2}"
    if digits.startswith("0") and not foreign:
        start, rest = rf"(?:0|\+?84{gap}0?)", digits[1:]
    else:
        start, rest = "", digits
    body = gap.join(rest)
    edge = "0-9a-z" if re.search("[A-Z]", digits) else "0-9"   # số ví có chữ, ví dụ 99ZP24M00012345678
    return re.compile(rf"(?<![{edge}]){start}{gap if start else ''}{body}(?![{edge}])", re.I)


def pick_reports(results: list, digits: str, foreign: bool) -> list:
    pattern, posts, seen = number_pattern(digits, foreign), [], set()
    for result in results:
        url, title = str(result.get("url") or ""), _clean(result.get("title"))
        text = _clean(result.get("description"))
        extra = result.get("extra_snippets")
        whole = " . ".join([title, text, *map(_clean, extra if isinstance(extra, list) else [])])
        said = whole.lower()
        if not url.startswith("https://") or LOOKUP_PAGE.search(urllib.parse.urlsplit(url).path):
            continue
        accuses = bool(ACCUSES.search(ASKS.sub(" ", said)))
        if not pattern.search(whole) or CLEARS.search(said) or ASKS.search(said) and not accuses:
            continue
        # Nhiều trang đăng lại cùng một bài thì chỉ tính một.
        if url in seen or title.lower() in seen:
            continue
        seen |= {url, title.lower()}
        date = str(result.get("page_age") or "")[:10]
        posts.append({"url": url, "title": title[:150], "text": text[:220],
                      "date": date if re.fullmatch(r"\d{4}-\d\d-\d\d", date) else None,
                      "accuses": accuses})
    return sorted(posts, key=lambda p: not p["accuses"])[:MAX_POSTS]


def _clean(text) -> str:
    return " ".join(unicodedata.normalize("NFC", re.sub(r"<[^>]*>", "", str(text or ""))).split())
