import io
import json
import logging
import sqlite3
import unittest
import urllib.error
from contextlib import closing
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from shieldpay import VERSION
from shieldpay.bank import names
from shieldpay.bank.scoring import RULES, read_answers, score_bank
from shieldpay.phone import websearch
from shieldpay.shared.records import Store
from shieldpay.shared.scoring import InvalidCheck
from tests.test_server import FOLDER, server

# Số, tên và bài trong bộ này đều là bịa. Điểm và mức tính tay từ bảng điểm đã duyệt.
CASES = json.loads(Path(__file__).with_name("mock_banks.json").read_text(encoding="utf-8"))
ACCOUNT, BIN, NAME = "900000000001", "970415", "NGUYEN VAN GIA LAP"

# Chép tay từ bảng Nora duyệt 2026-12-28.
APPROVED = {
    "bank_warning": ("strong", 45), "many_reports": ("strong", 45), "one_report": ("medium", 25),
    "unsure_report": ("medium", 25),   # điều 3 của bản góp ý, Nora duyệt cùng ngày
    "ntrust_warning": ("medium", 25), "name_mismatch": ("medium", 20), "name_partial": ("weak", 10),
    "personal_account": ("weak", 10),
    "bank_unverified": ("medium", 20),   # điều 6 của bản góp ý, Nora duyệt cùng ngày
}


def sent(case):
    seen, signals = set(case["seen"]), {}
    for name, rule in RULES["signals"].items():
        needs = rule.get("needs_any") or rule["needs_all"]
        signals[name] = {"state": "yes" if name in case["yes"] else "no" if seen & set(needs) else "unreadable"}
    return {"photos": {n: "ok" if n in seen else "missing" for n in RULES["photos"]}, "signals": signals}


def reply(data):
    return io.BytesIO(json.dumps(data).encode())


def refuse(status, code):
    return urllib.error.HTTPError("", status, "", {}, reply({"error": code, "message": f"số {ACCOUNT}"}))


TOKEN = {"access_token": "token-gia"}
FOUND = {"code": "00", "desc": "Success", "data": {"accountName": f" {NAME} "}}


class BankTest(unittest.TestCase):
    def setUp(self):
        self.db = str(Path(FOLDER.name) / f"bank-{self._testMethodName}.db")
        for patch in (mock.patch.multiple(server, store=Store(self.db), INVITE_CODES=["ma-thu"], NAMES_PER_DAY=2, SEARCHES_PER_DAY=2),
                      mock.patch.dict("os.environ", CASSO_APP_ID="id-gia", CASSO_APP_SECRET="khoa-gia", BRAVE_API_KEY="khoa-gia"),
                      mock.patch.dict(names._token, value="", until=0.0)):
            patch.start()
            self.addCleanup(patch.stop)
        self.web = TestClient(server.app, headers={"X-Invite-Code": "ma-thu"})

    def casso(self, *answers):
        return mock.patch("urllib.request.urlopen", side_effect=[a if isinstance(a, Exception) else reply(a) for a in answers])

    def name(self, **change):
        return self.web.post("/v1/bank/name", json={"digits": ACCOUNT, "bin": BIN, **change})


class Scoring(BankTest):
    def test_rules_file_matches_approved_table(self):
        self.assertEqual({k: (r["strength"], r["points"]["bank"]) for k, r in RULES["signals"].items()}, APPROVED)

    def test_mock_accounts_match_hand_calculation(self):
        for case in CASES:
            with self.subTest(case["id"]):
                result = score_bank(read_answers(sent(case)))
                self.assertEqual((result["score"], result["level"]), (case["score"], case["level"]))
        self.assertEqual({c["level"] for c in CASES}, set(RULES["levels"]))
        self.assertEqual({s for c in CASES for s in c["yes"]}, set(APPROVED))

    def test_missing_answers_are_named(self):
        advice = score_bank(read_answers(sent({"seen": ["bank_app", "name", "web"], "yes": []})))["advice"][0]
        self.assertEqual(advice, {"title": "Xem thêm", "text": "checkscam.vn."})

    def test_wording_agreed_with_nora(self):
        text = json.dumps(RULES, ensure_ascii=False)
        self.assertNotIn("cũ hay", text)
        self.assertNotIn("12 tháng", text)
        self.assertNotRegex(text.replace("không có nghĩa là an toàn", ""), "(?i)an toàn")

    def test_bad_answers_are_refused(self):
        for bad in ({}, {"photos": {}, "signals": {"bank_warning": {"state": "yes"}}}, {"photos": {"la": "ok"}, "signals": {}}):
            with self.subTest(bad):
                self.assertRaises(InvalidCheck, lambda: score_bank(read_answers(bad)))
                self.assertEqual(self.web.post("/v1/bank/read", json=bad).status_code, 400)

    def test_account_and_name_are_neither_returned_nor_stored(self):
        data = {**sent(CASES[10]), "digits": ACCOUNT, "name": NAME}
        data["signals"]["one_report"]["quote"] = ACCOUNT
        answer = self.web.post("/v1/bank/read", json=data)
        self.assertEqual((answer.status_code, answer.json()["result"]["level"]), (200, "high"))
        self.assertEqual(self.web.post("/v1/bank/records", json={"check": data}).status_code, 201)
        with closing(sqlite3.connect(self.db)) as db:
            rows = str(db.execute("SELECT * FROM records").fetchall())
        self.assertIn('"method": "bank"', rows)
        for secret in (ACCOUNT, NAME):
            self.assertNotIn(secret, answer.text + rows)


class Version(unittest.TestCase):
    def test_extension_asks_for_this_server(self):
        config = (Path(__file__).parents[2] / "ShieldPay" / "config.js").read_text(encoding="utf-8")
        self.assertIn(f"SHIELDPAY_SERVER_VERSION = {VERSION};", config)
        self.assertEqual(TestClient(server.app).post("/v1/version").json(), {"version": VERSION})


