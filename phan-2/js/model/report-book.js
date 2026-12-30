'use strict';
/* Sổ báo cáo: nơi duy nhất biết ai đã bị báo cáo và người bán nào có lịch sử tốt.
   Hiện đọc dữ liệu mô phỏng; có máy chủ thật thì chỉ thay lớp này. */

class ReportBook {
  constructor(data = buildDataset()) {
    this.reports = data.reports;
    this.sellers = data.sellers;
    this.customers = data.customers;
  }

  static rateOf(s) {
    const total = s.completed + s.unresolved;
    return total ? Math.round(s.completed / total * 100) : null;
  }

  /** Lịch sử người bán, tạo mới nếu chưa có. */
  ensureSeller(key) { return this.sellers[key] ??= { completed: 0, buyers: 0, unresolved: 0 }; }
  /** Chỉ xem, không tạo. */
  sellerRecord(key) { return this.sellers[key] || { completed: 0, buyers: 0, unresolved: 0 }; }

  /** Các vụ trùng số tài khoản, số điện thoại hoặc trang người bán, trừ chính giao dịch đang xét. */
  match(d) {
    return this.reports.filter(r => r.id !== d.id).map(report => ({
      report,
      keys: [
        report.account && report.account === d.acc && 'Số tài khoản',
        report.phone && d.phone && report.phone === d.phone && 'Số điện thoại',
        report.seller === d.sellerKey && 'Tài khoản mạng xã hội'
      ].filter(Boolean)
    })).filter(m => m.keys.length);
  }

  /** Số vụ trùng với thông tin tự nhập ở Kiểm tra nhanh; null nếu không có gì để đối chiếu. */
  countFor(values) {
    const d = {
      acc: (values.bankAccount || '').replace(/\s/g, ''),
      phone: Words.normPhone((values.phone || '').replace(/[.\-]/g, '')),
      sellerKey: values.social ? Words.sellerKey(values.social) : ''
    };
    return d.acc || d.phone || d.sellerKey ? this.match(d).length : null;
  }
}

SP.book = new ReportBook();
SP.findReports = values => SP.book.countFor(values);
