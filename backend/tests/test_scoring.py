import unittest
from itertools import combinations

from shieldpay.shared import scoring
from shieldpay.shared.scoring import InvalidCheck
from shieldpay.social.scoring import RULES, score_account
from tests.mocks import PROFILES, to_check


def clean(kind):
    return {
        "account_type": kind,
        "photos": {p: "ok" for p in RULES["required_photos"][kind]},
        "signals": {k: {"state": "no"} for k, r in RULES["signals"].items() if kind in r["points"]},
    }


def personal(**changes):
    return {**clean("personal"), **changes}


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
        self.assertLessEqual({16, 20, 41, 45}, {p["expected"]["score"] for p in PROFILES})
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

    def test_no_green_light_for_a_new_account(self):
        for kind, signal, words in (("personal", "only_recent_posts", "30 ngày"), ("page", "page_under_90_days", "90 ngày")):
            for state, level in (("no", "none_seen"), ("unreadable", "too_new"), ("yes", "too_new")):
                check = {**clean(kind), "reached_page_end": True}
                check["signals"][signal] = {"state": state}
                with self.subTest(kind=kind, state=state):
                    result = score_account(check)
                    self.assertEqual(result["level"], level)
                    self.assertEqual(words in result["verdict"], level == "too_new")

    def test_new_account_with_real_signs_is_still_yellow(self):
        check = clean("page")
        for signal in ("page_under_90_days", "one_accuser"):
            check["signals"][signal] = {"state": "yes"}
        self.assertEqual(score_account(check)["level"], "caution")

    def test_yellow_names_the_accusation_first(self):
        accused = score_account(personal(signals={**personal()["signals"], "one_accuser": {"state": "yes"}}))
        other = score_account(personal(signals={**personal()["signals"], "similar_praise": {"state": "yes"}, "empty_profile": {"state": "yes"}}))
        self.assertEqual((accused["level"], other["level"]), ("caution", "caution"))
        self.assertIn("Có người tố", accused["verdict"])
        self.assertEqual(other["verdict"], RULES["levels"]["caution"]["verdict"])

    def test_unanswered_signal_counts_as_unreadable(self):
        self.assertEqual(score_account(personal(signals={}))["level"], "insufficient")

    def test_unconfirmed_accusation_counts_but_is_marked(self):
        result = score_account(personal(signals={**personal()["signals"], "one_accuser": {"state": "yes", "quote": "x"}}))
        self.assertEqual((result["level"], result["score"]), ("caution", 25))
        self.assertFalse(result["signals"][0]["confirmed_by_buyer"])

    def test_indirect_signs_alone_are_never_red(self):
        for kind in ("personal", "page"):
            indirect = [k for k, r in RULES["signals"].items() if kind in r["points"] and not r.get("direct")]
            for size in range(1, len(indirect) + 1):
                for names in combinations(indirect, size):
                    suspicion = sum(RULES["signals"][k]["points"][kind] for k in names)
                    self.assertLess(scoring.total_points(0, suspicion, RULES["thresholds"]), 45, names)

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
        texts = [s[key] for s in RULES["signals"].values() for key in ("label", "verdict") if key in s]
        texts += [s["green_needs_no"]["verdict"] for s in RULES["signals"].values() if "green_needs_no" in s]
        self.assertNotIn("an toàn", " ".join(texts).lower())
        for level in ("few_signs", "none_seen"):
            self.assertIn("không có nghĩa là an toàn", RULES["levels"][level]["verdict"])
        self.assertEqual(score_account(personal(read_by="buyer"))["read_by"], "buyer")


class Formula(unittest.TestCase):
    """Điểm = T + 45 × (1 − (5/9)^(N/20)), làm tròn xuống. Các số dưới đây tính tay."""

    def total(self, direct, *suspicions):
        rows = [{"direct": True, "table_points": p} for p in direct] + [{"direct": False, "table_points": p} for p in suspicions]
        total = scoring.share_points(rows, RULES["thresholds"])
        self.assertEqual(sum(r["points"] for r in rows), total)  # các dòng người mua thấy cộng lại đúng bằng điểm
        return total, [r["points"] for r in rows]

    def test_worked_examples(self):
        for direct, suspicions, total in (([], [], 0), ([], [20], 20), ([], [10, 10], 20), ([], [25], 23), ([], [25, 25], 34), ([], [40], 31),
                                          ([], [60], 37), ([], [100], 42), ([25], [], 25), ([25], [20], 45), ([25], [15], 41), ([25], [25], 48),
                                          ([45], [], 45), ([45, 25], [20], 90)):
            with self.subTest(direct=direct, suspicions=suspicions):
                self.assertEqual(self.total(direct, *suspicions)[0], total)

    def test_equal_signs_get_equal_shares(self):
        self.assertEqual(self.total([25], 25, 25)[1], [25, 17, 17])
        self.assertEqual(self.total([], 20, 10, 10)[1], [15, 8, 8])

    def test_more_signs_never_lower_the_score(self):
        for direct in (0, 25, 45):
            totals = [scoring.total_points(direct, n, RULES["thresholds"]) for n in range(0, 400, 5)]
            self.assertEqual(totals, sorted(totals))
            self.assertLess(totals[-1], direct + 45)

    def test_colour_follows_the_score_alone(self):
        for total, level in ((0, "none_seen"), (19, "few_signs"), (20, "caution"), (44, "caution"), (45, "high"), (100, "high")):
            self.assertEqual(scoring._choose_level(RULES, total, [], []), level)


class SharedScoring(unittest.TestCase):
    def test_a_check_without_photos_uses_the_same_levels(self):
        signal = {"label": "Bị báo cáo", "advice": {"title": "a", "text": "b"}, "direct": True, "strength": "strong", "points": {"so": 45}, "needs_all": []}
        rules = {**RULES, "required_photos": {"so": []}, "optional_photos": [], "signals": {"reported": signal}}
        levels = {state: scoring.score(rules, "thu", "so", {"signals": {"reported": {"state": state}}})["level"]
                  for state in ("yes", "no", "unreadable")}
        self.assertEqual(levels, {"yes": "high", "no": "none_seen", "unreadable": "insufficient"})


if __name__ == "__main__":
    unittest.main()
