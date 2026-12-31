"""Lưu phần chấm điểm khi người mua đồng ý, và đếm lượt theo mã mời.

Trên máy thì dùng một tệp SQLite. Trên mạng thì dùng Postgres, xem cloud_records.py. Không có ảnh, tên, link hay câu trích nào ở đây,
và bản ghi không cho biết mã mời nào đã tạo ra nó.
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import date, timedelta

KEEP_RECORDS_DAYS = 365
KEEP_COUNTS_DAYS = 30
OUTCOMES = ("received", "scammed", "not_bought")
EVERYONE = "*"

SCHEMA = """
CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, expires TEXT NOT NULL, data TEXT NOT NULL, outcome TEXT);
CREATE TABLE IF NOT EXISTS counts (day TEXT, code TEXT, used INTEGER NOT NULL, PRIMARY KEY (day, code));
"""


def kept_fields(check: dict, result: dict, edited: list, today: date) -> str:
    """check đã được chấm ra result. Chỉ chép ra những trường được phép lưu."""
    return json.dumps({
        "method": result["method"],
        "account_type": result.get("account_type"),
        "read_by": result["read_by"],
        "rules_version": result["rules_version"],
        "month": today.strftime("%Y-%m"),
        "level": result["level"],
        "score": result["score"],
        "photos": check["photos"],
        "signals": {k: s["state"] for k, s in check["signals"].items()},
        "confirmed": sorted(k for k, s in check["signals"].items() if s.get("confirmed_by_buyer") is True),
        "edited": sorted(set(edited) & set(check["signals"])),
    })


class Store:
    def __init__(self, path: str):
        self.path = path
        with closing(self._open()) as db:
            db.executescript(SCHEMA)

    def _open(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=10, isolation_level=None)

    def _clear_old(self, db: sqlite3.Connection, today: date) -> None:
        db.execute("DELETE FROM records WHERE expires <= ?", (today.isoformat(),))
        db.execute("DELETE FROM counts WHERE day < ?", ((today - timedelta(days=KEEP_COUNTS_DAYS)).isoformat(),))

    def add(self, check: dict, result: dict, edited: list, today: date) -> str:
        record_id = secrets.token_urlsafe(24)
        with closing(self._open()) as db:
            self._clear_old(db, today)
            db.execute("INSERT INTO records VALUES (?, ?, ?, NULL)",
                       (record_id, (today + timedelta(days=KEEP_RECORDS_DAYS)).isoformat(), kept_fields(check, result, edited, today)))
        return record_id

    def set_outcome(self, record_id: str, outcome: str) -> bool:
        with closing(self._open()) as db:
            return db.execute("UPDATE records SET outcome = ? WHERE id = ?", (outcome, record_id)).rowcount == 1

    def delete(self, record_id: str) -> bool:
        with closing(self._open()) as db:
            return db.execute("DELETE FROM records WHERE id = ?", (record_id,)).rowcount == 1

    def take_turn(self, code: str, code_limit: int, total_limit: int, today: date, kind: str = "") -> str | None:
        """Trừ một lượt. Mỗi kind đếm riêng. Trả về "code" hoặc "total" khi giới hạn đó đã hết, và khi đó không trừ."""
        day, code, everyone = today.isoformat(), kind + code, kind + EVERYONE
        with closing(self._open()) as db:
            self._clear_old(db, today)
            db.execute("BEGIN IMMEDIATE")  # hai yêu cầu cùng lúc không được dùng chung lượt cuối
            used = dict(db.execute("SELECT code, used FROM counts WHERE day = ? AND code IN (?, ?)", (day, code, everyone)))
            full = "code" if used.get(code, 0) >= code_limit else "total" if used.get(everyone, 0) >= total_limit else None
            if not full:
                for name in (code, everyone):
                    db.execute("INSERT INTO counts VALUES (?, ?, 1) ON CONFLICT (day, code) DO UPDATE SET used = counts.used + 1", (day, name))
            db.execute("COMMIT")
        return full

    def take_units(self, kind: str, wanted: int, day_limit: int, month_limit: int, today: date) -> int:
        """Trừ nhiều lượt một lúc cho dịch vụ tính theo từng ảnh. Trả về số lượt còn được dùng, từ 0 tới wanted.

        Tháng là mọi ngày còn giữ trong bảng đếm, tức 31 ngày gần nhất, nên không bao giờ ít hơn một tháng thật.
        """
        day, name = today.isoformat(), kind + EVERYONE
        with closing(self._open()) as db:
            self._clear_old(db, today)
            db.execute("BEGIN IMMEDIATE")
            used = dict(db.execute("SELECT day, used FROM counts WHERE code = ?", (name,)))
            given = max(0, min(wanted, day_limit - used.get(day, 0), month_limit - sum(used.values())))
            if given:
                db.execute("INSERT INTO counts VALUES (?, ?, ?) ON CONFLICT (day, code) DO UPDATE SET used = counts.used + excluded.used", (day, name, given))
            db.execute("COMMIT")
        return given


def open_store():
    """Có DATABASE_URL khi chạy trên Render, vì tệp trên máy chủ đó mất mỗi lần máy ngủ."""
    if os.environ.get("DATABASE_URL"):
        from shieldpay.shared.cloud_records import CloudStore
        return CloudStore(os.environ["DATABASE_URL"])
    return Store(os.environ.get("SHIELDPAY_DB", "shieldpay.db"))
