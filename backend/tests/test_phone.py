import json
import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from shieldpay.phone.scoring import RULES, read_answers, score_phone
from shieldpay.shared.records import Store
from shieldpay.shared.scoring import InvalidCheck
from tests.test_server import FOLDER, server

# Số trong bộ này đều là bịa. Điểm và mức tính tay từ bảng điểm đã duyệt.
CASES = json.loads(Path(__file__).with_name("mock_phones.json").read_text(encoding="utf-8"))
SITES = ("checkscam", "web", "google", "checkaduytin")

# Chép tay từ bảng đã duyệt 2026-12-27.
APPROVED = {
    "many_reports": ("strong", 45), "one_report": ("medium", 25), "ntrust_warning": ("medium", 25),
    "old_report": ("medium", 20), "foreign_number": ("medium", 15), "warned_prefix": ("weak", 20),
    "internet_number": ("weak", 10), "unreachable": ("weak", 10),
    "unsure_report": ("medium", 25),   # điều 3 của bản góp ý, Nora duyệt 2026-12-28
}


def sent(case):
    """Câu trả lời mà tiện ích gửi lên: nguồn chưa xem thì dấu hiệu của nguồn đó là không rõ."""
    seen = {"number", *case["seen"]}
    signals = {}
    for name, rule in RULES["signals"].items():
        needs = rule.get("needs_any") or rule["needs_all"]
        state = "yes" if name in case["yes"] else "no" if seen & set(needs) else "unreadable"
        signals[name] = {"state": state}
    return {"photos": {n: "ok" if n in seen else "missing" for n in RULES["photos"]}, "signals": signals}


class Phone(unittest.TestCase):
    def setUp(self):
        self.db = str(Path(FOLDER.name) / "phone.db")
        patch = mock.patch.multiple(server, store=Store(self.db), INVITE_CODES=["ma-thu"])
        patch.start()
        self.addCleanup(patch.stop)
        self.web = TestClient(server.app, headers={"X-Invite-Code": "ma-thu"})

    def test_rules_file_matches_approved_table(self):
        self.assertEqual({k: (r["strength"], r["points"]["phone"]) for k, r in RULES["signals"].items()}, APPROVED)

    def test_mock_phones_match_hand_calculation(self):
        for case in CASES:
            with self.subTest(case["id"]):
                result = score_phone(read_answers(sent(case)))
                self.assertEqual((result["score"], result["level"]), (case["score"], case["level"]))
        self.assertEqual({c["level"] for c in CASES}, set(RULES["levels"]))
        self.assertEqual({s for c in CASES for s in c["yes"]}, set(APPROVED))

    def test_nothing_answered_is_not_reported_as_no_risk(self):
        self.assertEqual(score_phone(read_answers({"photos": {}, "signals": {}}))["level"], "insufficient")

    def test_missing_site_is_named_without_photo_words(self):
        text = json.dumps(score_phone(read_answers(sent({"seen": ["web"], "yes": []}))), ensure_ascii=False)
        self.assertIn('"title": "Xem thêm", "text": "checkscam.vn."', text)
        self.assertNotIn("Chụp", text)

    def test_never_says_safe(self):
        for level in RULES["levels"].values():
            self.assertNotRegex((level["label"] + level["verdict"]).replace("không có nghĩa là an toàn", ""), "(?i)an toàn")

    def test_bad_answers_are_refused(self):
        for bad in ({}, {"photos": [], "signals": {}}, {"photos": {}, "signals": {"la": {"state": "no"}}},
                    {"photos": {"la": "ok"}, "signals": {}}, {"photos": {}, "signals": {"one_report": {"state": "yes"}}},
                    {"photos": {}, "signals": {"one_report": "yes"}}):
            with self.subTest(bad):
                self.assertRaises(InvalidCheck, lambda: score_phone(read_answers(bad)))
                self.assertEqual(self.web.post("/v1/phone/read", json=bad).status_code, 400)

    def test_number_is_neither_returned_nor_stored(self):
        data = {**sent({"seen": SITES, "yes": ["one_report"]}), "phone": "0900000001"}
        data["signals"]["one_report"]["quote"] = "0900000001"
        answer = self.web.post("/v1/phone/read", json=data)
        self.assertEqual(answer.status_code, 200)
        self.assertNotIn("0900000001", answer.text)
        self.assertEqual(self.web.post("/v1/phone/records", json={"check": data}).status_code, 201)
        with closing(sqlite3.connect(self.db)) as db:
            rows = str(db.execute("SELECT * FROM records").fetchall())
            self.assertEqual(db.execute("SELECT count(*) FROM counts").fetchone()[0], 0)
        self.assertIn('"method": "phone"', rows)
        self.assertNotIn("0900000001", rows)

    def test_needs_an_invite_code(self):
        self.assertEqual(self.web.post("/v1/phone/read", json={}, headers={"X-Invite-Code": "sai"}).status_code, 401)


if __name__ == "__main__":
    unittest.main()
