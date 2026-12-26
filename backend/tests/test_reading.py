import io
import unittest
from datetime import date

from PIL import Image

from shieldpay.social.images import BadImage, clean
from shieldpay.social.reading import (
    build_requests, drop_unsupported, parse_date, quote_in_text, to_check, username_from_link,
)
from shieldpay.social.scoring import InvalidCheck, score_account
from tests import render_mocks as mock
from tests.evaluation import grade
from tests.mocks import PROFILES
from tests.mocks import to_check as answer_key

TODAY = date.fromisoformat(mock.TODAY)
NO = {"state": "no", "quote": ""}


def yes(quote):
    return {"state": "yes", "quote": quote}


def perfect_reading(profile):
    """Câu trả lời của một AI đọc đúng hoàn toàn, dựng từ nội dung đã vẽ lên ảnh."""
    pid, answers = profile["id"], answer_key(profile)["signals"]
    has = {k for k, s in answers.items() if s["state"] == "yes"}
    blind = set(profile.get("unreadable", []))
    recent = "only_recent_posts" in has
    off = "comments_restricted" in has and "one_accuser" in blind
    accused = mock.ACCUSERS if "many_accusers" in has else [mock.ACCUSERS[0]] * 2 if "one_accuser" in has else []
    items = [{"name": n, "quote": q, "kind": "accuses_seller"} for n, q in accused]
    praise = mock.SAME_PRAISE if "similar_praise" in has else []
    raw = {
        "profile_top": {
            "readable": "all", "display_name": profile["name"],
            "has_profile_picture": "yes" if mock.GOODS[pid][0] else "no",
            "contact_info": "no" if "no_contact_info" in has else "yes",
        },
        "about": {
            "readable": "part" if "empty_profile" in blind else "all",
            "info_items": [] if {"empty_profile"} & (has | blind) else ["Bán hàng tự do", "Sống tại TP. Giả Lập"],
        },
        "transparency": {
            "readable": "none" if pid == "G10" else "all",
            "created_date": "11 tháng 12, 2026" if "page_under_90_days" in has else "3 tháng 5, 2021",
            "unrelated_former_name": yes(mock.FORMER_NAMES[pid]) if "unrelated_former_name" in has else NO,
            "foreign_admin": yes("Philippines (3)") if "foreign_admin" in has
            else {"state": "unreadable", "quote": ""} if "foreign_admin" in blind else NO,
        },
        "official_account": {"readable": "all", "display_name": mock.OFFICIAL_NAMES.get(pid, ""), "same_picture": "yes"},
        "recent_posts": {
            "readable": "all",
            "posts": [{"date": d, "text": ""} for d in (("2 ngày", "12 ngày") if recent else ("3 ngày", "14 tháng 9 lúc 20:15"))],
            "other_shop_image": yes(mock.OTHER_SHOP) if "other_shop_images" in has else NO,
            "pressure": yes(mock.PRESSURE) if "pressure_tactics" in has else NO,
        },
        "old_posts": {
            "readable": "none" if "content_change" in blind else "all",
            "posts": [{"date": "25 ngày" if recent else "12 tháng 3, 2024", "text": "Bài cũ"}],
            "end_of_page": "yes" if profile.get("reached_page_end") else "no",
            "content_change": yes(mock.OLD_POSTS[pid][0]) if "content_change" in has
            else {"state": "unreadable", "quote": ""} if "content_change" in blind else NO,
        },
        "comments": {
            "readable": "part" if "one_accuser" in blind else "all",
            "commenting": "off" if off else "limited" if "comments_restricted" in has else "open",
            "pressure": NO,
            "items": items + [{"name": n, "quote": q, "kind": "praises"} for n, q in praise]
            + [{"name": "Minh Thử", "quote": "Shop này có lừa đảo không?", "kind": "asks"}],
        },
    }
    given = [p for p, s in answer_key(profile)["photos"].items() if s != "missing"]
    return {n: raw[n] for n in given}, given


class PerfectReader(unittest.TestCase):
    def test_every_mock_profile_reaches_the_expected_signals_and_level(self):
        for profile in PROFILES:
            with self.subTest(profile["id"]):
                raw, given = perfect_reading(profile)
                check = to_check(raw, profile["account_type"], profile["link"], given, TODAY)
                texts = " ".join(q for _, q in mock.ACCUSERS)
                result = grade(profile, check, texts)
                self.assertEqual(result["wrong"], {})
                self.assertTrue(result["level_ok"])
                self.assertEqual(result["invented_accusations"], [])


