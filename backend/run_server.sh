#!/bin/bash
# Chuẩn bị mọi thứ rồi chạy máy chủ ShieldPay trên máy này:  bash run_server.sh
# Các khóa chỉ nằm trong cửa sổ Terminal đang chạy, không ghi ra tệp nào.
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

if [ -z "$GEMINI_API_KEY" ]; then
  read -r -s -p "Dán khóa Google rồi nhấn Enter (khóa không hiện ra, vậy là đúng): " GEMINI_API_KEY
  echo
fi
# Bỏ khoảng trắng dính theo khi dán.
export GEMINI_API_KEY="${GEMINI_API_KEY//[[:space:]]/}"

if [ -z "$BRAVE_API_KEY" ]; then
  read -r -s -p "Dán khóa Brave Search rồi nhấn Enter (chưa có thì chỉ nhấn Enter): " BRAVE_API_KEY
  echo
fi
export BRAVE_API_KEY="${BRAVE_API_KEY//[[:space:]]/}"

if [ -z "$CASSO_APP_ID" ]; then
  read -r -s -p "Dán app_id của Casso rồi nhấn Enter (chưa có thì chỉ nhấn Enter): " CASSO_APP_ID
  echo
fi
if [ -n "$CASSO_APP_ID" ] && [ -z "$CASSO_APP_SECRET" ]; then
  read -r -s -p "Dán app_secret của Casso rồi nhấn Enter: " CASSO_APP_SECRET
  echo
fi
export CASSO_APP_ID="${CASSO_APP_ID//[[:space:]]/}"
export CASSO_APP_SECRET="${CASSO_APP_SECRET//[[:space:]]/}"

if [ -z "$GOOGLE_VISION_KEY" ]; then
  read -r -s -p "Dán khóa Google Vision để tìm ảnh trùng rồi nhấn Enter (chưa có thì chỉ nhấn Enter): " GOOGLE_VISION_KEY
  echo
fi
export GOOGLE_VISION_KEY="${GOOGLE_VISION_KEY//[[:space:]]/}"

if [ -z "$SIGHTENGINE_USER" ]; then
  read -r -s -p "Dán API user của Sightengine để dò ảnh AI rồi nhấn Enter (chưa có thì chỉ nhấn Enter): " SIGHTENGINE_USER
  echo
fi
if [ -n "$SIGHTENGINE_USER" ] && [ -z "$SIGHTENGINE_SECRET" ]; then
  read -r -s -p "Dán API secret của Sightengine rồi nhấn Enter: " SIGHTENGINE_SECRET
  echo
fi
export SIGHTENGINE_USER="${SIGHTENGINE_USER//[[:space:]]/}"
export SIGHTENGINE_SECRET="${SIGHTENGINE_SECRET//[[:space:]]/}"
export SHIELDPAY_INVITE_CODES="${SHIELDPAY_INVITE_CODES:-thu-nghiem}"

echo "Đang thử khóa..."
.venv/bin/python - <<'PY' || exit 1
import io
import re
import sys

from PIL import Image

from shieldpay.shared.providers import AiError, BadAnswer, ask, used_up

picture = io.BytesIO()
Image.new("RGB", (64, 64), "white").save(picture, "PNG")
schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"], "additionalProperties": False}
try:
    ask({"system": "Trả lời theo khuôn JSON.", "prompt": "Ghi ok là true.",
         "images": [picture.getvalue()], "schema": schema})
except BadAnswer:
    print("Khóa dùng được, nhưng AI trả lời thử chưa đúng khuôn. Máy chủ vẫn chạy.")
except AiError as error:
    if error.status == 401 or "API key" in str(error):
        sys.exit(f"Khóa Google chưa đúng. Mã lỗi: {error.status}. Hãy chạy lại lệnh này.")
    if used_up(error):
        print("Đã hết lượt miễn phí. Máy chủ vẫn chạy nhưng AI chưa đọc được ảnh.")
        print("Google có lại lượt vào khoảng 3 giờ chiều (giờ Việt Nam).")
    elif "FREE_TIER_VERIFICATION_REQUIRED" in str(error):
        link = re.search(r"https://aistudio\.google\.com/verify[^\s\"\\]*", str(error))
        sys.exit("Google cần bạn xác minh trước. Mở trang này, bấm Verify device rồi quét mã bằng điện thoại, xong chạy lại lệnh này:\n"
                 + (link[0] if link else "https://aistudio.google.com/projects"))
    elif error.status in (400, 403, 404):
        sys.exit(f"Google không nhận yêu cầu. Hãy chụp lại dòng này:\n{error}")
    else:
        print(f"Chưa thử được khóa vì Google đang bận hoặc mất mạng (mã lỗi: {error.status}). Máy chủ vẫn chạy, chờ vài phút rồi hãy kiểm tra.")
PY

.venv/bin/python - <<'PY'
from shieldpay.phone import websearch

if not websearch.enabled():
    print("Không có khóa Brave. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn, chỉ không tìm trên web. Mục Giá cần người mua tự nhập giá để so.")
else:
    try:
        websearch.search("ShieldPay")
        print("Khóa Brave dùng được.")
    except websearch.SearchError as error:
        if websearch.used_up(error):
            print("Brave đã hết lượt miễn phí tháng này. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn.")
        elif error.status in (401, 403, 422):
            print("Khóa Brave chưa đúng. Muốn dán lại thì nhấn Control + C rồi chạy lại. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn.")
        else:
            print(f"Chưa thử được khóa Brave (mã lỗi: {error.status}). Máy chủ vẫn chạy.")
PY

# Chỉ lấy token để thử khóa, không trừ vào 500 lượt tra tên.
.venv/bin/python - <<'PY'
from shieldpay.bank import names

if not names.enabled():
    print("Không có khóa Casso. Mục STK ngân hàng vẫn chạy, chỉ không tự lấy tên chủ tài khoản.")
else:
    try:
        names.token()
        print("Khóa Casso dùng được.")
    except names.LookupFailed as error:
        if error.status in (400, 401, 403):
            print(f"Khóa Casso chưa đúng ({error}). Muốn dán lại thì nhấn Control + C rồi chạy lại.")
        else:
            print(f"Chưa thử được khóa Casso ({error}). Máy chủ vẫn chạy.")
PY

# Không gọi thử hai dịch vụ này, vì mỗi lần thử trừ vào lượt miễn phí. Khóa sai thì kết quả kiểm tra sẽ báo.
if [ -n "$GOOGLE_VISION_KEY" ]; then
  echo "Đã nhận khóa Google Vision (chưa thử). Máy chủ tự dừng tìm ảnh trước khi hết lượt miễn phí của tháng."
else
  echo "Không có khóa Google Vision. Mục Ảnh/Video vẫn chạy, bạn tự tìm ảnh trùng bằng Google Hình ảnh."
fi
if [ -n "$SIGHTENGINE_USER" ] && [ -n "$SIGHTENGINE_SECRET" ]; then
  echo "Đã nhận khóa Sightengine (chưa thử)."
else
  echo "Không có khóa Sightengine. Mục Ảnh/Video chỉ đọc dấu AI ghi sẵn trong tệp."
fi

echo
echo "XONG. Máy chủ đang chạy. Mã mời: $SHIELDPAY_INVITE_CODES"
echo "Xem bản trang web trên máy này: http://localhost:8000/#ma=${SHIELDPAY_INVITE_CODES%%,*}"
echo "Giữ cửa sổ này mở khi dùng. Muốn dừng thì nhấn Control + C."
echo
exec .venv/bin/python -m uvicorn shieldpay.server:app --port 8000 --no-access-log
