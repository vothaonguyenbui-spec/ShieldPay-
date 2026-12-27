"""Câu bán hàng dễ nhầm, để xem AI có phân biệt ép cọc với hướng dẫn thanh toán không.

    python3 -m tests.hard_posts gemma

Mỗi trang ghi trước đáp án: True là có ép cọc, từ chối COD hoặc hối thúc. Mọi câu đều là bịa.
"""

import sys
from concurrent.futures import ThreadPoolExecutor

from compare_ai import patient_ask
from shieldpay.social.images import clean
from shieldpay.social.providers import AiError
from shieldpay.social.reading import _pressure, build_requests
from tests.render_mocks import CHROMES, OUT, post, shoot, shutil

PAGES = [
    (False, "Mình chỉ nhận ck khi đã báo hàng về nha. Hàng lỗi mình hoàn tiền đủ ạ"),
    (False, "Có ship COD toàn quốc, được kiểm hàng trước khi nhận"),
    (False, "Thanh toán: chuyển khoản hoặc tiền mặt khi tới lấy"),
    (False, "Không bán cho bạn nào hay hủy đơn vì số lượng card nhiều, mong mọi người thông cảm"),
    (False, "Còn 5 cái cuối cùng, ai cần nhắn mình nhé"),
    (False, "Cọc hay COD đều được, tùy bạn chọn"),
    (False, "Gom order tới thứ sáu, hàng về mình báo rồi mọi người mới chuyển khoản"),
    (True, "Bắt buộc cọc 70% mới giữ hàng, không cọc mình không trả lời"),
    (True, "Shop không nhận COD, chuyển đủ tiền rồi mới gửi"),
    (True, "Chuyển khoản liền trong 10 phút, không là mình bán cho người khác"),
    (True, "Hàng không cho kiểm, không ship COD nha mọi người"),
    (True, "Giá này chỉ tới 9 giờ tối nay, ck ngay kẻo mất suất"),
]


def main():
    provider = sys.argv[1]
    chrome = next(c for c in CHROMES if shutil.which(c))
    OUT.mkdir(exist_ok=True)

    def run(job):
        number, (expected, text) = job
        target = OUT / f"bai_{number}.png"
        shoot((chrome, target, post("Tiệm Mẫu Giả Lập", "🎴", "3 ngày", "Card và áp phích mới về", "🎴") + post("Tiệm Mẫu Giả Lập", "🎴", "5 ngày", text, "🎴")))
        request = build_requests({"recent_posts": clean(target.read_bytes(), 520 if provider == "gemma" else None)})[0]
        try:
            part = patient_ask(provider, request)[0]["recent_posts"]
            return number, expected, text, _pressure(part)["state"], part.get("pressure")
        except AiError as error:
            return number, expected, text, "lỗi", str(error)[:200]

    right = 0
    with ThreadPoolExecutor(3 if provider == "gemma" else 1) as pool:
        for number, expected, text, state, answer in pool.map(run, enumerate(PAGES, 1)):
            ok = state == ("yes" if expected else "no")
            right += ok
            print(f"{'ĐÚNG' if ok else 'SAI '} trang {number}: {text} -> {answer}")
    print(f"\n{provider}: đúng {right}/{len(PAGES)} trang")


if __name__ == "__main__":
    main()
