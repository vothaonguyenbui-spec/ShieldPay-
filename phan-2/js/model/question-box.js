'use strict';
/* Hộp câu hỏi: nơi Shieldy ghi lại câu chưa trả lời được, để đội ngũ dạy thêm.
   Chưa có máy chủ thì hộp nằm trên trình duyệt của khách, xem ở trang #hop-cau-hoi.
   Có máy chủ thì điền địa chỉ vào SERVER: mỗi câu được gửi đi bằng POST, thân là JSON, mất mạng thì lần sau gửi lại. */

class QuestionBox {
  static SERVER = '';
  static KEY = 'shieldpay-hop-cau-hoi';
  static MAX = 300;
  static KINDS = { 'chua-biet': 'Chưa biết trả lời', 'chua-dung': 'Khách nói chưa đúng ý', 'chon-y': 'Khách chọn đúng ý', 'gop-y': 'Góp ý, báo lỗi' };

  constructor() {
    try { this.items = JSON.parse(localStorage.getItem(QuestionBox.KEY)) || []; } catch (e) { this.items = []; }
    this.send();
  }

  /** Che số, email, link, tên tài khoản trước khi ghi. */
  static mask(text) {
    return text.replace(/https?:\/\/\S+|www\.\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]').replace(/@[\w.]+/g, '[tên]').replace(/\+?\d(?:[\s.\-]?\d){3,}/g, '[số]').trim().slice(0, 300);
  }

  /** @param {string} kind một khóa trong KINDS  @param {string} [lesson] bài Shieldy đoán, hoặc bài khách chọn */
  add(kind, text, lesson = '') {
    const clean = QuestionBox.mask(text);
    if (!clean) { return; }
    const same = this.items.find((x) => x.kind === kind && x.lesson === lesson && Words.plain(x.text) === Words.plain(clean));
    if (same) { same.times++; same.at = new Date().toISOString(); same.sent = false; } else { this.items.push({ kind, text: clean, lesson, page: SP.current ? SP.current() : '', times: 1, at: new Date().toISOString(), sent: false }); }
    this.items = this.items.slice(-QuestionBox.MAX);
    this.save();
    this.send();
  }

  save() { try { localStorage.setItem(QuestionBox.KEY, JSON.stringify(this.items)); } catch (e) { /* trình duyệt chặn lưu: giữ trong lần mở này */ } }
  clear() { this.items = []; this.save(); }

  get online() { return Boolean(QuestionBox.SERVER); }

  async send() {
    if (!this.online) { return; }
    for (const item of this.items.filter((x) => !x.sent)) {
      try {
        const { sent, ...body } = item;
        const res = await fetch(QuestionBox.SERVER, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
        if (!res.ok) { return; }
        item.sent = true;
        this.save();
      } catch (e) { return; }
    }
  }

  /** Câu khách đã tự chọn đúng ý: Shieldy học lại mỗi lần mở web. */
  get learned() { return this.items.filter((x) => x.kind === 'chon-y'); }
}

SP.questions = new QuestionBox();
