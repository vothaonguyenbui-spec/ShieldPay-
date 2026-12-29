"""Chuẩn bị ảnh trước khi gửi ra ngoài: thu nhỏ, bỏ thông tin ẩn, nén JPEG."""

from __future__ import annotations

import io

from PIL import Image

from shieldpay.shared.images import clean

MAX_SIDE = 1400


def to_jpeg(data: bytes) -> bytes:
    image = Image.open(io.BytesIO(clean(data)[0]))
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=92)
    return out.getvalue()
