"""Tìm giá tham khảo của một món hàng trong kết quả Brave Search.

Không có AI. Máy đọc giá ghi trong từng kết quả, bỏ trang bán món khác, rồi trả về từng giá kèm link để
người mua mở xem. Tên món và giá tìm được chỉ nằm trong bộ nhớ khi đang xử lý, không ghi ra đĩa hay nhật ký.
"""

from __future__ import annotations

import re
import unicodedata
import urllib.parse
from datetime import date, timedelta

from shieldpay.phone import websearch

KINDS = ("new", "used")
MAX_NAME = 120
MAX_PRICES = 8
OLD_AFTER = timedelta(days=365)
LOWEST, HIGHEST = 1_000, 1_000_000_000

# Đồng đổi ra tiền Việt, làm tròn theo giá bán của Vietcombank tháng 12/2026. Lệch vài phần trăm không đổi kết quả,
# vì mốc thấp nhất cũng là 30%.
RATES = {"VND": 1, "USD": 26_100, "EUR": 28_400, "JPY": 165, "KRW": 20, "CNY": 3_900, "THB": 780, "SGD": 20_300}

# Giá trên mạng xã hội có thể do chính kẻ gian đăng, nên không dùng làm giá tham khảo.
SOCIAL_SITES = ("facebook.com", "instagram.com", "tiktok.com", "threads.com", "threads.net", "x.com", "twitter.com",
                "zalo.me", "youtube.com", "pinterest.com", "reddit.com")
USED_SITES = ("chotot.com", "muaban.net")

# ---------- Đọc giá trong một đoạn chữ ----------

GROUPED = r"\d{1,3}(?:[.,]\d{3})+"
DECIMAL = r"\d+(?:[.,]\d{1,2})?"
DONG = r"(?:đồng|vnđ|vnd|đ)(?![^\W\d_])"
MILLION = r"(?:triệu|tr|củ)(?![^\W\d_])"
THOUSAND = r"(?:nghìn|ngàn|k)(?![^\W\d_])"
START, DASH = r"(?<![\d.,])", r"\s*(?:-|đến|tới)\s*"
MONEY = re.compile("|".join((
    rf"{START}(?P<low>{DECIMAL}){DASH}(?P<high>{DECIMAL})\s*(?P<unit>{MILLION}|{THOUSAND})(?:\s*{DONG})?",
    rf"{START}(?P<from>{GROUPED}){DASH}(?P<to>{GROUPED})\s*{DONG}",
    rf"{START}(?P<million>{DECIMAL})\s*(?:triệu|tr|củ)(?:\s?(?P<rest>\d{{1,3}})(?P<small>\s?(?:k|nghìn|ngàn))?(?![\w%]|[.,]\d))?(?![^\W\d_])(?:\s*{DONG})?",
    rf"{START}(?P<thousand>{GROUPED}|\d{{1,6}})\s*{THOUSAND}(?:\s*{DONG})?",
    rf"{START}(?P<dong>{GROUPED}|\d{{4,10}})\s*{DONG}",
    rf"(?<![^\W\d_])(?:vnđ|vnd|đ)\s?(?P<after>{GROUPED})(?!\d)",
)))

# Số tiền đứng sau những chữ này không phải giá bán, trừ khi giữa chúng còn có chữ "giá" hay "còn".
NOT_PRICE = re.compile(r"\b(?:(?<!sau )(?<!sau khi )giảm(?: giá)?|tiết kiệm|voucher|coupon|mã|hoàn|tặng|quà|trị giá"
                       r"|đơn(?: hàng)? (?:từ|trên|tối thiểu)|hóa đơn từ|giá (?:gốc|cũ|niêm yết|ra mắt|hãng|thu|thị trường)|ra mắt|niêm yết|thu (?:cũ|mua|lại|vào)|trợ giá|lên đời"
                       r"|(?:rẻ|thấp|cao) hơn|chênh|tối đa|bảo hành|triệu (?:sản phẩm|bản))\b")
