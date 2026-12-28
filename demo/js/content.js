'use strict';
/* Nội dung của web: cảnh báo, hình vẽ, hướng dẫn. Sửa chữ ở đây, không cần đụng vào logic. */

window.SP = window.SP || {};

// Nhóm thông tin: trùng khóa với `cat` trong bộ kiểm tra.
SP.CATS = {
  bank:   { name: 'Tài khoản', bg: '#24477F' },
  phone:  { name: 'SĐT',       bg: '#7D9FC0' },
  social: { name: 'Link',      bg: '#5E84E2' },
  chat:   { name: 'Tin nhắn',  bg: '#F6A93A' },
  image:  { name: 'Ảnh/Video', bg: '#CEB5D4' },
  price:  { name: 'Giá',       bg: '#F7EC8D' }
};


// ---------- Hình vẽ (SVG 320 × 180). Mỗi hình kể đúng một tình huống ----------

(() => {
  const N = '#102B53', C = '#F5F4ED', R = '#FF7B7B', G = '#8FD3B0', Y = '#F6A93A', P = '#F7EC8D';
  const t = (x, y, s, size = 14, fill = N, a = 'middle', w = 700) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" text-anchor="${a}" fill="${fill}">${s}</text>`;
  const box = (x, y, w, h, fill, r = 10) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  const phone = (x, inner) => box(x, 14, 104, 190, N, 16) + box(x + 6, 20, 92, 184, C, 11) + `<g transform="translate(${x + 6} 20)">${inner}</g>`;
  const say = (x, y, w, s, fill = '#fff', c = N) => box(x, y, w, 32, fill, 12) + t(x + w / 2, y + 21, s, 13, c);
  const no = (x, y, r = 20) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${R}"/><path d="M${x - r * .36} ${y - r * .36}l${r * .72} ${r * .72}m0-${r * .72}l-${r * .72} ${r * .72}" stroke="${N}" stroke-width="${r * .2}" stroke-linecap="round"/>`;
  const yes = (x, y, r = 20) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${G}"/><path d="M${x - r * .42} ${y}l${r * .3} ${r * .32} ${r * .54}-${r * .62}" fill="none" stroke="${N}" stroke-width="${r * .2}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const face = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${x}" cy="${y - r * .2}" r="${r * .34}" fill="${N}"/><path d="M${x - r * .62} ${y + r * .72}a${r * .64} ${r * .5} 0 0 1 ${r * 1.24} 0" fill="${N}"/>`;
  const poster = (x, y, w, h) => box(x, y, w, h, '#fff', 6) + box(x + 7, y + 7, w - 14, h - 14, '#5E84E2', 3) + `<path d="M${x + 7} ${y + h - 18}l${w * .3}-${h * .3} ${w * .22} ${h * .2} ${w * .16}-${h * .14} ${w * .32 - 14 + w * 0} ${h * .24}v${11}h-${w - 14 - (0)}z" fill="${N}" opacity=".55"/><circle cx="${x + w * .68}" cy="${y + h * .3}" r="${w * .09}" fill="${P}"/>`;
  const call = (x, y, s, fill) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9-10c-4 3-3 9 3 15s12 7 15 3l-5-6-4 2c-3-1-5-3-6-6l2-3-5-5z" fill="${fill}"/></g>`;
  const row = (y, w, fill = '#c9d5e6') => box(10, y, w, 8, fill, 4);

  SP.SCENES = {
    shopfake: poster(26, 34, 92, 112) + `<g transform="translate(112 40)">${box(0, 0, 44, 28, P, 14)}${t(22, 20, 'AI', 16)}</g>` + say(172, 40, 122, '★★★★★', '#fff', Y) + say(172, 84, 122, '★★★★★', '#fff', Y) + no(282, 140, 22),
    refund: phone(34, t(46, 28, 'Hoàn tiền', 13) + face(46, 66, 22, Y) + `<circle cx="22" cy="122" r="14" fill="${R}"/><circle cx="70" cy="122" r="14" fill="${G}"/>` + call(22, 122, .9, N) + call(70, 122, .9, N)) + say(160, 46, 128, 'Đọc mã OTP?', '#fff') + no(224, 118, 28),
    ticket: `<g transform="rotate(-7 160 90)"><path d="M58 48h204v26a16 16 0 0 0 0 32v26H58v-26a16 16 0 0 0 0-32z" fill="${N}"/><path d="M206 54v72" stroke="${P}" stroke-width="2" stroke-dasharray="5 5"/>${t(132, 88, 'VÉ GIỜ CHÓT', 18, P)}${t(132, 110, 'suất nội bộ', 13, C, 'middle', 400)}${t(234, 96, '-60%', 16, R)}</g>` + no(272, 40, 22),
    middle: face(52, 96, 28, G) + face(268, 96, 28, '#fff') + face(160, 60, 30, R) + `<path d="M84 90l42-18M194 72l42 18" stroke="${N}" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 9"/>` + t(52, 146, 'Người mua', 13) + t(268, 146, 'Người bán', 13) + t(160, 116, 'Kẻ đứng giữa', 14),
    bluetick: box(44, 26, 232, 150, C) + box(44, 26, 232, 46, N) + face(82, 78, 26, P) + t(118, 100, 'Shop Bạc', 16, N, 'start') + `<circle cx="206" cy="94" r="11" fill="#5E84E2"/><path d="m201 94 4 4 7-8" stroke="#fff" stroke-width="3" fill="none"/>` + t(66, 134, 'Đã đổi tên 5 lần', 14, N, 'start') + box(62, 146, 90, 9, '#c9d5e6', 4) + no(248, 136, 22),
    names: box(26, 40, 122, 100, C) + face(87, 76, 22, Y) + t(87, 126, 'Minh An', 15) + box(172, 40, 122, 100, C) + `<path d="M205 78l28-16 28 16zM211 82v16M233 82v16M255 82v16M205 102h56" stroke="${N}" stroke-width="4" fill="${N}"/>` + t(233, 126, 'TRAN VAN B', 14) + `<circle cx="160" cy="90" r="22" fill="${R}"/>` + t(160, 100, '≠', 28),
    rush: say(24, 30, 190, 'Chuyển trong 5 phút!') + say(24, 74, 150, 'Hết hàng đó') + say(24, 118, 172, 'Không kịp gửi ảnh') + `<circle cx="258" cy="92" r="42" fill="${N}"/><circle cx="258" cy="92" r="33" fill="${C}"/><path d="M258 92V68M258 92l15 9" stroke="${R}" stroke-width="5" stroke-linecap="round"/>${box(250, 40, 16, 10, N, 3)}`,
    cheap: [['Shop 1', 112, N], ['Shop 2', 104, N], ['Shop 3', 108, N], ['Người bán', 38, R]].map(([n, h, f], i) => box(42 + i * 64, 146 - h, 42, h, f, 6) + t(63 + i * 64, 166, n, 13)).join('') + t(255, 98, '?', 30, N),
    photo: poster(34, 30, 100, 122) + `<g transform="rotate(5 214 98)">${poster(170, 36, 104, 118)}${box(190, 106, 78, 34, '#fff', 3)}${t(229, 128, '26/12 · Lan', 13)}</g>` + no(44, 38, 17) + yes(280, 44, 17),
    page: box(38, 26, 196, 150, C) + box(38, 26, 196, 34, N) + face(72, 66, 22, Y) + t(104, 82, 'Lập 2 tuần trước', 14, N, 'start') + box(56, 104, 158, 10, '#c9d5e6', 5) + box(56, 124, 120, 10, '#c9d5e6', 5) + `<circle cx="246" cy="112" r="34" fill="#fff" fill-opacity=".75" stroke="${N}" stroke-width="8"/><path d="m271 137 24 24" stroke="${N}" stroke-width="12" stroke-linecap="round"/>`,
    caller: phone(34, t(46, 30, 'Số lạ', 14) + face(46, 70, 22, '#c9d5e6') + t(46, 122, '09•• ••• 678', 13)) + say(158, 46, 134, 'Tìm số này', '#fff') + `<circle cx="216" cy="118" r="22" fill="none" stroke="${N}" stroke-width="7"/><path d="m232 134 18 18" stroke="${N}" stroke-width="9" stroke-linecap="round"/>`,

    // Scam SOS
    s_bank: box(38, 60, 150, 94, N, 12) + box(38, 78, 150, 18, '#5E84E2', 0) + t(54, 140, 'Hotline ở mặt sau', 13, C, 'start') + `<g transform="rotate(12 238 84)">${box(204, 24, 68, 120, N, 14)}${box(210, 32, 56, 104, C, 8)}<circle cx="238" cy="84" r="20" fill="${G}"/>${call(238, 84, 1.2, N)}</g>`,
    s_lock: `<path d="M124 80V60a36 36 0 0 1 72 0v20" fill="none" stroke="${N}" stroke-width="13"/>` + box(102, 78, 116, 80, N, 14) + t(160, 128, '••••', 34, P) + `<path d="M238 92a24 24 0 1 1-6 26m0 0 0 16m0-16h16" transform="translate(12 0)" fill="none" stroke="${N}" stroke-width="6" stroke-linecap="round"/>`,
    s_proof: phone(38, box(8, 14, 58, 24, '#c9d5e6', 9) + box(26, 46, 58, 24, P, 9) + box(8, 78, 64, 24, '#c9d5e6', 9) + box(8, 112, 46, 24, '#c9d5e6', 9)) + `<path d="M176 34h96v116l-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9z" fill="${C}"/>` + t(224, 62, 'Biên lai', 15) + box(192, 76, 64, 8, '#c9d5e6', 4) + box(192, 92, 46, 8, '#c9d5e6', 4) + yes(268, 136, 20),
    s_police: `<path d="M58 78 160 26l102 52z" fill="${N}"/>` + box(74, 84, 172, 82, C, 0) + box(136, 110, 48, 56, N, 4) + box(90, 104, 30, 30, '#5E84E2', 3) + box(200, 104, 30, 30, '#5E84E2', 3) + t(160, 70, 'CÔNG AN', 16, P),

    // VNeID: sơ đồ các mục cần bấm, không phải ảnh chụp ứng dụng
    v1: phone(108, t(46, 28, 'VNeID', 15) + [0, 1, 2, 3].map(i => box(10 + (i % 2) * 38, 42 + (i >> 1) * 38, 32, 30, '#c9d5e6', 7)).join('') + box(6, 122, 80, 28, Y, 8) + t(46, 141, 'Dịch vụ khác', 11)),
    v2: phone(108, row(26, 60) + row(46, 70) + box(6, 64, 80, 50, Y, 8) + t(46, 84, 'Góp ý, phản', 11) + t(46, 101, 'ánh, vướng mắc', 9.5) + row(126, 66)),
    v3: phone(108, row(26, 66) + box(6, 46, 80, 64, Y, 8) + t(46, 66, 'Kiến nghị,', 12) + t(46, 82, 'phản ánh', 12) + t(46, 98, 'ANTT', 12) + row(124, 60)),
    v4: phone(108, t(46, 26, 'Yêu cầu mới', 12) + box(8, 36, 76, 40, '#c9d5e6', 7) + `<rect x="10" y="88" width="14" height="14" rx="3" fill="none" stroke="${N}" stroke-width="2"/>` + t(30, 100, 'Ẩn danh', 12, N, 'start') + box(6, 116, 80, 30, Y, 8) + t(46, 136, 'Tiếp tục', 13))
  };
})();


