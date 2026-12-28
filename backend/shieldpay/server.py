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
from shieldpay.phone import websearch
from shieldpay.phone.scoring import RULES as PHONE_RULES
from shieldpay.phone.scoring import read_answers as read_phone_answers
from shieldpay.phone.scoring import score_phone
from shieldpay.shared.images import BadImage
from shieldpay.shared.providers import AiError, used_up
from shieldpay.shared.records import OUTCOMES, Store
from shieldpay.shared.scoring import InvalidCheck, blank_check, known_photos, questions
from shieldpay.social.check import read_account
from shieldpay.social.reading import username_from_link
from shieldpay.social.scoring import RULES as SOCIAL_RULES
from shieldpay.social.scoring import score_account

# Mỗi cách kiểm tra có một hàm chấm điểm. Thêm vào đây thì có sẵn lệnh chấm lại và lưu bản ghi.
SCORERS = {"social": score_account, "phone": score_phone, "bank": score_bank}

MAX_IMAGES = 12
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_READ_BYTES = 30 * 1024 * 1024  # Cloud Run nhận tối đa 32 MB một yêu cầu
MAX_SMALL_BYTES = 64 * 1024
VIETNAM = timezone(timedelta(hours=7))

INVITE_CODES = [c.strip() for c in os.environ.get("SHIELDPAY_INVITE_CODES", "").split(",") if c.strip()]
CHECKS_PER_CODE = int(os.environ.get("SHIELDPAY_CHECKS_PER_CODE", "20"))
CHECKS_PER_DAY = int(os.environ.get("SHIELDPAY_CHECKS_PER_DAY", "120"))
# Brave tặng khoảng 1.000 lượt tìm mỗi tháng.
SEARCHES_PER_DAY = int(os.environ.get("SHIELDPAY_SEARCHES_PER_DAY", "30"))
# Casso cho cá nhân 500 lượt tra tên, chỉ cấp một lần.
NAMES_PER_DAY = int(os.environ.get("SHIELDPAY_NAMES_PER_DAY", "20"))
store = Store(os.environ.get("SHIELDPAY_DB", "shieldpay.db"))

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
    full = store.take_turn(code, CHECKS_PER_CODE, CHECKS_PER_DAY, today())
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
    check = {"read_by": "ai", **check}
    return {"check": check, "questions": questions(SOCIAL_RULES, check), "problem": problem, "result": score_account(check)}


def told_answer(method: str, rules: dict, check: dict) -> dict:
    """Chấm điểm từ những gì tiện ích đã tra được."""
    result = SCORERS[method](check)
    log.info("read %s level=%s", method, result["level"])
    return {"check": check, "questions": questions(rules, check), "problem": None, "result": result}


async def find_on_web(method: str, code: str, finder, *args) -> dict:
    """Tìm bài tố trên web. status: ok, off (chưa có khóa), limit (hết lượt) hoặc error. Không lưu số."""
    posts, status = [], "ok"
    if not websearch.enabled():
        status = "off"
    elif store.take_turn(code, SEARCHES_PER_DAY, SEARCHES_PER_DAY, today(), kind="web:"):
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
    elif store.take_turn(code, NAMES_PER_DAY, NAMES_PER_DAY, today(), kind="name:"):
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
    return {"id": store.add({"photos": check.get("photos", {}), "signals": check.get("signals", {})}, result, edited, today())}


@app.patch("/v1/{method}/records/{record_id}")
async def set_outcome(method: str, record_id: str, request: Request) -> dict:
    scorer(method)
    invite_code(request)
    outcome = (await body(request, MAX_SMALL_BYTES)).get("outcome")
    if outcome not in OUTCOMES:
        raise HTTPException(400, "Kết cục không hợp lệ")
    if not store.set_outcome(record_id, outcome):
        raise HTTPException(404, "Không tìm thấy bản ghi")
    return {"ok": True}


@app.delete("/v1/{method}/records/{record_id}")
async def delete_record(method: str, record_id: str, request: Request) -> dict:
    scorer(method)
    invite_code(request)
    store.delete(record_id)  # đã hết hạn hay đã xóa thì kết quả vẫn là không còn bản ghi
    return {"ok": True}
