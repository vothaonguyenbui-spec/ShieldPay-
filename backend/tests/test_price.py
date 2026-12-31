import json
import logging
import shutil
import sqlite3
import subprocess
import unittest
from contextlib import closing
from itertools import product
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from shieldpay.phone import websearch
from shieldpay.price.scoring import RULES, read_answers, score_price
from shieldpay.shared.records import Store
from shieldpay.shared.scoring import InvalidCheck
from tests.test_server import FOLDER, server

# Món, shop và giá đều là bịa. middle, percent, yes, score và level tính tay. Phần so giá chạy trong tiện ích,
# nên price_compare.mjs thử phần đó trên cùng các ca này.
HERE = Path(__file__).parent
CASES = json.loads((HERE / "mock_prices.json").read_text(encoding="utf-8"))
ITEM, PRICE = "Album Bong Xinh ver 2", 412_345

# Mình chọn theo những điều Nora đã chốt ngày 2026-12-28, Nora chưa xem từng con số.
CHOSEN = {"far_below": ("medium", 25), "below": ("weak", 10)}


def sent(case):
    known = case["level"] != "insufficient"
    return {"photos": {"reference": "ok" if known else "missing"},
            "signals": {s: {"state": "unreadable" if not known else "yes" if s in case["yes"] else "no"} for s in RULES["signals"]}}


def page(i, price):
    return {"url": f"https://shop-{i}.vn/album", "title": f"{ITEM} chính hãng", "description": f"Giá {price}đ"}


class PriceTest(unittest.TestCase):
    def setUp(self):
        self.db = str(Path(FOLDER.name) / f"price-{self._testMethodName}.db")
        for patch in (mock.patch.multiple(server, store=Store(self.db), INVITE_CODES=["ma-thu"], SEARCHES_PER_DAY=2),
                      mock.patch.dict("os.environ", BRAVE_API_KEY="khoa-gia")):
            patch.start()
            self.addCleanup(patch.stop)
        self.web = TestClient(server.app, headers={"X-Invite-Code": "ma-thu"})

    def search(self, **change):
        return self.web.post("/v1/price/search", json={"product": ITEM, "kind": "new", **change})


class Scoring(PriceTest):
    def test_rules_file_matches_the_chosen_table(self):
        self.assertEqual({k: (r["strength"], r["points"]["price"]) for k, r in RULES["signals"].items()}, CHOSEN)

    def test_mock_prices_match_hand_calculation(self):
        for case in CASES:
            with self.subTest(case["id"]):
                result = score_price(read_answers(sent(case)))
                self.assertEqual((result["score"], result["level"]), (case["score"], case["level"]))
        self.assertEqual({c["level"] for c in CASES}, set(RULES["levels"]))

    def test_price_alone_is_never_red(self):
        for states in product(("yes", "no", "unreadable"), repeat=len(CHOSEN)):
            check = {"photos": {"reference": "ok"}, "signals": {s: {"state": state} for s, state in zip(CHOSEN, states)}}
            self.assertNotEqual(score_price(check)["level"], "high")

    def test_missing_price_is_named(self):
        advice = score_price(read_answers(sent(CASES[-1])))["advice"][0]
        self.assertEqual(advice["title"], "Nhập thêm")

    def test_never_says_safe(self):
        text = json.dumps(RULES, ensure_ascii=False).replace("không có nghĩa là an toàn", "")
        self.assertNotRegex(text, "(?i)an toàn")

    def test_bad_answers_are_refused(self):
        for bad in ({}, {"photos": {}, "signals": {"below": {"state": "yes"}}}, {"photos": {"la": "ok"}, "signals": {}}):
            with self.subTest(bad):
                self.assertRaises(InvalidCheck, lambda: score_price(read_answers(bad)))
                self.assertEqual(self.web.post("/v1/price/read", json=bad).status_code, 400)

    def test_item_and_price_are_neither_returned_nor_stored(self):
        data = {**sent(CASES[0]), "product": ITEM, "price": PRICE}
        data["signals"]["far_below"]["quote"] = ITEM
        answer = self.web.post("/v1/price/read", json=data)
        self.assertEqual((answer.status_code, answer.json()["result"]["level"]), (200, "caution"))
        self.assertEqual(self.web.post("/v1/price/records", json={"check": data}).status_code, 201)
        with closing(sqlite3.connect(self.db)) as db:
            rows = str(db.execute("SELECT * FROM records").fetchall())
        self.assertIn('"method": "price"', rows)
        for secret in (ITEM, str(PRICE)):
            self.assertNotIn(secret, answer.text + rows)


