'use strict';

/* So tên chủ tài khoản với tên người bán đưa. Chạy trên máy người mua, tên người bán không gửi đi đâu.
 */
globalThis.ShieldPayBankNames = (() => {

  const COMPANY = /\b(cong ty|cty|co phan|trach nhiem huu han|tnhh|cp|mot thanh vien|mtv|doanh nghiep tu nhan|doanh nghiep|dntn|ho kinh doanh|hkd|hop tac xa|htx|chi nhanh)\b/g;
  const SHOP = /\b(shop|cua hang|store|tiem)\b/g;

  function read(text) {
    const plain = ShieldPayBanks.plain(text);
    const rest = plain.replace(COMPANY, ' ').replace(SHOP, ' ');
    return { company: rest !== plain && plain.search(COMPANY) >= 0, words: rest.split(' ').filter(Boolean) };
  }

  /* 'same' giống, 'different' khác, 'unclear' thì hỏi người mua. */
  function compare(owner, seller) {
    const a = read(owner), b = read(seller);
    if (!a.words.length || !b.words.length) return 'unclear';
    const [short, long] = a.words.length <= b.words.length ? [a.words, b.words] : [b.words, a.words];
    const equal = short.length === long.length && [...short].sort().join(' ') === [...long].sort().join(' ');
    // "Lan Anh" và "Nguyễn Thị Lan Anh": đủ từ hai chữ và cùng tên gọi ở cuối.
    const shorter = short.length > 1 && short.at(-1) === long.at(-1) && short.every(word => long.includes(word));
    if (equal || shorter) return a.company === b.company ? 'same' : 'unclear';
    // Chỉ đưa "Lan", hoặc viết tắt như "Ng V Nam".
    return short.every(word => long.some(other => other.startsWith(word) || word.startsWith(other))) ? 'unclear' : 'different';
  }

  return { compare };
})();
