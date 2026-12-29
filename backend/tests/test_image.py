import base64
import http.client
import io
import json
import logging
import sqlite3
import unittest
import urllib.error
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient
from PIL import Image

from shieldpay.image import ai_marks, look, matches
from shieldpay.image.pictures import MAX_SIDE, to_jpeg
from shieldpay.image.scoring import RULES, read_answers, score_image
from shieldpay.shared.records import Store
from shieldpay.shared.scoring import InvalidCheck
from tests.test_server import CODE, DB, FOLDER, server

# Mọi ảnh, trang và tên trong bộ này đều là bịa.
CASES = json.loads(Path(__file__).with_name("mock_images.json").read_text(encoding="utf-8"))
VISION = {"GOOGLE_VISION_KEY": "khoa-gia-vision"}
SIGHT = {"SIGHTENGINE_USER": "123", "SIGHTENGINE_SECRET": "khoa-gia-sight"}


def picture(size=(40, 30), kind="PNG", **save):
    out = io.BytesIO()
    Image.new("RGB", size, "red").save(out, kind, **save)
    return out.getvalue()


def sent(count=1):
    return {"pictures": [base64.b64encode(picture()).decode()] * count}


def check_of(case):
    kind = case["view"].get("kind", "stock")
    return {
        "kind": kind,
        "photos": {n: "missing" if n in case["missing"] else "ok" for n in [*RULES["required_photos"][kind], *RULES["optional_photos"]]},
        "signals": {k: {"state": "yes" if k in case["yes"] else "no"} for k, r in RULES["signals"].items() if kind in r["points"]},
    }


def answering(data):
    return mock.patch("urllib.request.urlopen", return_value=io.BytesIO(json.dumps(data).encode()))


def failing(status, data):
    return mock.patch("urllib.request.urlopen", side_effect=urllib.error.HTTPError("u", status, "", {}, io.BytesIO(json.dumps(data).encode())))


class Scoring(unittest.TestCase):
    def test_worked_cases(self):
        for case in CASES:
            with self.subTest(case["name"]):
                result = score_image(read_answers(check_of(case)))
                self.assertEqual((result["score"], result["level"]), (case["score"], case["level"]))

    def test_two_uncertain_signs_never_turn_red(self):
        check = check_of({"view": {}, "missing": [], "yes": ["seen_elsewhere", "ai_guess", "check_ai_guess", "check_same_frame", "check_still"]})
        self.assertEqual(score_image(check)["level"], "caution")

    def test_strong_signs_are_direct_and_weak_ones_stay_below_yellow(self):
        for name, rule in RULES["signals"].items():
            for points in rule["points"].values():
                with self.subTest(name):
                    if rule["strength"] == "strong":
                        self.assertTrue(rule.get("direct") and points >= 45)
                    elif rule["strength"] == "weak":
                        # Trang chưa ai xem đủ làm đèn vàng, nhưng không bao giờ góp vào đèn đỏ.
                        self.assertTrue(points < 20 or name == "seen_elsewhere")
                    else:
                        self.assertTrue(20 <= points < 45)

    def test_kind_is_required(self):
        for kind in (None, "x", ["stock"]):
            with self.subTest(kind), self.assertRaises(InvalidCheck):
                read_answers({"kind": kind, "photos": {}, "signals": {}})


