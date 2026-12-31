import json
import time
import unittest
from datetime import date
from unittest import mock

from shieldpay.phone import websearch
from shieldpay.price import lookup

# Tên món, shop và giá đều là bịa. Cách viết giá thì chép theo các trang bán hàng Việt Nam thật.
TODAY = date(2026, 12, 28)


class ReadPrices(unittest.TestCase):
    def check(self, cases):
        for text, expected in cases.items():
            with self.subTest(text):
                self.assertEqual(lookup.read_prices(text), expected)

    def test_every_way_to_write_a_price(self):
        self.check({
            "Giá 5.190.000 đ": [5_190_000],
            "9.890.000₫": [9_890_000],
            "₫450.000": [450_000],
            "100.000 VNĐ": [100_000],
            "11,290,000đ": [11_290_000],
            "450000 đồng": [450_000],
            "7,9 triệu": [7_900_000],
            "5.85 triệu": [5_850_000],
            "6 triệu đồng": [6_000_000],
            "1tr2": [1_200_000],
            "1tr25": [1_250_000],
            "1tr50k": [1_050_000],
            "1 triệu 50 nghìn": [1_050_000],
            "1 triệu 290": [1_290_000],
            "1 triệu 290k": [1_290_000],
            "chỉ 7 triệu 5.": [7_500_000],
            "2 củ": [2_000_000],
            "450k": [450_000],
            "1.290k": [1_290_000],
            "350 nghìn": [350_000],
            "350 ngàn đồng": [350_000],
        })

    def test_a_range_gives_both_ends(self):
        self.check({
            "5,85 triệu - 7,15 triệu": [5_850_000, 7_150_000],
            "13.490.000đ – 14.200.000đ": [13_490_000, 14_200_000],
            "109.000 – 1.000.000 VNĐ": [109_000, 1_000_000],
            "1tr2-1tr5": [1_200_000, 1_500_000],
            "9 - 11 triệu": [9_000_000, 11_000_000],
            "từ 350 đến 500k": [350_000, 500_000],
        })

    def test_money_that_is_not_the_price(self):
        self.check({
            "Giảm 500.000đ": [], "Giảm giá 100.000đ": [], "Tiết kiệm 1.200.000₫": [], "Trả góp 500.000đ": [],
            "850.000đ/tháng": [], "5 triệu đồng/tháng": [], "1.200.000đ x 12 tháng": [], "Phí ship 30.000đ": [], "Phí vận chuyển 30k": [],
            "Freeship đơn từ 300.000đ": [], "Voucher 50.000đ": [], "Đặt cọc 200k": [], "Đặt cọc chỉ 500.000đ": [], "Trả góp chỉ 990.000đ": [], "Giá gốc 1.290.000₫": [],
            "Giá niêm yết: 24.990.000đ": [], "ra mắt với mức 24.990.000đ": [], "Thu cũ 3.000.000đ": [], "tặng quà trị giá 300k": [],
            "Cho thuê 150k": [], "100k lượt xem": [], "đã bán 1k": [], "Tivi 4K": [], "màn hình 4k 55 inch": [],
        })

    def test_the_price_after_a_discount_is_kept(self):
        self.check({
            "Giá gốc 1.290.000₫ còn 890.000₫": [890_000],
            "Giảm 30% chỉ còn 400.000đ": [400_000],
            "Giá khuyến mãi 9.990.000đ": [9_990_000],
            "Giá khuyến mãi: 9.990.000đ - Giá thị trường: 15.990.000đ": [9_990_000],
            "Trả góp 0% chỉ 11.990.000đ": [11_990_000],
            "Trả góp 0% còn 11.990.000đ": [11_990_000],
            "Miễn phí vận chuyển chỉ 350.000đ": [350_000],
            "Album miễn phí ship còn 350.000đ": [350_000],
            "Giá sau giảm 450.000đ": [450_000],
            "Giá sau khi giảm: 450.000đ": [450_000],
            "Giá 12.490.000đ, trả trước chỉ 4.490.000đ": [12_490_000],
            "Miễn phí ship. Giá 450.000đ": [450_000],
            "Miễn phí ship, giá chỉ 450.000đ": [450_000],
        })

    def test_numbers_that_are_not_money(self):
        self.check({"iPhone 13 128GB": [], "Ver 2": [], "Hotline 1900 1234": [], "Năm 2026": [], "size 38": [], "0900 000 001": [], "": []})


