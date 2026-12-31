'use strict';

/* Đồ dùng chung cho mọi cách kiểm tra có máy chủ: tạo phần tử, nhớ trên máy, mã mời, gọi máy chủ, xem ảnh lớn, hỏi đồng ý gửi dữ liệu.
 */
globalThis.ShieldPayTools = (() => {

  const $ = id => document.getElementById(id);
  const API = globalThis.SHIELDPAY_API;
  // Cùng một mã chạy ở hai nơi: tiện ích Chrome và trang web. Trang web không chụp được thẻ khác, không đọc được trang khác.
  // Phần tử nào chỉ dành cho một nơi thì ghi data-only="web" hoặc data-only="extension" trong sidepanel.html.
  const isWeb = globalThis.SHIELDPAY_WEB === true;
  document.documentElement.dataset.platform = isWeb ? 'web' : 'extension';
  // Mỗi hộp hỏi đồng ý trong sidepanel.html có một tên để nhớ. Đổi nơi nhận dữ liệu thì đổi tên để hỏi lại người dùng.
  const CONSENTS = { image: 'sp-consent-image-vision-sightengine-gemini', photos: 'sp-consent-google', phone: 'sp-consent-checkscam-brave', bank: 'sp-consent-bank-checkscam-brave-casso-2' };

  let asking = null;            // {kinds, next} đang chờ người dùng trả lời

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    const node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function stored(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
  }

  function keep(key, value) { localStorage.setItem(key, JSON.stringify(value)); }


  // ---------- Mã mời: nhập một lần rồi thu gọn, máy chủ báo sai thì mở lại ----------

  function inviteCode() { return $('inviteCode').value.trim(); }

  function keepCode() {
    keep('sp-code', inviteCode());
    showCode();
  }

  function showCode(editing) {
    const done = !editing && stored('sp-code', '') !== '';
    $('codeDone').hidden = !done;
    $('codeField').hidden = done;
  }


  // ---------- Gọi máy chủ ----------

  // path gồm cả tên cách kiểm tra, ví dụ 'social/score'.
  async function call(verb, path, data, signal) {
    let response;
    try {
      response = await fetch(API + '/v1/' + path, {
        method: verb,
        signal,
        headers: { 'Content-Type': 'application/json', 'X-Invite-Code': stored('sp-code', '') },
        body: data === undefined ? undefined : JSON.stringify(data)
      });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new Error('Không kết nối được máy chủ ShieldPay. Hãy thử lại sau.');
    }
    const answer = await response.json().catch(() => ({}));
    if (response.status === 401) {
      keep('sp-code', '');
      showCode();
    }
    if (!response.ok) {
      const error = new Error(typeof answer.detail === 'string' ? answer.detail : 'Máy chủ ShieldPay đang lỗi. Hãy thử lại sau.');
      error.status = response.status;
      throw error;
    }
    return answer;
  }

  function thumbnail(url, label) {
    const node = button('thumb', '', () => {
      $('viewerImage').src = url;
      $('viewerDialog').showModal();
    });
    node.setAttribute('aria-label', 'Xem lớn: ' + label);
    const image = el('img');
    image.src = url;
    image.alt = '';
    node.append(image);
    return node;
  }

  function hasConsent(kind) { return stored(CONSENTS[kind], false); }

  // Chờ promise, nhưng thôi chờ ngay khi signal bị hủy. Việc đang chạy vẫn chạy tiếp để lần sau dùng.
  function orAborted(promise, signal) {
    promise.catch(() => {});
    return Promise.race([promise, new Promise((_, stop) => {
      if (signal.aborted) stop(signal.reason);
      signal.addEventListener('abort', () => stop(signal.reason), { once: true });
    })]);
  }

  // Chạy next sau khi người dùng đồng ý. Đã đồng ý một lần thì không hỏi lại. kind bỏ trống khi không gửi gì ra ngoài.
  function withConsent(kind, next) {
    withConsents(kind ? [kind] : [], next);
  }

  /* Nhiều nơi nhận dữ liệu thì hỏi chung một lần, chỉ kể những nơi chưa được đồng ý.
   * names là tên từng mục, đứng trước phần giải thích của mục đó. */
  function withConsents(kinds, next, names = {}) {
    const missing = kinds.filter(kind => !hasConsent(kind));
    if (!missing.length) return next();
    asking = { kinds: missing, next };
    if (missing.length === 1) return dialogOf(missing[0]).showModal();
    $('consentParts').replaceChildren(...missing.map(kind => {
      const box = el('details', 'consentpart');
      box.open = true;
      box.append(el('summary', '', names[kind]), ...[...dialogOf(kind).querySelectorAll('p')].map(text => text.cloneNode(true)));
      return box;
    }));
    dialogOf('several').showModal();
  }

  function dialogOf(kind) { return document.querySelector(`[data-consent=${kind}]`); }

  // Link mời có dạng .../#ma=<mã mời>. Phần sau dấu # không được gửi tới máy chủ. Lấy xong thì bỏ khỏi thanh địa chỉ.
  function takeInvite() {
    const code = new URLSearchParams(location.hash.slice(1)).get('ma')?.trim();
    if (!code) return;
    keep('sp-code', code);
    history.replaceState(null, '', location.pathname + location.search);
  }

  function init() {
    if (isWeb) {
      takeInvite();
      // Mở link mời khi trang đang mở sẵn thì trình duyệt không tải lại trang.
      addEventListener('hashchange', () => {
        takeInvite();
        $('inviteCode').value = stored('sp-code', '');
        showCode();
      });
    }
    $('inviteCode').value = stored('sp-code', '');
    showCode();
    $('codeChange').addEventListener('click', () => {
      showCode(true);
      $('inviteCode').focus();
    });
    $('viewerClose').addEventListener('click', () => $('viewerDialog').close());
    for (const kind of [...Object.keys(CONSENTS), 'several']) {
      const dialog = dialogOf(kind);
      dialog.querySelector('.secondary').addEventListener('click', () => dialog.close());
      dialog.querySelector('.primary').addEventListener('click', () => {
        for (const agreed of asking.kinds) keep(CONSENTS[agreed], true);
        dialog.close();
        asking.next();
      });
    }
  }

  /* Phép tính điểm, mỗi dòng một bước. rows là các dấu hiệu máy chủ trả về: direct, table_points là điểm trong bảng, points là
   * phần góp vào điểm. Số mũ viết là ^(...), app.js đổi thành chữ nhỏ ở trên. */
  function explainScore(rows) {
    const total = rows.reduce((sum, row) => sum + row.points, 0);
    const [sure, doubt] = [true, false].map(direct => {
      const points = rows.filter(row => row.direct === direct).map(row => row.table_points);
      const sum = points.reduce((a, b) => a + b, 0);
      return { sum, text: points.length > 1 ? `${points.join(' + ')} = ${sum}` : String(sum) };
    });
    // Nghi ngờ bằng 0 hoặc 20 thì phép tính ra số tròn, còn lại đều bị cắt phần lẻ.
    const note = [doubt.sum % 20 || doubt.sum > 20 ? 'làm tròn xuống' : '', total > 100 ? 'hiện nhiều nhất 100' : ''].filter(Boolean).join(', ');
    return [
      'Điểm = T + 45 × (1 − (5/9)^(N/20))',
      `T, bằng chứng trực tiếp = ${sure.text}`,
      `N, dấu hiệu nghi ngờ = ${doubt.text}`,
      `Điểm = ${sure.sum} + 45 × (1 − (5/9)^(${doubt.sum}/20)) = ${total}${note ? ` (${note})` : ''}`
    ].join('\n');
  }

  return { $, isWeb, el, explainScore, button, stored, keep, inviteCode, keepCode, call, thumbnail, hasConsent, withConsent, withConsents, orAborted, init };
})();
