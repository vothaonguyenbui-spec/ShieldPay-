import base64
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

FOLDER = tempfile.TemporaryDirectory()
DB = str(Path(FOLDER.name) / "test.db")
with mock.patch.dict(os.environ, {"SHIELDPAY_INVITE_CODES": "ma-thu", "SHIELDPAY_DB": DB}):
    from shieldpay import server

from fastapi.testclient import TestClient

from shieldpay.shared.providers import AiError
from shieldpay.shared.records import Store
from tests.mocks import PROFILES, to_check

CODE = {"X-Invite-Code": "ma-thu"}
LINK = "https://www.facebook.com/shop.gia.lap"
PHOTO = base64.b64encode(b"anh").decode()
SECRET = "câu trích bí mật"


def confirmed(pid="P06"):
    check = to_check(next(p for p in PROFILES if p["id"] == pid))
    for signal in check["signals"].values():
        signal.update(confirmed_by_buyer=True, quote=SECRET)
    return check


class Server(unittest.TestCase):
    def setUp(self):
        with closing(sqlite3.connect(DB, isolation_level=None)) as db:
            db.execute("DELETE FROM counts")
        self.web = TestClient(server.app, headers=CODE)

    def read(self, **changes):
        return self.web.post("/v1/social/read", json={
            "link": LINK, "account_type": "personal", "photos": {"profile_top": [PHOTO]}, **changes})

    def test_every_command_needs_an_invite_code(self):
        web = TestClient(server.app, headers={"X-Invite-Code": "sai"})
        for method, path in (("POST", "read"), ("POST", "score"), ("POST", "records"), ("PATCH", "records/a"), ("DELETE", "records/a")):
            self.assertEqual(web.request(method, f"/v1/social/{path}", json={}).status_code, 401, path)

    def test_read_returns_signals_and_what_to_ask(self):
        check = to_check(PROFILES[0])
        with mock.patch.object(server, "read_account", return_value=check) as reader:
            answer = self.read().json()
        self.assertEqual(reader.call_args.args[0], {"profile_top": [b"anh"]})
        self.assertEqual({q["id"] for q in answer["questions"]}, set(check["signals"]))
        self.assertIsNone(answer["problem"])

    def test_ai_failure_lets_the_buyer_answer(self):
        with mock.patch.object(server, "read_account", side_effect=AiError("hỏng", 500)):
            answer = self.read().json()
        self.assertEqual((answer["problem"], answer["check"]["read_by"]), ("ai_error", "buyer"))
        self.assertEqual({s["state"] for s in answer["check"]["signals"].values()}, {"unreadable"})
        self.assertEqual(self.web.post("/v1/social/score", json=answer["check"]).json()["level"], "insufficient")

    def test_used_up_free_allocation_is_reported_as_daily_limit(self):
        with mock.patch.object(server, "read_account", side_effect=AiError("GenerateRequestsPerDayPerProjectPerModel-FreeTier", 429)):
            self.assertEqual(self.read().json()["problem"], "daily_limit")

    def test_limits_stop_the_ai(self):
        with mock.patch.object(server, "read_account", return_value=to_check(PROFILES[0])) as reader, \
                mock.patch.object(server, "CHECKS_PER_CODE", 2):
            self.assertEqual([self.read().json()["problem"] for _ in range(3)], [None, None, "code_limit"])
            self.assertEqual(reader.call_count, 2)
        with mock.patch.object(server, "CHECKS_PER_DAY", 2):
            self.assertEqual(self.read().json()["problem"], "daily_limit")

    def test_bad_requests_do_not_use_a_turn(self):
        bad = [
            {"link": "https://example.com/a"}, {"account_type": "khac"}, {"photos": {}},
            {"photos": {"transparency": [PHOTO]}}, {"photos": {"profile_top": ["không phải base64"]}},
            {"photos": {"profile_top": [PHOTO] * 13}}, {"photos": {"profile_top": [5]}},
        ]
        with mock.patch.object(server, "read_account") as reader:
            for changes in bad:
                self.assertEqual(self.read(**changes).status_code, 400, changes)
        reader.assert_not_called()
        with closing(sqlite3.connect(DB, isolation_level=None)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM counts").fetchone()[0], 0)

    def test_too_large_is_refused(self):
        with mock.patch.object(server, "MAX_READ_BYTES", 100):
            self.assertEqual(self.read(photos={"profile_top": ["A" * 200]}).status_code, 413)

    def test_read_scores_at_once_with_unconfirmed_signals_marked(self):
        check = confirmed("P03")
        for signal in check["signals"].values():
            signal["confirmed_by_buyer"] = False
        with mock.patch.object(server, "read_account", return_value=check):
            result = self.read().json()["result"]
        self.assertEqual((result["level"], result["signals"][0]["confirmed_by_buyer"]), ("caution", False))

    def test_only_allowed_fields_are_stored(self):
        check = {**confirmed(), "link": LINK, "name": "Tên Người Bán"}
        made = self.web.post("/v1/social/records", json={"check": check, "edited": ["one_accuser", SECRET]})
        self.assertEqual(made.status_code, 201)
        with closing(sqlite3.connect(DB, isolation_level=None)) as db:
            row = " ".join(map(str, db.execute("SELECT * FROM records WHERE id = ?", (made.json()["id"],)).fetchone()))
        for private in (SECRET, "bí mật", "b\\u00ed m\\u1eadt", "shop.gia.lap", "Người Bán", "ma-thu"):
            self.assertNotIn(private, row)
        self.assertIn('"edited": ["one_accuser"]', row)

    def test_outcome_and_delete(self):
        path = "/v1/social/records/" + self.web.post("/v1/social/records", json={"check": confirmed()}).json()["id"]
        self.assertEqual(self.web.patch(path, json={"outcome": "scammed"}).status_code, 200)
        self.assertEqual(self.web.patch(path, json={"outcome": "khác"}).status_code, 400)
        self.assertEqual(self.web.delete(path).status_code, 200)
        self.assertEqual(self.web.patch(path, json={"outcome": "scammed"}).status_code, 404)

    def test_only_extensions_may_call_from_a_browser(self):
        for origin, allowed in (("chrome-extension://" + "a" * 32, True), ("https://example.com", False)):
            answer = self.web.options("/v1/social/read", headers={
                "Origin": origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-invite-code"})
            self.assertEqual("access-control-allow-origin" in answer.headers, allowed)


class Expiry(unittest.TestCase):
    def test_records_expire_after_twelve_months(self):
        store = Store(str(Path(FOLDER.name) / "old.db"))
        start = date(2026, 1, 1)
        result = server.score_account(confirmed())
        old = store.add(confirmed(), result, [], start)
        store.add(confirmed(), result, [], start + timedelta(days=364))
        self.assertTrue(store.set_outcome(old, "received"))
        store.add(confirmed(), result, [], start + timedelta(days=365))
        self.assertFalse(store.set_outcome(old, "received"))


if __name__ == "__main__":
    unittest.main()