class SameItem(unittest.TestCase):
    def check(self, product, same, others):
        for title in same:
            with self.subTest(title):
                self.assertTrue(lookup.same_item(product, title, ""))
        for title in others:
            with self.subTest(title):
                self.assertFalse(lookup.same_item(product, title, ""))

    def test_phones(self):
        self.check("iPhone 13 128GB cũ",
                   ["Điện thoại iPhone 13 128GB cũ đẹp giá rẻ", "Apple iPhone13 128 GB Đen", "iPhone 13 (128GB) Likenew 99%"],
                   ["iPhone 12 128GB cũ", "iPhone 13 256GB cũ", "iPhone 13 Pro Max 128GB cũ", "Ốp lưng iPhone 13 128GB", "Thay pin iPhone 13 128GB",
                    "Samsung S13 128GB", "iPhone 13 mini 128GB"])
        self.assertTrue(lookup.same_item("ốp lưng iPhone 13", "Ốp lưng iPhone 13 trong suốt", ""))

    def test_other_models_sizes_and_parts(self):
        text = "có đủ iPhone 13 pro max 128GB 256GB, PS5, AirPods Pro 2, S23 ultra, 100ml"
        for product, titles in {
            "iPhone 13 Pro Max 256GB": ["iPhone 13 256GB", "iPhone 13 Pro 256GB"], "iPhone 13 128GB": ["iPhone 13 256GB", "Case iPhone 13", "Pin iPhone 13", "Màn hình iPhone 13", "Kính lưng iPhone 13", "Xác iPhone 13", "Mô hình iPhone 13"],
            "Samsung S23 Ultra": ["Samsung S23"], "AirPods Pro 2": ["Hộp sạc AirPods Pro 2", "AirPods Pro 2 1 bên", "Tai trái AirPods Pro 2"], "PS5": ["Tay cầm PS5", "Đĩa game PS5"],
            "nước hoa Hoa Mai 100ml": ["Nước hoa Hoa Mai chiết 10ml", "Nước hoa Hoa Mai 10ml"],
        }.items():
            for title in titles:
                with self.subTest(product=product, title=title):
                    self.assertFalse(lookup.same_item(product, title, text))
        self.check("iPhone 13 128GB", ["iPhone 13 128GB pin 100% kèm case", "iPhone 13 128GB/256GB", "Bán iPhone 13 4GB 128GB"], [])
        self.assertTrue(lookup.same_item("Case iPhone 13", "Case iPhone 13 trong", ""))
        self.assertTrue(lookup.same_item("iPhone 13 Promax", "iPhone 13 Pro Max", ""))
        self.assertTrue(lookup.same_item("lightstick Sao Mai ver 2", "Lightstick Sao Mai Ver 2 chính hãng", ""))

    def test_names_that_shops_write_differently(self):
        for product, title in (
                ("JBL Flip 6", "Loa JBL Flip 6 chính hãng"), ("Keychron K2", "Bàn phím cơ Keychron K2 V2"), ("Dell U2723QE", "Màn hình Dell U2723QE"), ("Apple Pencil 2", "Bút cảm ứng Apple Pencil 2"),
                ("AirPods Pro 2", "Tai nghe AirPods Pro 2"), ("Air Jordan 1 Low", "Giày Jordan 1 Low"), ("Jordan 1 Low", "Giày Air Jordan 1 Low"), ("Samsung S23+", "Samsung S23 Plus 5G"),
                ("album Sao Mai", "Sao Mai 5th Mini-Album"), ("album Sao Mai", "Sao Mai 1st Mini [TRĂNG] album"), ("album Sao Mai", "Album Sao Mai kèm poster, full sticker"), ("nước hoa Hoa Mai", "Nước hoa Hoa Mai chiết khấu 20%"),
                ("iPhone 15 Pro 1TB", "iPhone 15 Pro 1024GB"), ("Xiaomi 14 256GB", "Xiaomi 14 12GB 256GB")):
            with self.subTest(product=product, title=title):
                self.assertTrue(lookup.same_item(product, title, ""))
        self.assertTrue(lookup.same_item("Xiaomi 14 256GB", "Xiaomi 14 12GB RAM", "bộ nhớ 256GB"))
        for product, title in (("Samsung S23", "Samsung S23+"), ("iPhone 13 128GB", "Tai nghe iPhone 13 128GB"), ("iPhone 13", "Bao silicon iPhone 13"), ("PS5", "Game PS5 Spiderman 2"), ("Nintendo Switch OLED", "Dock Nintendo Switch OLED"),
                               ("album Sao Mai", "Card album Sao Mai"), ("nước hoa Hoa Mai", "Nước hoa Hoa Mai mẫu thử"), ("iPhone 14 Pro Max", "Điện thoại kiểu dáng iPhone 14 Pro Max"), ("iPhone 13 128", "iPhone 13 256GB")):
            with self.subTest(product=product, title=title):
                self.assertFalse(lookup.same_item(product, title, "128 có sẵn"))
        self.assertFalse(lookup.same_item("iPhone 13", "9" * 50_000, ""))

    def test_fan_goods(self):
        self.check("Album Nhóm Sao Mai ROCK-STAR bản Limited",
                   ["[NHÓM SAO MAI] ROCK-STAR (Limited ver.) Album chính hãng", "Album Sao Mai Rockstar Limited nhóm"],
                   ["Lightstick Nhóm Sao Mai ver 2", "Album Nhóm Trăng Non ROCK", "Poster album Nhóm Sao Mai Rock-star limited"])
        self.check("photocard Sao Mai Rock-star", ["Card Sao Mai Rockstar photocard official"], ["Card lomo Sao Mai Rockstar photocard", "Bọc card photocard Sao Mai Rockstar"])
        self.assertTrue(lookup.same_item("Album Sao Mai Rockstar", "Sao Mai Rockstar Mini Album", ""))

    def test_the_text_can_complete_the_title(self):
        self.assertTrue(lookup.same_item("tai nghe WH-1000XM5", "Tai nghe chống ồn cao cấp", "Mua tai nghe WH-1000XM5 chính hãng"))
        self.assertFalse(lookup.same_item("tai nghe WH-1000XM5", "Tai nghe chống ồn cao cấp", "Nhiều mẫu tai nghe"))

    def test_a_name_with_nothing_to_compare(self):
        for product in ("", "hàng mới chính hãng", "size 38", "!!!"):
            with self.subTest(product):
                self.assertFalse(lookup.same_item(product, "Áo khoác", "hàng mới chính hãng"))


