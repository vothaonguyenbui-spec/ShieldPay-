'use strict';
/* Bộ não của Shieldy: đọc câu, nhớ câu trước, rồi quyết định trả lời, hỏi lại hay nhận là chưa biết. */

class ShieldyBrain {
  /** Dấu hiệu khủng hoảng: luôn trả lời ngay, không chấm điểm, không ghi lại. */
  static CRISIS = /(muon tu tu|tu sat|(?<!(re|mac|dep|vui|cuoi|ngon) )muon chet|(khong|chang|het|chan) (con )?(muon |thiet )?song( nua| noi| tiep|$)|nhay (cau|lau)|ket thuc cuoc doi|nghi quan)/;
  /** Cách nói quen miệng, không phải khủng hoảng: "rẻ muốn chết", "từ từ đã". */
  static IDIOM = /(rẻ|mắc|đẹp|vui|cười|ngon) muốn chết|từ từ/;
  static MORE = /^(roi |the |vay |con )*(sao nua|roi sao|sao vay|lam gi tiep|tiep theo|tiep di|noi them|noi ro hon|chi tiet hon|ro hon|con gi nua|gi nua|tai sao|vi sao|taisao|sao lai the)( vay| the| nua| a| ha| nhi)*$/;
  static YES = /^(da |ro |u |um |roi|co|chuyen|lo|vua|phai|dung)/;
  static NO = /^(chua|khong|ko|k$|hong|dau co)/;
  static MONEY = /(tien|chuyen|coc|otp|mat khau|ngan hang|the |cong an|doa|lua|link|dau tu|nap|vay|no )/;
  static CHAT = ['chao', 'cam-on', 'tam-biet', 'che-bot', 'ngoai-le', 'ban-la-ai'];

  constructor(lessons, questions) {
    this.lessons = lessons;
    this.model = new IntentModel(lessons);
    questions.learned.forEach((x) => this.model.note(x.text, this.find(x.lesson)));
    if (questions.learned.length) { this.model.train(); }
    this.reset();
  }

  find(id) { return this.lessons.find((l) => l.id === id) || this.lessons.find((l) => l.id === 'ngoai-le'); }

  /** Quên cuộc trò chuyện, giữ những gì đã học. */
  reset() {
    this.last = null;        // bài vừa trả lời
    this.lastText = '';      // câu vừa hỏi
    this.waiting = null;     // Shieldy đang chờ: 'paid' (đã chuyển tiền chưa) hoặc 'note' (góp ý)
    this.misses = 0;
  }

  /** @returns {{ do: 'answer'|'paid'|'safe'|'more'|'note'|'ask'|'lost', lesson?, options?, paid? }} */
  think(text) {
    const plain = Words.plain(VietText.clean(text)).replace(/[^a-z0-9]+/g, ' ').trim();
    const original = text.normalize('NFC').toLowerCase();
    if (ShieldyBrain.CRISIS.test(Words.plain(original).replace(/[^a-z0-9]+/g, ' ').trim()) || /tự tử|tự sát/.test(original)) { return this.answer('khung-hoang', text); }

    const ranked = this.model.rank(text);
    const words = ranked.words;
    const list = ShieldyBrain.IDIOM.test(original) ? ranked.list.filter((x) => x.lesson.id !== 'khung-hoang') : ranked.list;
    const waiting = this.waiting;
    this.waiting = null;
    const short = words.length <= 5;
    const sure = IntentModel.isSure(list);

    if (waiting === 'paid' && short) {
      const paid = VietText.paid(words);
      if (paid === false || ShieldyBrain.NO.test(plain)) { return { do: 'safe' }; }
      if (paid || ShieldyBrain.YES.test(plain)) { this.last = this.find('bi-lua'); return { do: 'paid' }; }
    }
    if (short && this.last && ShieldyBrain.MORE.test(plain)) { return { do: 'more', lesson: this.last }; }
    if (waiting === 'note' && !(sure && list[0].score > .8)) { return { do: 'note' }; }

    if (sure) { return this.answer(list[0].lesson.id, text, words); }

    // Câu cụt như "còn số điện thoại thì sao": ghép với câu trước rồi thử lại.
    if (short && this.lastText) {
      const both = this.model.rank(this.lastText + ' ' + text).list;
      if (IntentModel.isSure(both) && both[0].lesson !== this.last && list.slice(0, 5).some((x) => x.lesson === both[0].lesson)) { return this.answer(both[0].lesson.id, text, words); }
    }

    const options = list.slice(0, 5).filter((x) => x.score >= Math.max(IntentModel.MAYBE * .6, list[0].score * .35) && !ShieldyBrain.CHAT.includes(x.lesson.id)).slice(0, 3).map((x) => x.lesson);
    if (list[0].score >= IntentModel.MAYBE && options.length) { this.lastText = text; return { do: 'ask', options }; }

    this.misses++;
    this.lastText = text;
    return { do: 'lost', money: ShieldyBrain.MONEY.test(plain), again: this.misses > 1 };
  }

  answer(id, text = '', words = null) {
    const lesson = this.find(id);
    this.misses = 0;
    this.last = lesson;
    this.lastText = text;
    const paid = Boolean(lesson.scam && words && VietText.paid(words));
    this.waiting = lesson.scam && !paid ? 'paid' : lesson.run === 'logAndReply' ? 'note' : null;
    return { do: 'answer', lesson, paid };
  }

  /** Các bài gần nhất khác bài vừa trả lời sai. */
  others(text, wrong) {
    return this.model.rank(text).list.map((x) => x.lesson).filter((l) => l !== wrong && !ShieldyBrain.CHAT.includes(l.id)).slice(0, 3);
  }
}
