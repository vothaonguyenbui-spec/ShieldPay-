'use strict';

/* Tự tra số điện thoại và số tài khoản: checkscam.vn được hỏi thẳng từ máy người mua, tìm trên web thì qua máy chủ ShieldPay.
 *
 * Mỗi nơi trả về {status, posts}. status:
 *   ok     tra được, posts có thể rỗng
 *   error  không tra được. Không bao giờ được hiểu là "không ai tố"
 *   limit  hết lượt hôm nay;  off  máy chủ chưa có khóa tìm kiếm
 * Mỗi bài là {url, title, text, date}, date là YYYY-MM-DD hoặc null khi không rõ ngày.
 * Bài trên checkscam.vn có thêm about là chữ trong khối của bài đó, để biết bài nói về ngân hàng nào.
 * Trang tìm trên web có thêm accuses, là false khi trang nhắc đúng số nhưng máy không nhận ra lời tố.
 */
globalThis.ShieldPayPhoneLookup = (() => {

  const { call, isWeb } = ShieldPayTools;
  const TIMEOUT_MS = 15000;
  const RECENT_MONTHS = 12;
  const DATE = /(?<!\d)(\d{2})\/(\d{2})\/(20\d{2})/;

  function checkscamUrl(digits) { return 'https://checkscam.vn/?qh_ss=' + encodeURIComponent(digits); }

  async function askCheckscam(digits, signal) {
    if (isWeb) return { status: 'error', posts: [] };   // checkscam.vn không cho trang web khác đọc, nên người mua tự mở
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
    const isClear = new RegExp(`\\[\\s*${digits}\\s*\\]\\s*chưa ghi nhận cảnh báo`, 'i').test(text);
    const said = text.match(new RegExp(`có (\\d+) cảnh báo liên quan đến:?\\s*["“”']?\\s*${digits}(?!\\d)`, 'i'));
    if (isClear === Boolean(said)) return { status: 'error', posts: [] };
    const count = isClear ? 0 : Number(said[1]);
    return { status: 'ok', posts: count ? warnings(page, count, digits) : [] };
  }

  function comesAfter(node, start) { return Boolean(start.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING); }

  /* Các cảnh báo nằm giữa câu "Có N cảnh báo" và tiêu đề của phần kế tiếp, ví dụ "Cảnh báo mới nhất".
   * Lấy theo thứ tự trên trang, không ưu tiên thẻ có ngày, vì thẻ ở xa hơn có thể là cảnh báo về người khác.
   * Thiếu link hay ngày thì vẫn đủ N bài, ghi là không rõ ngày. */
  function warnings(page, count, digits) {
    const heading = [...page.body.querySelectorAll('*')].filter(node => /có \d+ cảnh báo liên quan đến/i.test(node.textContent.normalize('NFC').replace(/\s+/g, ' '))).at(-1);
    const links = reportLinks(page.body).filter(([link]) => comesAfter(link, heading));
    const nextPart = [...page.body.querySelectorAll('*')].find(node => comesAfter(node, heading) && !heading.contains(node) && isPartTitle(node));
    const titles = [...page.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(node => comesAfter(node, heading) && !heading.contains(node));
    const end = titles.find((title, i) => !isCardTitle(title, titles[i + 1], links));
    const found = new Map();
    for (const [link, url] of links) {
      if ([end, nextPart].some(node => node && (node.contains(link) || comesAfter(link, node)))) break;
      if (!found.get(url)?.date) found.set(url, { url, title: 'Cảnh báo trên checkscam.vn', text: '', date: null, ...blockOf(link, url) });
    }
    const posts = [...found.values()].slice(0, count);
    // Mỗi bài một link riêng, vì đánh giá của người mua được nhớ theo link.
    while (posts.length < Math.min(count, 20)) posts.push({ url: `${checkscamUrl(digits)}#${posts.length + 1}`, title: 'Cảnh báo trên checkscam.vn', text: '', date: null });
    return posts;
  }

  // Tên của phần kế tiếp, kể cả khi trang không dùng thẻ tiêu đề.
  function isPartTitle(node) {
    const text = node.textContent.normalize('NFC').trim();
    return text.length < 60 && /mới nhất|gần đây|xem nhiều|nổi bật|liên quan/i.test(text) && !reportLinks(node).length;
  }

  // Tiêu đề của một thẻ chỉ đi với đúng một cảnh báo: chung khối với nó, hoặc đứng ngay trước nó. Còn lại là tiêu đề của cả một phần.
  function isCardTitle(title, nextTitle, links) {
    if (title.closest('a[href]')) return true;
    const isOne = list => new Set(list.map(([, url]) => url)).size === 1;
    let box = title;
    while (box.tagName !== 'BODY' && !reportLinks(box).length) box = box.parentElement;
    return isOne(reportLinks(box)) || isOne(links.filter(([link]) => comesAfter(link, title) && !(nextTitle && comesAfter(link, nextTitle))));
  }

  // [[thẻ a, link đã chuẩn hóa]] của các link có dạng một bài cảnh báo.
  function reportLinks(node) {
    return [...node.querySelectorAll('a[href]')].map(link => [link, reportUrl(link.getAttribute('href'))]).filter(([, url]) => url);
  }

  function reportUrl(href) {
    let url;
    try { url = new URL(href, 'https://checkscam.vn/'); } catch (e) { return null; }
    return url.protocol === 'https:' && url.hostname === 'checkscam.vn' && /^\/[a-z0-9-]+\/$/.test(url.pathname) ? url.origin + url.pathname : null;
  }

  // Khối nhỏ nhất có ngày, chứa link này mà chưa chứa link của cảnh báo khác.
  function blockOf(link, url) {
    for (let node = link; node && node.tagName !== 'BODY'; node = node.parentElement) {
      if (reportLinks(node).some(([, other]) => other !== url)) return null;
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

  // Trang chỉ nhắc số thì không tính là bài tố, trừ khi người mua đọc rồi bấm Đúng.
  function isReport(post, verdict) { return verdict === 'yes' || !verdict && post.accuses !== false; }

  // Các bài đang được tính, để giữ lại khi người mua bấm Lưu hồ sơ. view có looked và verdicts của một lượt tra.
  function keptPosts({ looked, verdicts }) {
    return [...looked.checkscam.posts, ...looked.web.posts].filter(post => isReport(post, verdicts[post.url])).map(({ url, title }) => ({ url, title }));
  }

  /* Hai hàm cho Nhập nhiều mục, khi một bài có cả số điện thoại và số tài khoản.
   * sureReports: link các bài chắc chắn là bài tố, tức là có trên checkscam.vn hoặc người mua đã bấm Đúng. */
  function sureReports({ looked, verdicts }) {
    return [...looked.checkscam.posts.filter(post => isReport(post, verdicts[post.url])), ...looked.web.posts.filter(post => verdicts[post.url] === 'yes')].map(post => post.url);
  }

  /* Người mua đọc bài ở mục khác thấy chỉ là tranh chấp thì ở mục này cũng vậy. Đúng và Sai thì không chép sang,
   * vì bài có thể đúng về số này mà sai về số kia. others là các câu người mua tự chọn ở mục khác.
   * view.adopted là các bài đang theo mục khác, nên bên kia đổi thì bên này đổi theo. view.refused là các bài người mua
   * đã bỏ câu trả lời chép sang, nên không chép lại nữa. */
  function adoptDisputes(view, others) {
    const { verdicts, adopted = new Set(), refused = new Set() } = view;
    const next = { ...verdicts };
    for (const { url } of [...view.looked.checkscam.posts, ...view.looked.web.posts]) {
      const isWanted = others[url] === 'dispute';
      if (adopted.has(url) && verdicts[url] !== 'dispute') {
        adopted.delete(url);
        refused.add(url);
      } else if (adopted.has(url) && !isWanted) {
        adopted.delete(url);
        delete next[url];
      } else if (isWanted && !verdicts[url] && !refused.has(url)) {
        adopted.add(url);
        next[url] = 'dispute';
      }
    }
    Object.assign(view, { verdicts: next, adopted, refused });
  }

  // Các câu người mua tự chọn ở mục này, không kể câu chép từ mục khác.
  function ownVerdicts(view) {
    return Object.fromEntries(Object.entries(view?.verdicts || {}).filter(([url, value]) => !(value === 'dispute' && view.adopted?.has(url))));
  }

  function checkscamText(posts) { return posts.length ? `Có ${posts.length} cảnh báo về số này.` : 'Chưa có cảnh báo nào về số này.'; }

  // Khi không tra được checkscam.vn: vì sao, và ở trang web thì nhắc bước còn lại ngay dưới điểm.
  const NO_CHECKSCAM = isWeb ? 'Trang này chỉ cho bạn tự tra.' : 'Chưa tra được.';

  function nextStep(isSeen) { return isWeb && !isSeen ? 'Còn một bước: mở checkscam.vn ở phần “Đã tra ở đâu” rồi chọn điều bạn thấy.' : ''; }

  function webText({ status, posts }) {
    if (status === 'off') return 'Chưa tìm được trên web.';
    if (status === 'limit') return 'Chưa tìm được trên web, vì đã hết lượt tìm hôm nay.';
    if (status !== 'ok') return 'Chưa tìm được trên web, hãy thử lại sau.';
    const reports = posts.filter(p => p.accuses !== false).length;
    if (reports) return `Tìm thấy ${reports} bài có thể tố số này. Máy chỉ đọc đoạn trích nên có thể nhầm, hãy mở xem rồi chọn.`;
    return posts.length ? `Có ${posts.length} trang nhắc số này, máy chưa nhận ra bài tố. Hãy mở xem.` : 'Không thấy trang nào nhắc số này.';
  }

  // Lý do trang này chưa được tính, hoặc ''.
  function whyNotCounted(post, verdict) { return !verdict && post.accuses === false ? 'Máy chưa thấy lời tố ở trang này. Nếu đúng là bài tố thì bấm Đúng.' : ''; }

  /* Đếm bài tố. verdicts là {url: 'yes' | 'dispute' | 'no'} do người mua chọn.
   * Cảnh báo trên checkscam.vn đã được trang đó duyệt nên tính từng bài. Bài tìm trên web là máy tự lọc từ
   * đoạn trích ngắn, nên khi người mua chưa xác nhận thì chỉ là chưa chắc (unsure), không tự làm đèn đỏ. */
  function countReports(checkscam, web, verdicts, now) {
    const kept = place => place.posts.filter(p => isReport(p, verdicts[p.url]));
    const sure = [...kept(checkscam), ...kept(web).filter(p => verdicts[p.url] === 'yes')];
    const unsure = kept(web).filter(p => verdicts[p.url] !== 'yes');
    const recent = posts => posts.filter(p => isRecent(p.date, now)).length;
    // Bài chưa ai đọc mà không rõ ngày thì chưa thể coi là bài cũ.
    return { recent: recent(sure), unsure: unsure.filter(p => !p.date || isRecent(p.date, now)).length, any: sure.length + unsure.length > 0 };
  }

  // Bài trên checkscam.vn mà Brave cũng tìm thấy thì bỏ, vì đã tra thẳng ở đó.
  function withoutRepeats(checkscam, web) {
    if (checkscam.status !== 'ok') return web;
    return { ...web, posts: web.posts.filter(p => new URL(p.url).hostname.replace(/^www\./, '') !== 'checkscam.vn') };
  }

  return { askCheckscam, askServer, readCheckscam, withoutRepeats, countReports, isReport, keptPosts, sureReports, adoptDisputes, ownVerdicts, checkscamText, NO_CHECKSCAM, nextStep, webText, whyNotCounted, checkscamUrl };
})();