SHOP = {"url": "https://www.shop-a.vn/iphone-13", "title": "iPhone 13 128GB chính hãng", "description": "Giá 11.290.000đ, bảo hành 12 tháng"}


def pick(*results, product="iPhone 13 128GB", kind="new"):
    return lookup.pick_prices(list(results), product, kind, TODAY)


class PickPrices(unittest.TestCase):
    def test_keeps_the_price_the_site_and_the_link(self):
        self.assertEqual(pick(SHOP), [{"url": SHOP["url"], "site": "shop-a.vn", "title": SHOP["title"], "price": 11_290_000,
                                       "low": 11_290_000, "high": 11_290_000, "date": None, "note": None}])

    def test_product_data_beats_the_text(self):
        offers = {"product": {"offers": [{"price": "10990000", "priceCurrency": "VND"}]}}
        self.assertEqual(pick({**SHOP, **offers})[0]["price"], 10_990_000)
        for price, currency, expected in (("10.990.000", "VND", 10_990_000), ("499.00", "USD", 13_023_900), ("499", "XYZ", 11_290_000), (None, "VND", 11_290_000), ("liên hệ", "VND", 11_290_000)):
            with self.subTest(price=price, currency=currency):
                self.assertEqual(pick({**SHOP, "product": {"offers": [{"price": price, "priceCurrency": currency}]}})[0]["price"], expected)

    def test_small_amounts_next_to_the_price_are_ignored(self):
        self.assertEqual(pick({**SHOP, "description": "Bán 11.290.000đ, thêm ốp 90.000đ"})[0]["price"], 11_290_000)

    def test_one_price_per_site(self):
        self.assertEqual(len(pick(SHOP, {**SHOP, "url": "https://shop-a.vn/khac"}, {**SHOP, "url": "https://shop-b.vn/x"})), 2)

    def test_pages_that_cannot_be_used(self):
        for change in ({"url": "http://shop-a.vn/x"}, {"url": "javascript:alert(1)"}, {"url": "https://www.facebook.com/groups/1"}, {"url": "https://m.facebook.com/x"},
                       {"description": "Liên hệ"}, {"title": "Ốp iPhone 13 128GB"}, {"url": None}):
            with self.subTest(change):
                self.assertEqual(pick({**SHOP, **change}), [])

    def test_used_is_compared_with_used(self):
        old = {**SHOP, "url": "https://shop-b.vn/cu", "title": "iPhone 13 128GB cũ đẹp"}
        listing = {**SHOP, "url": "https://www.chotot.com/iphone-13", "title": "iPhone 13 128GB"}
        self.assertEqual([p["note"] for p in pick(SHOP, old, listing)], [None, "used", "used"])
        self.assertEqual([p["note"] for p in pick(SHOP, old, listing, kind="used")], [None, None, "new"])

    def test_the_title_says_the_condition_before_the_text(self):
        for title, text, expected in (("iPhone 13 chính hãng", "Đổi cũ lấy mới, xem iPhone 12 cũ", "new"), ("iPhone 13 cũ", "máy chính hãng", "used"),
                                      ("iPhone 13", "Máy đã qua sử dụng", "used"), ("iPhone 13", "Hàng mới 100%", "new"), ("iPhone 13", "Thu cũ đổi mới", None), ("iPhone 13", "Đen", None)):
            with self.subTest(title=title, text=text):
                self.assertEqual(lookup.condition_of("iPhone 13", title, text, "shop-a.vn"), expected)

    def test_words_that_only_look_like_a_condition(self):
        for product, title, text, expected in (
                ("iPhone 13", "iPhone 13", "Giá cũ 15.990.000đ Giá mới 11.990.000đ", None), ("tai nghe", "Tai nghe", "Hàng chưa qua sử dụng", "new"),
                ("album A", "A 2nd Mini Album", "Đủ quà", None), ("album A", "A The 2nd Full Album", "", None), ("áo", "Áo thun cotton 95%", "", None),
                ("iPhone 13", "iPhone 13", "Thu điện thoại cũ giá cao", None), ("iPhone 13", "iPhone 13", "Xem thêm iPhone cũ", None), ("iPhone 13", "iPhone 13 chính hãng VN/A", "Máy cũ đẹp 99%", "used"),
                ("sữa rửa mặt", "Sữa rửa mặt diệt 99% vi khuẩn", "", None), ("sữa rửa mặt", "Sữa rửa mặt", "Diệt 99% vi khuẩn", None), ("New Balance 530", "Giày New Balance 530", "Giày đã qua sử dụng", "used"),
                ("album NewJeans", "New Jeans album", "hàng thanh lý", "used"), ("iPhone 13", "iPhone 13 128GB 99%", "", "used"), ("iPhone 13", "iPhone 13", "máy đẹp 95%", "used"),
                ("áo", "Áo 2nd Nhật", "", "used")):
            with self.subTest(title=title, text=text):
                self.assertEqual(lookup.condition_of(product, title, text, "shop-a.vn"), expected)

    def test_a_shop_counts_once_and_useful_pages_come_first(self):
        shopee = [{**SHOP, "url": f"https://{host}shopee.vn/x"} for host in ("", "m.", "mall.")]
        self.assertEqual(len(pick(*shopee)), 1)
        both = [{**SHOP, "title": "iPhone 13 128GB cũ"}, SHOP]
        self.assertEqual([p["note"] for p in pick(*both)], [None])
        self.assertEqual(len(pick({**SHOP, "url": "https://a.com.vn/x"}, {**SHOP, "url": "https://b.com.vn/x"})), 2)
        used = [{**SHOP, "url": f"https://cu-{i}.vn/x", "title": "iPhone 13 128GB cũ"} for i in range(8)]
        self.assertEqual([p["note"] for p in pick(*used, SHOP)][:2], [None, "used"])

    def test_a_price_older_than_a_year(self):
        self.assertEqual(pick({**SHOP, "page_age": "2025-11-01T00:00:00"})[0]["note"], "old")
        self.assertIsNone(pick({**SHOP, "page_age": "2026-02-01T00:00:00"})[0]["note"])

    def test_broken_results_do_not_crash(self):
        huge = {"product": {"offers": [{"price": "9" * 400, "priceCurrency": "VND"}]}}
        self.assertEqual(len(pick({**SHOP, "url": "https://[hong"}, {**SHOP, **huge, "url": "https://shop-b.vn/x"}, SHOP)), 1)
        self.assertEqual(pick({}, {"url": 3, "title": None}, {**SHOP, "product": "x", "extra_snippets": 5, "product_cluster": [None, {"offers": [None]}]})[0]["price"], 11_290_000)


