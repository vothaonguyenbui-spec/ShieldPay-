"""Khởi động máy chủ trên Google Cloud Run: python -m shieldpay.cloud_start

Mọi khóa nằm trong một mục của Secret Manager, được gắn vào thành tệp SHIELDPAY_KEYS_FILE, mỗi dòng một TÊN=giá trị.
"""

import os

import uvicorn

ALLOWED = {"GEMINI_API_KEY", "BRAVE_API_KEY", "CASSO_APP_ID", "CASSO_APP_SECRET", "GOOGLE_VISION_KEY",
           "SIGHTENGINE_USER", "SIGHTENGINE_SECRET", "SHIELDPAY_INVITE_CODES"}


def load_keys(path: str) -> None:
    with open(path, encoding="utf-8") as file:
        for line in file:
            name, _, value = line.strip().partition("=")
            if name in ALLOWED and value:
                os.environ[name] = value


if __name__ == "__main__":
    load_keys(os.environ["SHIELDPAY_KEYS_FILE"])
    from shieldpay import server  # nạp sau khi có khóa, vì mã mời được đọc lúc nạp

    if not server.INVITE_CODES:
        raise SystemExit("Thiếu mã mời")
    # Đọc và ghi được chỗ lưu thì mới nhận khách. Hỏng ở đây thì Cloud Run giữ nguyên bản đang chạy trước đó.
    server.store.take_units("start:", 1, 10**9, 10**9, server.today())
    uvicorn.run(server.app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")), access_log=False, server_header=False)
