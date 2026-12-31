"""Tìm giá tham khảo của một món hàng trong kết quả Brave Search.

Không có AI. Máy đọc mọi giá ghi trong từng trang, chỉ giữ giá đứng cạnh đúng món, rồi trả về giá thường gặp của
từng nơi kèm link để người mua mở xem. Tên món và giá tìm được chỉ nằm trong bộ nhớ khi đang xử lý, không ghi ra đĩa hay nhật ký.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
import urllib.parse
from datetime import date, timedelta
from typing import Callable, Iterator

from shieldpay.phone import websearch

KINDS = ("new", "used")
MAX_NAME = 120
MAX_PRICES = 10
ENOUGH = 3              # ít nơi so được hơn số này thì tìm thêm một lượt
MAX_PER_PAGE = 80
OLD_AFTER = timedelta(days=365)
LOWEST, HIGHEST = 1_000, 1_000_000_000

log = logging.getLogger("uvicorn.error")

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
OFFER = re.compile(r"(?:(?:trả )?góp 0 ?%|miễn phí (?:vận chuyển|giao hàng|ship)|free ?ship|gồm (?:phí )?ship)(?=\W*(?:chỉ|còn|bán)\b)"
                   r"|(?:trả )?góp 0 ?% ?-[\d.,]+ ?đ")
NOT_PRICE_AFTER = re.compile(r"\s*(?:/|mỗi|một|x|×)\s*\d*\s*tháng|\s*(?:%|lượt|đã bán|sold|follow|like|view|người|đánh giá|sản phẩm|bản\b|km\b)")
MINUS = re.compile(r"(?:^|[^\W\d]|[%,|]) ?-$")     # "Trả góp 0% -2.400.000đ" là số tiền được giảm
CLAUSE = re.compile(r"[;|•!?()\n]|[.,](?=\s)")


def read_prices(text: str) -> list:
    """Mọi giá bán bằng tiền Việt ghi trong đoạn chữ, theo thứ tự xuất hiện."""
    return [amount for _, _, amounts in _money(_plain(text)) for amount in amounts]


def _money(text: str) -> Iterator[tuple]:
    """Từng số tiền trong đoạn chữ: (đầu, cuối, [giá bán]). Số tiền không phải giá bán thì danh sách trống."""
    for found in MONEY.finditer(text):
        clause = OFFER.sub("", CLAUSE.split(text[max(0, found.start() - 45):found.start()])[-1])
        if _last(NOT_PRICE, clause) > _last(IS_PRICE, clause) or _last(ONLY_PART, clause) > _last(PRICE_WORD, clause) \
                or NOT_PRICE_AFTER.match(text, found.end()) or MINUS.search(clause):
            yield found.start(), found.end(), []
        else:
            yield found.start(), found.end(), [amount for amount in _amounts(found) if LOWEST <= amount <= HIGHEST]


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


def _names_size(product: str, said: str) -> bool:
    return bool(set(_sizes(_model_text(product))) & set(_sizes(_model_text(said))))


def _sizes(text: str) -> list:
    return [(int(n) * 1024, "gb") if unit == "tb" else (int(n), unit) for n, unit in SIZE.findall(text)]


def _words(text: str) -> list:
    """Chữ thường, bỏ dấu, tách số khỏi chữ: "iPhone13 128GB" thành iphone, 13, 128, gb."""
    bare = "".join(c for c in unicodedata.normalize("NFD", text.lower().replace("đ", "d")) if unicodedata.category(c) != "Mn")
    return re.findall(r"\d+|[^\W\d_]+", unicodedata.normalize("NFC", bare))


# ---------- Giá nào là của món này ----------

# Trang bán hàng hay liệt kê nhiều món cạnh nhau, nên mỗi giá thuộc về tên món đứng ngay trước nó.
BEFORE, SAME_LINE = 120, 60
FAMILIES = set("iphone ipad macbook airpod airpods galaxy samsung xiaomi redmi poco oppo vivo realme huawei honor nokia pixel ps playstation"
               " xbox nintendo kindle".split())
LETTER_MODELS = {"x", "xr", "xs"}     # iPhone XR, đứng ngay sau tên hãng
CAPACITIES = {"16", "32", "64", "128", "256", "512", "1024"}
# "3.990.000đ 5.990.000đ", "3.990.000đ -33% 5.990.000đ", "3.990.000đ (5.990.000đ)": số lớn hơn là giá gốc bị gạch.
STRUCK = re.compile(r"\s*(?:\(?-? ?\d{1,2} ?%\)?\s*)?\(?")


def item_prices(product: str, text: str, whole: bool) -> list:
    """[(giá, đoạn chữ đứng trước)] của đúng món trong một đoạn. whole là cả trang nói về món này; nếu không,
    chỉ nhận giá có ghi rõ tên món ngay trước."""
    text, prices, end, mine, right_size, kept = _plain(text), [], 0, whole, True, False
    for start, stop, amounts in _money(text):
        if not amounts:
            continue  # tiền giảm hay trả góp đứng giữa tên món và giá
        gap = text[end:start]
        if end and STRUCK.fullmatch(gap):
            if kept:
                prices[-1] = (min(prices[-1][0], amounts[0]), prices[-1][1])
        else:
            said = gap[-BEFORE:]
            near = end and len(gap) <= SAME_LINE
            mine = _is_about(product, said, whole, mine if near else whole)
            if SIZE.search(said) or not near:
                right_size = _same_size(_model_text(product), _model_text(said))
            kept = mine and right_size
            if kept:
                prices += [(amount, said) for amount in amounts]
        end = stop
        if len(prices) >= MAX_PER_PAGE:
            break
    return prices


def _is_about(product: str, said: str, whole: bool, before: bool) -> bool:
    """Đoạn chữ ngay trước một giá có nói về đúng món không. Không nhắc tên món nào thì theo giá đứng trước (before)."""
    name, said = _model_text(product), _model_text(said)
    if any(m.group() not in name and not COMES_WITH.search(said[:m.start()]) for m in OTHER_ITEM.finditer(said)):
        return False
    wanted, words = _words(name), _words(said)
    numbers = {w for w in wanted if w.isdigit() and w not in CAPACITIES}
    names = {w for w in wanted if not w.isdigit() and w not in COMMON and w not in MODELS and w not in ("gb", "tb", "ml")}
    named = max((i for i, w in enumerate(words) if w in names), default=-1)
    if any(w in FAMILIES and w not in wanted for w in words[named + 1:]):
        return False
    if named < 0:
        return before
    after = words[named + 1:named + 5]
    number = next((w for w in after[:2] if w.isdigit() and w not in CAPACITIES), None)
    if numbers and number and number not in numbers or (MODELS | LETTER_MODELS & set(after[:1])) & set(after) - set(wanted):
        return False
    if numbers and not number:
        return before
    if number and MODELS & set(wanted) - set(words):
        return False
    return whole or same_item(product, said, "")


def _usual(amounts: list) -> tuple:
    """(giá thường gặp, thấp nhất, cao nhất) của một trang, sau khi bỏ số quá xa các số còn lại như phí hay phụ kiện."""
    amounts = sorted(a for a in amounts if a >= max(amounts) / 4)
    group = max((amounts[i:_until(amounts, 2 * low)] for i, low in enumerate(amounts)), key=len)
    return group[(len(group) - 1) // 2], group[0], group[-1]


def _until(amounts: list, top: int) -> int:
    return sum(a <= top for a in amounts)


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


def find_prices(product: str, kind: str, again: Callable[[], bool] = lambda: False) -> list:
    """[{url, site, title, price, low, high, date, note}]. price là giá thường gặp ở nơi đó. note là lý do máy không tự tính
    giá này: "used", "new", "old" hoặc None. again() xin thêm một lượt tìm, trả về False khi đã hết lượt."""
    query = {"new": f"{product} giá", "used": f"{product} cũ giá"}[kind]
    results, problem = [], None
    try:
        results = websearch.read_pages(query)
    except websearch.SearchError as error:
        if websearch.used_up(error):
            raise
        problem = error
        log.warning("Không đọc được đoạn dài trong trang, chuyển sang tìm thường: %s", error)
    posts = pick_prices(results, product, kind, date.today())
    if sum(post["note"] is None for post in posts) >= ENOUGH:
        return posts
    if again():
        try:
            return pick_prices(results + websearch.search(query), product, kind, date.today())
        except websearch.SearchError as error:
            problem = problem and error
    if problem:
        raise problem
    return posts


def pick_prices(results: list, product: str, kind: str, today: date) -> list:
    pages = {}
    for result in results:
        try:
            page = _read_page(result, product, kind, today)
        except (ValueError, OverflowError, RecursionError):
            continue  # một kết quả hỏng không làm mất cả lượt tìm
        if not page:
            continue
        # Mỗi nơi lấy một trang, ưu tiên trang so được.
        kept = pages.get(_owner(page["site"]))
        if not kept or kept["note"] and not page["note"]:
            pages[_owner(page["site"])] = page
    # Trang so được đứng trước, để trang bị loại không chiếm hết chỗ.
    return sorted(pages.values(), key=lambda page: page["note"] is not None)[:MAX_PRICES]


INTRO = 600     # phần đầu trang đủ để biết trang nói về món gì, phần sau hay lẫn món khác


def _read_page(result: dict, product: str, kind: str, today: date) -> dict | None:
    url, title = str(result.get("url") or ""), websearch._clean(result.get("title"))
    site = (urllib.parse.urlsplit(url).hostname or "").removeprefix("www.")
    if not url.startswith("https://") or any(_is_site(site, known) for known in SOCIAL_SITES):
        return None
    texts, offers = _parts(result)
    intro = " . ".join(texts)[:INTRO]
    # Trang như "Bảng giá iPhone cũ" có nhắc đúng món ở trong, nhưng cả trang không phải về món đó.
    numbers = {w for w in _words(_model_text(product)) if w.isdigit() and w not in CAPACITIES}
    whole = same_item(product, title, intro) and numbers <= set(_words(_model_text(title[:300])))
    if not whole and _is_part(_model_text(product), _model_text(title[:300])):
        return None
    # Giá trong phần dữ liệu sản phẩm của trang chắc hơn giá đọc từ đoạn chữ.
    prices = [(amount, name) for amount, name in offers if (same_item(product, name, "") if name else whole)] \
        or [found for text in (title, *texts) for found in item_prices(product, text, whole)]
    if not prices:
        return None
    # Hỏi bản 128GB mà trang có giá ghi rõ 128GB thì bỏ các giá không ghi bản nào.
    prices = [found for found in prices if _names_size(product, found[1])] or prices
    day = str(result.get("page_age") or "")[:10]
    day = day if re.fullmatch(r"\d{4}-\d\d-\d\d", day) else None
    usual = condition_of(product, title, intro, site)
    notes = [_note(kind, condition_of(product, said, "", site) or usual, day, today) for _, said in prices]
    note = None if None in notes else notes[0]
    price, low, high = _usual([amount for (amount, _), why in zip(prices, notes) if why == note])
    return {"url": url, "site": site, "title": title[:150], "price": price, "low": low, "high": high, "date": day, "note": note}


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


def _parts(result: dict) -> tuple:
    """([đoạn chữ], [(giá, tên món hoặc "")]) của một kết quả, từ lệnh tìm thường hay lệnh lấy đoạn dài đều được."""
    texts, offers = [websearch._clean(result.get("description"))], []
    cluster = result.get("product_cluster")
    for product in [result.get("product"), *(cluster if isinstance(cluster, list) else [])]:
        if isinstance(product, dict):
            offers += [(amount, "") for amount, _ in _offers({**product, "name": None})]
    for key in ("extra_snippets", "snippets"):
        for snippet in result[key] if isinstance(result.get(key), list) else []:
            data = _as_json(snippet)
            if data is None:
                texts.append(_lines(snippet))
                continue
            try:
                offers += _offers(data)
                texts += _rows(data)
            except RecursionError:
                pass  # dữ liệu lồng quá sâu thì bỏ riêng đoạn đó
    return [t for t in texts if t], [(a, name) for a, name in offers if LOWEST <= a <= HIGHEST][:MAX_PER_PAGE]


def _as_json(snippet):
    """Lệnh lấy đoạn dài gửi bảng và dữ liệu sản phẩm ở dạng JSON, lẫn với các đoạn chữ thường."""
    if not isinstance(snippet, str) or snippet.lstrip()[:1] not in ("{", "["):
        return None
    try:
        data = json.loads(snippet)
    except (ValueError, RecursionError):
        return None
    return data if isinstance(data, (dict, list)) else None


def _offers(data, name: str = "") -> list:
    """[(giá, tên món)] trong dữ liệu sản phẩm kiểu schema.org, ở bất cứ tầng nào."""
    if isinstance(data, list):
        return [offer for item in data for offer in _offers(item, name)]
    if not isinstance(data, dict):
        return []
    name = websearch._clean(data.get("name"))[:300] if isinstance(data.get("name"), str) else name
    found = [_in_dong(data.get(key), data.get("priceCurrency")) for key in ("price", "lowPrice", "highPrice")]
    if not any(found) and isinstance(data.get("price"), str):
        found = read_prices("giá " + data["price"])
    return [(amount, name) for amount in found if amount] + [offer for value in data.values() if isinstance(value, (dict, list)) for offer in _offers(value, name)]


def _rows(data) -> list:
    """Mỗi hàng của bảng thành một dòng chữ, để giá vẫn đứng sau tên món của hàng đó."""
    if isinstance(data, dict):
        data = [data]
    rows = []
    for row in data:
        cells = list(row.values()) if isinstance(row, dict) else row if isinstance(row, list) else [row]
        rows += _rows([cell for cell in cells if isinstance(cell, (dict, list))])
        line = " | ".join(_lines(cell) for cell in cells if isinstance(cell, str))
        rows += [line] if line else []
    return rows


def _lines(text) -> str:
    """Như _clean nhưng giữ chỗ xuống dòng, vì mỗi dòng thường là một món."""
    return "\n".join(filter(None, map(websearch._clean, str(text or "").splitlines())))


def _in_dong(price, currency) -> int | None:
    rate = RATES.get(str(currency or "").upper())
    text = str(price if price is not None else "").strip()
    if not rate:
        return None
    if re.fullmatch(GROUPED, text):
        return _whole(text) * rate
    return round(float(text) * rate) if re.fullmatch(r"\d+(?:\.\d+)?", text) else None


def _is_site(site: str, known: str) -> bool:
    return site == known or site.endswith("." + known)


def _plain(text) -> str:
    text = unicodedata.normalize("NFC", str(text or "")).lower().replace("₫", "đ")
    return re.sub(r"[ \t\u00a0\u202f]+", " ", re.sub(r"[‐‑‒–—−~]", "-", text))