class ItemPrices(unittest.TestCase):
    """Một trang hay ghi nhiều món, nên chỉ giữ giá đứng ngay sau đúng món."""

    def check(self, product, text, expected, whole=True):
        with self.subTest(text):
            self.assertEqual([amount for amount, _ in lookup.item_prices(product, text, whole)], expected)

    def test_a_list_of_models(self):
        self.check("iPhone 11", "iPhone 11 64GB 3.500.000đ iPhone 11 Pro 64GB 5.200.000đ iPhone 11 Pro Max 6.900.000đ iPhone 12 64GB 6.100.000đ iPhone 11 128GB 3.900.000đ", [3_500_000, 3_900_000])
        self.check("iPhone 11 Pro", "iPhone 11 3.500.000đ iPhone 11 Pro 5.200.000đ iPhone 11 Pro Max 6.900.000đ", [5_200_000])
        self.check("iPhone 11", "iPhone 12 bản 64GB 5.000.000đ, bản 128GB 6.200.000đ", [])
        self.check("iPhone 11", "Samsung Galaxy A52 4.200.000đ. iPhone 11 giá 3.600.000đ", [3_600_000])
        self.check("Samsung S23 Ultra", "Galaxy S24 Ultra 21.000.000đ Galaxy S23 Ultra 13.000.000đ Galaxy S23 9.000.000đ", [13_000_000])
        self.check("Album Sao Mai ver 2", "Album Sao Mai ver 1 giá 300k. Album Sao Mai ver 2 giá 450k", [450_000])

    def test_sizes(self):
        table = "iPhone 11 64GB cũ: 2,9 - 3,5 triệu\niPhone 11 128GB cũ: 3,4 - 4,1 triệu\niPhone 11 256GB cũ: 3,6 - 4,4 triệu"
        self.check("iPhone 11 128GB", table, [3_400_000, 4_100_000])
        self.check("iPhone 11", table, [2_900_000, 3_500_000, 3_400_000, 4_100_000, 3_600_000, 4_400_000])

    def test_struck_out_prices(self):
        for text in ("3.990.000đ 5.990.000đ", "5.990.000đ 3.990.000đ", "3.990.000₫ -33% 5.990.000₫"):
            self.check("iPhone 11", "iPhone 11 64GB " + text, [3_990_000])
        self.check("iPhone 11", "iPhone 12 5.990.000đ 7.990.000đ", [])
        self.check("iPhone 11", "iPhone 11 64GB - Cũ đẹp: 5.690.000đ (9.990.000đ) iPhone 11 Pro: 8.890.000đ (32.000.000đ)", [5_690_000])
        self.check("iPhone 11", "iPhone 11 Pro Max 64GB Trả góp 0% -3.500.000đ 5.490.000đ 8.990.000đ Giá lên đời: 4.990.000đ "
                   "iPhone 11 64GB Trả góp 0% -2.400.000đ 4.590.000đ 6.990.000đ Giá lên đời: 4.090.000đ giảm thêm đến: 100.000đ", [4_590_000])
        self.check("iPhone 11", "iPhone 11 5,85 triệu - 7,15 triệu", [5_850_000, 7_150_000])

    def test_parts_and_services(self):
        self.check("iPhone 11", "Ốp lưng iPhone 11 90.000đ. Thay pin iPhone 11 450.000đ. iPhone 11 pin 100% giá 3.900.000đ, tặng kèm ốp", [3_900_000])

    def test_a_page_about_many_things_needs_the_name(self):
        self.check("iPhone 11", "Bảng giá máy cũ. iPhone 11 3.500.000đ. Giá ưu đãi hôm nay trong toàn hệ thống cửa hàng trên cả nước chỉ có 1.900.000đ", [3_500_000], whole=False)
        self.check("iPhone 11", "Giá 3.500.000đ", [], whole=False)

    def test_long_strange_text_is_fast(self):
        for text in ("1" * 65_000, "iphone 11 " * 6_500, "1.000.000đ " * 6_000, "giá " * 16_000, "9% " * 20_000, " " * 65_000 + "x"):
            started = time.monotonic()
            lookup.item_prices("iPhone 11", text, True)
            self.assertLess(time.monotonic() - started, 1)


