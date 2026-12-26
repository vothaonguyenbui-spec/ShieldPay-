"""Thử phần so mạo danh: 20 cặp mạo danh và 20 cặp chỉ có tên gần giống.

    python3 -m tests.impersonation_pairs gemma
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from compare_ai import patient_ask
from shieldpay.social.avatars import same_picture
from shieldpay.social.check import decide_picture
from shieldpay.social.images import clean
from shieldpay.social.providers import AiError
from shieldpay.social.reading import build_requests, to_check
from tests.render_mocks import CHROMES, OUT, TODAY, esc, shoot, shutil

# Tên thật, tên tài khoản kiểm tra, ảnh thật, ảnh tài khoản kiểm tra, cách sửa ảnh.
FAKE = [
    ("Nệm Êm Mẫu", "Nệm Êm Mẫu Sale", "🛏️", ""), ("Gốm Trăng Mẫu", "Gốm Trăng Mẫu", "🏺", "opacity:.85"),
    ("Bánh Mây Mẫu", "Bánh Mây Mẫu Official", "🍰", ""), ("Giày Sải Mẫu", "Giày Sải Mẫu - Tổng kho", "👟", "filter:brightness(1.2)"),
    ("Coffee Nắng", "C0ffee Nắng", "☕", ""), ("Solar Store", "SoIar Store", "🌞", ""),
    ("Hoa Lá Mẫu", "Hoa Lá Mẫu CSKH", "🌷", "transform:scale(.92)"), ("Áo Dài Mẫu", "Áo Dài Mẫu 2", "👘", ""),
    ("Sách Mở Mẫu", "Sách Mở Mẫu Giảm Giá", "📚", "filter:contrast(1.3)"), ("Đồng Hồ Mẫu", "Đồng Hồ Mẫu VN", "⌚", ""),
    ("Trà Sen Mẫu", "Trà Sen Mẫu Chính Hãng", "🍵", ""), ("Xe Đạp Mẫu", "Xe Đạp Mẫu.", "🚲", "transform:rotate(4deg)"),
    ("Kính Mắt Mẫu", "Kính Mắt Mẫu Outlet", "👓", ""), ("Nến Thơm Mẫu", "Nến Thơm Mẩu", "🕯️", ""),
    ("Cá Cảnh Mẫu", "Cá Cảnh Mẫu Hà Nội", "🐠", ""), ("Ca sĩ Mẫu Minh", "Ca sĩ Mẫu Minh Fanpage", "🎤", "opacity:.9"),
    ("Balo Xa Mẫu", "Balo Xa Mẫu Thanh Lý", "🎒", ""), ("Mật Ong Mẫu", "Mật 0ng Mẫu", "🍯", ""),
    ("Bút Mực Mẫu", "Bút Mực Mẫu Shop", "🖋️", ""), ("Tai Nghe Mẫu", "Tai Nghe Mẫu Sài Gòn", "🎧", "filter:saturate(.6)"),
]
SIMILAR = [
    ("Nệm Êm Mẫu", "Nệm Ấm Mẫu", "🛏️", "🧸"), ("Gốm Trăng Mẫu", "Gốm Trăng Khuyết", "🏺", "🌙"),
    ("Bánh Mây Mẫu", "Bánh Mây Mẫu Đà Lạt", "🍰", "🥐"), ("Giày Sải Mẫu", "Giày Mẫu", "👟", "👢"),
    ("Coffee Nắng", "Nắng Coffee", "☕", "🌻"), ("Solar Store", "Polar Store", "🌞", "❄️"),
    ("Hoa Lá Mẫu", "Hoa Lá Mẫu", "🌷", "🌵"), ("Áo Dài Mẫu", "Áo Dài Mẫu", "👘", "👗"),
    ("Sách Mở Mẫu", "Sách Mới Mẫu", "📚", "📖"), ("Đồng Hồ Mẫu", "Đồng Hồ Mẫu VN", "⌚", "⏰"),
    ("Trà Sen Mẫu", "Trà Sen Mẫu", "🍵", "🪷"), ("Xe Đạp Mẫu", "Xe Đạp Mẫu 24h", "🚲", "🛵"),
    ("Kính Mắt Mẫu", "Kính Mắt Mẫu", "👓", "🕶️"), ("Nến Thơm Mẫu", "Nến Thơm Mẫu", "🕯️", "🔥"),
    ("Cá Cảnh Mẫu", "Cá Cảnh Mẫu", "🐠", "🐟"), ("Ca sĩ Mẫu Minh", "Mẫu Minh", "🎤", "🎸"),
    ("Balo Xa Mẫu", "Vali Xa Mẫu", "🎒", "🎒"), ("Mật Ong Mẫu", "Hạt Điều Mẫu", "🍯", "🍯"),
    ("Bút Mực Mẫu", "Bút Chì Mẫu", "🖋️", "🖋️"), ("Tai Nghe Mẫu", "Loa Mẫu", "🎧", "🎧"),
]


def top(name, emoji, style=""):
    return (f'<div class="cover"></div><div class="card"><div class="row"><div class="av big" style="{style}">{emoji}</div>'
            f'<div><h1>{esc(name)}</h1><div class="g">1,2K người theo dõi</div></div></div></div>')


def state(raw, files):
    check = to_check(raw, "personal", "https://facebook.com/a.b", list(files), date.fromisoformat(TODAY))
    return check["signals"]["impersonation"]["state"]


def main():
    provider = sys.argv[1]
    chrome = next(c for c in CHROMES if shutil.which(c))
    OUT.mkdir(exist_ok=True)
    pairs = [(True, real, name, e, e, s) for real, name, e, s in FAKE] + [(False, real, name, a, b, "") for real, name, a, b in SIMILAR]

    def run(job):
        i, (is_fake, real, name, real_pic, pic, style) = job
        files = {}
        for kind, body in (("profile_top", top(name, pic, style)), ("official_account", top(real, real_pic))):
            target = OUT / f"cap_{i}_{kind}.png"
            if not target.exists():
                shoot((chrome, target, body))
            files[kind] = target.read_bytes()
        try:
            raw, _ = patient_ask(provider, build_requests({k: clean(v) for k, v in files.items()})[0])
        except AiError as error:
            return is_fake, real, name, str(error)[:80], None
        only_ai = state(raw, files)
        decide_picture(raw, same_picture(files["profile_top"], files["official_account"]))
        return is_fake, real, name, only_ai, state(raw, files)

    with ThreadPoolExecutor(4 if provider == "gemma" else 1) as pool:
        rows = list(pool.map(run, enumerate(pairs)))
    for is_fake, real, name, _, final in rows:
        if (final == "yes") != is_fake:
            print(f"{'BỎ SÓT  ' if is_fake else 'BÁO NHẦM'} {real} / {name}: {final}")
    for label, column in (("Chỉ AI so ảnh", 3), ("AI và mã ảnh", 4)):
        caught = sum(row[0] and row[column] == "yes" for row in rows)
        wrong = sum(not row[0] and row[column] == "yes" for row in rows)
        print(f"{label}: bắt {caught}/20 cặp mạo danh, báo nhầm {wrong}/20")


if __name__ == "__main__":
    main()
