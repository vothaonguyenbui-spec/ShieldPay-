"""Máy chủ ShieldPay. Ảnh chỉ nằm trong bộ nhớ khi đang đọc, không ghi ra đĩa hay nhật ký.

Chạy trên máy:  SHIELDPAY_INVITE_CODES=thu-nghiem python3 -m uvicorn shieldpay.server:app --no-access-log
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import os
import re
import secrets
import time
from datetime import date, datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from shieldpay import VERSION
from shieldpay.bank import names
from shieldpay.bank.scoring import RULES as BANK_RULES
from shieldpay.bank.scoring import read_answers as read_bank_answers
from shieldpay.bank.scoring import score_bank
from shieldpay.chat.reading import clean_lines, read_chat
from shieldpay.chat.scoring import RULES as CHAT_RULES
from shieldpay.chat.scoring import read_answers as read_chat_answers
from shieldpay.chat.scoring import score_chat
from shieldpay.full.scoring import flat, score_full
from shieldpay.image import ai_marks, matches
from shieldpay.image.look import look_at
from shieldpay.image.pictures import to_jpeg
from shieldpay.image.scoring import RULES as IMAGE_RULES
from shieldpay.image.scoring import score_image
from shieldpay.image.scoring import read_answers as read_image_answers
from shieldpay.phone import websearch
from shieldpay.phone.scoring import RULES as PHONE_RULES
from shieldpay.phone.scoring import read_answers as read_phone_answers
from shieldpay.phone.scoring import score_phone
from shieldpay.price import lookup as prices
from shieldpay.price.scoring import RULES as PRICE_RULES
from shieldpay.price.scoring import read_answers as read_price_answers
from shieldpay.price.scoring import score_price
from shieldpay.shared.images import BadImage
from shieldpay.shared.providers import AiError, used_up
from shieldpay.shared.records import OUTCOMES, open_store
from shieldpay.shared.scoring import InvalidCheck, blank_check, known_photos, questions
from shieldpay.social.check import read_account
from shieldpay.social.reading import username_from_link
from shieldpay.social.scoring import RULES as SOCIAL_RULES
from shieldpay.social.scoring import score_account
from shieldpay.web import add_web

# Mỗi cách kiểm tra có một hàm chấm điểm. Thêm vào đây thì có sẵn lệnh chấm lại và lưu bản ghi.
SCORERS = {"social": score_account, "phone": score_phone, "bank": score_bank, "chat": score_chat, "price": score_price, "image": score_image,
           "full": score_full}

MAX_IMAGES = 12
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_READ_BYTES = 30 * 1024 * 1024  # Cloud Run nhận tối đa 32 MB một yêu cầu
MAX_SMALL_BYTES = 64 * 1024
MAX_CHAT_BYTES = 256 * 1024
VIETNAM = timezone(timedelta(hours=7))

INVITE_CODES = [c.strip() for c in os.environ.get("SHIELDPAY_INVITE_CODES", "").split(",") if c.strip()]
CHECKS_PER_CODE = int(os.environ.get("SHIELDPAY_CHECKS_PER_CODE", "20"))
CHECKS_PER_DAY = int(os.environ.get("SHIELDPAY_CHECKS_PER_DAY", "120"))
# Brave tặng khoảng 1.000 lượt tìm mỗi tháng.
SEARCHES_PER_DAY = int(os.environ.get("SHIELDPAY_SEARCHES_PER_DAY", "30"))
# Casso cho cá nhân 500 lượt tra tên, chỉ cấp một lần.
NAMES_PER_DAY = int(os.environ.get("SHIELDPAY_NAMES_PER_DAY", "20"))
# Google Vision tặng 1.000 ảnh mỗi tháng rồi tính tiền vào thẻ, nên phải tự dừng trước mức đó.
# Máy chạy thử và website mỗi nơi đếm riêng mà dùng chung một khóa: ở đây 350, website 600 (dua-len-mang.sh), cộng lại vẫn dưới 1.000.
PICTURES_PER_DAY = int(os.environ.get("SHIELDPAY_PICTURES_PER_DAY", "30"))
PICTURES_PER_MONTH = int(os.environ.get("SHIELDPAY_PICTURES_PER_MONTH", "350"))
# Sightengine tặng 400 ảnh mỗi tháng, tối đa 100 ảnh mỗi ngày.
AI_PICTURES_PER_DAY = int(os.environ.get("SHIELDPAY_AI_PICTURES_PER_DAY", "60"))
AI_PICTURES_PER_MONTH = int(os.environ.get("SHIELDPAY_AI_PICTURES_PER_MONTH", "380"))
MAX_PICTURES = 6
store = open_store()

log = logging.getLogger("uvicorn.error")
if not INVITE_CODES:
    log.warning("Chưa đặt SHIELDPAY_INVITE_CODES nên mọi yêu cầu sẽ bị từ chối")
app = FastAPI(title="ShieldPay", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"chrome-extension://[a-p]{32}",
    allow_methods=["POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Invite-Code"],
)


@app.exception_handler(InvalidCheck)
@app.exception_handler(BadImage)
async def bad_input(_: Request, error: Exception) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, 400)


def today() -> date:
    return datetime.now(VIETNAM).date()


def invite_code(request: Request) -> str:
    given = request.headers.get("x-invite-code", "").encode()
    for code in INVITE_CODES:
        if secrets.compare_digest(given, code.encode()):
            return code
    raise HTTPException(401, "Mã mời không đúng")


async def body(request: Request, limit: int) -> dict:
    """Đọc JSON và dừng ngay khi vượt giới hạn, không tin vào cỡ mà bên gửi khai."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise HTTPException(413, "Tổng dung lượng ảnh quá lớn, hãy bớt ảnh")
    try:
        parsed = json.loads(data)
    except (ValueError, RecursionError):
        parsed = None
    if not isinstance(parsed, dict):
        raise HTTPException(400, "Dữ liệu gửi lên sai khuôn")
    return parsed