/* ---------- Cảnh báo. type 'news' là bài báo thật: `title` đúng tên bài, kèm `date`, `src`, `photo` (`photoFrom` là nơi lấy ảnh);
   `scene` là hình vẽ dự phòng khi ảnh báo không tải được. 'guide' do ShieldPay biên soạn ---------- */
SP.ARTICLES = [
  { slug: 'shipper-chuyen-nham', cat: 'phone', scene: 'caller', type: 'news', date: '2026-12-20', title: 'Cảnh giác với thủ đoạn lừa đảo trực tuyến dịp cuối năm',
    bad: ['“Shipper” báo bạn chuyển nhầm tài khoản', 'Dọa trừ tiền nếu không làm theo', 'Biết đúng đơn hàng để tạo tin tưởng'], good: ['Chỉ trả khi đã cầm hàng', 'Tự mở ứng dụng xem đơn', 'Không đưa OTP, không mở link lạ'],
    src: ['Nhân Dân', 'https://nhandan.vn/canh-giac-voi-thu-doan-lua-dao-truc-tuyen-dip-cuoi-nam-post1011853.html'],
    photo: 'assets/news/shipper-chuyen-nham.webp', photoFrom: 'https://cdn.nhandan.vn/images/IvCZyovHroGqKo00FqhL-K81DKtmn0BfrM5o1yXfwNj_nBV727QTL0ZXD9sCEiNHp7LW40cdnJehXQB2fbMVIWOomdwNWYqIKKRCZDN0QOg/pexels-chipi1189-8789.jpg.webp', photoBy: 'Thắng Nguyễn' },
  { slug: 'nhom-san-ma-giam-gia', cat: 'social', scene: 'cheap', type: 'news', date: '2026-12-13', title: 'Cảnh giác thủ đoạn lừa đảo trong mua sắm, thanh toán trực tuyến dịp cuối năm',
    bad: ['Nhóm săn mã giảm giá giả', 'Biên lai, mã QR giả', 'Đòi cọc để gom đơn sỉ'], good: ['Mua ở nơi uy tín', 'Trả khi nhận hàng hoặc qua sàn', 'Giữ kín OTP, mật khẩu'],
    src: ['CafeF', 'https://cafef.vn/canh-giac-thu-doan-lua-dao-trong-mua-sam-thanh-toan-truc-tuyen-dip-cuoi-nam-188261213140719921.chn'],
    photo: 'assets/news/nhom-san-ma-giam-gia.webp', photoFrom: 'https://cafefcdn.com/thumb_w/1200/203337114487263232/2026/12/13/avatar1797145622066-17971456223552121469904.png' },
  { slug: 'mua-sam-cuoi-nam', cat: 'image', scene: 'shopfake', type: 'news', date: '2026-12-07', title: 'Cẩn trọng với lừa đảo trong dịp cuối năm',
    bad: ['Gian hàng giả dùng ảnh AI', 'Giá rẻ bất thường, đòi cọc gấp', 'Hứa “lấy lại tiền” có phí'], good: ['Mua ở trang chính thức', 'Giữ kín OTP, mật khẩu'],
    src: ['CafeF', 'https://cafef.vn/can-trong-voi-lua-dao-trong-dip-cuoi-nam-188261207112435479.chn'],
    photo: 'assets/news/mua-sam-cuoi-nam.webp', photoFrom: 'https://cafefcdn.com/thumb_w/1200/203337114487263232/2026/12/7/avatar1796617412064-17966174138072104252701.jpeg' },
  { slug: 'goi-bao-hang-loi', cat: 'phone', scene: 'refund', type: 'news', date: '2026-11-27', title: 'Công an cảnh báo người dân khi mua hàng trực tuyến',
    bad: ['Tự gọi báo hàng lỗi, hoàn tiền', 'Gửi link, mã QR lạ', 'Hỏi OTP hoặc đòi phí'], good: ['Tự mở ứng dụng mua sắm', 'Gọi lại tổng đài chính thức'],
    src: ['CafeF', 'https://cafef.vn/cong-an-canh-bao-nguoi-dan-khi-mua-hang-truc-tuyen-188261127150253604.chn'],
    photo: 'assets/news/goi-bao-hang-loi.webp', photoFrom: 'https://cafefcdn.com/thumb_w/1200/203337114487263232/2026/11/27/avatar1795766557227-1795766557495155756577.jpg' },
  { slug: 'nam-thu-doan-2026', cat: 'bank', scene: 'rush', type: 'news', date: '2026-11-25', title: '5 thủ đoạn nổi cộm của tội phạm mạng trong năm 2026',
    bad: ['Giả công an, viện kiểm sát', 'Tài khoản bán hàng ảo nhận cọc trước Tết', 'Tour du lịch ảo', 'Giả nhân viên nước sạch, bắt cài app', 'Sàn tiền ảo'], good: ['Cúp máy, hỏi lại công an nơi bạn ở', 'Kiểm tra người bán trước khi cọc', 'Không cài app từ link lạ'],
    src: ['VnExpress', 'https://vnexpress.net/5-thu-doan-noi-com-cua-toi-pham-mang-trong-nam-2026-5148685.html'] },
  { slug: 'mua-ban-bac', cat: 'price', scene: 'middle', type: 'news', date: '2026-08-03', title: 'Cảnh giác chiêu lừa mua, bán bạc có giá "tốt bất thường" trên mạng xã hội',
    bad: ['Bán rẻ, thu mua cao bất thường', 'Hẹn xem hàng ở nhà người khác', 'Chuyển tiền cho người không giữ hàng'], good: ['Hỏi giá và số tài khoản tại chỗ', 'Mua nơi có giấy phép, hóa đơn'],
    src: ['VietnamPlus', 'https://www.vietnamplus.vn/canh-giac-chieu-lua-mua-ban-bac-co-gia-tot-bat-thuong-tren-mang-xa-hoi-post1127789.amp'],
    photo: 'assets/news/mua-ban-bac.webp', photoFrom: 'https://media.vietnamplus.vn/images/wU9keeg-MVtM86KQbMalHgp9MBTiKDeztaUMCPrwL88fc3jBOjeAOztPG1Y6G3nb9UFWc75Vf4DMm0hCY-GY_g/lua-dao-8719.png.webp' },
  { slug: 've-gio-chot', cat: 'price', scene: 'ticket', type: 'news', date: '2026-02-09', title: 'Cảnh giác trước chiêu lừa "vé giờ chót", "vé hủy", "suất nội bộ"',
    bad: ['Rẻ hơn hẳn thị trường', 'Giục vì “vừa có người hủy”', 'Không hóa đơn, không mã đặt chỗ'], good: ['Mua ở hãng hoặc đại lý ủy quyền', 'Gọi khách sạn xác nhận'],
    src: ['VnEconomy', 'https://vneconomy.vn/canh-giac-truoc-chieu-lua-ve-gio-chot-ve-huy-suat-noi-bo.htm'],
    photo: 'assets/news/ve-gio-chot.webp', photoFrom: 'https://premedia.vneconomy.vn/files/uploads/2026/02/09/74670b5fc8dc47f69dbb26ac0df847c6-69048.jpg?w=1200' },
  { slug: 'tich-xanh-gia', cat: 'social', scene: 'bluetick', type: 'news', date: '2025-09-11', title: 'Cảnh báo thủ đoạn dùng tài khoản facebook “tích xanh” để lừa đảo',
    bad: ['Trang đổi tên nhiều lần', 'Quản trị viên ở nước ngoài', 'Tên tài khoản gần giống công ty'], good: ['Xem mục Tính minh bạch của trang', 'Đối chiếu website chính thức'],
    src: ['Nhân Dân', 'https://nhandan.vn/ocop/canh-bao-thu-doan-dung-tai-khoan-facebook-tich-xanh-de-lua-dao-post907413.html'],
    photo: 'assets/news/tich-xanh-gia.webp', photoFrom: 'https://cdn.nhandan.vn/images/IvCZyovHroGqKo00FqhL-L3dUtxJx7aUVX6aEtqgGryZBNEHQ_QZ0l72cbA8UtGXWx9urYWzOs30T9LuMQP4C4jLwCjrCJF_UeVcgqQXLq-ojOrEn2XFuwwvCKkHnOnnY6iZ3A1ZiogopEJkM3RA6A/z6999776014775-cdd08441e1bc1d830c6526367a556439-8466.jpg.webp' },
  { slug: 'ten-chu-tai-khoan', cat: 'bank', scene: 'names', type: 'guide', title: 'Tên tài khoản khác tên người bán',
    bad: ['Đổi số tài khoản phút chót', 'Né câu hỏi về tên'], good: ['Đọc tên trước khi bấm chuyển', 'Hỏi rõ ai nhận tiền', 'Xin trả khi nhận hàng'] },
  { slug: 'giuc-chuyen-tien', cat: 'chat', scene: 'rush', type: 'guide', title: 'Bị giục chuyển tiền',
    bad: ['“Chuyển trong 5 phút”', '“Có khách khác đang hỏi”', '“Gửi bằng chứng sau”'], good: ['Xin ảnh hàng chụp hôm nay', 'Đề nghị COD', 'Vẫn giục thì bỏ qua'] },
  { slug: 'gia-re-bat-thuong', cat: 'price', scene: 'cheap', type: 'guide', title: 'Rẻ bao nhiêu thì đáng ngờ?',
    bad: ['Thấp hơn nhiều mà không rõ lý do'], good: ['So giá ở ba nơi', 'Hỏi vì sao rẻ', 'Xem thêm tài khoản, tin nhắn'] },
  { slug: 'anh-san-pham', cat: 'image', scene: 'photo', type: 'guide', title: 'Ảnh có phải của người bán?',
    bad: ['Ảnh có ở nhiều trang khác', 'Từ chối chụp ảnh mới'], good: ['Tìm ngược hình ảnh', 'Xin ảnh kèm giấy ghi tên, ngày', 'Gọi video xem hàng'] },
  { slug: 'trang-nguoi-ban', cat: 'social', scene: 'page', type: 'guide', title: 'Xem trang người bán',
    bad: ['Mới lập, hay đổi tên', 'Khóa bình luận', 'Link có chữ thừa, đuôi lạ'], good: ['Xem bài đăng cũ', 'Đọc bình luận thật', 'Tự gõ địa chỉ website'] },
  { slug: 'so-dien-thoai-la', cat: 'phone', scene: 'caller', type: 'guide', title: 'Kiểm tra số điện thoại',
    bad: ['Từ chối mọi cuộc gọi', 'Số gắn với tên khác'], good: ['Tìm số trên mạng', 'Gọi thử', 'Báo số lừa đảo tới 156'] }
];

