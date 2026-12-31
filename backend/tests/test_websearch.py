import io
import json
import logging
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from shieldpay.phone import websearch
from shieldpay.shared.records import Store
from tests.test_server import FOLDER, server

# Số và bài trong bộ này đều là bịa.
PHONE = "0900000001"
REPORT = {"url": "https://vidu.vn/bai-1", "title": "Tố cáo lừa đảo bán hàng", "description": "Số 0900 000 001 nhận cọc rồi chặn", "page_age": "2026-11-02T08:00:00"}


def found(**change):
    return websearch.pick_reports([{**REPORT, **change}], PHONE, False)


class PickReports(unittest.TestCase):
    def test_keeps_a_report_and_its_date(self):
        self.assertEqual(found(), [{"url": REPORT["url"], "title": REPORT["title"], "text": REPORT["description"], "date": "2026-11-02", "accuses": True}])
        self.assertIsNone(found(page_age=None)[0]["date"])

    def test_every_way_to_write_the_number(self):
        for text in ("0900000001", "0900.000.001", "0900-000-001", "+84 900 000 001", "84900000001", "(+84) 0900000001", "09 0000 0001"):
            with self.subTest(text):
                self.assertEqual(len(found(description=f"SĐT: {text}, scam")), 1)

    def test_other_numbers_are_not_this_number(self):
        for text in ("09000000012", "10900000001", "0900000002", "8490000000", "không ghi số"):
            with self.subTest(text):
                self.assertEqual(found(description=text), [])

    def test_foreign_number(self):
        post = {**REPORT, "description": "gọi từ +252 6123 4567 để lừa đảo"}
        self.assertEqual(len(websearch.pick_reports([post], "25261234567", True)), 1)

    def test_pages_that_accuse_nobody_are_dropped(self):
        for title, text in (("Số 0900000001 có lừa đảo không?", "Tra cứu số"), ("0900000001 là số lừa đảo hay không", ""),
                            ("Tra số 0900000001 scam", "Chưa ghi nhận cảnh báo nào"), ("0900000001", "Số này không lừa đảo")):
            with self.subTest(title):
                self.assertEqual(found(title=title, description=text), [])

    def test_posts_written_the_way_merch_groups_write_are_kept(self):
        for text in ("CBGD: bạn này ôm cọc slot, 0900000001, ib không rep", "Phốt GOM album, 0900000001, 5 tháng chưa trả hàng",
                     "Né bạn này ra nha, 0900000001", "Cảnh báo giao dịch 0900000001, không giao hàng", "lừa mình 480k, 0900000001",
                     "bùng kèo pass card, 0900000001", "lùa gà pre-order, 0900000001", "0900000001 chiếm tiền cọc", "bóc phốt 0900000001"):
            with self.subTest(text):
                self.assertEqual(len(found(title="Bài", description=text)), 1)

    def test_pages_that_only_mention_the_number_are_marked_and_come_last(self):
        for text in ("0900000001 Cửa hàng hoa", "Shop nhận cọc qua 0900000001, ib để chốt đơn", "GOM album đợt 3, cọc 50%, 0900000001",
                     "Lịch trả hàng tháng 10, 0900000001, bạn nào chưa nhận hàng ib mình", "Mẹo né bom hàng cho người bán, 0900000001",
                     "Check legit 0900000001 giúp mình với", "Pass card lựa thoải mái, 0900000001"):
            with self.subTest(text):
                self.assertEqual([p["accuses"] for p in found(title="Bài", description=text)], [False])
        mention = {**REPORT, "url": "https://vidu.vn/bai-2", "title": "Shop hoa", "description": "gọi 0900000001"}
        self.assertEqual([p["accuses"] for p in websearch.pick_reports([mention, REPORT], PHONE, False)], [True, False])

    def test_lookup_pages_and_unsafe_links_are_dropped(self):
        for url in ("https://checkscam.vn/thongtin/0900000001/", "https://vidu.vn/search?q=0900000001", "http://vidu.vn/bai", "javascript:alert(1)"):
            with self.subTest(url):
                self.assertEqual(found(url=url), [])

    def test_the_same_post_on_two_sites_counts_once(self):
        self.assertEqual(len(websearch.pick_reports([REPORT, {**REPORT, "url": "https://khac.vn/bai-1"}], PHONE, False)), 1)

    def test_broken_results_do_not_crash(self):
        self.assertEqual(websearch.pick_reports([{}, {"url": None, "title": 3, "extra_snippets": "x"}], PHONE, False), [])


