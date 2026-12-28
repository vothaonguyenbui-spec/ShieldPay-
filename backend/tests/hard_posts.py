"""Câu bán hàng dễ nhầm, để xem AI có phân biệt từ chối COD, hối thúc với hướng dẫn thanh toán không.

    python3 -m tests.hard_posts

Mỗi trang ghi trước đáp án: True là có từ chối COD hoặc hối thúc. Chỉ đòi cọc thì là False. Mọi câu đều là bịa.
"""

from concurrent.futures import ThreadPoolExecutor

from compare_ai import patient_ask
from shieldpay.social.check import TILE_HEIGHT
from shieldpay.shared.images import clean
from shieldpay.shared.providers import AiError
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
    (False, "Bắt buộc cọc 70% mới giữ hàng, không cọc mình không trả lời"),
    (True, "Shop không nhận COD, cọc trước 50% rồi mới gửi"),
    (True, "Chuyển khoản liền trong 10 phút, không là mình bán cho người khác"),
    (True, "Hàng không cho kiểm, không ship COD nha mọi người"),
    (True, "Giá này chỉ tới 9 giờ tối nay, ck ngay kẻo mất suất"),
]


def main():
    chrome = next(c for c in CHROMES if shutil.which(c))
    OUT.mkdir(exist_ok=True)

    def run(job):
        number, (expected, text) = job
        target = OUT / f"bai_{number}.png"
        shoot((chrome, target, post("Tiệm Mẫu Giả Lập", "🎴", "3 ngày", "Card và áp phích mới về", "🎴") + post("Tiệm Mẫu Giả Lập", "🎴", "5 ngày", text, "🎴")))
        request = build_requests({"recent_posts": clean(target.read_bytes(), TILE_HEIGHT)})[0]
        try:
            part = patient_ask(request)[0]["recent_posts"]
            return number, expected, text, _pressure(part)["state"], part.get("pressure")
        except AiError as error:
            return number, expected, text, "lỗi", str(error)[:200]

    right = 0
    with ThreadPoolExecutor(2) as pool:
        for number, expected, text, state, answer in pool.map(run, enumerate(PAGES, 1)):
            ok = state == ("yes" if expected else "no")
            right += ok
            print(f"{'ĐÚNG' if ok else 'SAI '} trang {number}: {text} -> {answer}")
    print(f"\nĐúng {right}/{len(PAGES)} trang")


if __name__ == "__main__":
    main()
