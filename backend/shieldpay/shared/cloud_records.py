"""Cùng các lệnh như Store trong records.py, nhưng giữ dữ liệu trong Google Firestore để không mất khi máy chủ ngủ.

Mọi số đếm nằm trong một tài liệu {ngày: {tên: số lượt}}, đọc và ghi trong một giao dịch nên hai yêu cầu cùng lúc
không dùng chung lượt cuối. Đủ cho một nhóm thử nhỏ; Firestore chỉ chịu khoảng một lần ghi mỗi giây vào một tài liệu.
Firestore hỏng thì lệnh báo lỗi và dịch vụ tính tiền không được gọi.
"""

from __future__ import annotations

import os
import secrets
import threading
from datetime import date, timedelta

from google.api_core.exceptions import NotFound
from google.cloud import firestore

from shieldpay.shared.records import EVERYONE, KEEP_COUNTS_DAYS, KEEP_RECORDS_DAYS, kept_fields

TIMEOUT_SECONDS = 10


class CloudStore:
    def __init__(self, client=None):
        self.db = client or firestore.Client(database=os.environ.get("SHIELDPAY_FIRESTORE", "shieldpay"))
        self.records = self.db.collection("records")
        self.counts = self.db.collection("counts").document("all")
        # Các yêu cầu trong cùng máy chủ xếp hàng, vì nhiều giao dịch cùng lúc trên một tài liệu sẽ bị Firestore từ chối.
        self.turn = threading.Lock()

    def _count(self, today: date, change):
        """Đưa {ngày: {tên: số}} cho change sửa tại chỗ, rồi ghi lại nếu có đổi. Trả về kết quả của change."""
        oldest = (today - timedelta(days=KEEP_COUNTS_DAYS)).isoformat()

        @firestore.transactional
        def run(transaction):
            saved = self.counts.get(transaction=transaction, timeout=TIMEOUT_SECONDS).to_dict() or {}
            days = {day: dict(used) for day, used in saved.items() if day >= oldest}
            answer = change(days)
            if days != saved:
                transaction.set(self.counts, days)
            return answer

        with self.turn:
            return run(self.db.transaction())

    def take_turn(self, code: str, code_limit: int, total_limit: int, today: date, kind: str = "") -> str | None:
        mine, everyone = kind + code, kind + EVERYONE

        def change(days: dict) -> str | None:
            used = days.get(today.isoformat(), {})
            if used.get(mine, 0) >= code_limit:
                return "code"
            if used.get(everyone, 0) >= total_limit:
                return "total"
            for name in (mine, everyone):
                used[name] = used.get(name, 0) + 1
            days[today.isoformat()] = used
            return None

        return self._count(today, change)

    def take_units(self, kind: str, wanted: int, day_limit: int, month_limit: int, today: date) -> int:
        name = kind + EVERYONE

        def change(days: dict) -> int:
            used = days.get(today.isoformat(), {})
            month = sum(day.get(name, 0) for day in days.values())
            given = max(0, min(wanted, day_limit - used.get(name, 0), month_limit - month))
            if given:
                used[name] = used.get(name, 0) + given
                days[today.isoformat()] = used
            return given

        return self._count(today, change)

    def add(self, check: dict, result: dict, edited: list, today: date) -> str:
        self._clear_old(today)
        record_id = secrets.token_urlsafe(24)
        self.records.document(record_id).set({
            "expires": (today + timedelta(days=KEEP_RECORDS_DAYS)).isoformat(),
            "data": kept_fields(check, result, edited, today),
            "outcome": None,
        }, timeout=TIMEOUT_SECONDS)
        return record_id

    def _clear_old(self, today: date) -> None:
        old = self.records.where(filter=firestore.FieldFilter("expires", "<=", today.isoformat())).limit(50)
        for record in old.stream(timeout=TIMEOUT_SECONDS):
            record.reference.delete(timeout=TIMEOUT_SECONDS)

    def set_outcome(self, record_id: str, outcome: str) -> bool:
        try:
            self.records.document(record_id).update({"outcome": outcome}, timeout=TIMEOUT_SECONDS)
        except NotFound:
            return False
        return True

    def delete(self, record_id: str) -> None:
        self.records.document(record_id).delete(timeout=TIMEOUT_SECONDS)