class BrokenReader(unittest.TestCase):
    def test_garbage_is_unreadable_never_no_risk(self):
        given = ["profile_top", "about", "recent_posts", "comments"]
        for raw in ({}, {"comments": "x"}, {n: {} for n in given}, {n: {"readable": "all"} for n in given}):
            with self.subTest(raw=raw):
                check = to_check(raw, "personal", "https://facebook.com/a.b", given, TODAY)
                self.assertEqual(score_account(check)["level"], "insufficient")

    def test_partly_read_comments_do_not_mean_no_accusation(self):
        raw, given = perfect_reading(PROFILES[0])
        raw["comments"]["readable"] = "part"
        check = to_check(raw, "personal", PROFILES[0]["link"], given, TODAY)
        self.assertEqual(check["signals"]["one_accuser"]["state"], "unreadable")

    def test_nothing_is_confirmed_before_the_buyer_looks(self):
        raw, given = perfect_reading(PROFILES[2])
        with self.assertRaises(InvalidCheck):
            score_account(to_check(raw, "personal", PROFILES[2]["link"], given, TODAY))


class Images(unittest.TestCase):
    def test_tall_image_is_cut_without_losing_a_row_and_loses_hidden_data(self):
        image = Image.new("RGB", (10, 1500))
        for y in range(1500):
            image.paste((y % 256, y // 256, 0), (0, y, 10, y + 1))
        exif = image.getexif()
        exif[0x010E] = "vi tri bi mat"
        raw = io.BytesIO()
        image.save(raw, "PNG", exif=exif)
        self.assertIn(b"bi mat", raw.getvalue())
        rows = set()
        for part in clean(raw.getvalue(), 520):
            self.assertNotIn(b"bi mat", part)
            tile = Image.open(io.BytesIO(part))
            rows |= {tile.getpixel((0, y))[:2] for y in range(tile.height)}
        self.assertEqual(len(rows), 1500)
        self.assertEqual(len(clean(raw.getvalue())), 1)

    def test_other_files_are_rejected(self):
        with self.assertRaises(BadImage):
            clean(b"%PDF-1.4")


class Quotes(unittest.TestCase):
    PAGE = "Quân Thử  Chuyển khoản rồi mà KHÔNG giao hàng,\nnhắn tin không trả lời. Shop uy tín"

    def test_only_layout_case_and_punctuation_may_differ(self):
        self.assertTrue(quote_in_text("chuyển khoản rồi mà không giao hàng, nhắn tin", self.PAGE))
        for fake in ("chuyển khoản rồi mà đã giao hàng", "chuyen khoan roi", "shop lừa đảo", "giao hàng trả lời", "", "uy tí"):
            self.assertFalse(quote_in_text(fake, self.PAGE), fake)

    def test_unsupported_quote_is_dropped(self):
        raw, given = perfect_reading(PROFILES[2])
        check = to_check(raw, "personal", PROFILES[2]["link"], given, TODAY)
        self.assertEqual(drop_unsupported(check, "Còn hàng không shop?"), ["one_accuser"])
        self.assertEqual(check["signals"]["one_accuser"]["state"], "unreadable")


class DatesAndLinks(unittest.TestCase):
    def test_dates(self):
        for text, expected in {
            "3 giờ": "2026-12-26", "Vừa xong": "2026-12-26", "Hôm qua lúc 9:00": "2026-12-25", "2 tuần": "2026-12-12",
            "14 tháng 9 lúc 20:15": "2026-09-14", "28 tháng 12": "2025-12-28", "3 tháng 5, 2021": "2021-05-03",
            "05/03/2025": "2025-03-05",
        }.items():
            self.assertEqual(parse_date(text, TODAY), date.fromisoformat(expected), text)
        for text in ("", None, "31 tháng 2, 2025", "xyz", "3 tháng 5, 2030"):
            self.assertIsNone(parse_date(text, TODAY), text)

    def test_links(self):
        self.assertEqual(username_from_link("https://m.facebook.com/le.thu/?ref=1"), "le.thu")
        self.assertIsNone(username_from_link("https://www.facebook.com/profile.php?id=1000"))
        for bad in ("https://www.facebook.com/share/abc", "https://facebook.com.xau.example/a", "https://zalo.me/1", "facebook.com/"):
            with self.assertRaises(InvalidCheck):
                username_from_link(bad)


    def test_link_name_is_compared_like_vietnamese_names(self):
        for username, name, expected in (
            ("vu.an.9", "Vũ An", "no"), ("vuan99", "Vũ An", "no"), ("anvu", "Vũ An", "no"), ("lethuoa", "Lê Thu", "no"),
            ("tuanxemay", "Shop Hoa", "yes"), ("minh.dien.may", "Hồ Vy", "yes"), ("a.b", "", "unreadable"),
        ):
            raw = {"profile_top": {"readable": "all", "display_name": name}}
            check = to_check(raw, "personal", f"https://facebook.com/{username}", ["profile_top"], TODAY)
            self.assertEqual(check["signals"]["link_name_mismatch"]["state"], expected, (username, name))


class Requests(unittest.TestCase):
    def test_at_most_three_images_and_scores_never_sent(self):
        photos = {n: [b"x"] for n in ("profile_top", "about", "recent_posts", "comments", "old_posts", "official_account")}
        for request in build_requests(photos):
            self.assertLessEqual(len(request["images"]), 3)
            self.assertNotIn("điểm", request["system"] + request["prompt"].replace("đặc điểm", ""))


if __name__ == "__main__":
    unittest.main()
