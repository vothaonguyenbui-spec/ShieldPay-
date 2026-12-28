'use strict';

/* So tên chủ tài khoản với tên người bán trên mạng xã hội. Chạy trên máy người mua, tên người bán không gửi đi đâu.
 * Trùng tên gọi nhưng phần còn lại khác là trùng một phần. Không có gì chung, hoặc chỉ chung họ hay chữ đệm, là khác.
 * Tên shop, công ty, tên viết tắt hoặc chỉ có tên gọi thì chưa chắc.
 */
globalThis.ShieldPayBankNames = (() => {

  const COMPANY = /\b(cong ty|cty|ctcp|co phan|trach nhiem huu han|tnhh|cp (?:tm|dv|sx|thuong mai|dich vu|san xuat|dau tu|xay dung|cong nghe)|mot thanh vien|mtv|doanh nghiep tu nhan|doanh nghiep|dntn|ho kinh doanh|hkd|hop tac xa|htx|chi nhanh)\b/g;
  const SHOP = /\b(shop|cua hang|store|tiem|official|boutique|studio|mobile|audio|fashion|beauty|spa|sneaker|sneakers|authentic|order|sale|gia re|gia si|chinh hang|thoi trang|my pham|phu kien|dien thoai|giay dep|quan ao|tap hoa|xuong|kho hang|kho si|merch|card|photocard|gom|corner)\b/g;
  const SURNAMES = new Set(('nguyen tran le pham hoang huynh phan vu vo dang bui do ho ngo duong ly dinh truong trinh dao doan luu luong ' +
    'mai to ha quach chau cao ta la tang thai lam tong kieu chu ton luc nghiem thach khuc diep mac van phung au').split(' '));

  // Những họ hầu như không ai đặt làm tên gọi, nên đứng cuối là đang viết họ ở cuối.
  const ONLY_SURNAMES = new Set('nguyen tran pham huynh phan vo bui ngo truong trinh doan'.split(' '));

  function read(text) {
    const plain = ShieldPayBanks.plain(text);
    const words = plain.replace(COMPANY, ' ').replace(SHOP, ' ').split(' ').filter(Boolean);
    const has = pattern => plain.search(pattern) >= 0;
    // Trên mạng hay viết họ ở cuối, ví dụ "Lan Anh Nguyễn".
    const person = !has(COMPANY) && !has(SHOP) && words.length >= 2 && words.length <= 6 &&
      words.every(word => /^[a-z]+$/.test(word)) && (SURNAMES.has(words[0]) || SURNAMES.has(words.at(-1)));
    return { company: has(COMPANY), shop: has(SHOP), person, words };
  }

  // Tài khoản đứng tên ai: 'company', 'person', hoặc undefined khi không chắc.
  function kindOf(owner) {
    const { company, person } = read(owner);
    return company ? 'company' : person ? 'person' : undefined;
  }

  function looksLikeShop(seller) {
    const { company, shop } = read(seller);
    return company || shop;
  }

  // Chữ này chỉ gồm các phần của tên kia: "lan", "lan99", "tranlan", chữ đầu như "T", hoặc "ttl", "ttlan" cho "Trần Thị Lan".
  function isPartOf(word, name) {
    if (name.some(part => part.startsWith(word))) return true;
    const first = name.map(part => part[0]).join('');
    if (word === first || word === first.slice(0, -1) + name.at(-1)) return true;
    return /^\d*$/.test([...name].sort((a, b) => b.length - a.length).reduce((rest, part) => rest.replace(part, ''), word));
  }

  // "belan" có chứa "lan". "khanh" không tính là chứa "anh", vì phần thừa "kh" không thành tiếng.
  function glued(word, given) {
    return given.length > 2 && word.includes(given) && word.split(given).every(rest => !rest || /^\d+$/.test(rest) || /[aeiouy]/.test(rest));
  }

  /* Tên gọi ở cuối, trừ khi viết họ ở cuối. Biệt danh thì không rõ thứ tự nên xét mọi chữ.
   * Hà, Mai, Lâm vừa là họ vừa là tên gọi: "Nguyễn Văn Lâm" đã có họ ở đầu thì Lâm là tên gọi. */
  function givenNames({ person, words }) {
    if (!person) return words;
    const last = words.at(-1);
    return ONLY_SURNAMES.has(last) || SURNAMES.has(last) && !SURNAMES.has(words[0]) ? words.slice(-2) : words.slice(-1);
  }

  /* 'same' giống, 'partial' trùng một phần, 'different' khác, 'unclear' chưa chắc nên không cộng điểm. */
  function compare(owner, seller) {
    const a = read(owner), b = read(seller);
    if (!a.words.length || !b.words.length) return 'unclear';
    const [short, long] = a.words.length <= b.words.length ? [a.words, b.words] : [b.words, a.words];
    const inside = short.every(word => long.includes(word));
    const equal = inside && short.length === long.length && [...short].sort().join(' ') === [...long].sort().join(' ');
    // "Lan Anh" hoặc "Anh Nguyễn" với "Nguyễn Thị Lan Anh": đủ từ hai chữ, cùng tên gọi ở cuối hoặc đủ cả họ và tên gọi.
    const shorter = inside && short.length > 1 && (short.at(-1) === long.at(-1) || short.includes(long[0]) && short.includes(long.at(-1)));
    const joined = a.words.join('') === b.words.join('');
    if (equal || shorter || joined) return a.company === b.company ? 'same' : 'unclear';
    if (a.company || b.company || b.shop) return 'unclear';
    if (b.words.every(word => isPartOf(word, a.words))) return 'unclear';
    const given = a.words.at(-1);
    return givenNames(b).some(word => word === given || glued(word, given)) ? 'partial' : 'different';
  }

  return { compare, kindOf, looksLikeShop };
})();
