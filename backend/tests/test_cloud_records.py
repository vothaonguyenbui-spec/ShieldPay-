"""CloudStore phải đếm và lưu giống hệt Store. Cần một Postgres để thử và psycopg, không có thì bỏ qua:

docker run -d --network host -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine
SHIELDPAY_TEST_DB=postgresql://postgres@127.0.0.1/postgres python -m unittest tests.test_cloud_records

Các bảng records và counts trong cơ sở dữ liệu đó bị xóa trước mỗi lần thử.
"""
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

from shieldpay.shared.records import Store

DAY = date(2026, 12, 31)
RESULT = {"method": "social", "read_by": "ai", "rules_version": "1", "level": "high", "score": 45}
CHECK = {"photos": {"about": "ok"}, "signals": {"one_accuser": {"state": "yes", "confirmed_by_buyer": True, "quote": "câu bí mật"}}}


@unittest.skipUnless(os.environ.get("SHIELDPAY_TEST_DB"), "cần Postgres để thử")
class Cloud(unittest.TestCase):
    def setUp(self):
        from shieldpay.shared.cloud_records import CloudStore, Connection
        url = os.environ["SHIELDPAY_TEST_DB"]
        with closing(Connection(url)) as db:
            db.execute("DROP TABLE IF EXISTS records, counts")
        self.cloud = CloudStore(url)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.local = Store(str(Path(folder.name) / "a.db"))

    def both(self, command, *args, **more):
        cloud, local = (getattr(store, command)(*args, **more) for store in (self.cloud, self.local))
        self.assertEqual(cloud, local, (command, args))
        return cloud

    def test_turns_match_the_local_store(self):
        got = [self.both("take_turn", code, 2, 3, DAY + timedelta(days=later), kind=kind)
               for code, later, kind in [("a", 0, ""), ("a", 0, ""), ("a", 0, ""), ("b", 0, ""), ("b", 0, ""), ("b", 0, "web:"), ("a", 1, "")]]
        self.assertEqual(got, [None, None, "code", None, "total", None, None])

    def test_units_match_the_local_store(self):
        got = [self.both("take_units", "p:", wanted, 30, 70, DAY + timedelta(days=later))
               for wanted, later in [(6, 0), (30, 0), (1, 0), (30, 1), (30, 2), (5, 30), (6, 31), (1, 32)]]
        self.assertEqual(got[:6], [6, 24, 0, 30, 10, 0])
        self.assertGreater(got[6], 0)

    def test_two_requests_never_share_the_last_turn(self):
        with ThreadPoolExecutor(8) as pool:
            got = list(pool.map(lambda _: self.cloud.take_units("p:", 1, 5, 5, DAY), range(8)))
        self.assertEqual(sum(got), 5)

    def test_counts_survive_a_restart(self):
        self.cloud.take_units("p:", 5, 5, 5, DAY)
        self.assertEqual(type(self.cloud)(self.cloud.path).take_units("p:", 1, 5, 5, DAY), 0)

    def test_records(self):
        old = self.cloud.add(CHECK, RESULT, ["one_accuser", "khác"], DAY - timedelta(days=366))
        new = self.cloud.add(CHECK, RESULT, ["one_accuser", "khác"], DAY)
        self.assertFalse(self.cloud.set_outcome(old, "scammed"))
        self.assertTrue(self.cloud.set_outcome(new, "scammed"))
        with closing(self.cloud._open()) as db:
            [(data, outcome)] = db.execute("SELECT data, outcome FROM records")
        self.assertEqual(outcome, "scammed")
        self.assertIn('"edited": ["one_accuser"]', data)
        self.assertNotIn("quote", data)
        self.assertTrue(self.cloud.delete(new))
        self.assertFalse(self.cloud.set_outcome(new, "scammed"))


if __name__ == "__main__":
    unittest.main()
