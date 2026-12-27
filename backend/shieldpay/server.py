"""Máy chủ ShieldPay. Ảnh chỉ nằm trong bộ nhớ khi đang đọc, không ghi ra đĩa hay nhật ký.

Chạy trên máy:  SHIELDPAY_INVITE_CODES=thu-nghiem python3 -m uvicorn shieldpay.server:app --no-access-log
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import os
import secrets
import time
from datetime import date, datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from shieldpay.social.check import read_account
from shieldpay.social.images import BadImage
from shieldpay.social.providers import AiError
from shieldpay.social.reading import username_from_link
from shieldpay.social.records import OUTCOMES, Store
from shieldpay.social.scoring import RULES, InvalidCheck, score_account

MAX_IMAGES = 12
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_READ_BYTES = 30 * 1024 * 1024  # Cloud Run nhận tối đa 32 MB một yêu cầu
MAX_SMALL_BYTES = 64 * 1024
VIETNAM = timezone(timedelta(hours=7))

INVITE_CODES = [c.strip() for c in os.environ.get("SHIELDPAY_INVITE_CODES", "").split(",") if c.strip()]
CHECKS_PER_CODE = int(os.environ.get("SHIELDPAY_CHECKS_PER_CODE", "20"))
CHECKS_PER_DAY = int(os.environ.get("SHIELDPAY_CHECKS_PER_DAY", "120"))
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


def decode_photos(account_type: str, photos) -> dict:
    allowed = RULES["required_photos"][account_type] + RULES["optional_photos"]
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


def by_buyer(account_type: str, given: list) -> dict:
    """Bảng dấu hiệu trống để người mua tự chọn khi AI không đọc được."""
    return {
        "account_type": account_type,
        "read_by": "buyer",
        "photos": {n: "ok" if n in given else "missing"
                   for n in RULES["required_photos"][account_type] + RULES["optional_photos"]},
        "signals": {k: {"state": "unreadable", "quote": "", "confirmed_by_buyer": False}
                    for k, r in RULES["signals"].items() if account_type in r["points"]},
        "reached_page_end": False,
    }


def questions(check: dict) -> list:
    """Những gì extension cần để hỏi lại người mua về từng dấu hiệu."""
    rows = []
    for signal_id in check["signals"]:
        rule = RULES["signals"][signal_id]
        photos = rule.get("needs_any") or rule["needs_all"]
        ready = [check["photos"].get(p) == "ok" for p in photos]
        rows.append({
            "id": signal_id, "label": rule["label"], "unclear": rule.get("unclear", rule["label"]), "photos": photos,
            "can_answer": any(ready) if "needs_any" in rule else all(ready),
        })
    return rows


@app.post("/v1/social/read")
async def read(request: Request) -> dict:
    code = invite_code(request)
    sent = await body(request, MAX_READ_BYTES)
    account_type, link = sent.get("account_type"), sent.get("link")
    if account_type not in RULES["required_photos"] or not isinstance(link, str):
        raise HTTPException(400, "Cần link và loại tài khoản")
    username_from_link(link)
    files = await run_in_threadpool(decode_photos, account_type, sent.get("photos"))

    full = store.take_turn(code, CHECKS_PER_CODE, CHECKS_PER_DAY, today())
    problem = {"code": "code_limit", "total": "daily_limit"}.get(full)
    check, started = None, time.monotonic()
    if not problem:
        try:
            check = await run_in_threadpool(read_account, files, account_type, link, today())
        except AiError as error:
            # Cloudflare báo hết mức miễn phí trong ngày bằng câu có chữ "neurons".
            problem = "daily_limit" if "neurons" in str(error) else "ai_error"
            log.warning("AI không đọc được, mã lỗi %s", error.status or type(error).__name__)
    log.info("read type=%s images=%d seconds=%.0f problem=%s", account_type,
             sum(map(len, files.values())), time.monotonic() - started, problem)
    check = check or by_buyer(account_type, list(files))
    check = {"read_by": "ai", **check}
    return {"check": check, "questions": questions(check), "problem": problem, "result": score_account(check)}


@app.post("/v1/social/score")
async def score(request: Request) -> dict:
    invite_code(request)
    result = score_account(await body(request, MAX_SMALL_BYTES))
    log.info("score level=%s", result["level"])
    return result


@app.post("/v1/social/records", status_code=201)
async def add_record(request: Request) -> dict:
    invite_code(request)
    sent = await body(request, MAX_SMALL_BYTES)
    check, edited = sent.get("check"), sent.get("edited", [])
    if not isinstance(check, dict) or not isinstance(edited, list) or not all(isinstance(e, str) for e in edited):
        raise HTTPException(400, "Dữ liệu gửi lên sai khuôn")
    result = score_account(check)  # chấm lại, không tin điểm do bên gửi khai
    return {"id": store.add({"photos": check.get("photos", {}), "signals": check.get("signals", {})}, result, edited, today())}


@app.patch("/v1/social/records/{record_id}")
async def set_outcome(record_id: str, request: Request) -> dict:
    invite_code(request)
    outcome = (await body(request, MAX_SMALL_BYTES)).get("outcome")
    if outcome not in OUTCOMES:
        raise HTTPException(400, "Kết cục không hợp lệ")
    if not store.set_outcome(record_id, outcome):
        raise HTTPException(404, "Không tìm thấy bản ghi")
    return {"ok": True}


@app.delete("/v1/social/records/{record_id}")
async def delete_record(record_id: str, request: Request) -> dict:
    invite_code(request)
    store.delete(record_id)  # đã hết hạn hay đã xóa thì kết quả vẫn là không còn bản ghi
    return {"ok": True}
