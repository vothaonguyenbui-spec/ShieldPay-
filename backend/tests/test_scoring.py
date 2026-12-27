import unittest

from shieldpay.shared import scoring
from shieldpay.shared.scoring import InvalidCheck
from shieldpay.social.scoring import RULES, score_account
from tests.mocks import PROFILES, to_check


def personal(**changes):
    check = {
        "account_type": "personal",
        "photos": {p: "ok" for p in RULES["required_photos"]["personal"]},
        "signals": {k: {"state": "no"} for k, r in RULES["signals"].items() if "personal" in r["points"]},
    }
    check.update(changes)
    return check


class MockProfiles(unittest.TestCase):
    def test_results_match_hand_calculation(self):
        for profile in PROFILES:
            with self.subTest(profile["id"]):
                expected = profile["expected"]
                result = score_account(to_check(profile))
                self.assertEqual((result["score"], result["level"]), (expected["score"], expected["level"]))
                counted = set(profile["yes"]) - set(expected.get("not_counted", []))
                self.assertEqual({s["id"] for s in result["signals"]}, counted)
                if "not_checked" in expected:
                    self.assertEqual(result["not_checked"], expected["not_checked"])

    def test_set_covers_the_test_plan(self):
        kinds = [p["account_type"] for p in PROFILES]
        self.assertGreaterEqual(kinds.count("personal"), 20)
        self.assertGreaterEqual(kinds.count("page"), 10)
        self.assertEqual(len({p["id"] for p in PROFILES}), len(PROFILES))
        self.assertEqual({p["expected"]["level"] for p in PROFILES}, set(RULES["levels"]))
        self.assertLessEqual({15, 20, 40, 45}, {p["expected"]["score"] for p in PROFILES})
        for kind in ("personal", "page"):
            counted = set()
            for p in PROFILES:
                if p["account_type"] == kind:
                    counted |= set(p["yes"]) - set(p["expected"].get("not_counted", []))
            self.assertEqual(counted, {k for k, r in RULES["signals"].items() if kind in r["points"]})


# Chép tay từ bảng điểm đã duyệt: (độ mạnh, điểm hồ sơ cá nhân, điểm Trang).
APPROVED = {
    "many_accusers": ("strong", 45, 45),
    "impersonation": ("strong", 45, 45),
    "one_accuser": ("medium", 25, 25),
    "content_change": ("medium", 15, None),
    "unrelated_former_name": ("medium", None, 20),
    "foreign_admin": ("medium", None, 15),
    "similar_praise": ("medium", 15, 15),
    "other_shop_images": ("weak", 10, 10),
    "link_name_mismatch": ("weak", 10, None),
    "only_recent_posts": ("weak", 10, None),
    "page_under_90_days": ("weak", None, 10),
    "pressure_tactics": ("weak", 10, 10),
    "comments_restricted": ("weak", 5, 5),
    "empty_profile": ("weak", 5, None),
    "no_contact_info": ("weak", None, 5),
}


class ApprovedTable(unittest.TestCase):
    def test_rules_file_matches_approved_table(self):
        actual = {
            k: (r["strength"], r["points"].get("personal"), r["points"].get("page"))
            for k, r in RULES["signals"].items()
        }
        self.assertEqual(actual, APPROVED)


class SafetyRules(unittest.TestCase):
    def test_empty_check_is_never_reported_as_no_risk(self):
        self.assertEqual(score_account({"account_type": "personal"})["level"], "insufficient")

    def test_unanswered_signal_counts_as_unreadable(self):
        self.assertEqual(score_account(personal(signals={}))["level"], "insufficient")

    def test_unconfirmed_accusation_counts_but_is_marked(self):
        result = score_account(personal(signals={**personal()["signals"], "one_accuser": {"state": "yes", "quote": "x"}}))
        self.assertEqual((result["level"], result["score"]), ("caution", 25))
        self.assertFalse(result["signals"][0]["confirmed_by_buyer"])

    def test_every_signal_has_its_own_advice(self):
        texts = [r["advice"]["text"] for r in RULES["signals"].values()]
        self.assertEqual(len(set(texts)), len(texts))
        result = score_account(personal(signals={**personal()["signals"], "pressure_tactics": {"state": "yes"}}))
        self.assertIn(RULES["signals"]["pressure_tactics"]["advice"], result["advice"])

    def test_insufficient_says_which_photos_to_take(self):
        check = personal()
        check["photos"]["about"] = "missing"
        check["signals"]["one_accuser"] = {"state": "unreadable"}
        advice = {a["title"]: a["text"] for a in score_account(check)["advice"]}
        self.assertEqual(advice["Chụp thêm"], "Phần giới thiệu.")
        self.assertEqual(advice["Chụp lại rõ hơn"], "Bình luận dưới một bài bán hàng.")

    def test_yes_without_its_photo_is_rejected(self):
        check = personal(signals={"one_accuser": {"state": "yes", "confirmed_by_buyer": True}})
        check["photos"]["comments"] = "missing"
        with self.assertRaises(InvalidCheck):
            score_account(check)

    def test_bad_input_is_rejected(self):
        bad = [
            {"account_type": "instagram"},
            personal(signals={"foreign_admin": {"state": "no"}}),
            personal(signals={"one_accuser": {"state": "maybe"}}),
            personal(signals={"one_accuser": "yes"}),
            personal(photos={"transparency": "ok"}),
            personal(photos={"comments": "blurry"}),
            personal(read_by="robot"),
        ]
        for check in bad:
            with self.subTest(check=check), self.assertRaises(InvalidCheck):
                score_account(check)

    def test_result_never_says_safe(self):
        for level in RULES["levels"].values():
            self.assertNotIn("an toàn", level["label"].lower())
        for level in ("few_signs", "none_seen"):
            self.assertIn("không có nghĩa là an toàn", RULES["levels"][level]["verdict"])
        self.assertEqual(score_account(personal(read_by="buyer"))["read_by"], "buyer")


class SharedScoring(unittest.TestCase):
    def test_a_check_without_photos_uses_the_same_levels(self):
        signal = {"label": "Bị báo cáo", "advice": {"title": "a", "text": "b"}, "strength": "strong", "points": {"so": 45}, "needs_all": []}
        rules = {**RULES, "required_photos": {"so": []}, "optional_photos": [], "signals": {"reported": signal}}
        levels = {state: scoring.score(rules, "thu", "so", {"signals": {"reported": {"state": state}}})["level"]
                  for state in ("yes", "no", "unreadable")}
        self.assertEqual(levels, {"yes": "high", "no": "none_seen", "unreadable": "insufficient"})


if __name__ == "__main__":
    unittest.main()
