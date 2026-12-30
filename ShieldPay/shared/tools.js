'use strict';

/* Đồ dùng chung cho mọi cách kiểm tra có máy chủ: tạo phần tử, nhớ trên máy, mã mời, gọi máy chủ, xem ảnh lớn, hỏi đồng ý gửi dữ liệu.
 */
globalThis.ShieldPayTools = (() => {

  const $ = id => document.getElementById(id);
  const API = globalThis.SHIELDPAY_API;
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

  function init() {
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

  /* Câu giải thích điểm. rows là các dấu hiệu máy chủ trả về: direct, table_points là điểm trong bảng, points là phần góp vào điểm.
   * example là ví dụ về bằng chứng trực tiếp của mục đang xem. */
  function explainScore(rows, example) {
    const sum = (list, field) => list.reduce((total, row) => total + row[field], 0);
    const added = list => list.map(row => row.table_points).join(' + ') + (list.length > 1 ? ` = ${sum(list, 'table_points')}` : '');
    const direct = rows.filter(row => row.direct), doubts = rows.filter(row => !row.direct);
    const [sure, doubt] = [sum(direct, 'points'), sum(doubts, 'points')];
    const total = sure + doubt;
    return [
      rows.length ? '' : 'Không có dấu hiệu nào được cộng điểm.',
      direct.length ? `Bằng chứng trực tiếp, cộng thẳng: ${added(direct)}.` : '',
      doubts.length ? `Dấu hiệu nghi ngờ: ${added(doubts)}, tính thành ${doubt} theo công thức 45 × (1 − (5/9)^(${sum(doubts, 'table_points')}/20)), làm tròn xuống.` : '',
      direct.length && doubts.length ? `Điểm = ${sure} + ${doubt} = ${total}.` : '',
      total > 100 ? 'Điểm hiện nhiều nhất là 100.' : '',
      `Vàng: từ 20 điểm. Đỏ: từ 45 điểm. Càng nhiều nghi ngờ thì điểm càng tăng chậm và không bao giờ tới 45, nên chỉ đỏ khi có bằng chứng trực tiếp, ví dụ ${example}.`
    ].filter(Boolean).join(' ');
  }

  return { $, el, explainScore, button, stored, keep, inviteCode, keepCode, call, thumbnail, hasConsent, withConsent, withConsents, orAborted, init };
})();
