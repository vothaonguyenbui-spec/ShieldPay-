'use strict';
/* Lịch của Shieldy: giờ Việt Nam, âm lịch, buổi trong ngày và ngày lễ. Không phụ thuộc giao diện. */

/** Đổi ngày dương sang âm theo thuật toán của Hồ Ngọc Đức, múi giờ +7 (lịch Việt Nam, có thể lệch lịch Trung Quốc). */
class LunarDate {
  static TZ = 7;

  constructor(day, month, leap) { Object.assign(this, { day, month, leap }); }

  static julian(d, m, y) {
    const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  /** Ngày sóc (trăng mới) thứ k tính từ 1/1/1900. */
  static newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, r = Math.PI / 180;
    let jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * r);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mp = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    const s = x => Math.sin(x * r);
    const c = (0.1734 - 0.000393 * T) * s(M) + 0.0021 * s(2 * M) - 0.4068 * s(Mp) + 0.0161 * s(2 * Mp) - 0.0004 * s(3 * Mp)
      + 0.0104 * s(2 * F) - 0.0051 * s(M + Mp) - 0.0074 * s(M - Mp) + 0.0004 * s(2 * F + M) - 0.0004 * s(2 * F - M)
      - 0.0006 * s(2 * F + Mp) + 0.001 * s(2 * F - Mp) + 0.0005 * s(2 * Mp + M);
    const delta = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return Math.floor(jd + c - delta + 0.5 + LunarDate.TZ / 24);
  }

  /** Cung hoàng đạo của mặt trời, 0 đến 11, lúc nửa đêm đầu ngày jd. */
  static sunSector(jd) {
    const T = (jd - 2451545.5 - LunarDate.TZ / 24) / 36525, T2 = T * T, r = Math.PI / 180;
    const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    const DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(r * M) + (0.019993 - 0.000101 * T) * Math.sin(2 * r * M) + 0.00029 * Math.sin(3 * r * M);
    const L = (L0 + DL) * r;
    return Math.floor((L - 2 * Math.PI * Math.floor(L / (2 * Math.PI))) / Math.PI * 6);
  }

  /** Ngày đầu tháng 11 âm của năm y (tháng chứa Đông chí). */
  static month11(y) {
    const k = Math.floor((LunarDate.julian(31, 12, y) - 2415021) / 29.530588853);
    const nm = LunarDate.newMoon(k);
    return LunarDate.sunSector(nm) >= 9 ? LunarDate.newMoon(k - 1) : nm;
  }

  static leapOffset(a11) {
    const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let i = 1, arc = LunarDate.sunSector(LunarDate.newMoon(k + i)), last;
    do { last = arc; i++; arc = LunarDate.sunSector(LunarDate.newMoon(k + i)); } while (arc !== last && i < 14);
    return i - 1;
  }

  static from(d, m, y) {
    const jd = LunarDate.julian(d, m, y);
    const k = Math.floor((jd - 2415021.076998695) / 29.530588853);
    let start = LunarDate.newMoon(k + 1);
    if (start > jd) start = LunarDate.newMoon(k);
    let a11 = LunarDate.month11(y), b11 = a11;
    if (a11 >= start) a11 = LunarDate.month11(y - 1); else b11 = LunarDate.month11(y + 1);
    const diff = Math.floor((start - a11) / 29);
    let month = diff + 11, leap = false;
    if (b11 - a11 > 365) {
      const off = LunarDate.leapOffset(a11);
      if (diff >= off) { month = diff + 10; leap = diff === off; }
    }
    return new LunarDate(jd - start + 1, month > 12 ? month - 12 : month, leap);
  }
}

/** Buổi trong ngày. `sky` là tên cảnh nền trong shieldy.css. */
class DayPhase {
  static ALL = [
    { id: 'sang', sky: 'day', from: 5, name: 'Buổi sáng', say: ['Chào buổi sáng! Hôm nay định mua gì?', 'Dán số tài khoản cho mình xem trước nhé.'] },
    { id: 'chieu', sky: 'day', from: 11, name: 'Ban ngày', say: ['Có ai giục bạn chuyển tiền không?', 'Giá rẻ bất ngờ? Để mình xem cùng.'] },
    { id: 'hoang-hon', sky: 'dusk', from: 17, name: 'Hoàng hôn', say: ['Chiều rồi, đừng chốt đơn vội nhé.', 'Shipper lạ gọi? Tự mở ứng dụng xem đơn.'] },
    { id: 'toi', sky: 'night', from: 19, name: 'Buổi tối', say: ['Tối rồi, đọc kỹ rồi hãy chuyển.', 'Livestream chốt đơn? Kiểm tra người bán đã.'] },
    { id: 'khuya', sky: 'night', from: 23, name: 'Đêm khuya', say: ['Khuya rồi, mai chuyển cũng chưa muộn.', 'Buồn ngủ thì đừng chuyển tiền nha.'] }
  ];
  static at(hour) { return DayPhase.ALL.findLast(p => hour >= p.from) || DayPhase.ALL.at(-1); }
}

