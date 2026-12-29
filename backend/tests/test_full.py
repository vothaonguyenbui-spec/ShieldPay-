import json
import unittest
from itertools import combinations, product
from random import Random
from pathlib import Path

from shieldpay.full.scoring import LEVELS, LINKS, PARTS, RULES, flat, score_full
from shieldpay.shared.scoring import InvalidCheck, known_photos, rules_for

# Mọi tình huống đều là bịa. Điểm và mức tính tay từ bảng điểm của từng mục và cách gộp.
CASES = json.loads(Path(__file__).with_name("mock_full.json").read_text(encoding="utf-8"))


def part_check(kind: str, yes: list, unseen: tuple = ()) -> tuple:
    """Mọi nguồn đều đã xem, trừ unseen. Dấu hiệu không nhắc đến là "no". Trả về (tên mục, check)."""
    name = {"personal": "social", "page": "social", "stock": "image", "preorder": "image"}.get(kind, kind)
    rules = PARTS[name][1]
    photos = {p: "missing" if p in unseen else "ok" for p in known_photos(rules, kind)}
    signals = {}
    for signal_id, rule in rules_for(rules, kind).items():
        seen = (any(photos[p] == "ok" for p in rule["needs_any"]) if "needs_any" in rule else all(photos[p] == "ok" for p in rule["needs_all"]))
        signals[signal_id] = {"state": "yes" if signal_id in yes else "no" if seen else "unreadable"}
    check = {"photos": photos, "signals": signals}
    if name == "social":
        check |= {"account_type": kind, "reached_page_end": True}
    if name == "image":
        check["kind"] = kind
    return name, check


def full_check(case: dict) -> dict:
    parts = dict(part_check(kind, yes, tuple(case.get("unseen", {}).get(kind, ()))) for kind, yes in case["parts"].items())
    return {"parts": parts, "failed": case.get("failed", []), "links": case.get("links", {})}


def some_checks():
    """Vài trạng thái tiêu biểu của từng mục, đủ nhẹ, vừa và nặng."""
    chosen = {
        "bank": [[], ["name_partial"], ["name_mismatch"], ["one_report"], ["one_report", "personal_account"], ["unsure_report"], ["bank_warning"], ["ntrust_warning", "name_partial"]],
        "phone": [[], ["internet_number"], ["warned_prefix"], ["old_report", "unreachable"], ["one_report"], ["foreign_number", "internet_number"], ["many_reports"], ["ntrust_warning"]],
        "chat": [[], ["rush", "no_check"], ["threat"], ["rush", "deleted", "hard_to_trace"], ["other_account"], ["extra_fee"], ["no_proof", "own_middleman"], ["blocked"]],
        "stock": [[], ["seen_elsewhere"], ["seen_elsewhere", "refused"], ["borrowed_photo"], ["promo_only", "ai_guess"], ["ai_file"], ["check_pasted"]],
        "price": [[], ["below"], ["far_below"]],
        "personal": [[], ["link_name_mismatch"], ["link_name_mismatch", "pressure_tactics", "other_shop_images"], ["link_name_mismatch", "pressure_tactics"], ["one_accuser"], ["content_change", "other_shop_images"], ["only_recent_posts"], ["many_accusers"]],
    }
    every = list(product(*([None, *states] for states in chosen.values())))
    # Hơn hai trăm nghìn cách ghép, nên lấy một phần cố định cho nhanh.
    for picks in Random(7).sample(every, 1500):
        parts = dict(part_check(kind, yes) for kind, yes in zip(chosen, picks) if yes is not None)
        if parts:
            yield parts


class Cases(unittest.TestCase):
    def test_match_hand_calculation(self):
        for case in CASES:
            with self.subTest(case["id"], about=case["about"]):
                result = score_full(full_check(case))
                self.assertEqual((result["score"], result["level"]), (case["score"], case["level"]))
                self.assertEqual(len(result["same_fact"]), case.get("same_fact", 0))
                self.assertEqual(len(result["light_parts"]), case.get("light_parts", 0))

    def test_cover_every_level(self):
        self.assertEqual({c["level"] for c in CASES}, set(LEVELS))
        self.assertEqual(set(RULES["levels"]), set(LEVELS))


