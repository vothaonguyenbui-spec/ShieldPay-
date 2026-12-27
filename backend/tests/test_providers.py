"""Kiểm tra phần gọi AI bằng câu trả lời giả, không gọi AI thật."""

import json
import os
import unittest
from unittest import mock

from shieldpay.social import providers
from shieldpay.social.providers import AiError, BadAnswer, ask, used_up
from shieldpay.social.reading import build_requests

REQUEST = build_requests({"comments": [b"anh"]})[0]
GOOD = {"comments": {
    "readable": "all", "commenting": "open", "pressure": {"kind": "none", "quote": ""},
    "items": [{"name": "Minh Thử", "quote": "Hàng đẹp", "kind": "praises"}],
}}


def says(text):
    return {"choices": [{"message": {"content": text}}], "usage": {}}


@mock.patch.dict(os.environ, {"GEMINI_API_KEY": "khoa-gia"})
@mock.patch.object(providers.time, "sleep")
class Gemini(unittest.TestCase):
    def test_request_and_answer(self, _):
        with mock.patch.object(providers, "_post", return_value=says(json.dumps(GOOD))) as post:
            self.assertEqual(ask(REQUEST)[0], GOOD)
        body = post.call_args.args[1]
        self.assertEqual(body["response_format"]["json_schema"]["schema"], REQUEST["schema"])
        self.assertTrue(body["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/png;base64,"))

    def test_asks_again_when_a_part_is_missing_or_unknown(self, _):
        for change in ({"items": None}, {"commenting": "có"}, {"items": [{"name": "A", "quote": "B"}]}):
            bad = {"comments": {**GOOD["comments"], **change}}
            answers = [says(json.dumps(bad)), says(json.dumps(GOOD))]
            with mock.patch.object(providers, "_post", side_effect=answers):
                self.assertEqual(ask(REQUEST)[0], GOOD)
        with mock.patch.object(providers, "_post", return_value=says("Xin lỗi")), self.assertRaises(BadAnswer):
            ask(REQUEST)

    def test_minute_limit_waits_and_day_limit_does_not(self, sleep):
        minute = AiError("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", 429)
        with mock.patch.object(providers, "_post", side_effect=[minute, says(json.dumps(GOOD))]):
            self.assertEqual(ask(REQUEST)[0], GOOD)
        self.assertEqual(sleep.call_count, 1)
        day = AiError("GenerateRequestsPerDayPerProjectPerModel-FreeTier", 429)
        with mock.patch.object(providers, "_post", side_effect=day) as post, self.assertRaises(AiError) as caught:
            ask(REQUEST)
        self.assertEqual((post.call_count, used_up(caught.exception)), (1, True))

    def test_missing_key_is_an_error(self, _):
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": ""}), self.assertRaises(AiError):
            ask(REQUEST)


if __name__ == "__main__":
    unittest.main()
