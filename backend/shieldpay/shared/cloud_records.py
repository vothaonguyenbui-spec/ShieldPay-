"""Store của records.py, nhưng giữ dữ liệu trong Postgres để không mất khi máy chủ trên mạng ngủ hay khởi động lại.

Các lệnh và câu SQL dùng chung với bản SQLite. Ở đây chỉ có phần khác nhau giữa hai loại cơ sở dữ liệu.
Postgres hỏng thì lệnh báo lỗi và dịch vụ tính tiền không được gọi.
"""

from __future__ import annotations

import psycopg

from shieldpay.shared.records import Store

LOCK = 7431  # số tùy chọn, chỉ cần giống nhau ở mọi yêu cầu


class Connection:
    def __init__(self, url: str):
        self.db = psycopg.connect(url, autocommit=True, connect_timeout=10, options="-c statement_timeout=10000")

    def execute(self, sql: str, values: tuple = ()) -> psycopg.Cursor:
        if sql == "BEGIN IMMEDIATE":  # Postgres không có lệnh này, nên xếp hàng bằng một khóa giữ tới COMMIT
            self.db.execute("BEGIN")
            return self.db.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK,))
        return self.db.execute(sql.replace("?", "%s"), values or None)

    executescript = execute

    def close(self) -> None:
        self.db.close()


class CloudStore(Store):
    def _open(self) -> Connection:
        return Connection(self.path)