GIA = r"\b(?<!giảm )(?<!trợ )(?<!trị )(?<!đánh )(?<!đấu )giá\b(?! (?:gốc|cũ|niêm yết|ra mắt|hãng|thu|thị trường|đỡ))"
IS_PRICE = re.compile(GIA + r"|\bcòn\b|\bchỉ\b|\bbán\b")
# "trả trước chỉ 4 triệu" vẫn không phải giá bán, nên với các chữ này chỉ chữ "giá" đứng sau mới tính.
ONLY_PART = re.compile(r"\b(?:trả góp|góp|trả trước|đặt trước|cọc|ship|vận chuyển|phí|thuê)\b")
PRICE_WORD = re.compile(GIA)
# Lời mời đứng ngay trước giá bán, như "Trả góp 0% chỉ 11.990.000đ" hay "Miễn phí ship còn 350k".
OFFER = re.compile(r"(?:(?:trả )?góp 0 ?%|miễn phí (?:vận chuyển|giao hàng|ship)|free ?ship|gồm (?:phí )?ship)(?=\W*(?:chỉ|còn|bán)\b)")
NOT_PRICE_AFTER = re.compile(r"\s*(?:/|mỗi|một|x|×)\s*\d*\s*tháng|\s*(?:%|lượt|đã bán|sold|follow|like|view|người|đánh giá|sản phẩm|bản\b|km\b)")
CLAUSE = re.compile(r"[;|•!?()\n]|[.,](?=\s)")


def read_prices(text: str) -> list:
    """Mọi giá bán bằng tiền Việt ghi trong đoạn chữ, theo thứ tự xuất hiện."""
    text = _plain(text)
    prices = []
    for found in MONEY.finditer(text):
        clause = OFFER.sub("", CLAUSE.split(text[max(0, found.start() - 45):found.start()])[-1])
        if _last(NOT_PRICE, clause) > _last(IS_PRICE, clause) or _last(ONLY_PART, clause) > _last(PRICE_WORD, clause) \
                or NOT_PRICE_AFTER.match(text, found.end()):
            continue
        prices += [amount for amount in _amounts(found) if LOWEST <= amount <= HIGHEST]
    return prices


def _amounts(found: re.Match) -> list:
    part = found.groupdict()
    if part["unit"]:
        unit = 1_000_000 if re.match(MILLION, part["unit"]) else 1_000
        return [round(_decimal(part[side]) * unit) for side in ("low", "high")]
    if part["from"]:
        return [_whole(part["from"]), _whole(part["to"])]
    if part["million"]:
        rest = part["rest"] or ""
        # "1tr50k" là thêm 50 nghìn, còn "1tr5" là thêm 500 nghìn.
        return [round(_decimal(part["million"]) * 1_000_000) + int(rest if part["small"] else rest.ljust(3, "0")) * 1_000]
    if part["thousand"]:
        amount = _whole(part["thousand"])
        # "4k" thường là độ nét màn hình, không phải bốn nghìn đồng.
        return [amount * 1_000] if amount >= 10 else []
    return [_whole(part["dong"] or part["after"])]


def _decimal(text: str) -> float:
    return float(text.replace(",", "."))


def _whole(text: str) -> int:
    return int(re.sub(r"[.,]", "", text))


def _last(pattern: re.Pattern, text: str) -> int:
    return max((m.end() for m in pattern.finditer(text)), default=-1)


# ---------- Có đúng món không ----------

# Chữ thường gặp trong bài bán, không giúp phân biệt món này với món khác.
COMMON = set("ban can pass gia re moi cu chinh hang nguyen seal full box fullbox size mau cai chiec con the va cho cua official new used"
             " like hand secondhand second order san co loai tu voi va day du con hop ve ticket sell sale".split())
# Có trong tên trang mà không có trong tên món thì là một đời máy khác.
MODELS = set("pro max plus mini ultra lite fe se air".split())
OTHER_ITEM = re.compile(r"ốp|bao da|cường lực|miếng dán|dán màn|dây đeo|dây sạc|cáp sạc|củ sạc|bộ sạc|sạc dự phòng|thay (?:pin|màn)|ép kính|sửa chữa|linh kiện"
                        r"|vỏ (?:máy|hộp|bọc)|túi đựng|hộp đựng|bọc card|sleeve|binder|toploader|sticker|poster|banner|decal|móc khóa|keychain|dây giày|kính lưng|giá đỡ"
                        r"|\bchiết\b(?! khấu)|\bmẫu thử\b|kiểu dáng|\b(?:1|một) bên\b|\btai (?:trái|phải)\b"
                        r"|fan ?made|unofficial|không chính hãng|lomo|replica|rep 1:1|super fake|hàng nhái|cho thuê|thu mua|tuyển")
