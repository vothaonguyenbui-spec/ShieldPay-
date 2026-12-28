'use strict';
/* Đọc tin nhắn người dùng dán vào, tìm cụm thúc ép. Hiểu câu hỏi thì ở shieldy-brain.js. */

class ScamAdvisor {
  static flat(text) { return ' ' + Words.plain(text).replace(/[^a-z0-9]+/g, ' ').trim() + ' '; }

  /** Các cụm thúc ép trong một đoạn tin nhắn. */
  pressure(text) {
    const p = ScamAdvisor.flat(text);
    return ChatRule.PHRASES.filter(([plain]) => p.includes(' ' + plain + ' ')).map(([, shown]) => shown);
  }
}

SP.advisor = new ScamAdvisor();
