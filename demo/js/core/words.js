'use strict';
/* Xử lý chữ, tiền, ngày. Không giữ trạng thái nên để dạng static. */

class Words {
  static pad(n) { return n < 10 ? '0' + n : '' + n; }

  static plain(text) {
    return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  static esc(text) {
    return String(text).replace(/[&<>"']/g, (c) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  static vnd(n) { return Math.round(n).toLocaleString('vi-VN') + 'đ'; }

  static fmtDate(d) { return d.toLocaleDateString('vi-VN'); }

  static fmtTime(d) { return d.toLocaleString('vi-VN'); }

  static localInputValue(d) {
    return d.getFullYear() + '-' + Words.pad(d.getMonth() + 1) + '-' + Words.pad(d.getDate()) + 'T' + Words.pad(d.getHours()) + ':' + Words.pad(d.getMinutes());
  }

  /** Chấp nhận 3500000 hoặc 3.500.000, trả về NaN nếu sai. */
  static parseMoney(text) {
    let s = text.replace(/[.,\s]/g, '');
    return /^\d+$/.test(s) ? Number(s) : NaN;
  }

  static normPhone(text) { return text.replace(/\s/g, '').replace(/^\+84/, '0'); }

  /** Tên trang bán, bỏ địa chỉ và ký tự @. */
  static sellerKey(text) {
    return text.trim().toLowerCase().replace(/^https?:\/\/[^\/]+\//, '').replace(/^@/, '').replace(/\/+$/, '');
  }

  static hash(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) { h = ((h << 5) + h + text.charCodeAt(i)) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8).toUpperCase();
  }

  static tokens(text) {
    return Words.plain(text).split(/[^a-z0-9]+/).filter((t) => { return t.length >= 2; });
  }

  /** Độ giống nhau giữa hai nhóm từ: số từ chung chia cho tổng số từ khác nhau. */
  static similarity(a, b) {
    let setA = {}, setB = {}, all = {}, common = 0;
    a.forEach((t) => { setA[t] = true; all[t] = true; });
    b.forEach((t) => { setB[t] = true; all[t] = true; });
    Object.keys(setA).forEach((t) => { if (setB[t]) { common++; } });
    let union = Object.keys(all).length;
    return { common: common, union: union, ratio: union ? common / union : 0 };
  }
}