# Món đi kèm, như "Album A kèm poster", thì vẫn là món chính.
COMES_WITH = re.compile(r"\b(?:kèm|tặng|full|đủ|gồm)\b[^,|]{0,12}$")
# Đứng đầu tên trang thì là món phụ của máy, còn ở giữa thì có thể chỉ là mô tả, như "iPhone 13 pin 100%".
OTHER_FIRST = re.compile(r"^\W*(?:(?:bán|combo|set|bộ|cần bán|thanh lý)\s+)?(vỏ|case|pin|màn hình|xác|mô hình|hộp sạc|tay cầm|đĩa|bàn phím|bút|dây|cáp|sạc|túi|bao|khung|main|loa"
                         r"|camera|kính|đế|nắp|dock|game|card|tai nghe)\b")
HAS_PARTS = re.compile(r"iphone|ipad|macbook|airpod|galaxy|\bs2\d\b|xiaomi|redmi|oppo|\bps ?[45]\b|playstation|nintendo|kindle|lightstick|album|điện thoại|laptop|apple watch")
EARPHONES = re.compile(r"airpod|buds")
SIZE = re.compile(r"(?<!\d)(\d{1,4}) ?(gb|tb|ml)\b")
BARE_SIZE = re.compile(r"(?<!\d)(64|128|256|512)\b(?! ?(?:gb|tb|ml))")


def same_item(product: str, title: str, text: str) -> bool:
    """Tên trang có vẻ là đúng món. Đoạn trích ngắn nên vẫn có thể nhầm, vì vậy người mua xem lại từng giá."""
    name, heading = _model_text(product), _model_text(title[:300])
    wanted = [w for w in _words(re.sub(r"\bsize\s*\S+", " ", name)) if w not in COMMON]
    if not wanted or _is_part(name, heading) or MODELS & set(_words(heading)) != MODELS & set(_words(name)) or not _same_size(name, heading):
        return False
    everything = heading + " " + _model_text(text)
    words, joined = set(_words(everything)), "".join(_words(everything))
    numbers, letters = [w for w in wanted if w.isdigit()], [w for w in wanted if not w.isdigit()]
    # Dung lượng đã so ở trên, vì "1TB" và "1024GB" là một.
    numbers = [n for n in numbers if n in words or not SIZE.search(heading) or not re.search(rf"(?<!\d){n} ?(?:gb|tb|ml)\b", name)]
    if any(n not in words for n in numbers):
        return False
    return sum(w in words or (len(w) >= 3 and w in joined) for w in letters if w not in ("gb", "tb")) >= 0.7 * sum(w not in ("gb", "tb") for w in letters)


def _is_part(name: str, heading: str) -> bool:
    """Trang bán phụ kiện, hàng giả hay một phần của món, trong khi người mua hỏi cả món."""
    if any(m.group() not in name and not COMES_WITH.search(heading[:m.start()]) for m in OTHER_ITEM.finditer(heading)):
        return True
    first = OTHER_FIRST.match(heading)
    if not first or first[1] in name or not HAS_PARTS.search(name):
        return False
    return not (first[1] == "tai nghe" and EARPHONES.search(name))


def _model_text(text: str) -> str:
    """Viết các đời máy về một kiểu. Trong "mini album" và "Air Jordan" thì mini, air không phải đời máy."""
    text = _plain(text).replace("promax", "pro max")
    text = re.sub(r"(?<=\d)\+", " plus", text)
    text = re.sub(r"\bair (?=jordan|force|max)", "", text)
    return re.sub(r"\bmini[- ]album", "album", re.sub(r"(\d(?:st|nd|rd|th)) mini\b", r"\1", text))


def _same_size(name: str, heading: str) -> bool:
    """So dung lượng hay dung tích lớn nhất. Trang không ghi trong tên thì chưa thể nói là khác."""
    wanted = _sizes(name) + [(int(n), "gb") for n in BARE_SIZE.findall(name)]
    if not wanted:
        return True
    size, unit = max(wanted)
    # "12GB" cạnh máy 256GB là RAM.
    others = [s for s in _sizes(heading) if s[1] == unit and not (unit == "gb" and size >= 64 > 32 > s[0])]
    return not others or (size, unit) in others


def _sizes(text: str) -> list:
    return [(int(n) * 1024, "gb") if unit == "tb" else (int(n), unit) for n, unit in SIZE.findall(text)]


def _words(text: str) -> list:
    """Chữ thường, bỏ dấu, tách số khỏi chữ: "iPhone13 128GB" thành iphone, 13, 128, gb."""
    bare = "".join(c for c in unicodedata.normalize("NFD", text.lower().replace("đ", "d")) if unicodedata.category(c) != "Mn")
    return re.findall(r"\d+|[^\W\d_]+", unicodedata.normalize("NFC", bare))


