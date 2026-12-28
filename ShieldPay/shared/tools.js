'use strict';

/* Đồ dùng chung cho mọi cách kiểm tra có máy chủ: tạo phần tử, nhớ trên máy, mã mời, gọi máy chủ, xem ảnh lớn, hỏi đồng ý gửi dữ liệu.
 */
globalThis.ShieldPayTools = (() => {

  const $ = id => document.getElementById(id);
  const API = globalThis.SHIELDPAY_API;
  // Mỗi hộp hỏi đồng ý trong sidepanel.html có một tên để nhớ. Đổi nơi nhận dữ liệu thì đổi tên để hỏi lại người dùng.
  const CONSENTS = { photos: 'sp-consent-google', phone: 'sp-consent-checkscam-brave', bank: 'sp-consent-bank-checkscam-brave-casso-2' };

  let asking = null;            // {kind, next} đang chờ người dùng trả lời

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

  // Chạy next sau khi người dùng đồng ý. Đã đồng ý một lần thì không hỏi lại.
  function withConsent(kind, next) {
    if (hasConsent(kind)) return next();
    asking = { kind, next };
    dialogOf(kind).showModal();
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
    for (const kind of Object.keys(CONSENTS)) {
      const dialog = dialogOf(kind);
      dialog.querySelector('.secondary').addEventListener('click', () => dialog.close());
      dialog.querySelector('.primary').addEventListener('click', () => {
        keep(CONSENTS[kind], true);
        dialog.close();
        asking.next();
      });
    }
  }

  return { $, el, button, stored, keep, inviteCode, keepCode, call, thumbnail, hasConsent, withConsent, init };
})();