class Names(BankTest):
    def test_name_is_found_and_the_token_is_reused(self):
        with self.casso(TOKEN, FOUND, FOUND) as web:
            self.assertEqual([self.name().json() for _ in range(2)], [{"status": "ok", "name": NAME}] * 2)
        first, second, _ = [c.args[0] for c in web.call_args_list]
        self.assertEqual(json.loads(first.data), {"app_id": "id-gia", "app_secret": "khoa-gia"})
        self.assertEqual(json.loads(second.data), {"bin": 970415, "accountNumber": ACCOUNT})
        self.assertEqual(second.get_header("Authorization"), "Bearer token-gia")

    def test_unknown_account_is_not_an_error(self):
        with self.casso(TOKEN, {"code": "42", "desc": "không tồn tại", "data": None}):
            self.assertEqual(self.name().json(), {"status": "none", "name": None})

    def test_sample_name_is_never_shown_as_real(self):
        for answer in ({**FOUND, "isSample": True}, {"code": "00", "data": {"accountName": NAME, "isSample": True}}):
            names._token["until"] = 0.0
            with self.subTest(answer), self.casso(TOKEN, answer):
                self.assertEqual(self.name().json(), {"status": "sample", "name": None})

    def test_expired_token_is_renewed_once(self):
        with self.casso(TOKEN, refuse(401, "invalid_token"), TOKEN, FOUND):
            self.assertEqual(self.name().json()["name"], NAME)
        names._token["until"] = 0.0
        with self.casso(TOKEN, refuse(401, "invalid_token"), TOKEN, refuse(401, "invalid_token")):
            self.assertEqual(self.name().json()["status"], "error")

    def test_problems_have_their_own_status(self):
        cases = [(refuse(429, "quota_exceeded"), "limit"), (refuse(429, "rate_limited"), "error"), (refuse(403, "plan_required"), "error"),
                 (refuse(502, "upstream_unavailable"), "error"), (TimeoutError(), "error"), ({"code": "99", "data": None}, "error"),
                 ({"code": "00", "data": {"accountName": ""}}, "error"), ([], "error")]
        with mock.patch.object(server, "NAMES_PER_DAY", 99):
            for answer, status in cases:
                names._token["until"] = 0.0
                with self.subTest(str(answer)), self.casso(TOKEN, answer):
                    self.assertEqual(self.name().json(), {"status": status, "name": None})

    def test_off_without_a_key_and_daily_limit(self):
        with mock.patch.dict("os.environ", CASSO_APP_SECRET=""):
            self.assertEqual(self.name().json()["status"], "off")
        with self.casso(TOKEN, FOUND, FOUND):
            self.assertEqual([self.name().json()["status"] for _ in range(3)], ["ok", "ok", "limit"])

    def test_nothing_personal_or_secret_is_logged_or_stored(self):
        with self.casso(TOKEN, FOUND, refuse(400, f"bad {ACCOUNT}")), self.assertLogs(server.log, logging.INFO) as logs:
            self.name(), self.name()
        saved = Path(self.db).read_bytes().decode("latin-1")
        for secret in (ACCOUNT, NAME, "khoa-gia", "token-gia"):
            self.assertNotIn(secret, str(logs.output) + saved)

    def test_bad_input_and_code_are_refused(self):
        for bad in ({"digits": "12345"}, {"digits": "1" * 20}, {"digits": 900000000001}, {"digits": "TEN DEP 1"}, {"bin": 970415}, {"bin": "97041"}):
            with self.subTest(bad):
                self.assertEqual(self.name(**bad).status_code, 400)
        for path in ("read", "name", "search"):
            self.assertEqual(self.web.post("/v1/bank/" + path, json={}, headers={"X-Invite-Code": "sai"}).status_code, 401)


class Search(BankTest):
    def test_only_posts_with_this_exact_number(self):
        def post(i, text):
            return {"url": f"https://vidu{i}.vn/bai", "title": f"Tố lừa đảo {i}", "description": text}
        results = [post(1, "STK 9000 0000 0001 Vietcombank"), post(2, f"stk {ACCOUNT}9"), post(3, "stk 84900000000001")]
        with mock.patch.object(websearch, "search", return_value=results) as search:
            answer = self.web.post("/v1/bank/search", json={"digits": ACCOUNT}).json()
        self.assertEqual((answer["status"], [p["url"] for p in answer["posts"]]), ("ok", ["https://vidu1.vn/bai"]))
        search.assert_called_once_with(f'"{ACCOUNT}" lừa đảo')

    def test_wallet_numbers_with_letters_can_be_searched(self):
        wallet = "99ZP24M00012345678"
        post = {"url": "https://vidu.vn/bai", "title": "Tố lừa đảo", "description": f"stk {wallet.lower()} zalopay"}
        with mock.patch.object(websearch, "search", return_value=[post]):
            self.assertEqual(len(self.web.post("/v1/bank/search", json={"digits": wallet}).json()["posts"]), 1)
        self.assertEqual(self.name(digits=wallet).status_code, 400)
        for bad in ("ABCDEFGH", "12345", "123456 OR x", "1" * 26):
            self.assertEqual(self.web.post("/v1/bank/search", json={"digits": bad}).status_code, 400)

    def test_shares_the_daily_searches_with_phone(self):
        with mock.patch.object(websearch, "search", return_value=[]):
            self.web.post("/v1/phone/search", json={"digits": "0900000001", "foreign": False})
            self.assertEqual([self.web.post("/v1/bank/search", json={"digits": ACCOUNT}).json()["status"] for _ in range(2)], ["ok", "limit"])


if __name__ == "__main__":
    unittest.main()