# ---------- Mới hay đã dùng ----------

USED = re.compile(r"(?<!thu )(?<!giá )\bcũ\b|đã (?:qua )?sử dụng|(?<!chưa )qua sử dụng|second ?hand|\b2 ?hand\b"
                  r"|\b2 ?nd\b(?! (?:mini|full|album|single|ep|studio|regular|repackage|anniversary))"
                  r"|\blike ?new\b|\b(?:mới|new|máy|pin|đẹp|còn|tình trạng|ngoại hình) (?:\w+ )?9\d ?%|thanh lý|\bpass\b|pre-?owned|\bused\b|trôi bảo hành|hàng trưng bày")
# Ở đoạn trích, "99%" có thể là "diệt 99% vi khuẩn".
USED_TITLE = re.compile(r"(?<!cotton )(?<!cừu )\b9[89] ?%(?! ?(?:vi |cotton|wool|poly|len|viscose|cacao|nguyên chất))")
USED_SURE = re.compile(r"\b(?:máy|hàng|đồ) cũ\b|(?<!chưa )đã (?:qua )?sử dụng|(?<!chưa )qua sử dụng|\blike ?new\b")
NEW = re.compile(r"mới 100 ?%|nguyên seal|new ?seal|chưa (?:bóc|khui|active|kích hoạt|qua sử dụng|sử dụng)|brand ?new|\bsealed\b|hàng mới|\bnew\b")
# Lời mời thu máy cũ hay xem món khác, không nói về món đang bán.
OTHER_OFFER = re.compile(r"\b(?:thu|đổi|lên đời|xem)\b[^.|,;]{0,25}?\bcũ\b")


def condition_of(product: str, title: str, text: str, site: str) -> str | None:
    """Tên trang nói rõ hơn đoạn trích, vì đoạn trích hay lẫn lời mời xem món khác."""
    if any(_is_site(site, known) for known in USED_SITES):
        return "used"
    # "New Balance", "NewJeans" là tên hãng, tên nhóm, không phải hàng mới.
    named = [r"new\s?" + re.escape(m[1]) for m in re.finditer(r"\bnew\s?([^\W\d_]{4,})", _plain(product))]
    heading, body = (OTHER_OFFER.sub(" ", re.sub("|".join(named), " ", _plain(said)) if named else _plain(said)) for said in (title, text))
    if USED_TITLE.search(heading) or USED.search(heading):
        return "used"
    if NEW.search(heading):
        return "new"
    # Máy cũ cũng hay ghi "chính hãng" ở tên trang.
    if USED_SURE.search(body) or "chính hãng" not in heading and USED.search(body):
        return "used"
    return "new" if NEW.search(body) or "chính hãng" in heading + body else None


# ---------- Từ kết quả tìm kiếm ra danh sách giá ----------

GAP = r"[\s._/(),:|+*-]{0,4}"
# Số di động, số bàn viết kiểu nào cũng vậy, dãy từ 8 chữ số, số tài khoản viết thành nhóm, và số đứng sau chữ STK, SĐT.
PRIVATE_NUMBER = re.compile(rf"(?<!\d)\(?(?:02(?:{GAP}\d){{9}}|(?:\+?84{GAP}0?{GAP}|0(?=[35789]))\d(?:{GAP}\d){{8}}|\d{{8,}}|\d{{4}}(?:[ ._/-]\d{{4}}){{2,}}[ ._/-]?\d*"
                            r"|0\d\d(?:[ ._/-]\d{3}){2,}\d*|\d{3}(?:[ ._/-]\d{3}){3,}\d*)(?!\d)"
                            r"|\b(?:stk|tk|số tài khoản|sđt|sdt|zalo|hotline)\b\W{0,3}(?:[^\W\d]+\W{1,3}){0,2}\d(?:[ ._/-]?\d){4,}", re.IGNORECASE)


def clean_name(product: str) -> str:
    """Bỏ link, email và dãy số dài lỡ dán kèm, để số điện thoại hay số tài khoản không bị gửi đi tìm."""
    text = unicodedata.normalize("NFKC", product[:500])
    text = "".join(c for c in text if unicodedata.category(c) != "Cf")
    text = " ".join(re.sub(r"[‐‑‒–—−]", "-", text).split())
    text = re.sub(r"https?://\S+|www\.\S+|\S+@\S+", " ", text)
    text = PRIVATE_NUMBER.sub(" ", text)
    return " ".join(text.replace('"', " ").split())[:MAX_NAME].strip()