/** Một dịp lễ. `on(s, l)` nhận ngày dương {d, m} và LunarDate; dịp đứng trước được ưu tiên. */
class Holiday {
  static ALL = [
    new Holiday('tet', 'Tết Nguyên đán', { fall: 'mai' }, (s, l) => (l.month === 12 && l.day >= 23) || (l.month === 1 && l.day <= 7 && !l.leap),
      ['Chúc mừng năm mới!', 'Link nhận lì xì lạ thì đừng bấm nhé.', 'Vé tàu xe Tết rẻ quá? Kiểm tra đã.']),
    new Holiday('gio-to', 'Giỗ Tổ Hùng Vương', { fall: 'la' }, (s, l) => l.month === 3 && l.day === 10 && !l.leap,
      ['Mùng mười tháng ba, nhớ ngày Giỗ Tổ!', 'Đặt tour lễ thì xem kỹ người bán nhé.']),
    new Holiday('thong-nhat', '30/4 và 1/5', { fall: 'giay-mau' }, s => (s.m === 4 && s.d === 30) || (s.m === 5 && s.d === 1),
      ['Chúc bạn nghỉ lễ vui!', 'Phòng, vé giá sốc? Gọi khách sạn xác nhận.']),
    new Holiday('quoc-khanh', 'Quốc khánh 2/9', { fall: 'giay-mau' }, s => s.m === 9 && (s.d === 1 || s.d === 2),
      ['Mừng Quốc khánh!', 'Tour lễ đòi cọc gấp thì khoan đã nhé.']),
    new Holiday('trung-thu', 'Tết Trung thu', { fall: 'la', moon: true }, (s, l) => l.month === 8 && l.day >= 13 && l.day <= 15 && !l.leap,
      ['Trung thu vui nhé, trăng tròn quá!', 'Bánh trung thu giá sỉ rẻ lạ? Hỏi kỹ đã.']),
    new Holiday('nam-moi', 'Tết Dương lịch', { fall: 'giay-mau' }, s => (s.m === 12 && s.d === 31) || (s.m === 1 && s.d === 1),
      ['Năm mới an toàn nhé!', 'Tin trúng thưởng đầu năm? Đừng nộp phí.']),
    new Holiday('giang-sinh', 'Giáng sinh', { fall: 'tuyet' }, s => s.m === 12 && s.d >= 18 && s.d <= 25,
      ['Giáng sinh an lành!', 'Mua quà gấp cũng nhớ kiểm tra nhé.']),
    new Holiday('van-hoa', 'Ngày Văn hóa Việt Nam', { fall: 'la' }, s => s.m === 11 && s.d === 24,
      ['Chúc mừng Ngày Văn hóa Việt Nam!', 'Mua vé sự kiện thì chọn nơi bán chính thức.']),
    new Holiday('nha-giao', 'Ngày Nhà giáo 20/11', { fall: 'hoa' }, s => s.m === 11 && s.d === 20,
      ['Chúc mừng thầy cô!', 'Đặt hoa online, nhớ xem shop trước.']),
    new Holiday('phu-nu', '8/3 và 20/10', { fall: 'hoa' }, s => (s.m === 3 && s.d === 8) || (s.m === 10 && s.d === 20),
      ['Chúc các chị em một ngày thật vui!', 'Đặt hoa, quà gấp cũng nhớ kiểm tra shop.'])
  ];
  constructor(id, name, look, on, say) { Object.assign(this, { id, name, look, on, say }); }
  static at(solar, lunar) { return Holiday.ALL.find(h => h.on(solar, lunar)) || null; }
  static find(id) { return Holiday.ALL.find(h => h.id === id) || null; }
}

/** Cho biết bây giờ là buổi nào, dịp nào. Dev xem thử dịp khác bằng `preview`. */
class ShieldyCalendar {
  static FORMAT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
  chosen = {};

  read(date = new Date()) {
    const p = Object.fromEntries(ShieldyCalendar.FORMAT.formatToParts(date).map(x => [x.type, Number(x.value)]));
    const solar = { d: p.day, m: p.month };
    return { phase: DayPhase.at(p.hour), holiday: Holiday.at(solar, LunarDate.from(p.day, p.month, p.year)) };
  }
  now() { return { ...this.read(), ...this.chosen }; }
  /** Đổi thử một phần, ví dụ {holiday} hoặc {phase}; gọi không tham số để theo ngày thật. */
  preview(change = null) { this.chosen = change ? { ...this.chosen, ...change } : {}; }
}

SP.calendar = new ShieldyCalendar();
