#!/bin/bash
# Chuẩn bị mọi thứ rồi chạy máy chủ ShieldPay trên máy này:  bash run_server.sh
# Khóa Cloudflare chỉ nằm trong cửa sổ Terminal đang chạy, không ghi ra tệp nào.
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

if [ -z "$CLOUDFLARE_ACCOUNT_ID" ]; then
  read -r -p "Dán Account ID của Cloudflare rồi nhấn Enter: " CLOUDFLARE_ACCOUNT_ID
fi
if [ -z "$CLOUDFLARE_API_TOKEN" ]; then
  read -r -s -p "Dán khóa Cloudflare rồi nhấn Enter (khóa không hiện ra, vậy là đúng): " CLOUDFLARE_API_TOKEN
  echo
fi
# Bỏ khoảng trắng dính theo khi dán.
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID//[[:space:]]/}"
export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN//[[:space:]]/}"
export SHIELDPAY_INVITE_CODES="${SHIELDPAY_INVITE_CODES:-thu-nghiem}"

echo "Đang thử khóa..."
.venv/bin/python - <<'PY' || exit 1
import sys
from shieldpay.social.providers import AiError, gemma

schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"], "additionalProperties": False}
try:
    gemma({"system": "Trả lời theo khuôn JSON.", "prompt": "Ghi ok là true.", "images": [], "schema": schema})
except AiError as error:
    wrong = {400: "Account ID hoặc khóa chưa đúng.", 401: "Khóa chưa đúng.",
             403: "Khóa chưa đúng hoặc chưa có quyền Workers AI.", 404: "Account ID chưa đúng."}
    if error.status in wrong:
        sys.exit(f"{wrong[error.status]} Mã lỗi: {error.status}. Hãy chạy lại lệnh này.")
    if "neuron" in str(error).lower():
        print("Đã hết mức miễn phí hôm nay, có lại lúc 7 giờ sáng mai (giờ Việt Nam). Máy chủ vẫn chạy nhưng AI chưa đọc được ảnh.")
    else:
        print(f"Chưa thử được khóa vì Cloudflare đang bận hoặc mất mạng (mã lỗi: {error.status}). Máy chủ vẫn chạy, chờ vài phút rồi hãy kiểm tra.")
PY

echo
echo "XONG. Máy chủ đang chạy. Mã mời: $SHIELDPAY_INVITE_CODES"
echo "Giữ cửa sổ này mở khi dùng. Muốn dừng thì nhấn Control + C."
echo
exec .venv/bin/python -m uvicorn shieldpay.server:app --port 8000 --no-access-log