def find_prices(product: str, kind: str) -> list:
    """[{url, site, title, price, date, note}]. note là lý do máy không tự tính giá này: "used", "new", "old" hoặc None."""
    query = {"new": f"{product} giá", "used": f"{product} cũ giá"}[kind]
    return pick_prices(websearch.search(query), product, kind, date.today())


def pick_prices(results: list, product: str, kind: str, today: date) -> list:
    pages = {}
    for result in results:
        try:
            page = _read_page(result, product, kind, today)
        except (ValueError, OverflowError):
            continue  # một kết quả hỏng không làm mất cả lượt tìm
        if not page:
            continue
        # Mỗi nơi lấy một trang, ưu tiên trang so được.
        kept = pages.get(_owner(page["site"]))
        if not kept or kept["note"] and not page["note"]:
            pages[_owner(page["site"])] = page
    # Trang so được đứng trước, để trang bị loại không chiếm hết chỗ.
    return sorted(pages.values(), key=lambda page: page["note"] is not None)[:MAX_PRICES]


def _read_page(result: dict, product: str, kind: str, today: date) -> dict | None:
    url, title = str(result.get("url") or ""), websearch._clean(result.get("title"))
    site = (urllib.parse.urlsplit(url).hostname or "").removeprefix("www.")
    if not url.startswith("https://") or any(_is_site(site, known) for known in SOCIAL_SITES):
        return None
    extra = result.get("extra_snippets")
    text = " . ".join([websearch._clean(result.get("description")), *map(websearch._clean, extra if isinstance(extra, list) else [])])
    price = _offered(result) or _lowest(read_prices(f"{title} . {text}"))
    if not price or not same_item(product, title, text):
        return None
    day = str(result.get("page_age") or "")[:10]
    day = day if re.fullmatch(r"\d{4}-\d\d-\d\d", day) else None
    return {"url": url, "site": site, "title": title[:150], "price": price, "date": day,
            "note": _note(kind, condition_of(product, title, text, site), day, today)}


def _owner(site: str) -> str:
    """m.shopee.vn và mall.shopee.vn là cùng một nơi."""
    parts = site.split(".")
    return ".".join(parts[-3 if len(parts) > 2 and parts[-2] in ("com", "net", "org", "edu", "gov", "co") else -2:])


def _note(kind: str, condition: str | None, day: str | None, today: date) -> str | None:
    """Chỉ so mới với mới, cũ với cũ. Trang không ghi rõ thì coi là hàng mới, vì phần lớn là trang của cửa hàng."""
    if kind == "used" and condition != "used":
        return "new"
    if kind == "new" and condition == "used":
        return "used"
    if day and day < (today - OLD_AFTER).isoformat():
        return "old"
    return None


def _offered(result: dict) -> int | None:
    """Giá trong phần dữ liệu sản phẩm của trang, chắc hơn giá đọc từ đoạn chữ."""
    amounts = []
    cluster = result.get("product_cluster")
    for product in [result.get("product"), *(cluster if isinstance(cluster, list) else [])]:
        if not isinstance(product, dict):
            continue
        offers = product.get("offers")
        for offer in offers if isinstance(offers, list) else []:
            if isinstance(offer, dict):
                amounts.append(_in_dong(offer.get("price"), offer.get("priceCurrency")))
        amounts += read_prices("giá " + str(product.get("price") or ""))
    amounts = [a for a in amounts if a and LOWEST <= a <= HIGHEST]
    return _lowest(amounts)


def _in_dong(price, currency) -> int | None:
    rate = RATES.get(str(currency or "").upper())
    text = str(price if price is not None else "").strip()
    if not rate:
        return None
    if re.fullmatch(GROUPED, text):
        return _whole(text) * rate
    return round(float(text) * rate) if re.fullmatch(r"\d+(?:\.\d+)?", text) else None


def _lowest(amounts: list) -> int | None:
    """Giá bán thấp nhất trên trang, bỏ các số quá nhỏ so với giá cao nhất, vì đó thường là phí hoặc phụ kiện."""
    return min((a for a in amounts if a >= max(amounts) / 4), default=None)


def _is_site(site: str, known: str) -> bool:
    return site == known or site.endswith("." + known)


def _plain(text) -> str:
    text = unicodedata.normalize("NFC", str(text or "")).lower().replace("₫", "đ")
    return re.sub(r"[ \t\u00a0\u202f]+", " ", re.sub(r"[‐‑‒–—−~]", "-", text))
