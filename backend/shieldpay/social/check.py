"""Một lượt đọc ảnh, từ các ảnh người mua gửi đến các dấu hiệu chờ họ xác nhận."""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from shieldpay.shared import second_reading
from shieldpay.shared.images import clean
from shieldpay.shared.providers import ask
from shieldpay.social import avatars
from shieldpay.social.reading import build_requests, quotes_in, to_check, username_from_link

# Công tắc của các phần phụ. Tắt một phần không ảnh hưởng phần khác.
USE_SECOND_READING = True
USE_AVATAR_HASH = True
# So hai ảnh đại diện mất tới cả phút trên máy miễn phí của Render. Bỏ qua thì khi AI nói hai ảnh giống nhau, người mua tự so lại.
WEAK_SERVER = os.environ.get("SHIELDPAY_WEAK_SERVER") == "1"

# Ảnh cao hơn mức này được cắt ra để chữ không bị thu nhỏ.
TILE_HEIGHT = 1600


def read_account(files: dict, account_type: str, link: str, today: date) -> dict:
    """files là {tên ảnh: [dữ liệu từng ảnh, từ trên xuống]}.

    Kết quả đưa được vào score_account sau khi người mua xác nhận.
    """
    username_from_link(link)  # báo lỗi link trước khi tốn lượt AI
    whole = {n: [clean(data)[0] for data in images] for n, images in files.items()}
    tiles = {n: [t for data in images for t in clean(data, TILE_HEIGHT)] for n, images in whole.items()}
    raw = {}
    with ThreadPoolExecutor(4) as pool:
        texts = {}
        if USE_SECOND_READING and second_reading.available():
            texts = {n: [pool.submit(second_reading.read_text, data) for data in images] for n, images in whole.items()}
        for part, _ in pool.map(ask, build_requests(tiles)):
            raw.update(part)
        raw = second_reading.cross_check(raw, {n: _join([t.result() for t in parts]) for n, parts in texts.items()}, quotes_in)
    if USE_AVATAR_HASH and {"profile_top", "official_account"} <= set(whole):
        same = None if WEAK_SERVER else avatars.same_picture(whole["profile_top"][0], whole["official_account"][0])
        decide_picture(raw, same)
    return to_check(raw, account_type, link, list(files), today)


def _join(texts: list) -> str | None:
    return None if None in texts else "\n".join(texts)


def decide_picture(raw: dict, same: bool | None) -> None:
    """Mã ảnh đáng tin hơn AI khi nó nói giống. Khi hai bên khác ý thì để người mua tự so."""
    official = raw.get("official_account")
    if not isinstance(official, dict):
        return
    if same:
        official["same_picture"] = "yes"
    elif official.get("same_picture") == "yes":
        official["same_picture"] = "unreadable"