def decode_photos(allowed: list, photos) -> dict:
    """Ảnh gửi lên là {tên ảnh: [base64]}. allowed là các tên ảnh được nhận."""
    if not isinstance(photos, dict) or not all(n in allowed and isinstance(v, list) and v for n, v in photos.items()):
        raise HTTPException(400, "Danh sách ảnh sai khuôn")
    count = sum(len(v) for v in photos.values())
    if not 1 <= count <= MAX_IMAGES:
        raise HTTPException(400, f"Mỗi lượt cần từ 1 đến {MAX_IMAGES} ảnh")
    try:
        files = {n: [base64.b64decode(image, validate=True) for image in images] for n, images in photos.items()}
    except (TypeError, ValueError, binascii.Error):
        raise HTTPException(400, "Ảnh gửi lên sai khuôn") from None
    if any(len(image) > MAX_IMAGE_BYTES for images in files.values() for image in images):
        raise HTTPException(413, "Mỗi ảnh tối đa 8 MB")
    return files


async def run_ai(name: str, code: str, images: int, reader, *args) -> tuple:
    """Trừ một lượt rồi chạy reader(*args). Trả về (kết quả, None) hoặc (None, lý do AI không đọc được)."""
    full = await run_in_threadpool(store.take_turn, code, CHECKS_PER_CODE, CHECKS_PER_DAY, today())
    problem = {"code": "code_limit", "total": "daily_limit"}.get(full)
    check, started = None, time.monotonic()
    if not problem:
        try:
            check = await run_in_threadpool(reader, *args)
        except AiError as error:
            problem = "daily_limit" if used_up(error) else "ai_error"
            # Lời báo lỗi của AI không chứa ảnh hay nội dung trong ảnh.
            log.warning("AI không đọc được: %s", " ".join(str(error).split())[:400])
    log.info("read %s images=%d seconds=%.0f problem=%s", name, images, time.monotonic() - started, problem)
    return check, problem


def scorer(method: str):
    if method not in SCORERS:
        raise HTTPException(404, "Not Found")
    return SCORERS[method]


@app.post("/v1/version")
async def version() -> dict:
    return {"version": VERSION}


