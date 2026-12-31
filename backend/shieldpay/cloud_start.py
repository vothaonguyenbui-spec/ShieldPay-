"""Khởi động website trên Render: python -m shieldpay.cloud_start. Khóa và mã mời là biến môi trường, xem render.yaml."""

import os

import uvicorn

# Trang của Render có thể không cho để trống, nên khóa nào chưa có thì gõ "khong".
NOTHING = {"", "khong", "không"}


def drop_missing_keys() -> None:
    for name in ("GEMINI_API_KEY", "BRAVE_API_KEY", "CASSO_APP_ID", "CASSO_APP_SECRET", "GOOGLE_VISION_KEY",
                 "SIGHTENGINE_USER", "SIGHTENGINE_SECRET", "SHIELDPAY_INVITE_CODES"):
        value = os.environ.pop(name, "").strip()
        if value.lower() not in NOTHING:
            os.environ[name] = value


if __name__ == "__main__":
    drop_missing_keys()
    from shieldpay import server  # nạp sau khi đã dọn khóa, vì mã mời được đọc lúc nạp

    if not server.INVITE_CODES:
        raise SystemExit("Thiếu mã mời: thêm SHIELDPAY_INVITE_CODES trong phần Environment")
    # Đọc và ghi được chỗ lưu thì mới nhận khách.
    server.store.take_units("start:", 1, 10**9, 10**9, server.today())
    uvicorn.run(server.app, host="0.0.0.0", port=int(os.environ.get("PORT", "10000")), access_log=False, server_header=False)
