"""CloudStore phải đếm và lưu giống hệt Store. Cần Firestore giả lập của Google và google-cloud-firestore, không có thì bỏ qua:

docker run -d --network host google/cloud-sdk:emulators gcloud emulators firestore start --host-port=127.0.0.1:8085
FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 python -m unittest tests.test_cloud_records
"""
import os
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

from shieldpay.shared.records import Store

DAY = date(2026, 12, 31)
RESULT = {"method": "social", "read_by": "ai", "rules_version": "1", "level": "high", "score": 45}
CHECK = {"photos": {"about": "ok"}, "signals": {"one_accuser": {"state": "yes", "confirmed_by_buyer": True, "quote": "câu bí mật"}}}


@unittest.skipUnless(os.environ.get("FIRESTORE_EMULATOR_HOST"), "cần Firestore giả lập")
class Cloud(unittest.TestCase):
    def setUp(self):
        from google.auth.credentials import AnonymousCredentials
        from google.cloud import firestore

        from shieldpay.shared.cloud_records import CloudStore
        self.cloud = CloudStore(firestore.Client(project="thu-" + uuid.uuid4().hex[:8], credentials=AnonymousCredentials()))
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

    def test_records(self):
        old = self.cloud.add(CHECK, RESULT, ["one_accuser", "khác"], DAY - timedelta(days=366))
        new = self.cloud.add(CHECK, RESULT, ["one_accuser", "khác"], DAY)
        self.assertFalse(self.cloud.set_outcome(old, "scammed"))
        self.assertTrue(self.cloud.set_outcome(new, "scammed"))
        kept = self.cloud.records.document(new).get().to_dict()
        self.assertEqual(kept["outcome"], "scammed")
        self.assertIn('"edited": ["one_accuser"]', kept["data"])
        self.assertNotIn("quote", kept["data"])
        self.cloud.delete(new)
        self.assertFalse(self.cloud.set_outcome(new, "scammed"))


if __name__ == "__main__":
    unittest.main()
