'use strict';
/* Kiểm tra nhanh và hồ sơ đã lưu, chuyển từ app.js của tiện ích v0.3. Dữ liệu mẫu, quy tắc và cách chấm giữ nguyên. */

class QuickCheck {
  static DB_NAME = 'shieldpay-web';
  static MAX_FILE_BYTES = 8 * 1024 * 1024;
  static MODES = {
    bank:   { label: 'Số tài khoản',          placeholder: 'Nhập số tài khoản' },
    phone:  { label: 'Số điện thoại',         placeholder: 'Nhập số điện thoại' },
    social: { label: 'Link tài khoản seller', placeholder: 'https://facebook.com/...' }
  };
  static LEVELS = {
    low:     { name: 'Ít dấu hiệu',    verdict: 'Ít dấu hiệu đáng lo, vẫn nên tự kiểm tra lại.' },
    medium:  { name: 'Cần xem xét',    verdict: 'Nên làm rõ trước khi chuyển tiền.' },
    high:    { name: 'Nhiều dấu hiệu', verdict: 'Nên dừng lại, chưa chuyển tiền.' },
    unknown: { name: 'Chưa đủ dữ liệu', verdict: 'Chưa thể chấm điểm cho thông tin tự nhập.' }
  };
  static CAT_SHORT = {
    bank: 'Tài khoản',
    phone: 'SĐT',
    social: 'Link seller',
    chat: 'Tin nhắn',
    image: 'Ảnh/video',
    price: 'Giá'
  };
  static FIELD_NAMES = {
    value: 'Thông tin', bank: 'Ngân hàng', bankAccount: 'Số tài khoản', phone: 'Số điện thoại',
    social: 'Link seller', chat: 'Nội dung chat', product: 'Tên sản phẩm', price: 'Giá bán',
    market: 'Giá tham khảo', productLink: 'Link ảnh/video', media: 'Ảnh/video',
    chatFile: 'Ảnh chat', productFile: 'Ảnh/video sản phẩm',
    fullChatFile: 'Ảnh chat', fullProductFile: 'Ảnh/video sản phẩm'
  };
  // Mỗi yếu tố có `short` (hiển thị trên kết quả) và `note` (mô tả đầy đủ, dùng khi sao chép).
  static SCENARIOS = {
    low: {
      bankAccount: 'DEMO-STK-A01', bank: 'MB', phone: 'DEMO-SDT-A01',
      social: 'https://example.com/seller-demo-a',
      chat: 'Bạn cọc 30% giữ hàng, nhận hàng kiểm tra rồi chuyển nốt nhé.',
      product: 'Poster có chữ ký', price: '1610000', market: '1840000',
      productLink: 'https://example.com/shieldpay-demo/product-a',
      factors: [
        { cat: 'social', short: 'Tài khoản seller khá mới',        note: '6–24 tháng (tình huống mẫu)',                     points: 3,  sev: 'warn' },
        { cat: 'chat',   short: 'Seller yêu cầu đặt cọc',          note: 'Đặt cọc một phần (dữ liệu mẫu)',                  points: 7,  sev: 'warn' },
        { cat: 'price',  short: 'Giá hợp lý so với giá tham khảo', note: 'Thấp hơn khoảng 13% trong bảng giá giả lập',      points: 0,  sev: 'good' },
        { cat: 'price',  short: 'Giá trị giao dịch vừa phải',      note: '1.610.000đ (mẫu)',                                points: 0,  sev: 'good' },
        { cat: 'bank',   short: 'Tên chủ STK khác tên seller',     note: 'Không khớp trong tình huống hư cấu',              points: 10, sev: 'bad'  },
        { cat: 'chat',   short: 'Tin nhắn chưa có từ ngữ lạ',      note: 'Chưa có từ ngữ đáng chú ý theo quy tắc mẫu',      points: 0,  sev: 'good' },
        { cat: 'phone',  short: 'SĐT chưa bị báo cáo',             note: 'Chưa có báo cáo trùng trong dữ liệu hư cấu',      points: 0,  sev: 'good' },
        { cat: 'social', short: 'Từng giao dịch thành công (mẫu)', note: '9 giao dịch hoàn thành, CHỈ LÀ DỮ LIỆU MẪU',      points: -8, sev: 'good' }
      ],
      advice: [
        'Hỏi vì sao tên chủ tài khoản khác tên seller.',
        'Xem bằng chứng sản phẩm trước khi đặt cọc.'
      ]
    },

    medium: {
      bankAccount: 'DEMO-STK-B02', bank: 'VCB', phone: 'DEMO-SDT-B02',
      social: 'https://example.com/seller-demo-b',
      chat: 'Chuyển cọc trong 10 phút giúp mình, có khách khác đang hỏi. Mình gửi proof sau.',
      product: 'Photocard bản giới hạn', price: '550000', market: '850000',
      productLink: 'https://example.com/shieldpay-demo/product-b',
      factors: [
        { cat: 'chat',   short: 'Seller giục đặt cọc trong 10 phút',  note: 'Yêu cầu đặt cọc trong 10 phút (mẫu)',           points: 20, sev: 'warn' },
        { cat: 'bank',   short: 'Thông tin nhận tiền không nhất quán', note: 'Không nhất quán trong tình huống hư cấu',       points: 16, sev: 'bad'  },
        { cat: 'price',  short: 'Giá thấp hơn nhiều so với tham khảo', note: 'Chênh lệch lớn trong bộ giá giả lập',           points: 10, sev: 'warn' },
        { cat: 'social', short: 'Chưa xác minh được trang seller',     note: 'Chưa có nguồn xác minh độc lập trong demo',     points: 0,  sev: 'neutral' },
        { cat: 'image',  short: 'Chưa xác minh được nguồn ảnh',        note: 'Ảnh chưa được xác minh, không suy luận thật/AI', points: 0,  sev: 'neutral' }
      ],
      advice: [
        'Yêu cầu thêm bằng chứng và xác minh người nhận tiền.',
        'Tạm hoãn chuyển khoản đến khi làm rõ.'
      ]
    },

    high: {
      bankAccount: 'DEMO-STK-C03', bank: 'TCB', phone: 'DEMO-SDT-C03',
      social: 'https://example.com/seller-demo-c',
      chat: 'PHẢI chuyển đủ tiền trong 5 phút mới giữ được hàng. Không có thời gian gửi proof.',
      product: 'Vé concert bản giới hạn', price: '400000', market: '1100000',
      productLink: 'https://example.com/shieldpay-demo/product-c',
      factors: [
        { cat: 'bank',   short: 'STK từng bị báo cáo',                  note: 'Có báo cáo đã gán nhãn trong bộ dữ liệu HƯ CẤU', points: 40, sev: 'bad'  },
        { cat: 'chat',   short: 'Bị giục chuyển tiền trong 5 phút',     note: 'Bị thúc giục chuyển khoản trong 5 phút (mẫu)',   points: 20, sev: 'warn' },
        { cat: 'social', short: 'Thông tin tài khoản không nhất quán',  note: 'Chi tiết tài khoản trong tình huống hư cấu',     points: 12, sev: 'bad'  },
        { cat: 'image',  short: 'Ảnh có dấu hiệu trùng nguồn khác',     note: 'Giả lập cảnh báo ảnh trùng nguồn, chưa có phát hiện thật', points: 10, sev: 'warn' },
        { cat: 'price',  short: 'Giá thấp bất thường so với tham khảo', note: '400.000đ so với giá tham khảo 1.100.000đ (mẫu)', points: 0,  sev: 'neutral' }
      ],
      advice: [
        'Chưa chuyển tiền khi chưa xác minh độc lập.',
        'Kiểm tra lại tài khoản, nguồn ảnh và điều kiện giao dịch.'
      ]
    }
  };
  static MEDIA_KEYS = {
    media:           ['mediaInput',       'mediaPreview'],
    fullChatFile:    ['fullChatFile',     'fullChatPreview'],
    fullProductFile: ['fullProductFile',  'fullProductPreview'],
    proof:           ['proofFile',        'proofPreview']
  };

