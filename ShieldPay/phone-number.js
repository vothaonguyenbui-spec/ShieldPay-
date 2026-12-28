'use strict';

/* Nhận loại của một số điện thoại ngay trên máy, không gửi số đi đâu.
 * Mã mạng theo Quy hoạch kho số viễn thông (Thông tư 22/2014 và 27/2021/TT-BTTTT).
 */
globalThis.ShieldPayPhoneNumber = (() => {

  // Mã nước báo chí Việt Nam hay nêu trong cảnh báo cuộc gọi lừa đảo. Thêm hay bớt đầu số thì sửa ở đây.
  const WARNED_ABROAD = {
    216: 'Tunisia', 224: 'Guinea', 226: 'Burkina Faso', 231: 'Liberia', 232: 'Sierra Leone', 240: 'Guinea Xích Đạo',
    247: 'đảo Ascension', 252: 'Somalia', 255: 'Tanzania', 370: 'Litva', 371: 'Latvia', 373: 'Moldova', 375: 'Belarus',
    381: 'Serbia', 563: 'Chile'
  };
  const WARNED_AT_HOME = ['1900', '024', '028'];
  const COUNTRIES = {
    1: 'Mỹ hoặc Canada', 7: 'Nga hoặc Kazakhstan', 33: 'Pháp', 44: 'Anh', 49: 'Đức', 56: 'Chile', 60: 'Malaysia', 61: 'Úc',
    62: 'Indonesia', 63: 'Philippines', 65: 'Singapore', 66: 'Thái Lan', 81: 'Nhật Bản', 82: 'Hàn Quốc', 86: 'Trung Quốc',
    91: 'Ấn Độ', 95: 'Myanmar', 852: 'Hồng Kông', 855: 'Campuchia', 856: 'Lào', 886: 'Đài Loan'
  };

  // [khuôn, loại, tên hiển thị]. Số trong nước luôn bắt đầu bằng 0, trừ 1800 và 1900.
  const HOME = [
    [/^0[35789]\d{8}$/, 'mobile', 'Số di động Việt Nam'],
    [/^02\d{9}$/, 'fixed', 'Số cố định (số bàn)'],
    [/^065\d{8}$/, 'internet', 'Số gọi qua internet'],
    [/^069\d{5,8}$/, 'agency', 'Đầu số 069 của cơ quan công an, quân đội'],
    [/^1900\d{4}(\d{2})?$/, 'premium', 'Tổng đài 1900, người gọi trả cước cao'],
    [/^1800\d{4}(\d{2})?$/, 'tollfree', 'Tổng đài 1800, người gọi không mất cước']
  ];

  function countryOf(digits) {
    for (const table of [WARNED_ABROAD, COUNTRIES]) {
      for (const length of [3, 2, 1]) {
        const name = table[digits.slice(0, length)];
        if (name) return name;
      }
    }
    return '';
  }

  /* Các dãy có thể là số điện thoại. Người bán hay gửi kèm chữ, ví dụ "📞 0900 000 001 (Lan 2k3)" hoặc "Zalo 1: 0900•000•001".
   * Khoảng trắng, chấm, gạch và ngoặc nằm trong một số; mọi thứ khác tách hai số. */
  function numbersIn(text) {
    const runs = text.replace(/[\p{Cf}\uFE0F]/gu, '').replace(/[•·,_\u2010-\u2015]/g, ' ').split(/[^\d\s.()+-]+/)
      .map(run => run.replace(/^[^\d+]+|\D+$/g, '')).filter(run => /\d/.test(run));
    const long = runs.filter(run => run.replace(/\D/g, '').length > 6);
    return long.length ? long : runs;
  }

  /* Trả về {error} khi số không dùng được, hoặc
   *   key      dạng chuẩn, để biết hai cách viết là cùng một số
   *   digits   số để tra ở các trang tố cáo
   *   forms    các cách viết hay gặp, để tìm trên Google
   *   kind     loại số; label là tên hiển thị
   *   foreign  số nước ngoài;  warned  đầu số hay bị cảnh báo, hoặc ''
   */
  function parse(text) {
    const found = numbersIn(String(text || '')).map(read);
    if (!found.length) return { error: 'Hãy nhập một số điện thoại, chỉ gồm chữ số.' };
    return found.every(number => number.key === found[0].key) ? found[0] : { error: 'Có vẻ có nhiều số ở đây. Hãy nhập từng số một.' };
  }

  function read(run) {
    // Số 010 là số di động Hàn Quốc viết theo kiểu trong nước.
    const raw = /^010[\s.-]?\d{4}[\s.-]?\d{4}$/.test(run) ? '+82 ' + run.slice(1) : run;
    let digits = raw.replace(/\D/g, '');
    let abroad = raw.startsWith('+');
    if (!abroad && digits.startsWith('00')) {
      abroad = true;
      digits = digits.slice(2);
    }
    // 84912345678 thiếu dấu + vẫn là số Việt Nam. Số trong nước không bao giờ bắt đầu bằng 84.
    if (digits.startsWith('84') && (abroad || /^84\d{9,10}$/.test(digits))) {
      abroad = false;
      const rest = digits.slice(2).replace(/^0/, '');
      digits = /^1[89]00/.test(rest) ? rest : '0' + rest;
    }
    if (abroad) return foreign(digits);

    if (/^01[2689]\d{8}$/.test(digits)) return { error: 'Đây là số di động 11 chữ số kiểu cũ, đã ngừng dùng. Hãy hỏi lại số hiện tại của người bán.' };
    const found = HOME.find(([shape]) => shape.test(digits));
    if (!found) return { error: 'Số này không đúng dạng số Việt Nam, có thể gõ thiếu hoặc thừa. Số nước ngoài thì gõ dấu + và mã nước ở đầu.' };
    const [, kind, label] = found;
    return { key: digits, digits, forms: homeForms(digits), kind, label, foreign: false, warned: WARNED_AT_HOME.find(p => digits.startsWith(p)) || '' };
  }

  function foreign(digits) {
    if (!/^[1-9]\d{7,14}$/.test(digits)) return { error: 'Số nước ngoài chưa đúng. Hãy gõ dấu +, mã nước, rồi đến số.' };
    const warned = Object.keys(WARNED_ABROAD).find(p => digits.startsWith(p));
    const country = countryOf(digits);
    return {
      key: '+' + digits, digits, forms: ['+' + digits, digits], kind: 'foreign', foreign: true,
      label: 'Số nước ngoài' + (country ? ', ' + country : ''), warned: warned ? '+' + warned : ''
    };
  }

  function homeForms(digits) {
    if (!/^0/.test(digits)) return [digits];
    const forms = [digits, '+84' + digits.slice(1)];
    if (digits.length !== 10) return forms;
    const parts = [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)];
    return [digits, parts.join(' '), parts.join('.'), '+84' + digits.slice(1)];
  }

  return { parse };
})();
