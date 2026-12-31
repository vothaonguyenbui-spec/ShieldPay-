"""Chuẩn bị mọi thứ rồi chạy máy chủ ShieldPay trên Windows. Bấm đúp vào chay_tren_windows.bat, đừng chạy thẳng tệp này.

Làm cùng việc với run_server.sh của Mac: thêm hay bỏ khóa ở một tệp thì sửa cả tệp kia.
Các khóa chỉ nằm trong cửa sổ đang chạy, không ghi ra tệp nào.
"""

from __future__ import annotations

import os
import re
import socket
import subprocess
import sys
import venv
from getpass import getpass
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENV_PYTHON = HERE / ".venv" / "Scripts" / "python.exe"
PORT = 8000
CTRL_V = "\x16"


def prepare() -> None:
    """Chạy bằng Python của máy: tạo .venv và cài thư viện vào đó."""
    if not _works(VENV_PYTHON):
        # .venv chép từ máy khác, hoặc Python cũ đã bị gỡ, thì phải tạo lại từ đầu.
        venv.create(HERE / ".venv", clear=True, with_pip=True)
    print("Đang chuẩn bị thư viện, lần đầu mất vài phút...", flush=True)
    done = subprocess.run([str(VENV_PYTHON), "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                           "-r", str(HERE / "requirements.txt")])
    if done.returncode:
        sys.exit("Không cài được thư viện. Hãy chụp lại phần báo lỗi ở trên.")


def _works(python: Path) -> bool:
    try:
        return subprocess.run([str(python), "-c", ""], capture_output=True).returncode == 0
    except OSError:
        return False


def ask_key(name: str, question: str) -> None:
    """Khóa đã có trong biến môi trường thì không hỏi."""
    value = os.environ.get(name, "")
    while not value:
        value = getpass(question)
        if CTRL_V not in value:
            break
        print("Cửa sổ này không nhận Ctrl + V. Hãy bấm chuột phải để dán.")
        value = ""
    # Bỏ khoảng trắng dính theo khi dán.
    os.environ[name] = re.sub(r"\s", "", value)


def ask_keys() -> None:
    skip = "(chưa có thì chỉ nhấn Enter)"
    print("Dán khóa bằng chuột phải rồi nhấn Enter. Khóa không hiện ra, vậy là đúng.")
    ask_key("GEMINI_API_KEY", "Khóa Google: ")
    ask_key("BRAVE_API_KEY", f"Khóa Brave Search {skip}: ")
    ask_key("CASSO_APP_ID", f"app_id của Casso {skip}: ")
    if os.environ["CASSO_APP_ID"]:
        ask_key("CASSO_APP_SECRET", "app_secret của Casso: ")
    ask_key("GOOGLE_VISION_KEY", f"Khóa Google Vision để tìm ảnh trùng {skip}: ")
    ask_key("SIGHTENGINE_USER", f"API user của Sightengine để dò ảnh AI {skip}: ")
    if os.environ["SIGHTENGINE_USER"]:
        ask_key("SIGHTENGINE_SECRET", "API secret của Sightengine: ")


def try_gemini() -> None:
    import io

    from PIL import Image

    from shieldpay.shared.providers import AiError, BadAnswer, ask, used_up

    picture = io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(picture, "PNG")
    schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"], "additionalProperties": False}
    try:
        ask({"system": "Trả lời theo khuôn JSON.", "prompt": "Ghi ok là true.",
             "images": [picture.getvalue()], "schema": schema})
        print("Khóa Google dùng được.")
    except BadAnswer:
        print("Khóa dùng được, nhưng AI trả lời thử chưa đúng khuôn. Máy chủ vẫn chạy.")
    except AiError as error:
        if error.status == 401 or "API key" in str(error):
            sys.exit(f"Khóa Google chưa đúng. Mã lỗi: {error.status}. Hãy đóng cửa sổ này rồi bấm đúp lại chay_tren_windows.bat.")
        if used_up(error):
            print("Đã hết lượt miễn phí. Máy chủ vẫn chạy nhưng AI chưa đọc được ảnh.")
            print("Google có lại lượt vào khoảng 3 giờ chiều (giờ Việt Nam).")
        elif "FREE_TIER_VERIFICATION_REQUIRED" in str(error):
            link = re.search(r"https://aistudio\.google\.com/verify[^\s\"\\]*", str(error))
            sys.exit("Google cần bạn xác minh trước. Mở trang này, bấm Verify device rồi quét mã bằng điện thoại, xong bấm đúp lại chay_tren_windows.bat:\n"
                     + (link[0] if link else "https://aistudio.google.com/projects"))
        elif error.status in (400, 403, 404):
            sys.exit(f"Google không nhận yêu cầu. Hãy chụp lại dòng này:\n{error}")
        else:
            print(f"Chưa thử được khóa vì Google đang bận hoặc mất mạng (mã lỗi: {error.status}). Máy chủ vẫn chạy, chờ vài phút rồi hãy kiểm tra.")


def try_brave() -> None:
    from shieldpay.phone import websearch

    if not websearch.enabled():
        print("Không có khóa Brave. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn, chỉ không tìm trên web. Mục Giá cần người mua tự nhập giá để so.")
        return
    try:
        websearch.search("ShieldPay")
        print("Khóa Brave dùng được.")
    except websearch.SearchError as error:
        if websearch.used_up(error):
            print("Brave đã hết lượt miễn phí tháng này. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn.")
        elif error.status in (401, 403, 422):
            print("Khóa Brave chưa đúng. Muốn dán lại thì đóng cửa sổ này rồi bấm đúp lại chay_tren_windows.bat. Mục SĐT và STK ngân hàng vẫn tra checkscam.vn.")
        else:
            print(f"Chưa thử được khóa Brave (mã lỗi: {error.status}). Máy chủ vẫn chạy.")


def try_casso() -> None:
    """Chỉ lấy token để thử khóa, không trừ vào 500 lượt tra tên."""
    from shieldpay.bank import names

    if not names.enabled():
        print("Không có khóa Casso. Mục STK ngân hàng vẫn chạy, chỉ không tự lấy tên chủ tài khoản.")
        return
    try:
        names.token()
        print("Khóa Casso dùng được.")
    except names.LookupFailed as error:
        if error.status in (400, 401, 403):
            print(f"Khóa Casso chưa đúng ({error}). Muốn dán lại thì đóng cửa sổ này rồi bấm đúp lại chay_tren_windows.bat.")
        else:
            print(f"Chưa thử được khóa Casso ({error}). Máy chủ vẫn chạy.")


def say_image_keys() -> None:
    """Không gọi thử hai dịch vụ này, vì mỗi lần thử trừ vào lượt miễn phí. Khóa sai thì kết quả kiểm tra sẽ báo."""
    if os.environ.get("GOOGLE_VISION_KEY"):
        print("Đã nhận khóa Google Vision (chưa thử). Máy chủ tự dừng tìm ảnh trước khi hết lượt miễn phí của tháng.")
    else:
        print("Không có khóa Google Vision. Mục Ảnh/Video vẫn chạy, bạn tự tìm ảnh trùng bằng Google Hình ảnh.")
    if os.environ.get("SIGHTENGINE_USER") and os.environ.get("SIGHTENGINE_SECRET"):
        print("Đã nhận khóa Sightengine (chưa thử).")
    else:
        print("Không có khóa Sightengine. Mục Ảnh/Video chỉ đọc dấu AI ghi sẵn trong tệp.")


def already_running() -> bool:
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", PORT)) == 0


def serve() -> None:
    """Chạy bằng Python trong .venv: hỏi khóa, thử khóa, rồi mở máy chủ."""
    if already_running():
        sys.exit("Máy chủ đang chạy ở một cửa sổ khác rồi. Muốn chạy lại thì đóng cửa sổ kia trước.")
    import certifi
    import uvicorn

    os.environ.setdefault("SSL_CERT_FILE", certifi.where())
    ask_keys()
    if not os.environ.get("SHIELDPAY_INVITE_CODES"):
        os.environ["SHIELDPAY_INVITE_CODES"] = "thu-nghiem"
    print("Đang thử khóa...", flush=True)
    try_gemini()
    try_brave()
    try_casso()
    say_image_keys()
    print(f"\nXONG. Máy chủ đang chạy. Mã mời: {os.environ['SHIELDPAY_INVITE_CODES']}")
    print(f"Xem bản trang web trên máy này: http://localhost:{PORT}/#ma={os.environ['SHIELDPAY_INVITE_CODES'].split(',')[0]}")
    print("Giữ cửa sổ này mở khi dùng. Muốn dừng thì đóng cửa sổ.\n", flush=True)
    uvicorn.run("shieldpay.server:app", port=PORT, access_log=False)


if __name__ == "__main__":
    os.chdir(HERE)
    try:
        prepare() if sys.argv[1:] == ["prepare"] else serve()
    except KeyboardInterrupt:
        sys.exit("Đã dừng.")
