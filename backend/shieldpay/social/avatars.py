"""So ảnh đại diện của hai trang bằng mã ảnh, không cần AI."""

from __future__ import annotations

import io

import cv2
import imagehash
import numpy as np
from PIL import Image

# Trên bộ ảnh giả lập, cùng một hình cách nhau tối đa 12, hai hình khác nhau cách ít nhất 18.
SAME_DISTANCE = 15


def same_picture(first: bytes, second: bytes) -> bool | None:
    """None khi không tìm thấy ảnh đại diện trong một trong hai ảnh."""
    faces = [find_avatar(image) for image in (first, second)]
    if None in faces:
        return None
    return imagehash.phash(faces[0]) - imagehash.phash(faces[1]) <= SAME_DISTANCE


def find_avatar(data: bytes) -> Image.Image | None:
    """Ảnh đại diện là hình tròn rõ nhất ở đầu trang. Trả về phần vuông nằm gọn bên trong."""
    image = Image.open(io.BytesIO(data)).convert("RGB")
    gray = cv2.medianBlur(np.array(image.convert("L")), 5)
    shortest = min(gray.shape)
    circles = cv2.HoughCircles(
        gray, cv2.HOUGH_GRADIENT, dp=1.2, minDist=shortest // 8,
        param1=100, param2=45, minRadius=shortest // 16, maxRadius=shortest // 4,
    )
    if circles is None:
        return None
    x, y, radius = circles[0][0]  # OpenCV xếp hình tròn rõ nhất lên đầu
    # Bỏ viền và nền chung ở mép, vì chúng làm hai hình khác nhau trông giống nhau.
    half = radius * 0.68
    return image.crop((int(x - half), int(y - half), int(x + half), int(y + half)))