class Pages(unittest.TestCase):
    """Kết quả của lệnh lấy đoạn dài: mỗi trang có nhiều đoạn, đoạn thường hoặc JSON."""

    def page(self, *snippets, title="iPhone 11 cũ giá rẻ", site="shop-a.vn", **more):
        found = pick({"url": f"https://{site}/x", "title": title, "snippets": list(snippets), **more}, product="iPhone 11", kind="used")
        return found and tuple(found[0][k] for k in ("price", "low", "high", "note"))

    def test_the_usual_price_of_a_page(self):
        self.assertEqual(self.page("iPhone 11 64GB 3.500.000đ\niPhone 11 128GB 3.900.000đ", "iPhone 11 256GB 4.400.000đ\nPhí ship 30.000đ\nỐp 90.000đ"), (3_900_000, 3_500_000, 4_400_000, None))
        self.assertEqual(self.page("Trả trước từ 1.200.000đ\nMáy đẹp 1.500.000đ\niPhone 11 4.000.000đ\niPhone 11 4.200.000đ")[0], 4_000_000)

    def test_the_size_asked_for_comes_first(self):
        found = pick({"url": "https://shop-a.vn/x", "title": "iPhone 11 cũ", "snippets": ["iPhone 11 cũ 2,9 - 3,6 triệu\n64GB: 2,8 - 3,5 triệu\n128GB: 3,4 - 4,1 triệu"]}, product="iPhone 11 128GB", kind="used")
        self.assertEqual((found[0]["low"], found[0]["high"]), (3_400_000, 4_100_000))

    def test_product_data(self):
        data = {"@type": "Product", "name": "iPhone 11 64GB cũ", "offers": {"@type": "AggregateOffer", "lowPrice": 3500000, "highPrice": "3900000", "priceCurrency": "VND"}}
        self.assertEqual(self.page(json.dumps(data), "iPhone 11 9.900.000đ")[:3], (3_500_000, 3_500_000, 3_900_000))
        self.assertEqual(self.page(json.dumps([{**data, "name": "iPhone 12 64GB cũ"}]), "iPhone 11 3.700.000đ")[0], 3_700_000)

    def test_tables(self):
        rows = [{"Máy": "iPhone 11 cũ", "Giá": "3.600.000đ"}, {"Máy": "iPhone 11 Pro cũ", "Giá": "5.600.000đ"}]
        for table in (rows, [["Máy", "Giá"], *map(lambda r: list(r.values()), rows)], {"rows": rows}):
            self.assertEqual(self.page(json.dumps(table, ensure_ascii=False)), (3_600_000, 3_600_000, 3_600_000, None))

    def test_a_price_list_of_many_phones(self):
        self.assertEqual(self.page("iPhone XR cũ 2.500.000đ\niPhone 11 cũ 3.600.000đ\niPhone 12 cũ 5.500.000đ", title="Bảng giá iPhone cũ")[0], 3_600_000)
        self.assertEqual(self.page("iPhone 11 cũ 90.000đ", title="Ốp lưng iPhone 11"), [])

    def test_new_and_used_on_one_page(self):
        self.assertEqual(self.page("iPhone 11 nguyên seal 8.900.000đ\niPhone 11 like new 3.900.000đ", title="iPhone 11"), (3_900_000, 3_900_000, 3_900_000, None))
        self.assertEqual(self.page("iPhone 11 nguyên seal 8.900.000đ", title="iPhone 11")[3], "new")

    def test_strange_snippets(self):
        for bad in (["{" * 50_000], ["[" * 5_000 + "]" * 5_000], [None, 5, {"a": 1}], ["[1, 2"], [json.dumps({"price": None, "offers": [None, 5]})]):
            self.assertEqual(self.page(*bad, "iPhone 11 cũ 3.600.000đ")[0], 3_600_000)


