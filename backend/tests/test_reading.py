import io
import unittest
from datetime import date

from PIL import Image, ImageDraw
from rapidfuzz import fuzz

from shieldpay.social.avatars import same_picture
from shieldpay.social.check import decide_picture
from shieldpay.shared.images import BadImage, clean
from shieldpay.social.reading import (
    SAME_PRAISE_RATIO, build_requests, drop_unsupported, parse_date, quotes_in, to_check, username_from_link,
)
from shieldpay.shared.scoring import InvalidCheck
from shieldpay.social.scoring import score_account
from shieldpay.shared.second_reading import cross_check
from shieldpay.shared.text import quote_in_text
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
            "pressure": {"kind": "refuses_cod", "quote": mock.PRESSURE} if "pressure_tactics" in has else {"kind": "none", "quote": ""},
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
            "pressure": {"kind": "none", "quote": ""},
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
        result = score_account(to_check(raw, "personal", PROFILES[2]["link"], given, TODAY))
        self.assertEqual([(s["id"], s["must_confirm"], s["confirmed_by_buyer"]) for s in result["signals"]], [("one_accuser", True, False)])


class Accusers(unittest.TestCase):
    def found(self, *people):
        items = [{"name": name, "quote": quote, "kind": "accuses_seller"} for name, quote in people]
        raw = {"comments": {"readable": "all", "commenting": "open", "items": items}}
        signals = to_check(raw, "personal", "https://facebook.com/a.b", ["comments"], TODAY)["signals"]
        return [k for k in ("many_accusers", "one_accuser") if signals[k]["state"] == "yes"]

    def test_names_in_any_script_are_different_people(self):
        self.assertIn("many_accusers", self.found(("김가짜", "lừa đảo đó mọi người"), ("이예시", "shop này lừa mình 300k")))
        self.assertIn("many_accusers", self.found(("", "lừa đảo đó mọi người"), ("", "shop này lừa mình 300k")))

    def test_one_person_writing_twice_is_still_one(self):
        for name in ("김가짜", "Lan Thử"):
            self.assertEqual(self.found((name, "lừa đảo đó mọi người"), (name, "shop này lừa mình 300k")), ["one_accuser"])


class OldPosts(unittest.TestCase):
    def state(self, recent, old=None, end="no", readable="all"):
        raw = {"recent_posts": {"readable": "all", "posts": [{"date": d} for d in recent]}}
        if old:
            raw["old_posts"] = {"readable": readable, "end_of_page": end, "posts": [{"date": d} for d in old]}
        return to_check(raw, "personal", "https://facebook.com/a.b", list(raw), TODAY)["signals"]["only_recent_posts"]["state"]

    def test_one_older_post_is_enough_without_reaching_the_end(self):
        self.assertEqual(self.state(["2 ngày"], ["3 tháng 5"]), "no")
        self.assertEqual(self.state(["2 ngày", "14 tháng 9"]), "no")

    def test_only_recent_needs_the_end_of_the_page(self):
        self.assertEqual(self.state(["2 ngày"]), "unreadable")
        self.assertEqual(self.state(["2 ngày"], ["20 ngày"]), "unreadable")
        self.assertEqual(self.state(["2 ngày"], ["20 ngày"], end="yes"), "yes")

    def test_dates_from_an_unreadable_photo_are_not_used(self):
        self.assertEqual(self.state(["2 ngày"], ["3 tháng 5"], readable="none"), "unreadable")