  mode = 'bank';
  sampleKey = null;            // bộ mẫu đang chọn: 'low' | 'medium' | 'high' | null
  currentResult = null;
  currentSavedId = null;
  selectedSavedId = null;
  rating = 0;
  dbPromise = null;
  activeFiles = {};            // chỉ nằm trong bộ nhớ cho đến khi người dùng bấm lưu
  detailObjectUrls = [];       // giải phóng URL tạm khi đổi hồ sơ
  toastTimeout = null;

  constructor() {
    // Đang sửa thì câu báo lỗi cũ không còn đúng.
    Ui.$('checkForm').addEventListener('input', () => this.cleanError());

    // Cửa sổ tiện ích vừa lưu hoặc xóa hồ sơ: trang chính đọc lại.
    SP.refreshSaved = () => { this.updateCounter(); if (SP.current() === 'da-luu') this.showSavedList(); };

    this.$$('[data-method]').forEach(btn => btn.addEventListener('click', () => this.setMode(btn.dataset.method)));

    Ui.$('fullForm').addEventListener('input', () => this.syncGroups());

    Ui.$('fullForm').addEventListener('change', () => this.syncGroups());

    Ui.$('pasteBtn').addEventListener('click', async () => {
      try {
        Ui.$('singleValue').value = await navigator.clipboard.readText();
        this.toast('Đã dán.');
      } catch (e) {
        this.toast('Nhấn Ctrl+V để dán nếu trình duyệt chưa cho phép.');
      }
    });

    for (const [key, [inputId]] of Object.entries(QuickCheck.MEDIA_KEYS)) {
      Ui.$(inputId).addEventListener('change', event => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > QuickCheck.MAX_FILE_BYTES) {
          event.target.value = '';
          this.toast('Tệp quá lớn. Tối đa 8 MB.');
          return;
        }
        if (key === 'proof' && !file.type.startsWith('image/')) {
          event.target.value = '';
          this.toast('Minh chứng chỉ nhận ảnh.');
          return;
        }
        this.setMedia(key, { kind: 'user', name: file.name, mime: file.type || 'application/octet-stream', size: file.size, file });
      });
    }

    Ui.$('checkForm').addEventListener('submit', event => {
      event.preventDefault();
      this.cleanError();
      const data = this.readData();
      const error = this.validate(data);
      if (error) {
        this.showError(error);
        return;
      }
      this.showResult(data);
    });

    Ui.$('editCheck').addEventListener('click', () => this.nav('home'));

    Ui.$('saveBtn').addEventListener('click', () => {
      if (this.currentSavedId) {
        this.nav('saved');
        this.showSavedDetail(this.currentSavedId);
      } else {
        Ui.$('saveDialog').showModal();
      }
    });

    Ui.$('cancelSave').addEventListener('click', () => Ui.$('saveDialog').close());

    Ui.$('confirmSave').addEventListener('click', () => this.saveCurrent());

    Ui.$('savedBack').addEventListener('click', () => this.showSavedList());

    Ui.$('emptyBack').addEventListener('click', () => this.nav('home'));

    Ui.$('markSuccess').addEventListener('click', () => {
      Ui.$('successPanel').hidden = false;
      Ui.$('successPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    Ui.$('markSuspect').addEventListener('click', () => this.openScam());

    Ui.$('markPending').addEventListener('click', () => this.markPending());

    Ui.$('confirmSuccess').addEventListener('click', () => this.markSuccess());

    Ui.$('deleteSaved').addEventListener('click', () => Ui.$('deleteDialog').showModal());

    Ui.$('cancelDelete').addEventListener('click', () => Ui.$('deleteDialog').close());

    Ui.$('confirmDelete').addEventListener('click', () => this.deleteSelected());

    this.$$('[data-star]').forEach(btn => btn.addEventListener('click', () => {
      this.rating = Number(btn.dataset.star);
      this.updateStars();
    }));

    Ui.$('ratingSubmit').addEventListener('click', () => this.saveRating());

    Ui.$('newCheck').addEventListener('click', () => this.doReset());

    Ui.$('copyResult').addEventListener('click', () => this.copyResult());

    SP.toast = message => this.toast(message);

    SP.hasResult = () => Boolean(this.currentResult);

    SP.showSavedList = () => this.showSavedList();

    SP.loadRecords = () => this.loadRecords();

    SP.SCENARIOS = QuickCheck.SCENARIOS;

    SP.signed = n => this.signed(n);

    this.setMode('bank');

    this.updateStars();

    this.updateCounter();
  }

  $$(selector) { return Array.from(document.querySelectorAll(selector)); }

  assetUrl(path) { return path; }

  toast(message) {
    const el = Ui.$('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => { el.hidden = true; }, 3000);
  }

  showError(message) {
    const el = Ui.$('formError');
    el.textContent = message;
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  cleanError() { Ui.$('formError').hidden = true; }

  nav(to) { SP.go({ home: 'kiem-tra', result: 'ket-qua', saved: 'da-luu' }[to]); }

  signed(n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; }

  levelOf(score) {
    if (score === null || score === undefined) return 'unknown';
    return score >= 65 ? 'high' : score >= 30 ? 'medium' : 'low';
  }

  formatDate(t) {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(t);
  }

  setMode(next) {
    // Nút chọn ngân hàng vẽ lại sau khi các ô được đặt lại.
    queueMicrotask(SP.syncBanks);
    const previous = this.mode;
    this.mode = next;
    this.cleanError();

    this.$$('.method').forEach(btn => {
      const on = btn.dataset.method === next;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    const single = next in QuickCheck.MODES;
    const media = next === 'chat' || next === 'image';

    Ui.$('singleForm').hidden = !single;
    Ui.$('mediaForm').hidden = !media;
    Ui.$('priceForm').hidden = next !== 'price';
    Ui.$('fullForm').hidden = next !== 'full';

    if (single) {
      Ui.$('singleLabel').textContent = QuickCheck.MODES[next].label;
      Ui.$('singleValue').placeholder = QuickCheck.MODES[next].placeholder;
      Ui.$('singleBankExtra').hidden = next !== 'bank';
      if (previous !== next) {
        Ui.$('singleValue').value = '';
        Ui.$('singleBank').value = '';
      }
    }

    if (media) {
      Ui.$('mediaLabel').textContent = next === 'chat' ? 'Ảnh chụp tin nhắn' : 'Ảnh hoặc video seller gửi';
      Ui.$('mediaDropText').textContent = next === 'chat' ? 'Chọn ảnh' : 'Chọn ảnh hoặc video';
      Ui.$('mediaInput').accept = next === 'chat'
        ? 'image/png,image/jpeg,image/webp'
        : 'image/png,image/jpeg,image/webp,video/mp4,video/webm';
      Ui.$('textWrap').hidden = next !== 'chat';
      if (previous !== next) this.setMedia('media', null);
    }
  }

  // Dấu ✓ trên nhóm đã có dữ liệu (chế độ Nhập nhiều mục)
  syncGroups() {
    this.$$('#fullForm .fieldgroup').forEach(group => {
      const typed = Array.from(group.querySelectorAll('input:not([type=file]),textarea,select'))
        .some(n => n.value.trim() !== '');
      const attached = Array.from(group.querySelectorAll('.media-preview')).some(p => !p.hidden);
      group.querySelector('.gcheck').hidden = !(typed || attached);
    });
  }

  setMedia(which, value) {
    const [inputId, previewId] = QuickCheck.MEDIA_KEYS[which];
    const preview = Ui.$(previewId);

    if (this.activeFiles[which]?.objectUrl) URL.revokeObjectURL(this.activeFiles[which].objectUrl);
    this.activeFiles[which] = value;
    preview.replaceChildren();

    if (!value) {
      preview.hidden = true;
      this.syncGroups();
      return;
    }

    const caption = document.createElement('b');
    caption.textContent = (value.kind === 'sample' ? 'Mẫu: ' : '') + value.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'removebtn';
    remove.textContent = 'Bỏ';
    remove.addEventListener('click', () => this.setMedia(which, null));

    preview.append(caption, remove);

    let url = null;
    if (value.kind === 'sample') {
      url = this.assetUrl(value.path);
    } else if (value.file) {
      url = URL.createObjectURL(value.file);
      value.objectUrl = url;
    }

    if (url) {
      const node = value.mime.startsWith('video/') ? document.createElement('video') : document.createElement('img');
      node.src = url;
      if (node.tagName === 'VIDEO') {
        node.controls = true;
        node.muted = true;
        node.playsInline = true;
      } else {
        node.alt = 'Xem trước';
      }
      preview.appendChild(node);
    }

    preview.hidden = false;
    if (Ui.$(inputId)) Ui.$(inputId).value = '';
    this.syncGroups();
  }

  isUrl(value) {
    try {
      const u = new URL(value);
      return (u.protocol === 'https:' || u.protocol === 'http:') && Boolean(u.hostname);
    } catch (e) {
      return false;
    }
  }

  numberValue(value) { return String(value || '').replace(/[^0-9]/g, ''); }

  normalize(v) { return String(v || '').trim(); }

  readData() {
    const values = {};
    const categories = new Set();

    const add = (key, val, cat) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        values[key] = String(val).trim();
        categories.add(cat);
      }
    };

    const attachments = {};
    const put = (key, cat) => {
      if (this.activeFiles[key]) {
        attachments[key] = { ...this.activeFiles[key] };
        delete attachments[key].objectUrl;
        categories.add(cat);
      }
    };

    if (this.mode === 'full') {
      add('bankAccount', Ui.$('fullBankAccount').value, 'bank');
      if (values.bankAccount) add('bank', SP.readBank('fullBank'), 'bank');
      add('phone', Ui.$('fullPhone').value, 'phone');
      add('social', Ui.$('fullSocial').value, 'social');
      add('chat', Ui.$('fullChat').value, 'chat');
      put('fullChatFile', 'chat');
      put('fullProductFile', 'image');
      add('productLink', Ui.$('fullProductLink').value, 'image');
      add('product', Ui.$('fullProduct').value, 'price');
      add('price', Ui.$('fullPrice').value, 'price');
      add('market', Ui.$('fullMarket').value, 'price');

    } else if (this.mode === 'chat') {
      add('chat', Ui.$('textInput').value, 'chat');
      put('media', 'chat');

    } else if (this.mode === 'image') {
      put('media', 'image');

    } else if (this.mode === 'price') {
      add('product', Ui.$('productInput').value, 'price');
      add('price', Ui.$('priceInput').value, 'price');
      add('market', Ui.$('marketInput').value, 'price');

    } else if (this.mode === 'bank') {
      add('bankAccount', Ui.$('singleValue').value, 'bank');
      if (values.bankAccount) add('bank', SP.readBank('singleBank'), 'bank');

    } else if (this.mode === 'phone') {
      add('phone', Ui.$('singleValue').value, 'phone');

    } else {
      add('social', Ui.$('singleValue').value, 'social');
    }

    return { values, attachments, categories: [...categories] };
  }

  validate(input) {
    const { values, attachments } = input;

    if (!Object.keys(values).length && !Object.keys(attachments).length) {
      return 'Hãy nhập thông tin.';
    }
    if (values.social && !this.isUrl(values.social)) return 'Link chưa hợp lệ. Link cần bắt đầu bằng https://';
    if (values.bankAccount && !/^([0-9]{7,20}|DEMO-STK-[A-Z0-9]+)$/i.test(values.bankAccount)) return 'Số tài khoản cần 7–20 chữ số.';
    if (values.phone && !/^(\+?\d[\d\s.-]{8,18}|DEMO-SDT-[A-Z0-9]+)$/i.test(values.phone)) return 'Số điện thoại chưa đúng định dạng.';
    if (values.productLink && !this.isUrl(values.productLink)) return 'Link ảnh/video chưa hợp lệ.';
    if (values.price && Number(this.numberValue(values.price)) <= 0) return 'Giá seller đưa ra phải lớn hơn 0.';
    if (values.market && Number(this.numberValue(values.market)) <= 0) return 'Giá bạn biết chưa hợp lệ.';
    return '';
  }

  // Chỉ dữ liệu trùng khớp hoàn toàn với bộ mẫu đang chọn mới được chấm điểm.
  sampleMatches(input) {
    if (!this.sampleKey) return false;
    const sc = QuickCheck.SCENARIOS[this.sampleKey];
    let seen = 0;

    for (const [key, val] of Object.entries(input.values)) {
      const expected = sc[key];
      if (!expected) return false;
      const same = key === 'price' || key === 'market'
        ? this.numberValue(val) === this.numberValue(expected)
        : this.normalize(val) === this.normalize(expected);
      if (!same) return false;
      seen++;
    }

    for (const media of Object.values(input.attachments)) {
      if (media.kind !== 'sample' || media.scenario !== this.sampleKey) return false;
      seen++;
    }
    return seen > 0;
  }

  summarizeInput(data) {
    const v = data.values;
    if (v.social) return v.social;
    if (v.bankAccount) return 'STK ' + v.bankAccount + (v.bank ? ' · ' + SP.bankName(v.bank) : '');
    if (v.phone) return v.phone;
    if (v.product) return v.product + (v.price ? ' · ' + v.price + 'đ' : '');
    if (v.chat) return 'Nội dung chat đã nhập';
    const files = Object.values(data.attachments);
    if (files.length) return files.map(x => x.name).join(', ');
    return 'Hồ sơ kiểm tra';
  }

  constructResult(data) {
    const demo = this.sampleMatches(data);
    const cats = new Set(data.categories);
    let factors = [];
    let score = null;

    if (demo) {
      const sc = QuickCheck.SCENARIOS[this.sampleKey];
      factors = sc.factors.filter(f => cats.has(f.cat)).map(f => ({ ...f }));
      if (!factors.length) {
        factors = [{ short: 'Chưa có dấu hiệu nào trong dữ liệu mẫu', note: '', points: 0, sev: 'good' }];
      }
      score = Math.max(0, Math.min(100, factors.reduce((sum, f) => sum + f.points, 0)));
    } else {
      factors = [
        { short: 'Chưa có nguồn đối chiếu để chấm điểm', note: 'Bấm Chấm điểm đầy đủ để tính.', points: null, sev: 'neutral' },
        { short: 'Chưa có điểm không có nghĩa là an toàn', note: '', points: null, sev: 'neutral' }
      ];
    }

    return {
      mode: this.mode,
      scenario: this.sampleKey,
      demo,
      score,
      factors,
      data,
      scope: [...cats],
      createdAt: Date.now(),
      target: this.summarizeInput(data),
      advices: demo
        ? QuickCheck.SCENARIOS[this.sampleKey].advice
        : ['Tự đối chiếu qua nguồn đáng tin trước khi chuyển tiền.']
    };
  }

  renderResult() {
    if (!this.currentResult) return;
    const r = this.currentResult;
    const level = this.levelOf(r.score);

    // Màu đèn giao thông cho toàn trang kết quả
    for (const key of Object.keys(QuickCheck.LEVELS)) {
      Ui.$('page-result').classList.toggle('lvl-' + key, key === level);
      Ui.$('scoreCard').classList.toggle('lvl-' + key, key === level);
    }

    Ui.$('targetSummary').textContent = r.target;
    Ui.$('scoreValue').textContent = r.score === null ? '—' : String(r.score);
    Ui.$('barFill').style.width = r.score === null ? '0%' : r.score + '%';
    Ui.$('scoreStatus').textContent = QuickCheck.LEVELS[level].name;
    Ui.$('verdict').textContent = QuickCheck.LEVELS[level].verdict;

    // Phạm vi đã kiểm tra
    const chips = Ui.$('coverageChips');
    chips.replaceChildren();
    for (const cat of r.scope) {
      const chip = document.createElement('span');
      chip.textContent = QuickCheck.CAT_SHORT[cat] || cat;
      chips.append(chip);
    }

    // Trọng điểm = yếu tố cộng nhiều điểm nhất
    const items = r.factors.map((f, i) => ({ ...f, i }));
    const top = items.filter(f => f.points > 0).sort((a, b) => b.points - a.points || a.i - b.i)[0] || null;
    const rest = items
      .filter(f => f !== top)
      .sort((a, b) => (b.points ?? -999) - (a.points ?? -999) || a.i - b.i);

    Ui.$('focusBox').hidden = !top;
    if (top) {
      Ui.$('focusText').textContent = top.short;
      Ui.$('focusPoints').textContent = this.signed(top.points);
    }

    Ui.$('factorBox').hidden = rest.length === 0;
    Ui.$('factorTitle').textContent = top ? 'Các yếu tố khác' : 'Lý do';

    const list = Ui.$('factorList');
    list.replaceChildren();
    for (const f of rest) {
      const li = document.createElement('li');

      const dot = document.createElement('span');
      dot.className = 'dot ' + (f.sev === 'good' || f.sev === 'warn' || f.sev === 'bad' ? f.sev : '');

      const text = document.createElement('span');
      text.className = 'txt';
      text.textContent = f.short;

      li.append(dot, text);

      if (f.points) {
        const pts = document.createElement('span');
        pts.className = 'p ' + (f.points > 0 ? 'plus' : 'minus');
        pts.textContent = this.signed(f.points);
        li.append(pts);
      }
      list.append(li);
    }

    // Nên làm gì
    const advice = Ui.$('adviceList');
    advice.replaceChildren();
    for (const text of r.advices) {
      const li = document.createElement('li');
      li.textContent = text;
      advice.append(li);
    }

    SP.renderSelfChecks(r);

    // Cách tính điểm (thu gọn)
    if (r.demo) {
      const terms = r.factors.filter(f => f.points).map(f => this.signed(f.points));
      const sum = r.factors.reduce((a, f) => a + f.points, 0);
      Ui.$('scoreFormula').textContent =
        'Điểm = ' + (terms.length ? terms.join(' ') : '0') + ' = ' + sum +
        (sum !== r.score ? ' → giữ trong khoảng 0–100: ' + r.score : '') +
        '. Chỉ áp dụng cho dữ liệu mẫu.';
    } else {
      Ui.$('scoreFormula').textContent = 'Chưa chấm điểm vì chưa có nguồn đối chiếu thật.';
    }

    Ui.$('saveBtn').querySelector('span').textContent = this.currentSavedId ? 'Đã lưu · Mở hồ sơ' : 'Lưu hồ sơ';
    Ui.$('ratingComment').value = '';
    Ui.$('page-result').querySelector('.rate').open = false;
    this.rating = 0;
    this.updateStars();
  }

  showResult(data) {
    this.currentResult = this.constructResult(data);
    this.currentSavedId = null;
    this.renderResult();
    this.nav('result');
  }

  updateStars() {
    this.$$('[data-star]').forEach(btn => {
      const n = Number(btn.dataset.star);
      btn.classList.toggle('on', n <= this.rating);
      btn.textContent = n <= this.rating ? '★' : '☆';
      btn.setAttribute('aria-pressed', n === this.rating ? 'true' : 'false');
    });
    Ui.$('starChoice').textContent = this.rating ? `Bạn chọn ${this.rating}/5 sao` : 'Chọn số sao';
  }

  database() {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(QuickCheck.DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('checks')) db.createObjectStore('checks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('feedback')) db.createObjectStore('feedback', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async transact(store, verb, data) {
    const db = await this.database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, verb === 'readAll' || verb === 'get' ? 'readonly' : 'readwrite');
      const st = tx.objectStore(store);
      let req;
      if (verb === 'readAll') req = st.getAll();
      else if (verb === 'get') req = st.get(data);
      else if (verb === 'put') req = st.put(data);
      else if (verb === 'delete') req = st.delete(data);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  safeAttachment(a) {
    if (!a) return null;
    const x = { kind: a.kind, name: a.name, mime: a.mime, scenario: a.scenario || null };
    if (a.kind === 'sample') x.path = a.path;
    else if (a.file) x.file = a.file;
    return x;
  }

  savedDataSnapshot() {
    const copy = structuredClone(this.currentResult);
    const attachments = {};
    for (const [k, v] of Object.entries(copy.data.attachments)) attachments[k] = this.safeAttachment(v);
    copy.data.attachments = attachments;
    return copy;
  }

  statusName(st) {
    return st === 'success' ? 'Thành công (tự khai)'
      : st === 'suspected' ? 'Nghi bị lừa (tự khai)'
      : 'Chưa có kết quả';
  }

  async loadRecords(quiet = false) {
    try {
      const rows = await this.transact('checks', 'readAll');
      return rows.sort((a, b) => b.createdAt - a.createdAt);
    } catch (e) {
      if (!quiet) this.toast('Không đọc được dữ liệu đã lưu.');
      return [];
    }
  }

  async updateCounter() {
    const rows = await this.loadRecords(true);
    Ui.$('savedCounter').hidden = rows.length === 0;
    Ui.$('savedCounter').textContent = rows.length;
  }

  async saveCurrent() {
    if (!this.currentResult) return;
    const btn = Ui.$('confirmSave');
    btn.disabled = true;
    try {
      const result = this.savedDataSnapshot();
      const id = globalThis.crypto?.randomUUID?.() || 'saved-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      await this.transact('checks', 'put', { id, createdAt: Date.now(), updatedAt: Date.now(), status: 'pending', result, proof: null, proofNote: '' });
      this.currentSavedId = id;
      Ui.$('saveBtn').querySelector('span').textContent = 'Đã lưu · Mở hồ sơ';
      Ui.$('saveDialog').close();
      await this.updateCounter();
      if (SP.isMini) SP.tellHost({ type: 'saved' });
      this.toast('Đã lưu trên máy này.');
    } catch (e) {
      this.toast('Không lưu được: ' + (e?.message || 'hết dung lượng'));
    } finally {
      btn.disabled = false;
    }
  }

  async showSavedList() {
    this.detailObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.detailObjectUrls = [];
    Ui.$('savedListView').hidden = false;
    Ui.$('savedDetailView').hidden = true;

    const rows = await this.loadRecords();
    Ui.$('totalSaved').textContent = rows.length;
    Ui.$('successSaved').textContent = rows.filter(r => r.status === 'success').length;
    Ui.$('pendingSaved').textContent = rows.filter(r => r.status === 'pending').length;
    Ui.$('emptySaved').hidden = rows.length > 0;

    const list = Ui.$('savedList');
    list.replaceChildren();

    rows.forEach(r => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'saveditem';

      const title = document.createElement('strong');
      title.textContent = r.result?.target || 'Hồ sơ kiểm tra';

      const meta = document.createElement('div');
      meta.className = 'meta';

      const date = document.createElement('span');
      date.textContent = this.formatDate(r.createdAt);

      const score = r.result?.score ?? null;
      const level = this.levelOf(score);
      const pill = document.createElement('span');
      pill.className = 'lvlpill';
      const dot = document.createElement('span');
      dot.className = 'dot ' + ({ low: 'good', medium: 'warn', high: 'bad' }[level] || '');
      const label = document.createElement('span');
      label.textContent = score === null ? 'Chưa chấm' : score + '/100';
      pill.append(dot, label);

      meta.append(date, pill);

      const state = document.createElement('span');
      state.className = 'itemstatus';
      state.textContent = this.statusName(r.status);

      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.textContent = '›';

      node.append(title, meta, state, arrow);
      node.addEventListener('click', () => this.showSavedDetail(r.id));
      list.append(node);
    });
  }

  async showSavedDetail(id) {
    this.detailObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.detailObjectUrls = [];

    const row = await this.transact('checks', 'get', id);
    if (!row) {
      this.toast('Hồ sơ không còn tồn tại.');
      await this.showSavedList();
      return;
    }

    this.selectedSavedId = id;
    Ui.$('savedListView').hidden = true;
    Ui.$('savedDetailView').hidden = false;
    Ui.$('detailTitle').textContent = row.result?.target || 'Hồ sơ';
    Ui.$('detailDate').textContent = this.formatDate(row.createdAt);
    Ui.$('detailScore').textContent = row.result?.score === null || row.result?.score === undefined ? 'Chưa chấm' : row.result.score + '/100';
    Ui.$('detailStatus').textContent = this.statusName(row.status);
    Ui.$('successPanel').hidden = true;

    const detail = Ui.$('detailFields');
    detail.replaceChildren();

    const addRow = (name, value) => {
      const item = document.createElement('div');
      item.className = 'detailrow';
      const lab = document.createElement('span');
      lab.textContent = name;
      const text = document.createElement('b');
      text.textContent = value;
      item.append(lab, text);
      detail.append(item);
    };

    const addMediaPreview = file => {
      if (!file) return;
      let url = null;
      if (file.kind === 'sample') {
        url = this.assetUrl(file.path);
      } else if (file.file) {
        url = URL.createObjectURL(file.file);
        this.detailObjectUrls.push(url);
      }
      if (!url) return;

      const block = document.createElement('div');
      block.className = 'saved-attachment';
      const desc = document.createElement('small');
      desc.textContent = file.name + ' · chưa xác minh';
      const preview = file.mime?.startsWith('video/') ? document.createElement('video') : document.createElement('img');
      preview.src = url;
      if (preview.tagName === 'VIDEO') {
        preview.controls = true;
        preview.muted = true;
        preview.playsInline = true;
      } else {
        preview.alt = 'Tệp đã lưu';
      }
      block.append(desc, preview);
      detail.append(block);
    };

    const data = row.result?.data || { values: {}, attachments: {} };
    const values = data.values || {};

    for (const [key, val] of Object.entries(values)) addRow(QuickCheck.FIELD_NAMES[key] || key, key === 'bank' ? SP.bankName(val) : val);

    for (const [key, file] of Object.entries(data.attachments || {})) {
      addRow(QuickCheck.FIELD_NAMES[key] || key, file.name + (file.kind === 'sample' ? ' (mẫu)' : ''));
      addMediaPreview(file);
    }

    if (!Object.keys(values).length && !Object.keys(data.attachments || {}).length) addRow('Thông tin', 'Không có dữ liệu');

    if (row.proof) {
      addRow('Minh chứng', row.proof.name + ' (chưa kiểm duyệt)');
      addMediaPreview(row.proof);
    }
    if (row.proofNote) addRow('Ghi chú', row.proofNote);

    window.scrollTo(0, 0);
  }

  async updateStatus(status, proof = null, note = '') {
    const row = await this.transact('checks', 'get', this.selectedSavedId);
    if (!row) return;
    row.status = status;
    row.updatedAt = Date.now();
    if (status === 'success') {
      row.proof = this.safeAttachment(proof);
      row.proofNote = note;
    }
    await this.transact('checks', 'put', row);
    await this.updateCounter();
    if (SP.isMini) SP.tellHost({ type: 'saved' });
    await this.showSavedDetail(row.id);
  }

  async markPending() {
    try {
      await this.updateStatus('pending');
      this.toast('Đã cập nhật: chưa có kết quả.');
    } catch (e) {
      this.toast('Không cập nhật được hồ sơ.');
    }
  }

  async markSuccess() {
    try {
      await this.updateStatus('success', this.activeFiles.proof || null, Ui.$('proofNote').value.trim());
      this.toast('Đã ghi nhận giao dịch thành công.');
    } catch (e) {
      this.toast('Không lưu được. Hãy thử lại.');
    }
  }

  async openScam() {
    try {
      await this.updateStatus('suspected');
      const row = await this.transact('checks', 'get', this.selectedSavedId);
      SP.openSos(row);
      this.toast('Đã ghi nhận: nghi bị lừa.');
    } catch (e) {
      this.toast('Không cập nhật được trạng thái.');
    }
  }

  async deleteSelected() {
    if (!this.selectedSavedId) return;
    try {
      await this.transact('checks', 'delete', this.selectedSavedId);
      this.selectedSavedId = null;
      Ui.$('deleteDialog').close();
      await this.updateCounter();
      if (SP.isMini) SP.tellHost({ type: 'saved' });
      await this.showSavedList();
      this.toast('Đã xóa hồ sơ khỏi máy này.');
    } catch (e) {
      this.toast('Không xóa được hồ sơ.');
    }
  }

  async saveRating() {
    if (!this.rating) {
      this.toast('Hãy chọn từ 1 đến 5 sao.');
      return;
    }
    try {
      await this.transact('feedback', 'put', {
        id: globalThis.crypto?.randomUUID?.() || 'feedback-' + Date.now(),
        createdAt: Date.now(),
        rating: this.rating,
        comment: Ui.$('ratingComment').value.trim(),
        scenario: this.currentResult?.demo ? this.currentResult.scenario : 'custom',
        mode: this.currentResult?.mode || this.mode
      });
      this.toast('Đã lưu đánh giá trên máy này.');
    } catch (e) {
      this.toast('Không lưu được đánh giá.');
    }
  }

  doReset() {
    this.currentResult = null;
    this.currentSavedId = null;
    this.sampleKey = null;
    this.$$('#checkForm input:not([type=file]),#checkForm textarea').forEach(n => { n.value = ''; });
    this.$$('#checkForm select').forEach(n => { n.value = ''; });
    for (const key of Object.keys(this.activeFiles)) this.setMedia(key, null);

    this.setMode('bank');
    this.syncGroups();
    this.nav('home');
  }

  async copyResult() {
    const r = this.currentResult;
    if (!r) return;
    const level = QuickCheck.LEVELS[this.levelOf(r.score)].name;
    const text =
      `ShieldPay, kết quả kiểm tra\n${r.target}\n` +
      `Điểm rủi ro: ${r.score ?? 'chưa đủ dữ liệu'}/100 (${level})\n` +
      r.factors.map(f => '- ' + f.short + (f.points ? ' (' + this.signed(f.points) + ')' : '')).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.toast('Đã sao chép kết quả.');
    } catch (e) {
      this.toast('Trình duyệt chưa cho phép sao chép.');
    }
  }
}

SP.quickCheck = new QuickCheck();
