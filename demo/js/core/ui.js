'use strict';
/* Hàm giao diện dùng chung: tìm phần tử, báo lỗi ô nhập, gắn form, trạng thái đang tải. */

class Ui {
  static $(id) { return document.getElementById(id); }

  static isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  static setError(id, message) {
    let input = Ui.$(id);
    let out = Ui.$(id + 'Err');

    if (input) { input.classList.toggle('invalid', !!message); }
    if (out) { out.textContent = message || ''; }

    return !message;
  }

  static bindForm(formId, buttonId, handler) {
    let form = Ui.$(formId);
    let button = Ui.$(buttonId);

    form.addEventListener('submit', (e) => { e.preventDefault(); });

    button.addEventListener('click', (e) => {
      e.preventDefault();
      if (!button.disabled) { handler(); }
    });

    form.addEventListener('keydown', (e) => {
      let t = e.target;
      let typing = t.tagName === 'INPUT' && ['file', 'checkbox', 'radio'].indexOf(t.type) === -1;

      if (e.key === 'Enter' && typing && !button.disabled) {
        e.preventDefault();
        handler();
      }
    });
  }

  static setLoading(button, loading, label) {
    button.disabled = loading;
    button.innerHTML = loading ? '<span class="spinner"></span>' + label : label;
  }

  static showBox(id, message) {
    Ui.$(id).textContent = message;
    Ui.$(id).hidden = false;
  }

  static showStatus(id, message, isError) {
    let el = Ui.$(id);
    el.textContent = message;
    el.classList.toggle('bad', !!isError);
    el.hidden = false;

    clearTimeout(el.hideTimer);
    el.hideTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  static radioValue(name) {
    let el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  /** Tên trang trong mã cũ của version 1, đổi sang địa chỉ #. */
  static go(page) {
    SP.go({ home: 'kiem-tra', deal: 'giao-dich', login: 'dang-nhap', signup: 'dang-ky', profile: 'tai-khoan', about: 've-chung-toi' }[page]);
  }
}
