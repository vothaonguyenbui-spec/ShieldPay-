'use strict';
/* Bảng chọn ngân hàng: danh sách dọc có logo, tìm nhanh, và dùng luôn tên đã gõ khi không tìm ra.
   Mỗi chỗ chọn gồm một ô ẩn giữ giá trị (mã ngân hàng hoặc tên tự gõ) và một nút <id>Btn để hiện. */

class BankPicker {
  static FIELDS = ['singleBank', 'fullBank', 'sosBank'];

  constructor(banks) {
    this.banks = banks;
    this.target = null;
    for (const id of BankPicker.FIELDS) Ui.$(id + 'Btn').addEventListener('click', () => this.open(id));
    const search = Ui.$('bankSearch'), box = Ui.$('bankDialog');
    search.addEventListener('input', () => this.draw());
    search.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (search.value.trim()) (Ui.$('bankGrid').firstElementChild || Ui.$('bankOther')).click();
    });
    Ui.$('bankOther').addEventListener('click', () => this.choose(search.value.trim()));
    Ui.$('bankClose').addEventListener('click', () => box.close());
    box.addEventListener('click', e => { if (e.target === box) box.close(); });
    this.sync();
  }

  badge(bank) {
    const n = document.createElement('span');
    n.className = 'banklogo';
    n.setAttribute('aria-hidden', 'true');
    if (bank.logo) {
      const img = new Image(32, 32);
      img.src = bank.logo;
      img.alt = '';
      n.classList.toggle('wide', bank.wide);
      n.append(img);
    } else {
      n.style.color = bank.color;
      n.textContent = bank.short;
    }
    return n;
  }

  text(tag, value) { const n = document.createElement(tag); n.textContent = value; return n; }

  /** Vẽ lại các nút theo giá trị đang có trong ô ẩn. */
  sync() {
    for (const id of BankPicker.FIELDS) {
      const value = this.read(id);
      const bank = this.banks.find(value);
      const name = value ? this.text('b', this.nameOf(value)) : this.text('span', 'Chọn ngân hàng');
      Ui.$(id + 'Btn').replaceChildren(...(bank ? [this.badge(bank), name] : [name]));
    }
  }

  open(id) {
    this.target = id;
    Ui.$('bankSearch').value = '';
    this.draw();
    Ui.$('bankDialog').showModal();
    Ui.$('bankSearch').focus();
  }

  choose(value) {
    Ui.$(this.target).value = value;
    this.sync();
    Ui.$('bankDialog').close();
    Ui.$(this.target + 'Btn').focus();
  }

  draw() {
    const typed = Ui.$('bankSearch').value.trim();
    const hits = this.banks.search(typed);
    Ui.$('bankGrid').scrollTop = 0;
    Ui.$('bankGrid').replaceChildren(...hits.map(bank => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bankrow';
      b.setAttribute('aria-pressed', String(Ui.$(this.target).value === bank.code));
      const names = document.createElement('span');
      names.append(this.text('b', bank.name), this.text('small', bank.fullName));
      b.append(this.badge(bank), names);
      b.addEventListener('click', () => this.choose(bank.code));
      return b;
    }));
    // Chỉ hiện khi gõ mà không tìm ra ngân hàng nào.
    Ui.$('bankOther').hidden = hits.length > 0;
    Ui.$('bankOther').textContent = 'Dùng “' + typed + '”';
  }

  /** Mã ngân hàng, hoặc tên người dùng tự gõ. */
  read(id) { return Ui.$(id).value; }
  nameOf(value) { return this.banks.nameOf(value); }
}

SP.banks = new BankPicker(new BankDirectory());
SP.syncBanks = () => SP.banks.sync();
SP.readBank = id => SP.banks.read(id);
SP.bankName = value => SP.banks.nameOf(value);