// Gợi ý cho thông tin chưa chấm được điểm. Không ảnh hưởng tới điểm.
SP.SELF_CHECKS = {
  bank: 'ten-chu-tai-khoan', phone: 'so-dien-thoai-la', social: 'trang-nguoi-ban',
  chat: 'giuc-chuyen-tien', image: 'anh-san-pham', price: 'gia-re-bat-thuong'
};


// ---------- Hướng dẫn: [hình, chú thích]. Hình là tệp trong assets/guide hoặc tên hình vẽ ----------
SP.GUIDES = [
  { id: 'huong-dan', name: 'Kiểm tra nhanh', steps: [['q1.webp', 'Chọn loại'], ['q2.webp', 'Nhập thông tin'], ['q3.webp', 'Bấm Kiểm tra'], ['q4.webp', 'Chấm điểm đầy đủ']] },
  { id: 'huong-dan-giao-dich', name: 'Giao dịch', steps: [['d1.webp', 'Nhập người bán'], ['d2.webp', 'Xem rủi ro'], ['d3.webp', 'Lưu hồ sơ'], ['d4.webp', 'Xác nhận nhận hàng'], ['d5.webp', 'Có sự cố: làm từng việc'], ['d6.webp', 'Xem vụ liên quan']] },
  {
    id: 'huong-dan-tien-ich', name: 'Tiện ích',
    steps: [['m1.webp', 'Bấm Tiện ích'], ['m2.webp', 'Đặt cạnh khung chat'], ['m3.webp', 'Dán, bấm Kiểm tra']]
  },
  { id: 'huong-dan-vneid', name: 'Báo qua VNeID', note: 'Cần tài khoản mức 2.', steps: [['v1', 'Dịch vụ khác'], ['v2', 'Tiếp nhận góp ý, phản ánh & vướng mắc'], ['v3', 'Kiến nghị, phản ánh ANTT'], ['v4', 'Tạo mới, điền rồi gửi']] }
];

SP.SOS_STEPS = [['s_bank', 'Gọi ngân hàng'], ['s_lock', 'Đổi mật khẩu'], ['s_proof', 'Giữ bằng chứng'], ['s_police', 'Báo công an']];

// Sáu bước của trang Giao dịch: [tên, nét vẽ icon]
SP.FLOW = [
  ['Tạo', 'M12 5v14M5 12h14'],
  ['Rủi ro', 'M12 3 5 6v5c0 4.500 3 8 7 10 4-2 7-5.500 7-10V6l-7-3Zm0 5v5m0 3v.01'],
  ['Hồ sơ', 'M4 7h6l2 2h8v10H4V7Z'],
  ['Kết quả', 'm5 12.500 4.500 4.500L19 7.500'],
  ['SOS', 'M12 4 3 20h18L12 4Zm0 6v5m0 2.500v.01'],
  ['Liên quan', 'M7 7h.01M17 7h.01M12 17h.01M7 7h10l-5 10L7 7Z']
];
