"""Xử lý lại ảnh trước khi gửi cho AI."""

from __future__ import annotations

import io

from PIL import Image, ImageOps

MAX_PIXELS = 40_000_000
OVERLAP = 80


class BadImage(ValueError):
    pass


def clean(data: bytes, tile_height: int | None = None) -> list:
    """Trả về ảnh PNG không còn thông tin ẩn như vị trí chụp.

    Một số AI thu nhỏ ảnh cao nên đọc sai dấu tiếng Việt. Khi có tile_height, ảnh
    cao được cắt thành các đoạn chồng lên nhau một chút để không mất dòng nào.
    """
    try:
        image = Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP"))
        if image.width * image.height > MAX_PIXELS:
            raise BadImage("Ảnh quá lớn")
        image = ImageOps.exif_transpose(image).convert("RGB")
    except (OSError, SyntaxError, Image.DecompressionBombError):
        raise BadImage("Chỉ nhận ảnh PNG, JPEG hoặc WebP") from None

    height = image.height
    if not tile_height or height <= tile_height + OVERLAP:
        tops, tile_height = [0], height
    else:
        tops = [*range(0, height - tile_height, tile_height - OVERLAP), height - tile_height]
    parts = []
    for top in tops:
        out = io.BytesIO()
        plain = Image.new("RGB", (image.width, tile_height))
        plain.paste(image.crop((0, top, image.width, top + tile_height)))
        plain.save(out, "PNG", compress_level=2)  # nén nhẹ nhanh gấp đôi, ảnh vẫn y nguyên; máy chủ miễn phí rất yếu
        parts.append(out.getvalue())
    return parts