class FindPrices(unittest.TestCase):
    def find(self, pages, web=(), turns=1):
        def answer(said):
            return {"side_effect": said} if isinstance(said, Exception) else {"return_value": list(said)}
        left = [True] * turns
        with mock.patch.object(websearch, "read_pages", **answer(pages)) as self.pages, mock.patch.object(websearch, "search", **answer(web)) as self.web:
            return lookup.find_prices("iPhone 13 128GB", "new", lambda: bool(left) and left.pop())

    def shops(self, *names):
        return [{**SHOP, "url": f"https://{name}.vn/x"} for name in names]

    def test_one_search_when_it_finds_enough(self):
        self.assertEqual(len(self.find(self.shops("a", "b", "c"))), 3)
        self.web.assert_not_called()

    def test_a_second_search_when_it_does_not(self):
        self.assertEqual(len(self.find(self.shops("a", "b"), self.shops("b", "c", "d"))), 4)
        self.assertEqual(len(self.find(self.shops("a", "b"), self.shops("b", "c", "d"), turns=0)), 2)
        self.assertEqual(len(self.find(self.shops("a"), websearch.SearchError(500))), 1)

    def test_the_plain_search_takes_over_when_pages_cannot_be_read(self):
        with self.assertLogs(lookup.log):
            self.assertEqual(len(self.find(websearch.SearchError(403, "OPTION_NOT_IN_PLAN"), self.shops("a", "b"))), 2)
            for web, turns in ((websearch.SearchError(500), 1), ((), 0)):
                self.assertRaises(websearch.SearchError, self.find, websearch.SearchError(500), web, turns)

    def test_no_second_search_when_the_month_is_used_up(self):
        self.assertRaises(websearch.SearchError, self.find, websearch.SearchError(402, "QUOTA_LIMITED"))
        self.web.assert_not_called()


