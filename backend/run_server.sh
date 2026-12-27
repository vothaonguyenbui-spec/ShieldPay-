#!/bin/bash
# Chuẩn bị mọi thứ rồi chạy máy chủ ShieldPay trên máy này:  bash run_server.sh
# Khóa AI chỉ nằm trong cửa sổ Terminal đang chạy, không ghi ra tệp nào.
cd "$(dirname "$0")" || exit 1

if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then
  echo "Máy chưa có Python 3.9 trở lên. Hãy cài từ https://www.python.org/downloads/ rồi chạy lại lệnh này."
  exit 1
fi

if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv || exit 1
fi
echo "Đang chuẩn bị thư viện, lần đầu mất vài phút..."
if ! .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt; then
  echo "Không cài được thư viện. Hãy chụp lại phần báo lỗi ở trên."
  exit 1
fi
# Python tải từ python.org không tự có danh sách chứng chỉ, nên gọi AI sẽ lỗi nếu thiếu dòng này.
export SSL_CERT_FILE="${SSL_CERT_FILE:-$(.venv/bin/python -m certifi)}"

if [ -z "$SHIELDPAY_AI" ]; then
  echo
  echo "Chọn AI đọc ảnh:"
  echo "  1. Z.ai"
  echo "  2. Cloudflare"
  read -r -p "Gõ 1 hoặc 2 rồi nhấn Enter (để trống là 1): " choice
  if [ "$choice" = "2" ]; then SHIELDPAY_AI=gemma; else SHIELDPAY_AI=glm; fi
fi
export SHIELDPAY_AI

# Mỗi khóa được bỏ khoảng trắng dính theo khi dán.
if [ "$SHIELDPAY_AI" = "glm" ]; then
  if [ -z "$ZAI_API_KEY" ]; then
    read -r -s -p "Dán khóa Z.ai rồi nhấn Enter (khóa không hiện ra, vậy là đúng): " ZAI_API_KEY
    echo
  fi
  export ZAI_API_KEY="${ZAI_API_KEY//[[:space:]]/}"
else
  if [ -z "$CLOUDFLARE_ACCOUNT_ID" ]; then
    read -r -p "Dán Account ID của Cloudflare rồi nhấn Enter: " CLOUDFLARE_ACCOUNT_ID
  fi
  if [ -z "$CLOUDFLARE_API_TOKEN" ]; then
    read -r -s -p "Dán khóa Cloudflare rồi nhấn Enter (khóa không hiện ra, vậy là đúng): " CLOUDFLARE_API_TOKEN
    echo
  fi
  export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID//[[:space:]]/}"
  export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN//[[:space:]]/}"
fi
export SHIELDPAY_INVITE_CODES="${SHIELDPAY_INVITE_CODES:-thu-nghiem}"

echo "Đang thử khóa..."
.venv/bin/python - <<'PY' || exit 1
import io
import sys

from PIL import Image

from shieldpay.social.providers import AiError, BadAnswer, PROVIDERS, chosen, used_up

name = chosen()
picture = io.BytesIO()
Image.new("RGB", (64, 64), "white").save(picture, "PNG")
schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"], "additionalProperties": False}
try:
    PROVIDERS[name]({"system": "Trả lời theo khuôn JSON.", "prompt": "Ghi ok là true.",
                     "images": [picture.getvalue()], "schema": schema})
except BadAnswer:
    print("Khóa dùng được, nhưng AI trả lời thử chưa đúng khuôn. Máy chủ vẫn chạy.")
except AiError as error:
    if name == "glm":
        wrong = {401: "Khóa Z.ai chưa đúng.", 403: "Khóa Z.ai chưa có quyền dùng AI này."}
    else:
        wrong = {400: "Account ID hoặc khóa chưa đúng.", 401: "Khóa chưa đúng.",
                 403: "Khóa chưa đúng hoặc chưa có quyền Workers AI.", 404: "Account ID chưa đúng."}
    if error.status in wrong:
        sys.exit(f"{wrong[error.status]} Mã lỗi: {error.status}. Hãy chạy lại lệnh này.")
    if used_up(error):
        print("Đã hết lượt miễn phí. Máy chủ vẫn chạy nhưng AI chưa đọc được ảnh.")
        if name == "gemma":
            print("Cloudflare có lại lượt lúc 7 giờ sáng (giờ Việt Nam).")
    elif name == "glm" and (error.status in (400, 404) or "1113" in str(error)):
        sys.exit(f"Z.ai không nhận yêu cầu. Hãy chụp lại dòng này:\n{error}")
    else:
        print(f"Chưa thử được khóa vì AI đang bận hoặc mất mạng (mã lỗi: {error.status}). Máy chủ vẫn chạy, chờ vài phút rồi hãy kiểm tra.")
PY

echo
echo "XONG. Máy chủ đang chạy. Mã mời: $SHIELDPAY_INVITE_CODES"
echo "Giữ cửa sổ này mở khi dùng. Muốn dừng thì nhấn Control + C."
echo
exec .venv/bin/python -m uvicorn shieldpay.server:app --port 8000 --no-access-log
