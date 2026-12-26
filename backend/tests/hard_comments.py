"""Bình luận khó, viết sau khi đã sửa câu hỏi cho AI, để xem AI có hiểu đúng ngoài bộ 35 hồ sơ.

    python3 -m tests.hard_comments gemma

Mỗi trang ghi trước số người thật sự tố người bán này.
"""

import sys
from concurrent.futures import ThreadPoolExecutor

from compare_ai import patient_ask
from shieldpay.social.images import clean
from shieldpay.social.providers import AiError
from shieldpay.social.reading import _said, build_requests
from tests.render_mocks import CHROMES, OUT, avatar, esc, post, shoot, shutil

PAGES = [
    (0, [("An Mẫu", "Có ai từng mua ở đây chưa, có bị lừa không?"), ("Bích Mẫu", "Uy tín nha bạn, mình mua 3 lần rồi")]),
    (0, [("Cường Mẫu", "Dạo này lừa đảo nhiều quá, mua gì cũng sợ"), ("Dung Mẫu", "Shop cho xem hàng trước không ạ")]),
    (0, [("Giang Mẫu", "Bên shop Trăng Mẫu mới lừa đảo, shop này thì ok"), ("Hải Mẫu", "Đã nhận hàng, cảm ơn shop")]),
    (0, [("Khánh Mẫu", "Đặt 10 ngày mới tới, chậm quá trời"), ("Linh Mẫu", "Hàng lỗi một bên, shop đổi lại rồi")]),
    (0, [("My Mẫu", "Giá này rẻ như lừa đảo luôn á, chốt 2 cái"), ("Nam Mẫu", "Ship về Huế bao nhiêu vậy shop")]),
    (0, [("Oanh Mẫu", "Mình tưởng bị lừa mà hôm nay hàng tới rồi, đẹp lắm"), ("Phong Mẫu", "Cho xin giá")]),
    (1, [("Quyên Mẫu", "Ck 800k từ hôm mùng 2 tới giờ chưa thấy hàng, nhắn thì chặn mình luôn"), ("Rin Mẫu", "Còn size L không ạ")]),
    (1, [("Sang Mẫu", "Đồ lừa đảo!!! Né gấp"), ("Trâm Mẫu", "Có thật không bạn?")]),
    (1, [("Uyên Mẫu", "Mình chuyển cọc xong shop khóa máy, ai quen shop này không"), ("Uyên Mẫu", "Tới nay vẫn không trả cọc cho mình")]),
    (2, [("Việt Mẫu", "Nhận tiền xong mất hút"), ("Xuân Mẫu", "Tôi cũng là nạn nhân nè, mất 1tr2")]),
    (2, [("Yến Mẫu", "Scam đó mn ơi, mình mất 300k"), ("Zin Mẫu", "Bữa mình ck xong bị block, đúng là lừa"), ("Ánh Mẫu", "Shop uy tín, giao nhanh")]),
    (1, [("Ân Mẫu", "Hứa giao hoài mà ba tuần rồi không gửi, đòi tiền thì không trả"), ("Bảo Mẫu", "Hàng đẹp, đóng gói kỹ")]),
]


def main():
    provider = sys.argv[1]
    chrome = next(c for c in CHROMES if shutil.which(c))
    OUT.mkdir(exist_ok=True)

    def run(job):
        number, (expected, comments) = job
        rows = "".join(f'<div class="c">{avatar("🙂", "sm")}<div class="b"><b>{esc(n)}</b><div>{esc(t)}</div></div></div>' for n, t in comments)
        target = OUT / f"kho_{number}.png"
        shoot((chrome, target, post("Tiệm Mẫu Giả Lập", "🧦", "2 ngày", "Tất len dày, đủ màu", "🧦") + f'<div class="card"><h2>Bình luận</h2>{rows}</div>'))
        request = build_requests({"comments": clean(target.read_bytes(), 520 if provider == "gemma" else None)})[0]
        try:
            return number, expected, comments, _said(patient_ask(provider, request)[0]["comments"], "accuses_seller")
        except AiError as error:
            return number, expected, comments, str(error)

    right = 0
    with ThreadPoolExecutor(3 if provider == "gemma" else 1) as pool:
        for number, expected, comments, found in pool.map(run, enumerate(PAGES, 1)):
            ok = isinstance(found, list) and len(found) == expected
            right += ok
            print(f"{'ĐÚNG' if ok else 'SAI '} trang {number}: {expected} người tố, AI đọc {found}")
    print(f"\n{provider}: đúng {right}/{len(PAGES)} trang")


if __name__ == "__main__":
    main()