@app.post("/v1/social/read")
async def read_social(request: Request) -> dict:
    code = invite_code(request)
    sent = await body(request, MAX_READ_BYTES)
    account_type, link = sent.get("account_type"), sent.get("link")
    if account_type not in SOCIAL_RULES["required_photos"] or not isinstance(link, str):
        raise HTTPException(400, "Cần link và loại tài khoản")
    username_from_link(link)
    files = await run_in_threadpool(decode_photos, known_photos(SOCIAL_RULES, account_type), sent.get("photos"))

    check, problem = await run_ai(f"social type={account_type}", code, sum(map(len, files.values())),
                                  read_account, files, account_type, link, today())
    if check is None:
        check = {"account_type": account_type, **blank_check(SOCIAL_RULES, account_type, list(files)), "reached_page_end": False}
    # Tên chỉ trả về máy người mua, để so với tên chủ tài khoản ở Nhập nhiều mục. Không lưu, không ghi nhật ký.
    display_name = check.pop("display_name", "")
    check = {"read_by": "ai", **check}
    return {"check": check, "questions": questions(SOCIAL_RULES, check), "problem": problem, "result": score_account(check),
            "display_name": display_name}


def told_answer(method: str, rules: dict, check: dict) -> dict:
    """Chấm điểm từ những gì tiện ích đã tra được."""
    result = SCORERS[method](check)
    log.info("read %s level=%s", method, result["level"])
    return {"check": check, "questions": questions(rules, check), "problem": None, "result": result}


async def find_on_web(method: str, code: str, finder, *args) -> dict:
    """Tìm trên web. status: ok, off (chưa có khóa), limit (hết lượt) hoặc error. Không lưu thứ được tìm."""
    posts, status = [], "ok"
    if not websearch.enabled():
        status = "off"
    elif await run_in_threadpool(store.take_turn, code, SEARCHES_PER_DAY, SEARCHES_PER_DAY, today(), kind="web:"):
        status = "limit"
    else:
        try:
            posts = await run_in_threadpool(finder, *args)
        except websearch.SearchError as error:
            status = "limit" if websearch.used_up(error) else "error"
            log.warning("%s", error)
    log.info("search %s status=%s posts=%d", method, status, len(posts))
    return {"status": status, "posts": posts}


@app.post("/v1/phone/read")
async def read_phone(request: Request) -> dict:
    """Lệnh này không cần và không nhận số điện thoại."""
    invite_code(request)
    return told_answer("phone", PHONE_RULES, read_phone_answers(await body(request, MAX_SMALL_BYTES)))


@app.post("/v1/phone/search")
async def search_phone(request: Request) -> dict:
    code = invite_code(request)
    sent = await body(request, MAX_SMALL_BYTES)
    digits, foreign = sent.get("digits"), sent.get("foreign")
    if not isinstance(digits, str) or not re.fullmatch(r"[0-9]{7,15}", digits) or not isinstance(foreign, bool):
        raise HTTPException(400, "Số điện thoại sai khuôn")
    return await find_on_web("phone", code, websearch.find_reports, digits, foreign)


@app.post("/v1/bank/read")
async def read_bank(request: Request) -> dict:
    """Lệnh này không cần và không nhận số tài khoản hay tên."""
    invite_code(request)
    return told_answer("bank", BANK_RULES, read_bank_answers(await body(request, MAX_SMALL_BYTES)))


def account_digits(sent: dict, pattern: str = r"[0-9]{6,19}") -> str:
    digits = sent.get("digits")
    if not isinstance(digits, str) or not re.fullmatch(pattern, digits):
        raise HTTPException(400, "Số tài khoản sai khuôn")
    return digits


@app.post("/v1/bank/search")
async def search_bank(request: Request) -> dict:
    code = invite_code(request)
    # Số ví ZaloPay, MoMo có chữ. Lệnh lấy tên bên dưới vẫn chỉ nhận chữ số, vì Casso chỉ nhận chữ số.
    digits = account_digits(await body(request, MAX_SMALL_BYTES), r"(?=(?:.*[0-9]){6})[0-9A-Z]{6,25}")
    return await find_on_web("bank", code, websearch.find_account_reports, digits)


