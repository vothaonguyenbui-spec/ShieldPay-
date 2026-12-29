'use strict';

/* Đổi chữ dán vào hoặc chữ đọc từ ảnh thành danh sách tin nhắn, và tìm số điện thoại, số tài khoản, ngân hàng, link.
 * Mọi việc ở đây chạy trên máy người mua, không gửi gì đi.
 * Một tin là { who, text }, có thêm name khi biết tên người gửi. who là 'seller' (người bán), 'buyer' (người mua) hoặc 'note' (dòng của ứng dụng chat).
 */
globalThis.ShieldPayChatText = (() => {

  // Bỏ dấu và viết thường. Chữ đọc từ ảnh hay sai dấu, và nhiều người nhắn không dấu, nên mọi phép so đều dùng dạng này.
  function plain(text) {
    return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
      .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  }

  const letters = text => plain(text).replace(/[^a-z0-9]/g, '');


  // ---------- Dòng của ứng dụng chat ----------

  /* [loại, khuôn trên chữ không dấu]. Khuôn phải khớp cả dòng, vì người bán cũng nói "không thể gửi hàng hôm nay"
   * hay "mình đã trả lời ở trên rồi", và những câu đó không được biến mất. */
  const NOTES = [
    ['reply_label', /^[^,.!?]{1,40} (da tra loi|replied to) [^,.!?]{1,40}$|^(ban|you) (da tra loi|replied)\b[^,.!?]{0,40}$/],
    ['deleted_by_buyer', /^(ban da (xoa|go|thu hoi)|you (unsent|deleted|removed)) (mot |1 |a )?(tin nhan|message)\W*$/],
    ['deleted', /^([^,.!?]{1,40} )?d[ao] (xoa|go|thu hoi) (mot |1 )?tin nhan\W*$|^tin nhan (nay )?da (duoc |bi )?(thu hoi|xoa|go)\W*$|^([^,.!?]{1,40} )?(unsent|deleted|removed) a message\W*$|^(this )?message (was )?(unsent|deleted)\W*$/],
    ['not_sent', /^.{0,4}((khong the gui|khong gui duoc|chua gui duoc)( tin nhan)?|gui (that bai|khong thanh cong)|(couldn'?t|could not) send|not delivered|failed to send)\W*((nhan|bam|cham|an|tap|click).{0,30})?$/],
    ['unreachable', /^((ban|hien) )?(hien )?khong the (nhan tin|tra loi|gui tin nhan|lien (he|lac))( (cho|voi))?( (cuoc tro chuyen|nguoi|tai khoan)\b.{0,40})?\W*$|nguoi (nay|dung).{0,20}khong nhan duoc tin nhan|(is|are) unavailable on messenger|^you can'?t (message|reply)|^ban da bi chan/],
    ['missed_call', /^(ban )?((da nho|bo nho|bi nho|nho) cuoc goi|cuoc goi (thoai |video )?(nho|bi nho))\b.{0,40}$|^(you )?missed (a |voice |video )*call/],
    ['time', /^\W*((thu|t) ?[2-7]|cn|chu nhat|hom (nay|qua)|today|yesterday|mon|tue|wed|thu|fri|sat|sun)?[ ,]*(luc )?\d{1,2}[:.h]\d{2}( ?(am|pm))?[ ,]*((thu|t) ?[2-7z]|cn|chu nhat)?\W*$/],
    ['time', /^\W*\d{1,2} ?([\/.-]|thang|thg|th) ?\d{1,2}([ ,\/.-]+\d{4})?[ ,]*(luc )?(\d{1,2}[:.]\d{2})?\W*$/],
    ['time', /^\W*\d{1,2}[:.]\d{2}[ ,]+\d{1,2} ?([\/.-]|thang|thg|th) ?\d{1,2}([ ,\/.-]+\d{4})?\W*$/],
    ['other', /gio day,? cac ban co the (goi|nhan)|you can now (message|call)|tin nhan va cuoc goi duoc bao mat|end-to-end encrypted|^.{0,40}da ghim mot tin nhan|^tin nhan chua doc\W*$|da them ban lam ban|cac ban la ban be tren/]
  ];
  const noteKind = text => {
    const t = plain(text);
    return t.length <= 160 ? (NOTES.find(([, shape]) => shape.test(t)) || [])[0] : undefined;
  };
  // Chữ trên nút và ô nhập, bị chép theo khi dán hay chụp.
  const CLUTTER = /^(aa|enter|nhap|gui|like|thich|tra loi|chuyen tiep|bay to cam xuc|da gui|da xem|da nhan|sent|seen|delivered|reply|forward|react|xem ban dich|hoat dong .{0,20}|dang hoat dong|active .{0,20}|nhan tin\W*|tin nhan\W*|message\W*|nhap (tin nhan|@).{0,40}|soan tin.{0,20}|avatar.{0,40}|anh dai dien.{0,40})$/;

  // Dấu câu bỏ hết thì không còn gì để đọc, ví dụ hình dán và biểu tượng.
  const hasWords = text => letters(text).length > 0;


  // ---------- Chữ dán vào ----------

  // So cả dấu, vì "Minh" là tên người còn "mình" là người mua.
  const ME = /^(bạn|ban|you|tôi|toi|me|mình)$/;
  const isMe = name => ME.test(name.normalize('NFC').toLowerCase());
  const BUYER = /^(khach|khach hang|nguoi mua|buyer)$/;
  const SELLER = /^(shop|sop|nguoi ban|seller)$/;
  // Chữ hay đứng trước dấu hai chấm trong tin nhắn mà không phải tên người.
  const LABEL = /^(gia|ten|ho ten|sdt|so|dt|dia chi|d\/?c|phi|ship|size|mau|link|stk|tk|ngan hang|bank|nd|noi dung|ndck|luu y|note|chu y|tong|coc|con|sl|so luong|ma|mvd|order|don|ngay|gio|p\/?s|san pham|hang|tinh trang|vd|vi du|combo|version|bao gom|gom|chu (?:tk|tai khoan|the)|ctk|nguoi nhan|tai khoan|https?|momo|zalo|fb|ig|email|mail)\b/;
  // Tên ngân hàng đứng trước dấu hai chấm là nhãn của số tài khoản: "Techcombank: 1900...".
  const isLabel = name => LABEL.test(plain(name)) || (globalThis.ShieldPayBanks?.named(name).length > 0 && name.split(/\s+/).length <= 3);
  const SENT = /^(ban da gui|you sent)$/;
  const HEAD_TIME = /^\[?\s*(\d{1,2}[:h.]\d{2}(:\d{2})?( ?[ap]m)?[ ,]*)?(\d{1,2}[\/.-]\d{1,2}([\/.-]\d{2,4})?[ ,]*)?(\d{1,2}[:h.]\d{2}(:\d{2})?( ?[ap]m)?)?\s*\]?\s*[-–]?\s*/i;
  // Telegram trên máy tính để tên và giờ thành một dòng riêng: "Kho Giả, [28.12.2026 10:30]".
  const TELEGRAM = /^(.{1,60}?), \[[^\]]*\d{1,2}:\d{2}[^\]]*\]:?$/;

  // Tên người thì ngắn và không mở đầu bằng chữ thường.
  const looksLikeName = name => letters(name) !== '' && !/^\p{Ll}/u.test(name) && name.split(/\s+/).length <= 10 && !isLabel(name);

  function splitName(line) {
    const time = line.match(HEAD_TIME)[0];
    const timed = /\d/.test(time);
    const [, name, text] = line.slice(timed ? time.length : 0).match(/^([^:：]{1,60})[:：]\s*(.*)$/) || [];
    return name && !/\d{4}|https?$/i.test(name) ? { name: name.trim(), text, timed } : null;
  }

  /* Trả về { messages, unsure, names }.
   * unsure  true khi không biết tin nào của ai, khi đó mọi tin tạm coi là của người bán
   * names   có hai tên trở lên mà không tên nào là "Bạn" thì là danh sách tên, để hỏi người mua là ai; không thì để trống.
   *         Mỗi tin khi đó có thêm name, xem withMe. */
  function fromPaste(pasted) {
    const lines = String(pasted || '').normalize('NFC').replace(/\r/g, '').split('\n').map(l => l.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim()).filter(Boolean);
    if (lines.some(l => TELEGRAM.test(l))) return named(lines.map(l => TELEGRAM.test(l) ? { name: l.match(TELEGRAM)[1], text: '' } : { text: l }));

    const split = lines.map(splitName);
    const hasMe = split.some(s => s && isMe(s.name));
    // Messenger trên web để "Bạn đã gửi" và tên người kia thành dòng riêng ở trên tin nhắn.
    if (!hasMe && lines.some(l => SENT.test(plain(l)))) return byBlocks(lines);

    const count = new Map();
    for (const s of split) if (s) count.set(s.name, (count.get(s.name) || 0) + 1);
    // Một tên lặp lại, hoặc mọi dòng đều có tên, thì đây là đoạn chat có tên, nên tên chỉ hiện một lần cũng là tên.
    const hasNames = hasMe || split.some(s => s && !isLabel(s.name) && count.get(s.name) >= 2) || lines.length > 1 && split.every(s => s && looksLikeName(s.name));
    const isName = s => s && (isMe(s.name) || BUYER.test(plain(s.name)) || SELLER.test(plain(s.name)) || !isLabel(s.name) && count.get(s.name) >= 2 || hasNames && looksLikeName(s.name));
    if (split.some(isName)) return named(split.map((s, i) => isName(s) ? s : { text: lines[i] }));
    return { messages: tidy(lines.map(text => ({ who: 'seller', text }))), unsure: true, names: [] };
  }

  // rows: [{ name, text }], dòng không có name là phần tiếp của người ở trên.
  function named(rows) {
    const all = [...new Set(rows.filter(r => r.name).map(r => r.name))];
    const isBuyer = name => isMe(name) || BUYER.test(plain(name));
    const mustAsk = all.length >= 2 && !all.some(isBuyer);
    let name = '';
    const messages = [];
    for (const row of rows) {
      if (row.name) name = row.name;
      if (row.text) messages.push({ who: name && isBuyer(name) ? 'buyer' : 'seller', name, text: row.text, isSaid: Boolean(row.name) });
    }
    return { messages: tidy(messages), unsure: false, names: mustAsk ? all : [] };
  }

  const withMe = (messages, me) => messages.map(m => !m.name ? m : { ...m, who: m.name === me ? 'buyer' : 'seller' });

  function byBlocks(lines) {
    const count = new Map();
    for (const l of lines) if (looksLikeName(l) && !SENT.test(plain(l)) && !CLUTTER.test(plain(l)) && !noteKind(l) && !SHORT_REPLY.test(plain(l))) count.set(l, (count.get(l) || 0) + 1);
    const other = [...count].filter(([l, n]) => n >= 2 && l.length <= 60).sort((a, b) => b[1] - a[1])[0]?.[0];
    const messages = [];
    let who = 'seller';
    for (const line of lines) {
      if (SENT.test(plain(line))) who = 'buyer';
      else if (line === other) who = 'seller';
      else {
        messages.push({ who, text: line });
        // Không biết tên người kia thì chỉ chắc được một tin ngay dưới "Bạn đã gửi".
        if (!other) who = 'seller';
      }
    }
    return { messages: tidy(messages).map(m => other && m.who === 'seller' ? { ...m, name: other } : m), unsure: !other, names: [] };
  }

  const SHORT_REPLY = /^(ok|oke|oki|okie|okela|da|vang|u|uh|um|alo|hi|hello|co|khong|duoc|roi|cam on|thanks?|yes|no|nha|dung roi)( (a|b|ban|shop|nha|nhe|em|chi|anh|oi|roi))*\W*$/;

  // Dòng có tên người nhắn ở đầu (isSaid) thì là lời người đó, trừ dòng "Tin nhắn đã được thu hồi".
  function tidy(messages) {
    const kept = [];
    for (const { isSaid, ...m } of messages) {
      const kind = noteKind(m.text);
      if (kind && (!isSaid || kind === 'deleted' && plain(m.text).startsWith('tin nhan'))) {
        if (kind !== 'reply_label' && kind !== 'other') kept.push({ who: 'note', text: m.text, kind: isSaid && m.who === 'buyer' ? 'deleted_by_buyer' : kind });
      } else if (hasWords(m.text) && (isSaid || !CLUTTER.test(plain(m.text)))) kept.push(m);
    }
    return kept;
  }


  // ---------- Chữ đọc từ ảnh ----------

  // Giờ gửi nằm trong bong bóng của Zalo bị đọc nối vào cuối câu, có khi mất dấu hai chấm.
  const withoutTime = text => text.replace(/\s+([01]?\d|2[0-3])[:.]?[0-5]\d$/, m => /[:.]/.test(m) || m.trim().length === 4 && !/\b(so|stk|tk|sdt)\b/.test(plain(text).slice(-24)) ? '' : m);

  /* parts: [{ mine, note, text, sure, box }] theo thứ tự từ trên xuống, sure là độ chắc 0-100 khi đọc chữ. */
  function fromPicture(parts, { hasTimeInside = false } = {}) {
    const messages = [];
    let quoted = null;
    for (const part of parts) {
      const text = part.text.replace(/\s+/g, ' ').trim();
      const kind = noteKind(text);
      if (part.note) {
        if (kind === 'reply_label') quoted = part;
        else if (kind && kind !== 'other') messages.push({ who: 'note', text, kind });
        continue;
      }
      // Bong bóng ngay dưới dòng "đã trả lời" là câu cũ được nhắc lại, có thể là lời của người kia.
      if (quoted) {
        const isNext = part.box.y0 - quoted.box.y1 < (quoted.box.y1 - quoted.box.y0) * 3;
        quoted = null;
        if (isNext) continue;
      }
      if (kind && !['time', 'reply_label', 'other'].includes(kind)) {
        messages.push({ who: 'note', text, kind });
        continue;
      }
      const said = hasTimeInside ? withoutTime(text) : text;
      const count = letters(said).length;
      if (!count || CLUTTER.test(plain(said)) || part.sure < 45 || part.sure < 65 && count < 6) continue;
      messages.push({ who: part.mine ? 'buyer' : 'seller', text: said, sure: part.sure });
    }
    return messages;
  }

  // Quá nửa số bong bóng có giờ ở cuối thì đây là kiểu Zalo.
  const endsWithTime = texts => {
    const long = texts.filter(t => letters(t).length > 6);
    return long.filter(t => /\s([01]?\d|2[0-3])[:.][0-5]\d$/.test(t.trim())).length >= Math.max(1, long.length * 0.3);
  };

  // Hai lần đọc cùng một tin ở hai ảnh có thể lệch vài chữ.
  function alike(a, b) {
    if (a.who !== b.who) return false;
    const x = letters(a.text), y = letters(b.text);
    if (x === y) return true;
    if (Math.min(x.length, y.length) < 8) return false;
    const pairs = t => new Set(Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2)));
    const p = pairs(x), q = pairs(y);
    return [...p].filter(k => q.has(k)).length * 2 / (p.size + q.size) >= 0.8;
  }

  // Số tin cuối của ảnh trước trùng với các tin đầu của ảnh sau. Tin bị cắt ở mép ảnh được bỏ qua một tin mỗi bên.
  function overlap(before, after) {
    for (let n = Math.min(before.length, after.length); n > 0; n--) {
      for (const [cutEnd, cutStart] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const tail = before.slice(before.length - n - cutEnd, before.length - cutEnd), head = after.slice(cutStart, cutStart + n);
        if (tail.length !== n || head.length !== n) continue;
        if (!tail.some(m => m.who !== 'note' && letters(m.text).length >= 8)) continue;
        if (tail.every((m, i) => alike(m, head[i]))) return { n, cutEnd, cutStart };
      }
    }
    return null;
  }

  /* Ghép nhiều ảnh thành một đoạn, bỏ phần chụp trùng. Hai ảnh không nối nhau thì chèn một dòng "có thể thiếu".
   * Ảnh chọn ngược thứ tự mà vẫn trùng một đoạn thì tự xếp lại. */
  function joined(pictures) {
    const rest = pictures.filter(p => p.length);
    if (!rest.length) return [];
    let whole = rest.shift();
    while (rest.length) {
      let found = null;
      rest.forEach((next, i) => {
        const end = overlap(whole, next), start = overlap(next, whole);
        if (end && (!found || end.n > found.n)) found = { i, n: end.n, make: () => [...whole.slice(0, whole.length - end.cutEnd), ...next.slice(end.cutStart + end.n)] };
        if (start && (!found || start.n > found.n)) found = { i, n: start.n, make: () => [...next.slice(0, next.length - start.cutEnd), ...whole.slice(start.cutStart + start.n)] };
      });
      if (found) { whole = found.make(); rest.splice(found.i, 1); }
      else whole = [...whole, { who: 'note', kind: 'gap', text: 'Hai ảnh không nối liền nhau, có thể thiếu tin nhắn ở đây' }, ...rest.shift()];
    }
    return whole;
  }


  // ---------- Số điện thoại, số tài khoản, ngân hàng, link ----------

  const NUMBER = /(?<![\dA-Za-z])\+?\d(?:[\s.\-]?\d){5,18}(?!\d)/g;
  const ENDINGS = 'com|vn|net|org|me|link|ly|io|co|shop|xyz|top|info|app|site|online|vip|cc|click|pro|cfd|store|live|page|icu|fun|space|website|cloud|asia|biz|club|win|bio';
  const LINK = new RegExp(`(?<![@\\w.-])(?:(?:h\\w{2}ps?\\s?:\\/\\/|www\\.)[^\\s<>"']+|(?:[a-z0-9-]+\\.)+(?:${ENDINGS})(?:\\/[^\\s<>"']*)?(?![a-z0-9@]))`, 'gi');
  // 350.000 và 1,250,000 là số tiền, 28.12.2026 là ngày.
  const MONEY = /(?<![\d.,])[1-9]\d{0,2}(?:[.,]\d{3})+(?!\d)/g;
  const DAY = /(?<!\d)\d{1,2}[.\/-]\d{1,2}[.\/-]\d{4}(?!\d)/g;
  const ACCOUNT_WORDS = /\b(stk|so tk|so tai khoan|tai khoan|tk|momo|mm|zalopay|vi|ngan hang|bank)\b/;
  const PHONE_WORDS = /\b(sdt|dt|zalo|zl|goi|lien he|lh|hotline|so dien thoai|phone|call)\b/;
  // Ngay trước con số: mã vận đơn, mã đơn thì không phải số tài khoản.
  const CODE_BEFORE = /\b(mvd|ma van don|van don|ma don|don|ma|ma buu|tracking|spx|ghn|ghtk|vnpost|j ?& ?t|cccd|cmnd)\W{0,6}$/;
  const ACCOUNT_BEFORE = /\b(stk|so tk|so tai khoan|tai khoan|tk|momo)\W{0,8}$/;

  // "0011002233 350000" là hai số, còn "0011 0022 33" là một số viết cách ra.
  function numbersIn(run) {
    const groups = [''];
    for (const piece of run.trim().split(/\s+/)) {
      const isWhole = piece.replace(/\D/g, '').length >= 8;
      if (isWhole || groups.at(-1).replace(/\D/g, '').length >= 8 && piece.length >= 5) groups.push(piece, ''); else groups.push(groups.pop() + piece);
    }
    return groups.map(g => g.replace(/\D/g, '')).filter(d => d.length >= 6);
  }

  /* Tìm trong các tin của một bên. Trả về { phones, accounts, banks, links }, mỗi phần tử có text là chỗ thấy.
   * Số không rõ là gì, ví dụ số di động đi cùng tên ngân hàng, thì có mặt ở cả phones lẫn accounts. */
  function contacts(messages, who = 'seller') {
    const phones = new Map(), accounts = new Map(), banks = new Map(), links = new Map();
    const bankOf = text => globalThis.ShieldPayBanks?.named(text)[0] || '';
    // Tin có nhiều ngân hàng thì lấy tên đứng gần con số nhất.
    const bankBy = (text, start, end) => {
      if ((globalThis.ShieldPayBanks?.named(text) || []).length < 2) return bankOf(text);
      const before = text.slice(0, start).split(/[,;|\n]/).at(-1), after = text.slice(end).split(/[,;|\n]/)[0];
      return bankOf(before) || bankOf(after);
    };
    messages.forEach((m, i) => {
      if (who && m.who !== who) return;
      const near = [messages[i - 1], m, messages[i + 1]].filter(o => o?.who === m.who).map(o => o.text).join(' | ');
      const text = m.text.replace(LINK, link => {
        const clean = link.replace(/[).,]+$/, '');
        links.set(clean.toLowerCase(), { link: clean, text: m.text });
        return ' | ';
      }).replace(MONEY, (money, at, whole) => ACCOUNT_BEFORE.test(plain(whole.slice(0, at))) ? money : ' | ').replace(DAY, ' | ');
      for (const code of globalThis.ShieldPayBanks?.named(m.text) || []) banks.set(code, { code, text: m.text });
      for (const match of text.matchAll(NUMBER)) {
        const before = plain(text.slice(0, match.index));
        if (CODE_BEFORE.test(before)) continue;
        for (const [order, digits] of numbersIn(match[0]).entries()) {
          // 1500000 không có dấu chấm thường là tiền.
          if (digits.length <= 9 && /^[1-9]\d*000$/.test(digits) && (order || !ACCOUNT_BEFORE.test(before))) continue;
          const mobile = /^(84|0)[35789]\d{8}$/.test(digits) && digits.replace(/^84/, '0');
          const bank = bankBy(text, match.index, match.index + match[0].length) || bankOf(near);
          const isBankish = Boolean(bank) || ACCOUNT_WORDS.test(plain(near));
          const isPhone = mobile && !ACCOUNT_BEFORE.test(before) && (PHONE_WORDS.test(plain(m.text)) || !isBankish);
          if (mobile) phones.set(mobile, { digits: mobile, text: m.text });
          if (isBankish && !isPhone) accounts.set(digits, { digits, bank, text: m.text });
        }
      }
    });
    return { phones: [...phones.values()], accounts: [...accounts.values()], banks: [...banks.values()], links: [...links.values()] };
  }


  // ---------- Che trước khi nhờ AI đọc ----------

  const NOTE_TEXT = { deleted: 'người bán đã xóa một tin nhắn', not_sent: 'tin nhắn của người mua không gửi được', unreachable: 'người mua không nhắn được nữa', missed_call: 'cuộc gọi nhỡ' };
  /* [khuôn, chữ thay]. Che dư thì AI chỉ hiểu kém đi một chút, còn che sót thì lộ người thật, nên khi phân vân thì che.
   * Địa chỉ và tên viết thường không có từ khóa thì không nhận ra được, nên người mua luôn xem lại trước khi gửi. */
  const HIDE = [
    [/[\w.+-]+ ?@ ?[\w-]+(?:\.[\w.]+)?/g, '[EMAIL]'],
    [/(?<!\w)@[\w.]+/g, '[TÊN]'],
    [LINK, '[LINK]'],
    [/(?<![\p{L}\d])[a-z][a-z\d]*[_.][a-z\d_.]*[a-z\d](?![\p{L}])/giu, '[TÊN]'],
    [/((?:stk|số tk|so tk|tài khoản|tai khoan|tk|momo|sđt|sdt|cccd|cmnd)[^\d\n]{0,12})\d(?:[\s.,\-–_\/]*\d){3,}/giu, '$1[SỐ]'],
    [/(?<![\p{L}\d])(?=[A-Z\d]*[A-Z])(?=(?:[A-Z]*\d){3})[A-Z\d]{7,}(?![\p{L}\d])/gu, '[SỐ]'],
    [/\(?\+?\d(?:[\s.,\-–_\/()]*\d){3,}/g, run => /^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(run) || /^[1-9]\d{0,2}(?: 000)+$/.test(run) ? run : '[SỐ]'],
    [/((?:địa chỉ|đ\/c|đc|dia chi|số nhà|so nha|chung cư|chung cu|ngõ|ngách|hẻm|phường|quận|huyện)\s*[:]?\s*)[^!?\n\[]{2,80}/giu, '$1[ĐỊA CHỈ]'],
    [/(?<![\d.,])\d+[\/\d\p{L}]* \p{Lu}\p{L}*(?: \p{Lu}?\p{L}+){0,3},? ?(?:q|p|quận|phường|h|tp)\.? ?\d*(?![\p{L}])/gu, '[ĐỊA CHỈ]'],
    [/(?<![\p{L}\d])(?:số |so |nhà |nha )?\d+[\/\d\p{L}]*,? (?:đường|duong|phố|ngõ|ngo|hẻm|hem|ngách|ấp|thôn) [^!?\n\[]{2,80}/giu, '[ĐỊA CHỈ]'],
    [/(?<![\p{L}\d.,])\d+(?:\/\d+)*\p{L}? (?:\p{L}+ ){1,5},?(?:q|p|quận|quan|phường|phuong|huyện|huyen|tp|tphcm|hcm|hn) ?\d*(?![\p{L}\d])/giu, '[ĐỊA CHỈ]'],
    [/(?<![\p{L}])(?:đường|duong|phường|phuong|quận|quan|p|q) ?\d{1,2}(?![\p{L}\d.,k])/giu, '[ĐỊA CHỈ]'],
    [/((?:chủ tk|chủ tài khoản|ctk|tên tk|đứng tên|(?:em|mình|tên) (?:là|tên))\s*(?:là)?\s*[:]?\s*)\p{Lu}[^.!?,\n\[]{1,40}/gu, '$1[TÊN]'],
    [/(?<![\p{L}\[])(?:\p{Lu}{2,}\s+){1,4}\p{Lu}{2,}(?![\p{L}\]])/gu, '[TÊN]'],
    [/(?<![\p{L}\[])\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)+/gu, '[TÊN]'],
    [/(?<![\p{L}])(?:nguyễn|nguyen|phạm|huỳnh|huynh)(?: \p{L}+){1,3}/giu, '[TÊN]'],
    [/(?<![\p{L}])\p{L}+ (?:thị|văn) \p{L}+(?: \p{L}+)?/giu, '[TÊN]']
  ];

  // names là các tên người mua gõ thêm. Tên ghi ở đầu dòng lúc dán thì luôn được che.
  function masked(messages, names = []) {
    const own = messages.map(m => m.name).filter(n => n && !isMe(n) && !SELLER.test(plain(n)) && !BUYER.test(plain(n)));
    const hide = [...new Set([...own, ...names].flatMap(n => [n, ...n.split(/\s+/).filter(word => /^\p{Lu}/u.test(word) || names.includes(n))]))]
      .map(n => n.normalize('NFC').trim()).filter(n => letters(n).length >= 2 && !/^(shop|store|kho|tiệm|nhà)$/i.test(n))
      .sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const nameShape = hide.length ? new RegExp(`(?<![\\p{L}\\d\\[])(${hide.join('|')})(?![\\p{L}\\d\\]])`, 'giu') : null;
    return messages.filter(m => m.who !== 'note' || NOTE_TEXT[m.kind]).map(m => {
      if (m.who === 'note') return { who: 'note', text: NOTE_TEXT[m.kind] };
      let text = m.text.normalize('NFC');
      if (nameShape) text = text.replace(nameShape, '[TÊN]');
      for (const [shape, word] of HIDE) text = text.replace(shape, word);
      return { who: m.who, text: text.replace(/(\[TÊN\])(\s*\[TÊN\])+/g, '$1') };
    });
  }

  return { plain, letters, noteKind, fromPaste, withMe, fromPicture, endsWithTime, joined, contacts, masked };
})();
