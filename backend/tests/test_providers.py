"""Kiểm tra phần gọi AI bằng câu trả lời giả, không gọi AI thật."""

import json
import os
import unittest
from unittest import mock

from shieldpay.social import providers
from shieldpay.social.providers import AiError, BadAnswer, ask, chosen, used_up
from shieldpay.social.reading import build_requests

REQUEST = build_requests({"comments": [b"anh"]})[0]
GOOD = {"comments": {
    "readable": "all", "commenting": "open", "pressure": {"kind": "none", "quote": ""},
    "items": [{"name": "Minh Thử", "quote": "Hàng đẹp", "kind": "praises"}],
}}


def says(text):
    return {"choices": [{"message": {"content": text}}], "usage": {}}


def busy(code):
    return AiError(f'AI trả lỗi 429: {{"error":{{"code":"{code}","message":"x"}}}}', 429)


@mock.patch.dict(os.environ, {"ZAI_API_KEY": "khoa-gia"})
@mock.patch.object(providers.time, "sleep")
class Glm(unittest.TestCase):
    def test_reads_json_wrapped_in_other_text(self, _):
        wrapped = f"<|begin_of_box|>```json\n{json.dumps(GOOD)}\n```<|end_of_box|>"
        with mock.patch.object(providers, "_post", return_value=says(wrapped)) as post:
            self.assertEqual(ask("glm", REQUEST)[0], GOOD)
        body = post.call_args.args[2]
        self.assertEqual(body["model"], "glm-4.6v-flash")
        self.assertIn('"accuses_seller"', body["messages"][1]["content"][0]["text"])
        self.assertTrue(body["messages"][1]["content"][1]["image_url"]["url"].startswith("data:image/png;base64,"))

    def test_asks_again_when_a_part_is_missing_or_unknown(self, _):
        for change in ({"items": None}, {"commenting": "có"}, {"items": [{"name": "A", "quote": "B"}]}):
            bad = {"comments": {**GOOD["comments"], **change}}
            answers = [says(json.dumps(bad)), says(json.dumps(GOOD))]
            with mock.patch.object(providers, "_post", side_effect=answers) as post:
                self.assertEqual(ask("glm", REQUEST)[0], GOOD)
            self.assertEqual(post.call_args.args[2]["temperature"], 0.4)
        with mock.patch.object(providers, "_post", return_value=says("Xin lỗi")), self.assertRaises(BadAnswer):
            ask("glm", REQUEST)

    def test_waits_when_busy_but_not_when_used_up(self, sleep):
        with mock.patch.object(providers, "_post", side_effect=[busy(1302), busy(1305), says(json.dumps(GOOD))]):
            self.assertEqual(ask("glm", REQUEST)[0], GOOD)
        self.assertEqual(sleep.call_count, 2)
        with mock.patch.object(providers, "_post", side_effect=busy(1308)) as post, self.assertRaises(AiError) as caught:
            ask("glm", REQUEST)
        self.assertEqual(post.call_count, 1)
        self.assertTrue(used_up(caught.exception))
        self.assertFalse(used_up(busy(1302)))


class Choice(unittest.TestCase):
    def test_server_ai_is_chosen_by_setting(self):
        for value, expected in (("", "gemma"), ("glm", "glm")):
            with mock.patch.dict(os.environ, {"SHIELDPAY_AI": value}):
                self.assertEqual(chosen(), expected)
        with mock.patch.dict(os.environ, {"SHIELDPAY_AI": "sai"}), self.assertRaises(AiError):
            chosen()


if __name__ == "__main__":
    unittest.main()
