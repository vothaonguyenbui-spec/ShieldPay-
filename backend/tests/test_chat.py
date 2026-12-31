import json
import logging
import shutil
import subprocess
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from shieldpay.chat import reading
from shieldpay.chat.scoring import RULES, read_answers, score_chat
from shieldpay.shared.providers import AiError
from shieldpay.shared.scoring import InvalidCheck
from tests.test_server import server

HERE = Path(__file__).parent
# Mọi tên và lời nhắn đều bịa. Điểm và mức tính tay từ bảng dưới.
CHATS = json.loads((HERE / "mock_chats.json").read_text(encoding="utf-8"))
# Viết sau khi có khuôn câu, để đo xem máy bỏ sót bao nhiêu cách nói mới. "missed" là phần máy vẫn bỏ sót.
UNSEEN = json.loads((HERE / "mock_chats_unseen.json").read_text(encoding="utf-8"))

POINTS = {
    "take_access": ("strong", 45), "pay_to_receive": ("strong", 45), "pay_again": ("strong", 45), "blocked": ("strong", 45),
    "extra_fee": ("medium", 25), "unsure_words": ("medium", 25), "threat": ("medium", 25), "other_account": ("medium", 20), "own_middleman": ("medium", 20),
    "no_proof": ("medium", 20), "changed_deal": ("medium", 20), "no_reply": ("medium", 20), "not_sent": ("medium", 20),
    "rush": ("weak", 10), "hard_to_trace": ("weak", 10), "deleted": ("weak", 10), "no_check": ("weak", 5), "move_app": ("weak", 5),
}
AFTER_PAYING = {"pay_again", "blocked", "extra_fee", "changed_deal", "no_reply", "not_sent"}


def sent(yes=(), paid=True, enough=True, confirmed=True):
    signals = {k: {"state": "unreadable" if k in AFTER_PAYING and not paid else "yes" if k in yes else "no"} for k in RULES["signals"]}
    photos = {"chat": "ok", "enough": "ok" if enough else "missing", "confirmed": "ok" if confirmed else "missing", "paid": "ok" if paid else "missing"}
    return {"photos": photos, "signals": signals}


def level(*args, **kwargs):
    return score_chat(read_answers(sent(*args, **kwargs)))["level"]


