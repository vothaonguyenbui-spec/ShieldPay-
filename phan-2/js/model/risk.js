'use strict';
/* Chấm điểm rủi ro của Giao dịch. Mỗi yếu tố là một lớp con của RiskRule, điểm giữ nguyên như version 1.
   Thêm yếu tố mới: viết một lớp có check(), rồi thêm vào danh sách trong RiskEngine. */

class RiskRule {
  label = '';
  tip = '';
  /** @returns {[string, number, string?]} [cách tính, số điểm, lời khuyên riêng nếu khác tip] */
  check(deal, book) { throw new Error('Lớp con cần viết check()'); }
  run(deal, book) {
    const [calc, pts, tip = this.tip] = this.check(deal, book);
    return { label: this.label, calc, pts, tip };
  }
}

class AgeRule extends RiskRule {
  static LEVELS = { lt1: ['Dưới 1 tháng', 20], m1to6: ['1 đến 6 tháng', 10], m6to24: ['6 đến 24 tháng', 3], gt24: ['Trên 24 tháng', 0], unknown: ['Không rõ', 12] };
  label = 'Độ mới của tài khoản người bán';
  tip = 'Tài khoản còn mới: nên xin video ngắn sản phẩm kèm ghi chú ngày hôm nay.';
  check(d) { return AgeRule.LEVELS[d.age]; }
}

class PaymentRule extends RiskRule {
  static LEVELS = { prepay: ['Chuyển khoản trước toàn bộ', 15], deposit: ['Đặt cọc một phần', 7], cod: ['COD hoặc gặp mặt', 0] };
  label = 'Hình thức thanh toán';
  tip = 'Đề nghị nhận COD, gặp mặt hoặc chỉ đặt cọc một phần.';
  check(d) { return PaymentRule.LEVELS[d.pay]; }
}

class DiscountRule extends RiskRule {
  label = 'Giá so với thị trường';
  tip = 'Giá thấp bất thường: đối chiếu thêm giá ở nhiều nơi trước khi chuyển tiền.';
  check(d) {
    if (!(d.ref > 0)) return ['Chưa nhập giá tham khảo, bỏ qua', 0, ''];
    const off = (d.ref - d.price) / d.ref * 100;
    return [
      off > 0 ? 'Thấp hơn ' + Math.round(off) + '% (' + Words.vnd(d.price) + ' so với ' + Words.vnd(d.ref) + ')' : 'Không thấp hơn giá tham khảo',
      off >= 50 ? 25 : off >= 30 ? 15 : off >= 15 ? 6 : 0
    ];
  }
}

class ValueRule extends RiskRule {
  label = 'Giá trị giao dịch';
  tip = 'Giá trị lớn: cân nhắc chia nhỏ thanh toán hoặc dùng bên trung gian.';
  check(d) { return [Words.vnd(d.price), d.price >= 5000000 ? 8 : d.price >= 2000000 ? 4 : 0]; }
}

class OwnerNameRule extends RiskRule {
  label = 'Tên chủ tài khoản và tên người bán';
  tip = 'Hỏi người bán vì sao tên chủ tài khoản khác tên trang bán.';
  check(d) {
    const sim = Words.similarity(Words.tokens(d.holder), Words.tokens(d.sellerKey));
    return ['Trùng ' + sim.common + '/' + sim.union + ' từ (' + Math.round(sim.ratio * 100) + '%)', sim.ratio < 0.2 ? 10 : 0];
  }
}

class ChatRule extends RiskRule {
  /** Cụm từ đáng chú ý: [dạng không dấu để so khớp, dạng hiển thị]. Mỗi cụm +5, tối đa 15. */
  static PHRASES = [
    ['ban gap', 'bán gấp'], ['can gap', 'cần gấp'], ['chot gap', 'chốt gấp'], ['hom nay', 'hôm nay'],
    ['chi con', 'chỉ còn'], ['giam sau', 'giảm sâu'], ['zalo', 'zalo'], ['telegram', 'telegram'],
    ['whatsapp', 'whatsapp'], ['inbox rieng', 'inbox riêng'], ['khong nhan cod', 'không nhận COD'],
    ['khong ship cod', 'không ship COD'], ['khong gap mat', 'không gặp mặt'],
    ['ck truoc', 'ck trước'], ['chuyen truoc', 'chuyển trước'], ['chuyen khoan truoc', 'chuyển khoản trước']
  ];
  label = 'Nội dung trò chuyện';
  tip = 'Chat có dấu hiệu thúc ép hoặc chuyển kênh: đừng vội chuyển tiền.';
  check(d) {
    const chat = Words.plain(d.chat);
    const hits = ChatRule.PHRASES.filter(k => chat.includes(k[0])).map(k => k[1]);
    return [
      hits.length ? 'Có ' + hits.length + ' cụm đáng chú ý: ' + hits.join(', ') : d.chat ? 'Không thấy cụm từ đáng chú ý' : 'Chưa nhập nội dung trò chuyện',
      Math.min(15, hits.length * 5)
    ];
  }
}

class ReportRule extends RiskRule {
  label = 'Đã bị báo cáo trong dữ liệu';
  tip = 'Thông tin này đã xuất hiện trong báo cáo: nên tránh giao dịch.';
  check(d, book) {
    const found = book.match(d);
    return [found.length ? found.length + ' vụ trùng: ' + found.map(m => m.report.id).join(', ') : 'Không có vụ trùng', Math.min(36, found.length * 12)];
  }
}

class HistoryRule extends RiskRule {
  label = 'Lịch sử giao dịch đã xác nhận';
  tip = 'Người bán chưa có lịch sử xác nhận trên ShieldPay.';
  check(d, book) {
    const c = book.sellerRecord(d.sellerKey).completed;
    return [c + ' giao dịch hoàn thành', c >= 20 ? -15 : c >= 5 ? -8 : c >= 1 ? -3 : 8];
  }
}

class UnresolvedRule extends RiskRule {
  label = 'Vụ việc chưa giải quyết';
  tip = 'Người bán còn nhiều vụ việc chưa giải quyết.';
  check(d, book) {
    const n = book.sellerRecord(d.sellerKey).unresolved;
    return [n + ' vụ', Math.min(15, n * 5)];
  }
}

class RiskEngine {
  constructor(book) {
    this.book = book;
    this.rules = [new AgeRule(), new PaymentRule(), new DiscountRule(), new ValueRule(), new OwnerNameRule(), new ChatRule(), new ReportRule(), new HistoryRule(), new UnresolvedRule()];
  }

  assess(deal) {
    const items = this.rules.map(r => r.run(deal, this.book));
    const raw = items.reduce((sum, it) => sum + it.pts, 0);
    const score = Math.max(0, Math.min(100, raw));
    return { items, raw, score, level: score >= 60 ? 'high' : score >= 30 ? 'mid' : 'low', exposure: deal.price * score / 100 };
  }
}

SP.risk = new RiskEngine(SP.book);
