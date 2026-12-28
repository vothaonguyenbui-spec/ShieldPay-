'use strict';
/* Trang #hop-cau-hoi cho đội ngũ: xem các câu Shieldy chưa trả lời được, lấy ra để dạy thêm trong lessons.js. */

class QuestionPage {
  constructor(box) {
    this.box = box;
    Ui.$('qbCopy').addEventListener('click', () => this.copy());
    Ui.$('qbSave').addEventListener('click', () => this.save());
    Ui.$('qbClear').addEventListener('click', () => { box.clear(); this.render(); });
  }

  get rows() { return [...this.box.items].sort((a, b) => b.times - a.times || b.at.localeCompare(a.at)); }

  render() {
    Ui.$('qbCount').textContent = this.rows.length ? this.rows.length + ' câu trên máy này' : 'Chưa có câu nào.';
    document.querySelectorAll('.qbtools button').forEach((b) => { b.disabled = !this.rows.length; });
    Ui.$('qbList').replaceChildren(...this.rows.map((x) => {
      const card = document.createElement('article');
      const text = document.createElement('b');
      const note = document.createElement('small');
      text.textContent = x.text;
      note.textContent = [QuestionBox.KINDS[x.kind], x.lesson && 'bài: ' + x.lesson, x.times + ' lần', Words.fmtTime(new Date(x.at))].filter(Boolean).join(' · ');
      card.append(text, note);
      return card;
    }));
  }

  /** Mỗi dòng: loại, bài, câu, số lần. Dán được vào bảng tính. */
  get table() { return ['loại\tbài\tcâu hỏi\tsố lần', ...this.rows.map((x) => [x.kind, x.lesson, x.text.replace(/\s+/g, ' '), x.times].join('\t'))].join('\n'); }

  async copy() {
    try { await navigator.clipboard.writeText(this.table); SP.toast('Đã sao chép.'); } catch (e) { SP.toast('Trình duyệt chưa cho phép sao chép.'); }
  }

  save() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(this.box.items, null, 2)], { type: 'application/json' }));
    a.download = 'hop-cau-hoi-shieldy.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}

SP.questionPage = new QuestionPage(SP.questions);