class Pressure(unittest.TestCase):
    def test_deposits_and_payment_information_are_not_counted(self):
        for kind, expected in (("payment_info", "no"), ("demands_deposit", "no"), ("none", "no"), ("refuses_cod", "yes"),
                               ("rushes_buyer", "yes"), ("unreadable", "unreadable"), ("lạ", "unreadable")):
            raw = {"recent_posts": {"readable": "all", "pressure": {"kind": kind, "quote": "Mình nhận chuyển khoản"}}}
            check = to_check(raw, "page", "https://facebook.com/a.b", list(raw), TODAY)
            self.assertEqual(check["signals"]["pressure_tactics"]["state"], expected, kind)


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
            "05/03/2025": "2025-03-05", "2 thg 1, 2024": "2024-01-02",
            "3d": "2026-12-23", "2w": "2026-12-12", "1y": "2025-12-26", "Yesterday at 10:00": "2026-12-25",
            "September 14 at 8:15 PM": "2026-09-14", "March 12, 2024": "2024-03-12", "14 September 2024": "2024-09-14",
        }.items():
            self.assertEqual(parse_date(text, TODAY), date.fromisoformat(expected), text)
        for text in ("", None, "31 tháng 2, 2025", "xyz", "3 tháng 5, 2030"):
            self.assertIsNone(parse_date(text, TODAY), text)

    def test_links(self):
        self.assertEqual(username_from_link("https://m.facebook.com/le.thu/?ref=1"), "le.thu")
        self.assertIsNone(username_from_link("https://www.facebook.com/profile.php?id=1000"))
        self.assertIsNone(username_from_link("https://www.facebook.com/groups/123/user/456/"))
        self.assertEqual(username_from_link("https://www.facebook.com/people/B%E1%BB%91ng-M%C3%A2y/1000/"), "Bống-Mây")
        self.assertEqual(username_from_link("https://www.facebook.com/p/Tiem-Mau-61550000000001/"), "Tiem-Mau")
        for bad in ("https://www.facebook.com/share/abc", "https://facebook.com.xau.example/a", "https://zalo.me/1", "facebook.com/",
                    "https://www.facebook.com/permalink.php?story_fbid=1&id=1000", "https://www.facebook.com/photo.php?fbid=1",
                    "https://m.facebook.com/story.php?story_fbid=1&id=1000", "https://www.facebook.com/groups/123/permalink/456/",
                    "https://www.facebook.com/hashtag/abc", "https://www.facebook.com/r/abc/", "https://www.facebook.com/profile.php", "https://www.facebook.com/p/"):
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


PRAISE = [
    "Hàng đẹp y hình, giao nhanh, shop tư vấn nhiệt tình", "Mình mua hai lần rồi, lần nào cũng ưng",
    "Shop đóng gói kỹ, có tặng kèm quà nhỏ xinh", "Áo mặc vừa người, vải mát, sẽ quay lại",
    "Giao hàng nhanh, đóng gói cẩn thận, cảm ơn shop", "Chất lượng tốt so với giá tiền, rất hài lòng",
    "Shop nhiệt tình, trả lời tin nhắn nhanh lắm", "Hàng nhận được đúng mô tả, màu đẹp hơn hình",
    "Mẹ mình rất thích, lần sau sẽ đặt thêm", "Đặt hôm trước hôm sau có hàng, quá nhanh luôn",
    "Sản phẩm dùng tốt, shop bảo hành đàng hoàng", "Giày êm chân, đi cả ngày không đau, ưng lắm",
    "Hàng đẹp, giao nhanh, sẽ ủng hộ shop dài dài", "Mua cho con gái, bé thích mê, cảm ơn shop nhiều",
    "Giá hợp lý, hàng chắc chắn, shop dễ thương",
]


class Praise(unittest.TestCase):
    def state(self, quotes):
        items = [{"name": f"Người {i}", "quote": q, "kind": "praises"} for i, q in enumerate(quotes)]
        raw = {"comments": {"readable": "all", "commenting": "open", "items": items}}
        check = to_check(raw, "personal", "https://facebook.com/a.b", ["comments"], TODAY)
        return check["signals"]["similar_praise"]["state"]

    def test_real_sounding_praise_is_not_grouped(self):
        self.assertEqual(self.state(PRAISE), "no")
        close = [(a, b) for i, a in enumerate(PRAISE) for b in PRAISE[i + 1:] if fuzz.ratio(a, b) >= SAME_PRAISE_RATIO]
        self.assertEqual(close, [])  # 105 cặp

    def test_short_praise_is_ignored(self):
        self.assertEqual(self.state(["Shop uy tín"] * 5), "no")

    def test_copied_praise_with_small_edits_is_grouped(self):
        for text in PRAISE:
            self.assertEqual(self.state([text, text + " ạ", text.replace(",", "") + "!!"]), "yes", text)

    def test_two_people_are_not_enough(self):
        self.assertEqual(self.state([PRAISE[0], PRAISE[0]]), "no")


