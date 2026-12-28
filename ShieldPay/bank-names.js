'use strict';

/* So tên chủ tài khoản với tên người bán trên mạng xã hội. Chạy trên máy người mua, tên người bán không gửi đi đâu.
 * Tên trên mạng thường là tên shop hay biệt danh, nên máy chỉ kết luận "khác" khi cả hai trông như tên người.
 */
globalThis.ShieldPayBankNames = (() => {

  const COMPANY = /\b(cong ty|cty|co phan|trach nhiem huu han|tnhh|cp|mot thanh vien|mtv|doanh nghiep tu nhan|doanh nghiep|dntn|ho kinh doanh|hkd|hop tac xa|htx|chi nhanh)\b/g;
  const SHOP = /\b(shop|cua hang|store|tiem|official|boutique|studio|mobile|audio|fashion|beauty|spa|sneaker|sneakers|authentic|order|sale|gia re|gia si|chinh hang|thoi trang|my pham|phu kien|dien thoai|giay dep|quan ao|tap hoa|xuong|kho)\b/g;
  const SURNAMES = new Set(('nguyen tran le pham hoang huynh phan vu vo dang bui do ho ngo duong ly dinh truong trinh dao doan luu luong ' +
    'mai to ha quach chau cao ta la tang thai lam tong kieu chu ton luc nghiem thach khuc diep mac van phung au').split(' '));

  function read(text) {
    const plain = ShieldPayBanks.plain(text);
    const words = plain.replace(COMPANY, ' ').replace(SHOP, ' ').split(' ').filter(Boolean);
    const has = pattern => plain.search(pattern) >= 0;
    // Trên mạng hay viết họ ở cuối, ví dụ "Lan Anh Nguyễn".
    const person = !has(COMPANY) && !has(SHOP) && words.length >= 2 && words.length <= 6 &&
      words.every(word => /^[a-z]+$/.test(word)) && (SURNAMES.has(words[0]) || SURNAMES.has(words.at(-1)));
    return { company: has(COMPANY), person, words };
  }

  /* 'same' giống, 'different' khác, 'unclear' thì hỏi người mua. */
  function compare(owner, seller) {
    const a = read(owner), b = read(seller);
    if (!a.words.length || !b.words.length) return 'unclear';
    const [short, long] = a.words.length <= b.words.length ? [a.words, b.words] : [b.words, a.words];
    const inside = short.every(word => long.includes(word));
    const equal = inside && short.length === long.length && [...short].sort().join(' ') === [...long].sort().join(' ');
    // "Lan Anh" hoặc "Anh Nguyễn" với "Nguyễn Thị Lan Anh": đủ từ hai chữ, cùng tên gọi ở cuối hoặc đủ cả họ và tên gọi.
    const shorter = inside && short.length > 1 && (short.at(-1) === long.at(-1) || short.includes(long[0]) && short.includes(long.at(-1)));
    if (equal || shorter) return a.company === b.company ? 'same' : 'unclear';
    // Chỉ có "Lan", hoặc viết tắt như "Ng V Nam".
    if (short.every(word => long.some(other => other.startsWith(word) || word.startsWith(other)))) return 'unclear';
    return a.person && b.person ? 'different' : 'unclear';
  }

  return { compare };
})();