def read_with_extension(name):
    done = subprocess.run(["node", str(HERE / "chat_signs.mjs"), str(HERE / name)], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


class TestScoring(unittest.TestCase):
    def test_points_match_the_summary(self):
        self.assertEqual(POINTS, {k: (r["strength"], r["points"]["chat"]) for k, r in RULES["signals"].items()})
        self.assertEqual({k for k, r in RULES["signals"].items() if r["strength"] == "strong"} | {"extra_fee"},
                         {k for k, r in RULES["signals"].items() if r.get("direct")})
        self.assertEqual(AFTER_PAYING, {k for k, r in RULES["signals"].items() if r["needs_all"] == ["paid"]})

    def test_mock_chats(self):
        for chat in CHATS:
            with self.subTest(chat["id"], about=chat["about"]):
                result = score_chat(read_answers(sent(chat["signs"], chat["kind"] == "after", chat["level"] != "insufficient")))
                self.assertEqual((chat["score"], chat["level"]), (result["score"], result["level"]))

    def test_no_green_before_the_buyer_answers(self):
        self.assertEqual("insufficient", level(confirmed=False))
        self.assertEqual("insufficient", level(["move_app"], confirmed=False))
        self.assertEqual("none_seen", level())

    def test_a_warning_does_not_wait_for_the_buyer(self):
        self.assertEqual("high", level(["pay_again"], confirmed=False, enough=False))
        self.assertEqual("caution", level(["no_proof"], confirmed=False, enough=False))

    def test_red_needs_direct_evidence(self):
        self.assertEqual("caution", level(["no_proof", "own_middleman", "other_account", "threat", "rush"]))
        self.assertEqual("high", level(["extra_fee", "other_account"]))
        self.assertEqual("caution", level(["extra_fee"]))

    def test_unconfirmed_words_stay_yellow(self):
        self.assertEqual("caution", level(["unsure_words"], confirmed=False))
        self.assertEqual("caution", level(["unsure_words", "threat", "no_reply", "other_account"]))

    def test_every_small_sign_together_is_only_yellow(self):
        self.assertEqual("caution", level([k for k, (strength, _) in POINTS.items() if strength == "weak"]))

    def test_blocked_replaces_not_sent(self):
        result = score_chat(read_answers(sent(["blocked", "not_sent"])))
        self.assertEqual((45, ["blocked"]), (result["score"], [s["id"] for s in result["signals"]]))

    def test_signs_after_paying_need_a_payment(self):
        check = sent(["pay_again"], paid=True)
        check["photos"]["paid"] = "missing"
        with self.assertRaises(InvalidCheck):
            score_chat(read_answers(check))

    def test_chat_text_stops_at_the_door(self):
        check = sent(["threat"])
        check["signals"]["threat"]["quote"] = "lời riêng tư"
        self.assertNotIn("riêng tư", json.dumps(score_chat(read_answers(check)), ensure_ascii=False))


@unittest.skipUnless(shutil.which("node"), "cần Node để chạy mã của tiện ích")
class TestPhrases(unittest.TestCase):
    def test_splitting_joining_and_masking(self):
        done = subprocess.run(["node", str(HERE / "chat_text.mjs")], capture_output=True, text=True)
        self.assertEqual(0, done.returncode, done.stderr)

    def test_mock_chats(self):
        read = read_with_extension("mock_chats.json")
        for chat in CHATS:
            with self.subTest(chat["id"], about=chat["about"]):
                got = read[chat["id"]]
                self.assertEqual((sorted(chat["signs"]), chat["kind"], False), (sorted(got["signs"]), got["kind"], got["unsure"]))
                if chat["level"] in ("insufficient", "none_seen", "few_signs"):
                    self.assertEqual(chat["level"] != "insufficient", got["enough"])

    def test_chats_written_afterwards(self):
        read = read_with_extension("mock_chats_unseen.json")
        for chat in UNSEEN:
            with self.subTest(chat["id"]):
                want = set(chat["signs"]) - set(chat.get("missed", []))
                self.assertEqual((want, chat["kind"]), (set(read[chat["id"]]["signs"]), read[chat["id"]]["kind"]))

    def test_lines_of_every_kind(self):
        """want là dấu hiệu phải thấy, "" là không được thấy gì, false_alarm là chỗ máy còn báo nhầm."""
        read = read_with_extension("mock_lines.json")
        for case in json.loads((HERE / "mock_lines.json").read_text(encoding="utf-8")):
            with self.subTest(case["id"], lines=case["lines"]):
                got = read[case["id"]]
                if "kind" in case:
                    self.assertEqual(case["kind"], got["kind"])
                elif case["want"]:
                    self.assertIn(case["want"], got["signs"])
                    self.assertFalse(case["want"] == "no_proof" and got["later"])
                else:
                    self.assertEqual([case["false_alarm"]] if "false_alarm" in case else [], got["signs"])
                    self.assertTrue(got["later"] or "later" not in case)

    def test_second_set_of_unseen_chats(self):
        """found là những gì máy thấy bây giờ, kể cả chỗ còn sót (khác want) và báo nhầm (truth là honest)."""
        read = read_with_extension("mock_chats_fresh.json")
        for chat in json.loads((HERE / "mock_chats_fresh.json").read_text(encoding="utf-8")):
            with self.subTest(chat["id"]):
                self.assertEqual(chat["found"], read[chat["id"]]["signs"])

    def test_honest_chats(self):
        read = read_with_extension("mock_chats_honest.json")
        for chat in json.loads((HERE / "mock_chats_honest.json").read_text(encoding="utf-8")):
            with self.subTest(chat["id"]):
                self.assertEqual(chat["false_alarms"], read[chat["id"]]["signs"])



LINES = [{"who": "buyer", "text": "Mình ck rồi nha"},
         {"who": "seller", "text": "Đơn bị treo, b làm lại lệnh nữa giúp mình, lệnh cũ 350.000 tự trả về"},
         {"who": "seller", "text": "Mình bận nên không quay được đâu"}]


class TestAssist(unittest.TestCase):
    def test_request_has_no_points_and_fits_the_stage(self):
        after = reading.build_request(LINES, True)
        before = reading.build_request(LINES, False)
        self.assertIn('"pay_again"', after["prompt"])
        self.assertNotIn('"pay_again"', before["prompt"])
        self.assertNotIn("điểm", after["system"] + after["prompt"])
        self.assertEqual(set(RULES["signals"]) - set(reading.ASK), {"blocked", "not_sent", "deleted", "unsure_words"})

    def test_only_real_words_of_the_seller_count(self):
        raw = {"signs": [{"id": "pay_again", "quote": "b làm lại lệnh nữa giúp mình"}, {"id": "threat", "quote": "không trả là phốt"},
                         {"id": "rush", "quote": "Mình ck rồi nha"}, {"id": "no_proof", "quote": "Mình bận nên không quay được đâu"}]}
        self.assertEqual({"pay_again", "no_proof"}, set(reading.to_quotes(raw, LINES, True)))
        self.assertEqual({"no_proof"}, set(reading.to_quotes(raw, LINES, False)))

    def test_leftover_details_are_refused(self):
        for text in ("stk 0123456789", "gọi 0901 234 567", "mail a@b.vn", "vào https://x.vn", "www.x.vn",
                     "stk 9901 vcb", "0123.456.789", "ck 00112233 nha", "1.234.567.890.123.000 0912", "fb.com/may.gia", "hoantien.click", "12/3456789"):
            with self.subTest(text), self.assertRaises(InvalidCheck):
                reading.clean_lines([{"who": "seller", "text": text}])
        self.assertEqual("ck 1.200.000 nha", reading.clean_lines([{"who": "seller", "text": " ck  1.200.000 nha "}])[0]["text"])
        for bad in (None, [], [{}], [{"who": "x", "text": "a"}], [{"who": ["seller"], "text": "a"}], [{"who": "seller", "text": " "}], [{"who": "seller", "text": "a" * 20_001}], [{"who": "seller", "text": "a-" * 100_000}]):
            with self.assertRaises(InvalidCheck):
                reading.clean_lines(bad)


class TestServer(unittest.TestCase):
    def setUp(self):
        self.enterContext(mock.patch.object(server, "INVITE_CODES", ["ma-thu"]))
        self.client = TestClient(server.app, headers={"X-Invite-Code": "ma-thu"})

    def test_read_then_score(self):
        first = self.client.post("/v1/chat/read", json=sent(["other_account"], paid=False)).json()
        self.assertEqual(("caution", 20, None), (first["result"]["level"], first["result"]["score"], first["problem"]))
        self.assertEqual("insufficient", self.client.post("/v1/chat/score", json={}).json()["level"])
        again = self.client.post("/v1/chat/score", json=first["check"])
        self.assertEqual((200, first["result"]), (again.status_code, again.json()))

    def test_assist(self):
        answer = ({"signs": [{"id": "pay_again", "quote": "làm lại lệnh nữa"}]}, {})
        with mock.patch.object(reading, "ask", return_value=answer), self.assertLogs("uvicorn.error", logging.INFO) as logs:
            got = self.client.post("/v1/chat/assist", json={"lines": LINES, "paid": True}).json()
        self.assertEqual({"found": {"pay_again": "làm lại lệnh nữa"}, "problem": None}, got)
        self.assertNotIn("lệnh nữa", " ".join(logs.output))

    def test_assist_when_ai_fails_or_input_is_wrong(self):
        with mock.patch.object(reading, "ask", side_effect=AiError("bận")):
            self.assertEqual({"found": {}, "problem": "ai_error"}, self.client.post("/v1/chat/assist", json={"lines": LINES, "paid": True}).json())
        with mock.patch.object(reading, "ask") as ask:
            self.assertEqual(400, self.client.post("/v1/chat/assist", json={"lines": [{"who": "seller", "text": "stk 0123456789"}], "paid": True}).status_code)
            self.assertEqual(400, self.client.post("/v1/chat/assist", json={"lines": LINES}).status_code)
            self.assertEqual(401, self.client.post("/v1/chat/assist", json={"lines": LINES, "paid": True}, headers={"X-Invite-Code": "sai"}).status_code)
        ask.assert_not_called()


if __name__ == "__main__":
    unittest.main()