@app.post("/v1/bank/name")
async def name_bank(request: Request) -> dict:
    """Lấy tên chủ tài khoản. status: ok, none (không thấy tài khoản), off, limit, sample hoặc error. Không lưu số hay tên."""
    code = invite_code(request)
    sent = await body(request, MAX_SMALL_BYTES)
    digits, bank_bin = account_digits(sent), sent.get("bin")
    if not isinstance(bank_bin, str) or not re.fullmatch(r"[0-9]{6}", bank_bin):
        raise HTTPException(400, "Mã ngân hàng sai khuôn")
    name, status = None, "ok"
    if not names.enabled():
        status = "off"
    elif await run_in_threadpool(store.take_turn, code, NAMES_PER_DAY, NAMES_PER_DAY, today(), kind="name:"):
        status = "limit"
    else:
        try:
            name = await run_in_threadpool(names.find_name, bank_bin, digits)
            status = "ok" if name else "none"
        except names.LookupFailed as error:
            status = "limit" if names.used_up(error) else "sample" if names.is_sample(error) else "error"
            log.warning("%s", error)
    log.info("name bank status=%s", status)
    return {"status": status, "name": name}


@app.post("/v1/chat/read")
async def read_chat_signs(request: Request) -> dict:
    """Lệnh này không cần và không nhận chữ nào của đoạn chat."""
    invite_code(request)
    return told_answer("chat", CHAT_RULES, read_chat_answers(await body(request, MAX_SMALL_BYTES)))


@app.post("/v1/chat/assist")
async def assist_chat(request: Request) -> dict:
    """AI đọc đoạn chat đã che. found là {mã dấu hiệu: câu trích}. Không lưu và không ghi nhật ký đoạn chat."""
    code = invite_code(request)
    sent = await body(request, MAX_CHAT_BYTES)
    lines, paid = clean_lines(sent.get("lines")), sent.get("paid")
    if not isinstance(paid, bool):
        raise HTTPException(400, "Dữ liệu gửi lên sai khuôn")
    found, problem = await run_ai("chat", code, 0, read_chat, lines, paid)
    return {"found": found or {}, "problem": problem}


@app.post("/v1/price/read")
async def read_price(request: Request) -> dict:
    """Lệnh này không cần và không nhận tên món hay số tiền."""
    invite_code(request)
    return told_answer("price", PRICE_RULES, read_price_answers(await body(request, MAX_SMALL_BYTES)))


@app.post("/v1/price/search")
async def search_price(request: Request) -> dict:
    code = invite_code(request)
    sent = await body(request, MAX_SMALL_BYTES)
    product = prices.clean_name(sent["product"]) if isinstance(sent.get("product"), str) else ""
    if not product or sent.get("kind") not in prices.KINDS:
        raise HTTPException(400, "Cần tên sản phẩm và loại món")
    # Lượt đầu ra quá ít giá thì tìm thêm một lượt, và lượt đó cũng trừ vào số lượt trong ngày.
    return await find_on_web("price", code, prices.find_prices, product, sent["kind"],
                             lambda: not store.take_turn(code, SEARCHES_PER_DAY, SEARCHES_PER_DAY, today(), kind="web:"))


async def sent_pictures(request: Request) -> tuple:
    """Trả về (mã mời, [ảnh JPEG đã bỏ thông tin ẩn])."""
    code = invite_code(request)
    sent = await body(request, MAX_READ_BYTES)
    files = await run_in_threadpool(decode_photos, ["pictures"], {"pictures": sent.get("pictures")})
    if len(files["pictures"]) > MAX_PICTURES:
        raise HTTPException(400, f"Mỗi lượt tối đa {MAX_PICTURES} ảnh")
    return code, await run_in_threadpool(lambda: [to_jpeg(data) for data in files["pictures"]])


