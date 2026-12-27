'use strict';

/* Đồ dùng chung cho mọi cách kiểm tra có máy chủ: tạo phần tử, nhớ trên máy, gọi máy chủ, xem ảnh lớn, hỏi đồng ý gửi ảnh.
 */
globalThis.ShieldPayTools = (() => {

  const $ = id => document.getElementById(id);
  const API = globalThis.SHIELDPAY_API;
  // Đổi nơi nhận ảnh thì đổi tên này để hỏi lại người dùng.
  const CONSENT = 'sp-consent-google';

  let afterConsent = null;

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

  // Chạy next sau khi người dùng đồng ý gửi ảnh cho AI. Đã đồng ý một lần thì không hỏi lại.
  function withConsent(next) {
    if (stored(CONSENT, false)) return next();
    afterConsent = next;
    $('consentDialog').showModal();
  }

  function init() {
    $('viewerClose').addEventListener('click', () => $('viewerDialog').close());
    $('consentNo').addEventListener('click', () => $('consentDialog').close());
    $('consentYes').addEventListener('click', () => {
      keep(CONSENT, true);
      $('consentDialog').close();
      afterConsent();
    });
  }

  return { $, el, button, stored, keep, call, thumbnail, withConsent, init };
})();