class Ask(unittest.TestCase):
    def setUp(self):
        patch = mock.patch.dict("os.environ", BRAVE_API_KEY="khoa-gia")
        patch.start()
        self.addCleanup(patch.stop)

    def test_sends_key_in_header_and_exact_number(self):
        with mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps({"web": {"results": [REPORT]}}).encode())) as web:
            self.assertEqual(len(websearch.find_reports(PHONE, False)), 1)
        request = web.call_args.args[0]
        self.assertEqual(request.get_header("X-subscription-token"), "khoa-gia")
        self.assertNotIn("khoa-gia", request.full_url)
        self.assertEqual(urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)["q"], ['"0900000001" lừa đảo'])

    def test_reading_pages(self):
        url = "https://shop-a.vn/x"
        answer = {"grounding": {"generic": [{"url": url, "title": "Món A", "snippets": ["Giá 450.000đ"]}, None, {"url": None}], "map": []},
                  "sources": {url: {"age": ["Monday, December 1, 2026", "2026-12-01", "30 days ago", None]}}}
        with mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps(answer).encode())) as web:
            pages = websearch.read_pages("Món A giá")
        self.assertEqual([(p["url"], p["page_age"]) for p in pages], [(url, "2026-12-01"), (None, None)])
        self.assertTrue(web.call_args.args[0].full_url.startswith(websearch.PAGES_URL + "?"))
        for answer in ({}, [], {"grounding": None}, {"grounding": {"generic": None}, "sources": []}, {"grounding": {"generic": [{"url": url}]}, "sources": {url: {"age": None}}}):
            with mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps(answer).encode())):
                self.assertLessEqual(len(websearch.read_pages("x")), 1)

    def test_no_web_results_is_an_empty_list(self):
        for answer in ({}, {"web": None}, []):
            with mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps(answer).encode())):
                self.assertEqual(websearch.search("x"), [])

    def test_refused_filters_are_dropped_once_but_a_bad_key_is_reported(self):
        def refuse(code):
            return urllib.error.HTTPError("", 422, "", {}, io.BytesIO(json.dumps({"error": {"code": code}}).encode()))
        with mock.patch("urllib.request.urlopen", side_effect=[refuse("VALIDATION"), io.BytesIO(b"{}")]) as web:
            websearch.search("x")
        self.assertNotIn("country", web.call_args.args[0].full_url)
        with mock.patch("urllib.request.urlopen", side_effect=[refuse("SUBSCRIPTION_TOKEN_INVALID")]):
            self.assertRaises(websearch.SearchError, websearch.search, "x")


class Endpoint(unittest.TestCase):
    def setUp(self):
        self.db = str(Path(FOLDER.name) / f"web-{self._testMethodName}.db")
        for patch in (mock.patch.multiple(server, store=Store(self.db), INVITE_CODES=["ma-thu"], SEARCHES_PER_DAY=2),
                      mock.patch.dict("os.environ", BRAVE_API_KEY="khoa-gia")):
            patch.start()
            self.addCleanup(patch.stop)
        self.web = TestClient(server.app, headers={"X-Invite-Code": "ma-thu"})

    def ask(self, **change):
        return self.web.post("/v1/phone/search", json={"digits": PHONE, "foreign": False, **change})

    def test_off_without_a_key(self):
        with mock.patch.dict("os.environ", BRAVE_API_KEY=""):
            self.assertEqual(self.ask().json(), {"status": "off", "posts": []})

    def test_daily_limit_is_separate_from_the_ai_limit(self):
        with mock.patch.object(websearch, "search", return_value=[REPORT]):
            self.assertEqual([self.ask().json()["status"] for _ in range(3)], ["ok", "ok", "limit"])
        self.assertIsNone(server.store.take_turn("ma-thu", 1, 1, server.today()))

    def test_failures_are_not_reported_as_nothing_found(self):
        for error, status in ((websearch.SearchError(402, "CREDIT_EXHAUSTED"), "limit"), (websearch.SearchError(None), "error")):
            with mock.patch.object(websearch, "search", side_effect=error):
                self.assertEqual(self.ask().json()["status"], status)

    def test_number_is_neither_logged_nor_stored(self):
        with mock.patch.object(websearch, "search", return_value=[REPORT]), self.assertLogs(server.log, logging.INFO) as logs:
            self.ask()
        self.assertNotIn(PHONE, str(logs.output))
        self.assertNotIn(PHONE.encode(), Path(self.db).read_bytes())

    def test_bad_input_and_code_are_refused(self):
        for bad in ({"digits": "09 00"}, {"digits": 900000001}, {"digits": "٠٩٠٠٠٠٠٠٠١"}, {"foreign": "no"}, {"digits": PHONE + '" OR x'}):
            with self.subTest(bad):
                self.assertEqual(self.ask(**bad).status_code, 400)
        self.assertEqual(self.web.post("/v1/phone/search", json={}, headers={"X-Invite-Code": "sai"}).status_code, 401)


if __name__ == "__main__":
    unittest.main()
