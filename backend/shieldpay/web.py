"""Trang web ShieldPay: chính các tệp giao diện của tiện ích trong thư mục ShieldPay/, do máy chủ này phát ra.

Chỉ có một bản giao diện cho cả hai nơi. Trang web khác tiện ích ở /config.js, xem isWeb trong ShieldPay/shared/tools.js.
Khi chạy trên máy thì mở http://localhost:8000 để xem trước.
"""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from shieldpay import VERSION

FOLDER = Path(os.environ.get("SHIELDPAY_WEB_DIR") or Path(__file__).resolve().parents[2] / "ShieldPay")
PAGE = FOLDER / "sidepanel.html"
CONFIG = f"""globalThis.SHIELDPAY_WEB = true;
globalThis.SHIELDPAY_API = '';
globalThis.SHIELDPAY_SERVER_VERSION = {VERSION};
"""
# Tệp chỉ dùng cho tiện ích hoặc để đọc, và trang mẫu cũ index.html.
SUFFIXES = {".js", ".css", ".svg", ".png", ".webp", ".gz"}
NOT_WEB = {"background.js", "config.js"}
HEADERS = {
    # Ảnh nhỏ của trang tìm thấy (mục Ảnh/Video) tải thẳng từ trang đó, nên img-src có https:.
    "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                               "img-src 'self' https: data: blob:; media-src blob: data:; connect-src 'self' data: blob:; "
                               "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    # Luôn hỏi lại máy chủ, để người test không giữ bản cũ sau khi cập nhật.
    "Cache-Control": "no-cache",
}


class WebFiles(StaticFiles):
    async def get_response(self, path: str, scope) -> Response:
        name = Path(path)
        if name.suffix not in SUFFIXES or path in NOT_WEB:
            raise HTTPException(404)
        answer = await super().get_response(path, scope)
        answer.headers.update(HEADERS)
        if name.parts[0] == "vendor":  # bộ đọc chữ nặng 5 MB, gần như không đổi
            answer.headers["Cache-Control"] = "public, max-age=604800"
        return answer


def add_web(app: FastAPI) -> None:
    """Gọi sau cùng, vì mọi địa chỉ chưa có lệnh nào nhận đều thành tệp của trang web."""
    if not PAGE.is_file():
        return

    @app.api_route("/", methods=["GET", "HEAD"])
    async def page() -> FileResponse:
        return FileResponse(PAGE, media_type="text/html; charset=utf-8", headers=HEADERS)

    @app.get("/config.js")
    async def config() -> Response:
        return Response(CONFIG, media_type="text/javascript; charset=utf-8", headers=HEADERS)

    app.mount("/", WebFiles(directory=FOLDER))