@unittest.skipUnless(shutil.which("node"), "cần Node để chạy mã của tiện ích")
class Comparing(unittest.TestCase):
    def test_reading_money_and_comparing(self):
        done = subprocess.run(["node", str(HERE / "price_compare.mjs")], capture_output=True, text=True)
        self.assertEqual(0, done.returncode, done.stderr)


class Search(PriceTest):
    def test_found_prices_are_returned(self):
        with mock.patch.object(websearch, "read_pages", return_value=[page(1, "450.000"), page(2, "470.000"), page(3, "480.000")]) as search:
            answer = self.search(product=f"{ITEM} 0900000001 https://facebook.com/x").json()
        self.assertEqual((answer["status"], [p["price"] for p in answer["posts"]]), ("ok", [450_000, 470_000, 480_000]))
        search.assert_called_once_with(f"{ITEM} giá")

    def test_shares_the_daily_searches(self):
        enough = [page(i, "450.000") for i in range(3)]
        with mock.patch.object(websearch, "search", return_value=[]), mock.patch.object(websearch, "read_pages", return_value=enough):
            self.web.post("/v1/phone/search", json={"digits": "0900000001", "foreign": False})
            self.assertEqual([self.search().json()["status"] for _ in range(2)], ["ok", "limit"])

    def test_the_second_search_also_takes_a_turn(self):
        with mock.patch.object(websearch, "search", return_value=[page(2, "470.000")]) as search, mock.patch.object(websearch, "read_pages", return_value=[page(1, "450.000")]):
            self.assertEqual(len(self.search().json()["posts"]), 2)
            self.assertEqual(self.search().json()["status"], "limit")
        search.assert_called_once()

    def test_off_without_a_key_and_errors(self):
        with mock.patch.dict("os.environ", BRAVE_API_KEY=""):
            self.assertEqual(self.search().json(), {"status": "off", "posts": []})
        broken = {"side_effect": websearch.SearchError(500, "INTERNAL")}
        with mock.patch.object(websearch, "search", **broken), mock.patch.object(websearch, "read_pages", **broken):
            self.assertEqual(self.search().json(), {"status": "error", "posts": []})

    def test_item_and_price_are_not_logged_or_stored(self):
        with mock.patch.object(websearch, "read_pages", side_effect=[[page(i, "412.345") for i in range(3)], websearch.SearchError(500, "INTERNAL")]), \
                mock.patch.object(websearch, "search", side_effect=websearch.SearchError(500, "INTERNAL")), \
                self.assertLogs(server.log, logging.INFO) as logs:
            self.search(), self.search()
        saved = Path(self.db).read_bytes().decode("latin-1")
        for secret in (ITEM, "412"):
            self.assertNotIn(secret, str(logs.output) + saved)

    def test_bad_input_and_code_are_refused(self):
        for bad in ({"product": ""}, {"product": 5}, {"product": "0900000001"}, {"kind": "ticket"}, {"kind": None}, {"kind": ["new"]}):
            with self.subTest(bad):
                self.assertEqual(self.search(**bad).status_code, 400)
        for path in ("read", "search"):
            self.assertEqual(self.web.post("/v1/price/" + path, json={}, headers={"X-Invite-Code": "sai"}).status_code, 401)


if __name__ == "__main__":
    unittest.main()