class SecondReading(unittest.TestCase):
    RAW = {"recent_posts": {"readable": "all", "posts": [{"date": "1 tuần", "text": "Chậu gốm trồng cây"}, {"date": "2 tuần", "text": "Đất trộn sẵn"}]}}

    def test_photo_with_only_invented_text_becomes_unreadable(self):
        for text in ("", "Thích Bình luận Chia sẻ"):
            self.assertEqual(cross_check(self.RAW, {"recent_posts": text}, quotes_in)["recent_posts"]["readable"], "none")
        self.assertEqual(self.RAW["recent_posts"]["readable"], "all")

    def test_one_confirmed_quote_keeps_the_photo(self):
        checked = cross_check(self.RAW, {"recent_posts": "Chau gốm trồng cây"}, quotes_in)
        self.assertEqual(checked, self.RAW)


class Pictures(unittest.TestCase):
    def test_ai_and_hash_must_not_disagree_silently(self):
        for ai, same, expected in (("no", True, "yes"), ("yes", True, "yes"), ("yes", False, "unreadable"),
                                   ("yes", None, "unreadable"), ("no", False, "no")):
            raw = {"official_account": {"same_picture": ai}}
            decide_picture(raw, same)
            self.assertEqual(raw["official_account"]["same_picture"], expected)

    def test_same_drawing_at_another_size_and_place(self):
        def page(size, x, y, mark):
            # Vẽ gấp bốn rồi thu nhỏ để viền mịn như trình duyệt vẽ.
            size, x, y = size * 4, x * 4, y * 4
            image = Image.new("RGB", (3600, 2480), "white")
            draw = ImageDraw.Draw(image)
            draw.ellipse((x, y, x + size, y + size), fill="navy")
            a, b = x + size * 0.3, y + size * 0.3
            box = (a, b, a + size * 0.4, b + size * 0.4)
            draw.rectangle(box, fill="gold") if mark == "square" else draw.line(box, fill="white", width=size // 8)
            out = io.BytesIO()
            image.resize((900, 620), Image.LANCZOS).save(out, "PNG")
            return out.getvalue()

        self.assertIs(same_picture(page(170, 80, 90, "square"), page(120, 380, 60, "square")), True)
        self.assertIs(same_picture(page(170, 80, 90, "square"), page(170, 80, 90, "line")), False)

    def test_lookalike_letters(self):
        for fake in ("C0ffee Nắng", "Coffee Nắng Official", "Cоffee Nẵng"):
            raw = {"profile_top": {"readable": "all", "display_name": fake},
                   "official_account": {"readable": "all", "display_name": "Coffee Nắng", "same_picture": "yes"}}
            check = to_check(raw, "personal", "https://facebook.com/a.b", list(raw), TODAY)
            self.assertEqual(check["signals"]["impersonation"]["state"], "yes", fake)


class Requests(unittest.TestCase):
    def test_at_most_three_images_and_scores_never_sent(self):
        photos = {n: [b"x"] for n in ("profile_top", "about", "recent_posts", "comments", "old_posts", "official_account")}
        for request in build_requests(photos):
            self.assertLessEqual(len(request["images"]), 3)
            self.assertNotIn("điểm", request["system"] + request["prompt"].replace("đặc điểm", ""))


if __name__ == "__main__":
    unittest.main()