class Combining(unittest.TestCase):
    def test_every_signal_of_every_part_has_one_place(self):
        placed = [(part, s) for rule in RULES["same_fact"].values() for part, ids in rule["signals"].items() for s in ids]
        placed += [(part, s) for part, ids in RULES["alone"].items() for s in ids]
        known = [(name, s) for name, (_, rules) in PARTS.items() for s in rules["signals"]] + [(LINKS, s) for s in RULES["links"]]
        self.assertEqual(sorted(placed), sorted(known))
        self.assertEqual(set(RULES["parts"]), set(PARTS))

    def test_points_shown_add_up_to_the_score(self):
        for parts in some_checks():
            result = score_full({"parts": parts})
            total = sum(s["points"] for s in result["signals"]) + sum(p["points"] for p in result["light_parts"])
            self.assertEqual(result["score"], min(total, 100))

    def test_one_part_alone_is_the_single_check(self):
        for parts in some_checks():
            for name, check in parts.items():
                single, full = PARTS[name][0](check), score_full({"parts": {name: check}})
                self.assertEqual((full["score"], full["level"]), (single["score"], single["level"]))

    def test_adding_a_part_never_makes_it_look_better(self):
        for parts in some_checks():
            full = score_full({"parts": parts})
            for size in range(1, len(parts)):
                for names in combinations(parts, size):
                    fewer = score_full({"parts": {n: parts[n] for n in names}})
                    self.assertGreaterEqual(full["score"], fewer["score"])
                    self.assertGreaterEqual(LEVELS.index(full["level"]), LEVELS.index(fewer["level"]))

    def test_photo_seen_elsewhere_never_helps_red(self):
        for parts in some_checks():
            if parts.get("image", {}).get("signals", {}).get("seen_elsewhere", {}).get("state") != "yes":
                continue
            without = json.loads(json.dumps(parts))
            without["image"]["signals"]["seen_elsewhere"]["state"] = "no"
            self.assertEqual(score_full({"parts": parts})["level"] == "high", score_full({"parts": without})["level"] == "high")

    def test_red_always_has_direct_evidence(self):
        for parts in some_checks():
            result = score_full({"parts": parts})
            if result["level"] == "high":
                self.assertTrue(any(s["direct"] for s in result["signals"]))

    def test_failed_part_is_never_green(self):
        for parts in some_checks():
            for failed in set(PARTS) - set(parts):
                result = score_full({"parts": parts, "failed": [failed]})
                self.assertGreaterEqual(LEVELS.index(result["level"]), LEVELS.index("insufficient"))
                self.assertEqual(result["failed"], [failed])

    def test_same_advice_is_said_once(self):
        for parts in some_checks():
            advice = [json.dumps(a) for a in score_full({"parts": parts})["advice"]]
            self.assertEqual(len(advice), len(set(advice)))
            self.assertLessEqual(len(advice), RULES["max_advice"])


class Refused(unittest.TestCase):
    def test_wrong_shapes(self):
        name, bank = part_check("bank", [])
        clean = {name: bank}
        for wrong in ({}, {"parts": {}}, {"parts": []}, {"parts": {"la": bank}}, {"parts": {"bank": []}}, {"parts": clean, "failed": ["bank"]},
                      {"parts": clean, "failed": "phone"}, {"parts": clean, "failed": [["phone"]]}, {"parts": clean, "links": {"la": "yes"}},
                      {"parts": clean, "links": {"hotline": "co"}}, {"parts": clean, "links": {"hotline": []}}, {"parts": clean, "links": []},
                      {"parts": {}, "links": {"hotline": "no"}}):
            with self.subTest(wrong=wrong), self.assertRaises(InvalidCheck):
                score_full(wrong)

    def test_two_reports_needs_a_report_in_two_parts(self):
        parts = dict([part_check("bank", ["one_report"]), part_check("phone", [])])
        with self.assertRaises(InvalidCheck):
            score_full({"parts": parts, "links": {"two_reports": "yes"}})


class Saving(unittest.TestCase):
    def test_flat_keeps_only_states(self):
        check = full_check(next(c for c in CASES if c["id"] == "F05"))
        saved = flat(check)
        self.assertEqual(saved["signals"]["bank.one_report"]["state"], "yes")
        self.assertEqual(saved["signals"]["links.two_reports"], {"state": "yes"})
        self.assertEqual(saved["photos"]["phone.checkscam"], "ok")


if __name__ == "__main__":
    unittest.main()