class CleanName(unittest.TestCase):
    def test_numbers_in_real_names_stay(self):
        for name in ("iPhone 13 128 256 512", "New Balance 530 550 574", "Levis 501 505 511", "son 3CE 01 02 03 04 05", "LEGO 75313 10294", "Nike DD1391-100", "Casio GA-2100-1A1", "Samsung SM-S918B"):
            with self.subTest(name):
                self.assertEqual(lookup.clean_name(name), name)

    def test_numbers_links_and_mail_never_leave(self):
        self.assertEqual(lookup.clean_name("Album A ver 2 lh 0900 000 001 https://fb.com/x a@b.vn stk 900000000001"), "Album A ver 2 lh")
        for number in ("0912/345/678", "0912_345_678", "0912–345–678", "(091) 234 5678", "+84 (0)912 345 678", "0912  345  678", "0912\u200b345\u200b678", "0912345678",
                       "stk 123 456 789 012", "STK 1234567", "0912,345,678", "0912:345:678", "0912|345|678", "0912+345+678", "0912 -- 345 -- 678", "024 3825 1234", "STK VCB 1234567", "stk số 1234567", "123 456 789 012", "số tài khoản: 0123456"):
            with self.subTest(number):
                self.assertEqual(lookup.clean_name("Album A " + number), "Album A")
        self.assertEqual(lookup.clean_name("Bộ xếp hình 75313 10294 bản 2024 2025"), "Bộ xếp hình 75313 10294 bản 2024 2025")
        self.assertEqual(lookup.clean_name('  iPhone 13   "128GB" '), "iPhone 13 128GB")
        self.assertEqual(len(lookup.clean_name("a" * 500)), lookup.MAX_NAME)


if __name__ == "__main__":
    unittest.main()
