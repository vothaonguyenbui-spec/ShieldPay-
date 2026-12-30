/* DỮ LIỆU MÔ PHỎNG từ version 1: 1.000 khách, tạo bằng bộ sinh số cố định nên lần nào cũng ra như nhau.
   Khi có máy chủ thật, chỉ cần thay lớp ReportBook, không cần tệp này. */
function buildDataset() {
  var seed = 20261003;

  function rand() {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(a, b) { return a + Math.floor(rand() * (b - a + 1)); }
  function pick(list) { return list[Math.floor(rand() * list.length)]; }
  function chance(p) { return rand() < p; }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function digits(n) {
    var s = String(int(1, 9));
    while (s.length < n) { s += int(0, 9); }
    return s;
  }

  function plainText(t) {
    return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }

  function round10k(n) { return Math.round(n / 10000) * 10000; }
  function pad(n, size) { var s = String(n); while (s.length < size) { s = '0' + s; } return s; }

  /* ----- Kho chữ ----- */
  var LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
  var MID = ['Văn', 'Thị', 'Minh', 'Quốc', 'Thanh', 'Ngọc', 'Gia', 'Anh', 'Khánh', 'Hữu'];
  var FIRST = ['An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hạnh', 'Hiếu', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Ngân', 'Phát', 'Phúc', 'Quân', 'Quyên', 'Sơn', 'Thảo', 'Trang', 'Trinh', 'Tuấn', 'Uyên', 'Vy', 'Yến'];

  var PRODUCTS = [
    ['Figure limited 1/7', 1200000, 6500000],
    ['Album kèm photocard bản giới hạn', 350000, 1800000],
    ['Lightstick đời đầu', 600000, 2500000],
    ['Áo merch concert', 250000, 900000],
    ['Giày sneaker sold out', 2500000, 9000000],
    ['Máy ảnh film cũ', 1500000, 7500000],
    ['Poster có chữ ký', 400000, 3000000],
    ['Hộp mù phiên bản hiếm', 150000, 1200000],
    ['Máy chơi game retro', 1800000, 6000000],
    ['Đồng hồ vintage', 3000000, 12000000]
  ];

  var CHAT_OK = [
    'Mình ship COD được nhé, hàng đẹp như hình.',
    'Bạn cọc 30% giữ hàng, nhận hàng kiểm tra rồi chuyển nốt nha.',
    'Hàng mình mua từ năm ngoái, còn đủ hộp và phụ kiện.',
    'Mình gửi thêm video sản phẩm hôm nay cho bạn xem nhé.',
    'Bạn có thể gặp mặt xem hàng trực tiếp ở quận 1 hoặc quận 3.'
  ];
  var CHAT_MILD = [
    'Bạn ck trước giúp mình, nhận được tiền mình gửi ngay.',
    'Hàng hiếm nên mình chỉ nhận chuyển khoản, ship trong 2 ngày.',
    'Mình có nhiều người hỏi, bạn chốt sớm giúp mình nhé.'
  ];
  var CHAT_RED = [
    'Bạn ck trước giúp mình, bán gấp hôm nay chỉ còn 1 cái, nhắn zalo nhé.',
    'Mình không nhận COD, chuyển khoản trước ship trong ngày.',
    'Giảm sâu hôm nay thôi, chốt gấp kẻo hết, inbox riêng cho mình.',
    'Cần gấp tiền nên bán rẻ, bạn chuyển trước mình gửi liền, không gặp mặt được nhé.',
    'Mình không ship COD, chuyển khoản trước rồi mình gửi mã vận đơn.',
    'Chỉ còn 1 bộ, ai ck trước được trước, nhắn telegram mình gửi thêm ảnh.'
  ];

  var INCIDENTS = [
    'Người bán không giao hàng',
    'Hàng nhận được sai với mô tả',
    'Người bán chặn liên lạc',
    'Bài đăng hoặc tài khoản người bán bị xóa'
  ];

  var SCENARIOS = {
    ok_trust: 'Uy tín, nhận hàng đúng',
    ok_mid: 'Rủi ro trung bình, nhận hàng đúng',
    nopay: 'Đáng ngờ, chưa chuyển tiền',
    pending: 'Đã chuyển tiền, đang chờ hàng',
    late: 'Không nhận được hàng (Scam SOS)',
    issue: 'Hàng có vấn đề (Scam SOS)',
    ring: 'Nhóm lừa đảo nhiều nạn nhân',
    newseller: 'Người bán mới, chưa có dữ liệu'
  };

  /* ----- Tên, tài khoản, số điện thoại ----- */
  function person() { return pick(LAST) + ' ' + pick(MID) + ' ' + pick(FIRST); }
  function bank(name) { return plainText(name).toUpperCase(); }
  function phone() { return '0' + pick(['90', '91', '93', '97', '98', '86', '88', '70', '77']) + digits(7); }

  var usedHandles = { 'shop.sutap': true, 'minh.collectibles': true };

  function uniqueHandle(base) {
    var h = base;
    var n = 2;
    while (usedHandles[h]) { h = base + n; n++; }
    usedHandles[h] = true;
    return h;
  }

  var SHOP_A = ['shop', 'kho', 'store', 'hub', 'corner', 'lab', 'club', 'garage'];
  var SHOP_B = ['dosuutam', 'hanghiem', 'figure', 'kpop', 'sneaker', 'retro', 'vintage', 'photocard', 'merch', 'limited', 'cuxinh'];

  function shopHandle() { return uniqueHandle(pick(SHOP_B) + '.' + pick(SHOP_A)); }

  function nameHandle(name) {
    var parts = plainText(name).toLowerCase().split(' ');
    return uniqueHandle(parts.slice(-2).join('.') + '.' + pick(['shop', 'store', 'sale']));
  }

  function scamHandle() {
    return uniqueHandle(pick(['sale', 'giare', 'hangsi', 'sieusale', 'flash', 'xakho', 'thanhly']) + '.' +
      pick(['limited', '24h', 'banngay', 'chinhhang', 'uytin', 'official']) + int(10, 99));
  }

  /* ----- Lịch sử người bán có sẵn (trước dữ liệu mẫu) ----- */
  var sellers = {};

  function addSeller(handle, completed, buyers, unresolved) {
    sellers[handle] = { completed: completed, buyers: buyers, unresolved: unresolved };
  }

  function makeSeller(kind) {
    var owner = person();
    var handle = chance(0.4) ? nameHandle(owner) : shopHandle();
    var s = { handle: handle, holder: bank(owner), acc: digits(int(10, 12)), phone: chance(0.7) ? phone() : '' };
    var c = kind === 'trust' ? int(20, 90) : int(2, 14);

    addSeller(handle, c, Math.max(1, Math.round(c * (0.7 + rand() * 0.25))), int(0, 2));
    return s;
  }

  addSeller('shop.sutap', 48, 41, 1);
  addSeller('minh.collectibles', 3, 3, 3);

  var trust = [{ handle: 'shop.sutap', holder: 'LE THI SUTAP', acc: digits(11), phone: phone() }];
  var mid = [];
  var i;
  for (i = 0; i < 27; i++) { trust.push(makeSeller('trust')); }
  for (i = 0; i < 30; i++) { mid.push(makeSeller('mid')); }

  /* ----- Hàm dựng một khách ----- */
  var rows = [];

  function newRow(scen) {
    var p = pick(PRODUCTS);
    return {
      code: '', name: person(), scen: scen,
      handle: '', platform: pick(['Facebook', 'Facebook', 'Facebook', 'Instagram', 'Threads']),
      holder: '', acc: '', phone: '', age: 'unknown',
      item: p[0], price: round10k(int(p[1], p[2])), ref: 0,
      pay: 'cod', days: int(1, 4), chat: '', imgs: int(0, 3),
      paid: true, hours: 0, outcome: '', incident: '', reported: false, ring: ''
    };
  }

  function setRef(r, lo, hi, p) {
    r.ref = chance(p) ? round10k(r.price * (lo + rand() * (hi - lo))) : 0;
  }

  function pickPay(wCod, wDeposit) {
    var x = rand();
    return x < wCod ? 'cod' : (x < wCod + wDeposit ? 'deposit' : 'prepay');
  }

  function useSeller(r, s) {
    r.handle = s.handle;
    r.holder = s.holder;
    r.acc = s.acc;
    r.phone = s.phone;
  }

  function scamLook(r) {
    r.age = pick(['lt1', 'lt1', 'm1to6', 'unknown']);
    r.pay = chance(0.85) ? 'prepay' : 'deposit';
    r.chat = chance(0.8) ? pick(CHAT_RED) : pick(CHAT_MILD);
    setRef(r, 1.7, 3.2, 0.75);
    r.imgs = int(0, 3);
  }

  /* 1. Uy tín, nhận hàng đúng (300) */
  for (i = 0; i < 300; i++) {
    var a = newRow('ok_trust');
    useSeller(a, pick(trust));
    a.age = chance(0.6) ? 'gt24' : 'm6to24';
    a.pay = pickPay(0.45, 0.4);
    a.chat = pick(CHAT_OK);
    setRef(a, 1.0, 1.15, 0.8);
    a.imgs = int(2, 5);
    a.hours = a.days * 24 + int(2, 72);
    a.outcome = 'ok';
    rows.push(a);
  }

  /* 2. Rủi ro trung bình, nhận hàng đúng (150) */
  for (i = 0; i < 150; i++) {
    var b = newRow('ok_mid');
    useSeller(b, pick(mid));
    b.age = pick(['m1to6', 'm6to24', 'm6to24', 'unknown']);
    b.pay = pickPay(0.2, 0.3);
    b.chat = chance(0.5) ? pick(CHAT_MILD) : pick(CHAT_OK);
    setRef(b, 1.0, 1.25, 0.6);
    b.hours = b.days * 24 + int(2, 72);
    b.outcome = 'ok';
    rows.push(b);
  }

  /* 3. Nhóm lừa đảo nhiều nạn nhân (150): nhóm đầu tiên dùng số 0123456789 */
  var rings = [];
  var left = 150;
  rings.push({ size: 6, acc: '0123456789', phone: '0901000111', holder: 'NGUYEN VAN MINH', handles: ['minh.collectibles'] });
  left -= 6;

  while (left > 0) {
    var size = Math.min(int(3, 8), left);
    if (left - size > 0 && left - size < 3) { size = left; }
    rings.push({
      size: size, acc: digits(int(10, 12)), phone: phone(), holder: bank(person()),
      handles: [scamHandle(), scamHandle(), scamHandle()].slice(0, int(1, 3))
    });
    left -= size;
  }

  rings.forEach(function (ring, index) {
    ring.id = 'NHOM-' + pad(index + 1, 2);
    ring.acc2 = digits(int(10, 12));

    ring.handles.forEach(function (h) {
      if (h !== 'minh.collectibles') { addSeller(h, int(0, 2), int(0, 2), int(3, 9)); }
    });

    for (var k = 0; k < ring.size; k++) {
      var c = newRow('ring');
      scamLook(c);
      c.handle = pick(ring.handles);
      c.holder = ring.holder;
      c.acc = chance(0.9) ? ring.acc : ring.acc2;
      c.phone = chance(0.65) ? ring.phone : (chance(0.5) ? phone() : '');
      c.days = int(1, 5);
      c.hours = (c.days + int(1, 12)) * 24 + int(0, 20);
      c.outcome = chance(0.7) ? 'late' : 'issue';
      c.incident = c.outcome === 'late' ? pick([INCIDENTS[0], INCIDENTS[2], INCIDENTS[3]]) : INCIDENTS[1];
      c.reported = true;
      c.ring = ring.id;
      rows.push(c);
    }
  });

  /* 4. Đáng ngờ, chưa chuyển tiền (100): một phần dùng lại số tài khoản của nhóm lừa đảo */
  for (i = 0; i < 100; i++) {
    var d = newRow('nopay');
    scamLook(d);
    d.handle = scamHandle();
    d.holder = bank(person());
    d.acc = chance(0.4) ? pick(rings).acc : digits(int(10, 12));
    d.phone = chance(0.5) ? phone() : '';
    d.paid = false;
    rows.push(d);
  }

  /* 5. Đã chuyển tiền, đang chờ hàng (70) */
  for (i = 0; i < 70; i++) {
    var e = newRow('pending');
    useSeller(e, pick(chance(0.6) ? trust : mid));
    e.age = pick(['m6to24', 'gt24', 'm1to6']);
    e.pay = pickPay(0.1, 0.3);
    e.chat = pick(CHAT_OK.concat(CHAT_MILD));
    setRef(e, 1.0, 1.2, 0.6);
    e.days = int(3, 10);
    e.hours = int(2, e.days * 24 - 6);
    rows.push(e);
  }

  /* 6. Không nhận được hàng, riêng lẻ (100) */
  for (i = 0; i < 100; i++) {
    var f = newRow('late');
    scamLook(f);
    f.handle = chance(0.5) ? scamHandle() : shopHandle();
    f.holder = bank(person());
    f.acc = digits(int(10, 12));
    f.phone = chance(0.6) ? phone() : '';
    f.days = int(1, 5);
    f.hours = (f.days + int(1, 12)) * 24 + int(0, 20);
    f.outcome = 'late';
    f.incident = pick([INCIDENTS[0], INCIDENTS[2], INCIDENTS[3]]);
    f.reported = chance(0.7);
    addSeller(f.handle, int(0, 2), int(0, 2), int(1, 2));
    rows.push(f);
  }

  /* 7. Hàng có vấn đề, riêng lẻ (60) */
  for (i = 0; i < 60; i++) {
    var g = newRow('issue');
    g.handle = shopHandle();
    g.holder = bank(person());
    g.acc = digits(int(10, 12));
    g.phone = chance(0.6) ? phone() : '';
    g.age = pick(['m1to6', 'm6to24', 'unknown']);
    g.pay = pickPay(0.1, 0.4);
    g.chat = pick(CHAT_MILD.concat(CHAT_OK));
    setRef(g, 1.0, 1.4, 0.6);
    g.days = int(1, 5);
    g.hours = g.days * 24 + int(4, 96);
    g.outcome = 'issue';
    g.incident = INCIDENTS[1];
    g.reported = chance(0.4);
    addSeller(g.handle, int(1, 6), int(1, 5), int(1, 2));
    rows.push(g);
  }

  /* 8. Người bán mới, chưa có dữ liệu (70) */
  for (i = 0; i < 70; i++) {
    var h = newRow('newseller');
    h.handle = shopHandle();
    h.holder = bank(person());
    h.acc = digits(int(10, 12));
    h.phone = chance(0.5) ? phone() : '';
    h.age = pick(['lt1', 'unknown', 'm1to6']);
    h.pay = pickPay(0.3, 0.4);
    h.chat = pick(CHAT_OK.concat(CHAT_MILD));
    setRef(h, 1.0, 1.3, 0.5);

    var x = rand();
    if (x < 0.6) {
      h.hours = h.days * 24 + int(2, 72);
      h.outcome = 'ok';
    } else if (x < 0.8) {
      h.days = int(3, 10);
      h.hours = int(2, h.days * 24 - 6);
    } else {
      h.paid = false;
    }
    rows.push(h);
  }

  /* ----- Đánh mã khách theo thứ tự đã xáo trộn ----- */
  shuffle(rows);

  var reports = [];
  rows.forEach(function (r, index) {
    r.code = 'KH' + pad(index + 1, 4);

    if (r.reported) {
      reports.push({ id: 'SP-' + r.code, account: r.acc, phone: r.phone, seller: r.handle, victims: 1, loss: r.price });
    }
  });

  return { customers: rows, sellers: sellers, reports: reports, scenarios: SCENARIOS, incidents: INCIDENTS };
}