async def ask_per_picture(name: str, service, run, pictures: list, day_limit: int, month_limit: int) -> dict:
    """Hỏi một dịch vụ tính lượt theo ảnh. Trả về {status, answers}, answers cùng thứ tự với ảnh, None là chưa tra.

    status: ok, off (chưa có khóa), key (khóa không dùng được), limit (hết lượt) hoặc error.

    Lượt được trừ trước khi gọi và không trả lại khi lỗi, để số đếm không bao giờ thấp hơn thực tế.
    """
    answers, status, given = [], "ok", 0
    if not service.enabled():
        status = "off"
    else:
        given = await run_in_threadpool(store.take_units, name + ":", len(pictures), day_limit, month_limit, today())
        if given:
            try:
                answers = await run_in_threadpool(run, pictures[:given])
                status = "error" if None in answers else "ok"
            except RuntimeError as error:
                answers = getattr(error, "found", [])
                status = "limit" if service.used_up(error) else "key" if service.bad_key(error) else "error"
                log.warning("%s", error)
        if given < len(pictures) and status == "ok":
            status = "limit"
    log.info("%s status=%s pictures=%d", name, status, given)
    return {"status": status, "answers": answers + [None] * (len(pictures) - len(answers))}


@app.post("/v1/image/search")
async def search_image(request: Request) -> dict:
    """Tìm các trang đang có đúng ảnh này. Không lưu ảnh hay link."""
    _, pictures = await sent_pictures(request)
    return await ask_per_picture("pictures", matches, matches.find_pages, pictures, PICTURES_PER_DAY, PICTURES_PER_MONTH)


@app.post("/v1/image/ai")
async def detect_image(request: Request) -> dict:
    """Khả năng từng ảnh do AI tạo. Không lưu ảnh."""
    _, pictures = await sent_pictures(request)
    return await ask_per_picture("ai-pictures", ai_marks, ai_marks.scores, pictures, AI_PICTURES_PER_DAY, AI_PICTURES_PER_MONTH)


@app.post("/v1/image/look")
async def look_image(request: Request) -> dict:
    """AI xem ảnh rao bán thuộc loại nào. Tiện ích không gửi ảnh check vào đây."""
    code, pictures = await sent_pictures(request)
    looks, problem = await run_ai("image", code, len(pictures), look_at, pictures)
    return {"status": "ok" if looks else "limit" if problem != "ai_error" else "error", "answers": looks or [None] * len(pictures)}


@app.post("/v1/image/read")
async def read_image(request: Request) -> dict:
    """Lệnh này không cần và không nhận ảnh hay link."""
    invite_code(request)
    return told_answer("image", IMAGE_RULES, read_image_answers(await body(request, MAX_SMALL_BYTES)))


@app.post("/v1/{method}/score")
async def score(method: str, request: Request) -> dict:
    score_method = scorer(method)
    invite_code(request)
    result = score_method(await body(request, MAX_SMALL_BYTES))
    log.info("score %s level=%s", method, result["level"])
    return result


@app.post("/v1/{method}/records", status_code=201)
async def add_record(method: str, request: Request) -> dict:
    score_method = scorer(method)
    invite_code(request)
    sent = await body(request, MAX_SMALL_BYTES)
    check, edited = sent.get("check"), sent.get("edited", [])
    if not isinstance(check, dict) or not isinstance(edited, list) or not all(isinstance(e, str) for e in edited):
        raise HTTPException(400, "Dữ liệu gửi lên sai khuôn")
    result = score_method(check)  # chấm lại, không tin điểm do bên gửi khai
    if method == "full":
        check = flat(check)
    return {"id": await run_in_threadpool(store.add, {"photos": check.get("photos", {}), "signals": check.get("signals", {})}, result, edited, today())}


@app.patch("/v1/{method}/records/{record_id}")
async def set_outcome(method: str, record_id: str, request: Request) -> dict:
    scorer(method)
    invite_code(request)
    outcome = (await body(request, MAX_SMALL_BYTES)).get("outcome")
    if outcome not in OUTCOMES:
        raise HTTPException(400, "Kết cục không hợp lệ")
    if not await run_in_threadpool(store.set_outcome, record_id, outcome):
        raise HTTPException(404, "Không tìm thấy bản ghi")
    return {"ok": True}


@app.delete("/v1/{method}/records/{record_id}")
async def delete_record(method: str, record_id: str, request: Request) -> dict:
    scorer(method)
    invite_code(request)
    await run_in_threadpool(store.delete, record_id)  # đã hết hạn hay đã xóa thì kết quả vẫn là không còn bản ghi
    return {"ok": True}


add_web(app)