class Pictures(unittest.TestCase):
    def test_hidden_details_are_removed_and_large_pictures_shrink(self):
        exif = Image.Exif()
        exif[0x010E] = "bi mat"
        out = to_jpeg(picture((3000, 1500), "JPEG", exif=exif))
        self.assertNotIn(b"bi mat", out)
        self.assertEqual(Image.open(io.BytesIO(out)).size, (MAX_SIDE, MAX_SIDE // 2))


class Pages(unittest.TestCase):
    def pages(self, *pages, **more):
        return matches.pick_pages({"webDetection": {"pagesWithMatchingImages": list(pages), **more}})

    def test_whole_matches_come_first(self):
        found = self.pages({"url": "https://a.vn/1", "pageTitle": "Bán <b>thẻ</b> &amp; album", "partialMatchingImages": [{"url": "https://a.vn/i.jpg"}]},
                           {"url": "https://b.vn/2", "fullMatchingImages": [{"url": "https://b.vn/j.jpg"}]})
        self.assertEqual(found, [
            {"url": "https://b.vn/2", "title": "b.vn", "image": "https://b.vn/j.jpg", "part": False},
            {"url": "https://a.vn/1", "title": "Bán thẻ & album", "image": "https://a.vn/i.jpg", "part": True}])

    def test_unsafe_and_repeated_pages_are_dropped(self):
        found = self.pages({"url": "javascript:alert(1)"}, {"url": "http://["}, {}, *[{"url": f"https://a.vn/{i}"} for i in range(9)], {"url": "https://a.vn/1"})
        self.assertEqual([p["url"] for p in found], ["https://a.vn/0", "https://a.vn/1"])
        self.assertIsNone(self.pages({"url": "https://a.vn", "fullMatchingImages": [{"url": "http://a.vn/i.jpg"}]})[0]["image"])

    def test_a_picture_without_a_known_page_is_still_a_match(self):
        self.assertEqual(self.pages(fullMatchingImages=[{"url": "https://c.vn/k.jpg"}])[0]["url"], "https://c.vn/k.jpg")

    def test_connection_cut_while_reading(self):
        answer = mock.MagicMock()
        answer.__enter__.return_value.read.side_effect = http.client.IncompleteRead(b"{")
        with mock.patch.dict("os.environ", VISION | SIGHT), mock.patch("urllib.request.urlopen", return_value=answer):
            with self.assertRaises(matches.SearchError):
                matches.find_pages([b"a"])
            with self.assertRaises(ai_marks.DetectError):
                ai_marks.scores([b"a"])

    def test_nothing_found_differs_from_an_error(self):
        self.assertEqual(matches.pick_pages({}), [])
        self.assertEqual(matches.pick_pages({"webDetection": {"pagesWithMatchingImages": "x"}}), [])
        for broken in (None, {"error": {"code": 3}}):
            self.assertIsNone(matches.pick_pages(broken))

    def test_request_and_errors(self):
        with mock.patch.dict("os.environ", VISION):
            with answering({"responses": [{}, {}]}) as web:
                self.assertEqual(matches.find_pages([b"1", b"2"]), [[], []])
            request = web.call_args.args[0]
            self.assertNotIn("khoa-gia", request.full_url)
            self.assertEqual([r["features"][0]["type"] for r in json.loads(request.data)["requests"]], ["WEB_DETECTION"] * 2)
            for data in ({"responses": [{}]}, [], {"responses": None}):
                with self.subTest(data), answering(data), self.assertRaises(matches.SearchError):
                    matches.find_pages([b"1", b"2"])
            with failing(403, {"error": {"status": "PERMISSION_DENIED", "message": "khoa-gia-vision", "details": [{"reason": "BILLING_DISABLED"}]}}):
                with self.assertRaises(matches.SearchError) as caught:
                    matches.find_pages([b"1"])
            self.assertEqual(str(caught.exception), "Google Vision lỗi 403 BILLING_DISABLED")
            self.assertTrue(matches.bad_key(caught.exception))


@mock.patch.dict("os.environ", SIGHT)
@mock.patch.object(ai_marks, "PAUSE_SECONDS", 0)
class AiMarks(unittest.TestCase):
    def test_score(self):
        with answering({"status": "success", "type": {"ai_generated": 0.97}}) as web:
            self.assertEqual(ai_marks.scores([b"\xff\xd8 anh"]), [0.97])
        request = web.call_args.args[0]
        self.assertIn(b"\xff\xd8 anh", request.data)
        self.assertNotIn("khoa-gia", request.full_url)

    def test_odd_answers_are_errors_not_scores(self):
        for data in ({"status": "success"}, {"status": "success", "type": {"ai_generated": True}}, {"status": "success", "type": {"ai_generated": 7}},
                     {"status": "failure", "error": {"code": 1}}, []):
            with self.subTest(data), answering(data), self.assertRaises(ai_marks.DetectError):
                ai_marks.scores([b"1"])

    def test_used_up_and_bad_picture(self):
        for code in (30, 32):
            with self.subTest(code), failing(400, {"status": "failure", "error": {"code": code}}), self.assertRaises(ai_marks.DetectError) as caught:
                ai_marks.scores([b"1"])
            self.assertTrue(ai_marks.used_up(caught.exception))
        with failing(400, {"status": "failure", "error": {"code": 16}}):
            self.assertEqual(ai_marks.scores([b"1"]), [None])

    def test_pictures_done_before_a_failure_are_kept(self):
        with mock.patch.object(ai_marks, "_post", side_effect=[{"type": {"ai_generated": 0.1}}, ai_marks.DetectError(400, 30)]), \
                mock.patch.object(ai_marks, "PAUSE_SECONDS", 0), self.assertRaises(ai_marks.DetectError) as caught:
            ai_marks.scores([b"1", b"2"])
        self.assertEqual(caught.exception.found, [0.1])

    def test_too_fast_is_tried_once_more(self):
        with mock.patch.object(ai_marks, "_post", side_effect=[ai_marks.DetectError(429, 33), {"type": {"ai_generated": 0.1}}]):
            self.assertEqual(ai_marks.scores([b"1"]), [0.1])


class Look(unittest.TestCase):
    def test_answer_must_cover_every_picture(self):
        one = {"kind": "real", "shops": [" Shop A ", ""], "ai_label": False}
        with mock.patch.object(look, "ask", return_value=({"photos": [one]}, {})):
            self.assertEqual(look.look_at([picture()]), [{"kind": "real", "shops": ["Shop A"], "ai_label": False}])
            with self.assertRaises(look.BadAnswer):
                look.look_at([picture(), picture()])


class Units(unittest.TestCase):
    def setUp(self):
        self.store = Store(str(Path(FOLDER.name) / f"units-{id(self)}.db"))
        self.day = date(2026, 12, 1)

    def take(self, wanted, day=0):
        return Store(self.store.path).take_units("p:", wanted, 30, 70, self.day + timedelta(days=day))

    def test_stops_at_the_day_limit_and_gives_what_is_left(self):
        self.assertEqual([self.take(20), self.take(20), self.take(5)], [20, 10, 0])

    def test_month_limit_survives_a_restart_and_frees_up_later(self):
        # take() mở lại tệp mỗi lần, giống máy chủ khởi động lại.
        self.assertEqual([self.take(30), self.take(30, 1), self.take(30, 2), self.take(30, 30)], [30, 30, 10, 0])
        self.assertEqual(self.take(30, 31), 30)


class ServerCommands(unittest.TestCase):
    def setUp(self):
        with closing(sqlite3.connect(DB, isolation_level=None)) as db:
            db.execute("DELETE FROM counts")
        self.web = TestClient(server.app, headers=CODE)

    def post(self, path, data):
        return self.web.post("/v1/image/" + path, json=data)

    def test_every_command_needs_an_invite_code(self):
        web = TestClient(server.app)
        for path in ("search", "ai", "look", "read", "score"):
            self.assertEqual(web.post("/v1/image/" + path, json={}).status_code, 401, path)

    def test_without_keys_nothing_is_sent(self):
        with mock.patch.dict("os.environ", clear=True), mock.patch("urllib.request.urlopen") as web:
            for path in ("search", "ai"):
                self.assertEqual(self.post(path, sent(2)).json(), {"status": "off", "answers": [None, None]})
        web.assert_not_called()

    def test_wrong_pictures_are_refused(self):
        for data in ({}, {"pictures": []}, {"pictures": "x"}, sent(server.MAX_PICTURES + 1), {"pictures": [base64.b64encode(b"khong phai anh").decode()]}):
            with self.subTest(str(data)[:40]):
                self.assertEqual(self.post("search", data).status_code, 400)

    @mock.patch.dict("os.environ", VISION)
    def test_search_stops_before_the_paid_part(self):
        with mock.patch.object(server, "PICTURES_PER_MONTH", 3), mock.patch.object(matches, "find_pages", side_effect=lambda p: [[] for _ in p]) as finder:
            answers = [self.post("search", sent(2)).json() for _ in range(3)]
        self.assertEqual(answers, [{"status": "ok", "answers": [[], []]}, {"status": "limit", "answers": [[], None]}, {"status": "limit", "answers": [None, None]}])
        self.assertEqual([len(c.args[0]) for c in finder.call_args_list], [2, 1])

    @mock.patch.dict("os.environ", VISION)
    def test_a_failed_call_still_counts(self):
        with mock.patch.object(server, "PICTURES_PER_MONTH", 2), mock.patch.object(matches, "find_pages", side_effect=matches.SearchError(None)) as finder:
            self.assertEqual([self.post("search", sent(2)).json()["status"] for _ in range(2)], ["error", "limit"])
        finder.assert_called_once()

    @mock.patch.dict("os.environ", SIGHT)
    def test_ai_limit_and_partial_failure(self):
        with mock.patch.object(ai_marks, "scores", side_effect=ai_marks.DetectError(400, 30)):
            self.assertEqual(self.post("ai", sent()).json(), {"status": "limit", "answers": [None]})
        halfway = ai_marks.DetectError(400, 30)
        halfway.found = [0.5]
        with mock.patch.object(ai_marks, "scores", side_effect=halfway):
            self.assertEqual(self.post("ai", sent(2)).json(), {"status": "limit", "answers": [0.5, None]})
        with mock.patch.object(ai_marks, "scores", return_value=[0.5, None]):
            self.assertEqual(self.post("ai", sent(2)).json(), {"status": "error", "answers": [0.5, None]})

    def test_look_problem_keeps_the_rest_working(self):
        with mock.patch.object(server, "look_at", side_effect=server.AiError("hỏng", 500)):
            self.assertEqual(self.post("look", sent()).json(), {"status": "error", "answers": [None]})

    def test_read_score_and_record_keep_no_words(self):
        check = check_of(CASES[3])
        check["signals"]["taken_photo"]["quote"] = "https://bi-mat.vn"
        answer = self.post("read", {**check, "link": "https://bi-mat.vn"}).json()
        self.assertEqual(answer["result"]["level"], "high")
        self.assertNotIn("bi-mat", json.dumps(answer))
        self.assertEqual(self.post("score", answer["check"]).json(), answer["result"])
        self.assertEqual(self.post("records", {"check": answer["check"]}).status_code, 201)

    @mock.patch.dict("os.environ", {**VISION, **SIGHT})
    def test_keys_and_links_are_not_logged(self):
        with self.assertLogs("uvicorn.error", logging.INFO) as logs, answering({"responses": [{"webDetection": {"pagesWithMatchingImages": [{"url": "https://bi-mat.vn"}]}}]}):
            self.assertEqual(self.post("search", sent()).json()["status"], "ok")
        with self.assertLogs("uvicorn.error", logging.INFO) as more, failing(401, {"status": "failure", "error": {"code": 1, "message": "khoa-gia-sight"}}):
            self.assertEqual(self.post("ai", sent()).json()["status"], "key")
        self.assertNotRegex(" ".join(logs.output + more.output), "bi-mat|khoa-gia")


if __name__ == "__main__":
    unittest.main()
