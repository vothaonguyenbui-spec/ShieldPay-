import unittest
from datetime import date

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
        self.assertEqual(pick(SHOP), [{"url": SHOP["url"], "site": "shop-a.vn", "title": SHOP["title"], "price": 11_290_000, "date": None, "note": None}])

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
