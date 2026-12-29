'use strict';

/* Đọc số tiền người mua gõ, chọn giá tham khảo, rồi so với giá người bán đưa ra. Chỉ tính toán, không gửi gì đi.
 */
globalThis.ShieldPayPriceCompare = (() => {

  const FAR_BELOW = 50, BELOW = 70;     // giá người bán bằng bao nhiêu phần trăm giá tham khảo thì tính là dấu hiệu
  const ENOUGH = 3, SPREAD = 3;         // giá máy tự tìm chỉ dùng khi có từ 3 trang và trang đắt nhất không quá 3 lần trang rẻ nhất

  const FURTHEST = 20;
  const LONGEST = 2000;                 // ô nhập dài hơn thì không đọc

  // Đổi ra đồng theo giá bán của Vietcombank tháng 12/2026, làm tròn. Lệch vài phần trăm không đổi kết quả.
  const RATES = [
    [/won|krw|₩/, 20], [/yên|yen|jpy|円/, 165], [/tệ|cny|rmb/, 3900], [/đô(?: la)?|usd|\$/, 26100], [/baht|thb|฿/, 780], [/euro?|€/, 28400]
  ];


  // ---------- Đọc số tiền ----------

  // Chữ quanh số tiền không đổi giá: "~500k", "khoảng 500k", "100k/bộ", "300k."
  function tidy(text) {
    return text.normalize('NFKC').toLowerCase().replace(/₫/g, 'đ').replace(/\s+/g, ' ').trim()
      .replace(/^(?:~|khoảng |tầm |giá |từ )\s*/, '').replace(/ ?[-+] ?ship$/, '').replace(/ ?\/ ?(?:bộ|cái|chiếc|vé|set|hộp|món|đôi)$/, '').replace(/[.,]$/, '');
  }

  /* "450k", "450", "1tr2", "2 triệu rưỡi", "1.250.000đ", "25.000 won" thành số đồng. Không hiểu thì trả về null.
   * Người bán hay viết "450" thay cho 450 nghìn, nên số dưới 10.000 không ghi đơn vị được hiểu là nghìn đồng. */
  function readMoney(text) {
    if (text.length > LONGEST) return null;
    const said = tidy(text);
    const foreign = RATES.find(([name]) => name.test(said));
    if (foreign) {
      const found = said.replace(foreign[0], '').trim().match(/^(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)( ?k)?$/);
      return found && inRange((/[.,]\d{3}$/.test(found[1]) ? whole(found[1]) : decimal(found[1])) * (found[2] ? 1000 : 1) * foreign[1]);
    }
    const dong = said.replace(/ ?(?:đồng|vnđ|vnd|đ)$/, '');
    const million = dong.match(/^(\d{1,4}(?:[.,]\d{1,2})?) ?(?:triệu|tr|m|củ)(?: ?(?:(\d{1,3})( ?(?:k|nghìn|ngàn))?|(rưỡi)))?$/);
    if (million) {
      // "1tr50k" là thêm 50 nghìn, còn "1tr5" là thêm 500 nghìn.
      const [, count, rest = '', inThousands, half] = million;
      return inRange(decimal(count) * 1e6 + (half ? 500 : Number(inThousands ? rest : rest.padEnd(3, '0'))) * 1000);
    }
    const thousand = dong.match(/^(\d{1,3}[.,]\d{3}|\d{1,6}) ?(?:k|nghìn|ngàn)$/);
    if (thousand) return inRange(whole(thousand[1]) * 1000);
    if (!/^(?:\d{1,3}(?:[., ]\d{3})+|\d{1,10})$/.test(dong)) return null;
    return inRange(whole(dong) < 10000 && dong === said ? whole(dong) * 1000 : whole(dong));
  }

  /* Một hoặc vài giá trong cùng một ô: "150k, 200k", "5 và 6 triệu" hay "900-1tr1". Có phần nào không hiểu thì trả về null. */
  function readList(text) {
    if (text.length > LONGEST) return null;
    const said = tidy(text);
    // "400,450,500" và "400,450k" là nhiều giá, còn "349,500" và "1,250,000" là một.
    const parts = /^[1-9]\d\d(?:(?:,\d{3}){2,}|,\d{3} ?k)$/.test(said) && !/,000 ?k?$/.test(said) ? said.split(',')
      : said.split(/;|, |(?<=\p{L}),|(?<=\p{L}\d{1,3}),(?=\d+ ?\p{L})|(?<=\.\d{3}),(?=\d{1,3}\.\d{3})| (?:và|hoặc|hay) /u);
    const prices = parts.filter(part => part.trim()).flatMap(part => {
      const range = part.match(/^([^-–—]+)[-–—](.+)$/) || part.match(/^(.+?) đến (.+)$/);
      return range ? readRange(range[1].trim(), range[2].trim()) : [part.trim()];
    });
    // Số không ghi đơn vị thì theo số đứng sau, không có thì theo số đứng trước.
    const read = prices.map((price, i) => typeof price !== 'string' ? price : isBare(price) ? readBare(price, prices, i) : readMoney(price));
    // Hai giá của cùng một món mà cách nhau hơn 20 lần thì gần như chắc là máy hiểu sai.
    return read.includes(null) || Math.max(...read) > FURTHEST * Math.min(...read) ? null : read;
  }

  function isBare(amount) { return typeof amount === 'string' && /^\d[\d., ]*$/.test(amount); }

  const UNIT = /(?<=\d) ?(k|nghìn|ngàn|triệu|tr|m|củ)(?!\p{L})/u;
  const isForeign = amount => RATES.some(([name]) => name.test(amount));

  function readBare(amount, all, i) {
    const own = readMoney(amount);
    if (whole(amount) >= 10000) return own;
    const units = other => typeof other === 'string' && !isBare(other) && !isForeign(other) && UNIT.test(other);
    const next = all.slice(i + 1).find(units);
    if (next) return withUnit(amount, next);
    const before = all.slice(0, i).findLast(units);
    if (!before || whole(amount) >= 100) return own;
    // "5tr, 6" là 6 triệu, còn "1tr2, 5" thì không rõ.
    return UNIT.test(before) && /\p{L}$/u.test(before) ? withUnit(amount, before) : null;
  }

  // "5" trong "5 và 6 triệu" là 5 triệu, nhưng "900" trong "900-1tr1" là 900 nghìn.
  function withUnit(amount, other) {
    const read = readMoney(amount + other.match(UNIT)[1]);
    return read > 10 * readMoney(other) ? readMoney(amount) : read;
  }

  function readRange(low, high) {
    if (isForeign(low) || isForeign(high)) {
      const [sign] = low.match(/^[$₩€฿]/) || [''];
      const [, inThousands = '', name] = high.match(/^[$₩€฿]?[\d.,]+( ?k)? ?(.*)$/) || [];
      return [isBare(low) && name !== undefined ? readMoney(low + (whole(low) < 1000 ? inThousands : '') + ' ' + (name || high[0])) : readMoney(low),
        isBare(high) ? sign ? readMoney(sign + high) : null : readMoney(high)];
    }
    // "2-300k" là 200 đến 300 nghìn.
    const top = readMoney(high);
    if (/^[1-9]$/.test(low) && /k|nghìn|ngàn/.test(high) && top % 100000 === 0 && low * 100000 < top) return [low * 100000, top];
    const pair = [low, high];
    return pair.map((amount, i) => isBare(amount) ? readBare(amount, pair, i) : readMoney(amount));
  }

  function decimal(text) { return Number(text.replace(',', '.')); }
  function whole(text) { return Number(text.replace(/[., ]/g, '')); }
  function inRange(amount) { return amount >= 1000 && amount <= 1e9 ? Math.round(amount) : null; }

  function money(amount) { return amount.toLocaleString('vi-VN') + ' đ'; }


  // ---------- So giá ----------

  /* Giá người mua gõ hoặc bấm Đúng luôn thay cho giá máy đoán.
   * typed là [số tiền], found là [{url, price, note}] từ máy chủ, verdicts là {url: 'yes' | 'no'}.
   * Trả về {prices, pages, sure}, prices xếp từ thấp lên cao, pages là các trang có giá được dùng, hoặc null khi chưa đủ để so. */
  function reference(typed, found, verdicts) {
    const used = (pages, more, sure) => ({ prices: [...more, ...pages.map(page => page.price)].sort((a, b) => a - b), pages, sure });
    const known = used(found.filter(page => verdicts[page.url] === 'yes'), typed, true);
    if (known.prices.length) return known;
    const guessed = used(found.filter(page => !page.note && !verdicts[page.url]), [], false);
    return guessed.prices.length >= ENOUGH && guessed.prices.at(-1) <= SPREAD * guessed.prices[0] ? guessed : null;
  }

  /* level là tên dấu hiệu trong rules.json, hoặc null. Nơi khác cũng bán rẻ như vậy thì nhẹ đi một bậc.
   * Giá do máy tự tìm (sure là false) thì cần hai nơi, vì một trang có thể là nhầm món hay chỉ ghi tiền trả trước.
   * percent là phần thấp hơn giá tham khảo, số âm là cao hơn. */
  function compare(price, { prices, sure }) {
    const half = prices.length >> 1;
    const middle = prices.length % 2 ? prices[half] : Math.round((prices[half - 1] + prices[half]) / 2);
    const share = price * 100 / middle;
    const alsoCheap = prices.filter(other => other <= price).length >= (sure ? 1 : 2);
    const steps = share <= FAR_BELOW ? 2 : share <= BELOW ? 1 : 0;
    return {
      middle,
      percent: Math.trunc(100 - share),
      level: [null, 'below', 'far_below'][Math.max(0, steps - Number(alsoCheap))]
    };
  }

  return { readMoney, readList, money, reference, compare };
})();
