'use strict';

/* Tự tra số điện thoại và số tài khoản: checkscam.vn được hỏi thẳng từ máy người mua, tìm trên web thì qua máy chủ ShieldPay.
 *
 * Mỗi nơi trả về {status, posts}. status:
 *   ok     tra được, posts có thể rỗng
 *   error  không tra được. Không bao giờ được hiểu là "không ai tố"
 *   limit  hết lượt hôm nay;  off  máy chủ chưa có khóa tìm kiếm
 * Mỗi bài là {url, title, text, date}, date là YYYY-MM-DD hoặc null khi không rõ ngày.
 * Bài trên checkscam.vn có thêm about là chữ trong khối của bài đó, để biết bài nói về ngân hàng nào.
 */
globalThis.ShieldPayPhoneLookup = (() => {

  const { call } = ShieldPayTools;
  const TIMEOUT_MS = 15000;
  const RECENT_MONTHS = 12;
  const DATE = /(?<!\d)(\d{2})\/(\d{2})\/(20\d{2})/;

  function checkscamUrl(digits) { return 'https://checkscam.vn/?qh_ss=' + encodeURIComponent(digits); }

  async function askCheckscam(digits, signal) {
    try {
      const response = await fetch(checkscamUrl(digits), {
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
      });
      if (!response.ok) return { status: 'error', posts: [] };
      return readCheckscam(await response.text(), digits);
    } catch (e) {
      if (signal.aborted) throw e;
      return { status: 'error', posts: [] };
    }
  }

  /* Đọc trang kết quả của checkscam.vn. Chỉ tin khi thấy đúng một trong hai câu kết luận của trang và câu đó
   * nhắc đúng số đang tra. Trang đổi cách viết thì trả về error, không đoán. */
  function readCheckscam(html, digits) {
    const page = new DOMParser().parseFromString(html, 'text/html');
    page.querySelectorAll('script, style, noscript, template').forEach(node => node.remove());
    const text = page.body.textContent.normalize('NFC').replace(/\s+/g, ' ');
    if (new RegExp(`\\[\\s*${digits}\\s*\\]\\s*chưa ghi nhận cảnh báo`, 'i').test(text)) return { status: 'ok', posts: [] };
    const said = text.match(new RegExp(`có (\\d+) cảnh báo liên quan đến:?\\s*["“”']?\\s*${digits}(?!\\d)`, 'i'));
    if (!said) return { status: 'error', posts: [] };
    const count = Number(said[1]);
    return { status: 'ok', posts: count ? warnings(page, count, digits) : [] };
  }

  // Các cảnh báo nằm ngay sau câu "Có N cảnh báo". Thiếu link hay ngày thì vẫn đủ N bài, ghi là không rõ ngày.
  function warnings(page, count, digits) {
    const heading = [...page.body.querySelectorAll('*')].filter(node => /có \d+ cảnh báo liên quan đến/i.test(node.textContent.normalize('NFC').replace(/\s+/g, ' '))).at(-1);
    const posts = [];
    for (const link of page.querySelectorAll('a[href]')) {
      if (posts.length === count) break;
      if (!(heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const url = reportUrl(link.getAttribute('href'));
      if (!url || posts.some(p => p.url === url)) continue;
      const found = blockOf(link, url);
      if (found) posts.push({ url, title: 'Cảnh báo trên checkscam.vn', text: '', ...found });
    }
    while (posts.length < Math.min(count, 20)) posts.push({ url: checkscamUrl(digits), title: 'Cảnh báo trên checkscam.vn', text: '', date: null });
    return posts;
  }

  function reportUrl(href) {
    let url;
    try { url = new URL(href, 'https://checkscam.vn/'); } catch (e) { return null; }
    return url.protocol === 'https:' && url.hostname === 'checkscam.vn' && /^\/[a-z0-9-]+\/$/.test(url.pathname) ? url.origin + url.pathname : null;
  }

  // Khối nhỏ nhất có ngày, chứa link này mà chưa chứa link của cảnh báo khác.
  function blockOf(link, url) {
    for (let node = link; node && node.tagName !== 'BODY'; node = node.parentElement) {
      if ([...node.querySelectorAll('a[href]')].some(a => ![null, url].includes(reportUrl(a.getAttribute('href'))))) return null;
      const found = node.textContent.match(DATE);
      if (found) return { date: `${found[3]}-${found[2]}-${found[1]}`, about: spacedText(node) };
    }
    return null;
  }

  // textContent dính chữ của hai ô cạnh nhau, ví dụ "Vietcombank01/02/2026".
  function spacedText(node) {
    const walker = node.ownerDocument.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode.data);
    return parts.join(' ').normalize('NFC').replace(/\s+/g, ' ').trim();
  }

  // Tìm trên web qua máy chủ, path ví dụ 'phone/search'.
  async function askServer(path, data, signal) {
    try {
      return await call('POST', path, data, signal);
    } catch (e) {
      // Mã mời sai hay bị hủy thì dừng cả lượt. Lỗi khác chỉ mất phần tìm trên web.
      if (signal.aborted || e.status === 401) throw e;
      return { status: 'error', posts: [] };
    }
  }

  function isRecent(date, now = new Date()) {
    if (!date) return false;
    const oldest = new Date(now);
    oldest.setMonth(oldest.getMonth() - RECENT_MONTHS);
    return new Date(date) >= oldest;
  }

  /* Đếm bài tố. verdicts là {url: 'yes' | 'no'} do người mua chọn.
   * Cảnh báo trên checkscam.vn đã được trang đó duyệt nên tính từng bài. Bài tìm trên web là máy tự lọc từ
   * đoạn trích ngắn, nên khi người mua chưa xác nhận thì tất cả gộp lại chỉ bằng một bài, không tự làm đèn đỏ. */
  function countReports(checkscam, web, verdicts, now) {
    const kept = place => place.posts.filter(p => verdicts[p.url] !== 'no');
    const sure = [...kept(checkscam), ...kept(web).filter(p => verdicts[p.url] === 'yes')];
    const unsure = kept(web).filter(p => verdicts[p.url] !== 'yes');
    const recent = sure.filter(p => isRecent(p.date, now)).length;
    return {
      recent: recent || Number(unsure.some(p => isRecent(p.date, now))),
      any: sure.length + unsure.length > 0
    };
  }

  // Bài trên checkscam.vn mà Brave cũng tìm thấy thì bỏ, vì đã tra thẳng ở đó.
  function withoutRepeats(checkscam, web) {
    if (checkscam.status !== 'ok') return web;
    return { ...web, posts: web.posts.filter(p => new URL(p.url).hostname.replace(/^www\./, '') !== 'checkscam.vn') };
  }

  return { askCheckscam, askServer, readCheckscam, withoutRepeats, countReports, checkscamUrl };
})();
