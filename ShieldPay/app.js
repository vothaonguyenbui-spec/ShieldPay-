'use strict';

/* ShieldPay QuickCheck v0.9 — chỉ lưu khi người dùng chủ động bấm.
 * Kiểm tra tài khoản Facebook (social.js), số điện thoại (phone.js) và tài khoản ngân hàng (bank.js) dùng máy chủ ShieldPay. Các mục khác chạy cục bộ:
 * điểm chỉ là ví dụ mô phỏng, và thông tin người dùng tự nhập không được chấm điểm.
 * KHÔNG phải công cụ xác minh người bán, phân loại lừa đảo hay phát hiện ảnh AI.
 */
(() => {

  // ---------------------------------------------------------------
  // Hằng số & dữ liệu mẫu
  // ---------------------------------------------------------------

  const $ = id => document.getElementById(id);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  const DB_NAME = 'shieldpay-quickcheck-v02';   // giữ nguyên tên để hồ sơ cũ vẫn đọc được
  const MAX_FILE_BYTES = 8 * 1024 * 1024;
  const assetUrl = path => globalThis.__INLINE_ASSETS?.[path] || path;

  const LEVELS = {
    low:     { name: 'Ít dấu hiệu',    verdict: 'Ít dấu hiệu đáng lo, vẫn nên tự kiểm tra lại.' },
    medium:  { name: 'Cần xem xét',    verdict: 'Nên làm rõ trước khi chuyển tiền.' },
    high:    { name: 'Nhiều dấu hiệu', verdict: 'Nên dừng lại, chưa chuyển tiền.' },
    unknown: { name: 'Chưa đủ dữ liệu', verdict: 'Chưa thể chấm điểm cho thông tin tự nhập.' }
  };

  // Cách kiểm tra đã có máy chủ, tên giống data-method trong sidepanel.html. Những cách còn lại vẫn là mô phỏng.
  const SERVER_CHECKS = { social: ShieldPaySocial, phone: ShieldPayPhone, bank: ShieldPayBank };

  // Điểm bắt đầu vàng và đỏ. Mục mô phỏng còn dùng mốc cũ, khi làm thật thì theo mốc của máy chủ.
  const SERVER_MARKS = [20, 45];
  const MOCK_MARKS = [30, 65];

  // Tên trường chứa thứ được kiểm tra. Ở mục Tài khoản, trường 'bank' là ngân hàng.
  const mainField = key => key === 'bank' ? 'bankAccount' : key;

  // Mức do máy chủ trả về, đổi sang màu đèn. Chưa đủ dữ liệu thì không sáng đèn nào.
  const SERVER_COLORS = { high: 'high', caution: 'medium', few_signs: 'low', none_seen: 'low', official: 'low', insufficient: 'unknown', too_new: 'unknown' };

  const CAT_SHORT = {
    bank: 'Tài khoản',
    phone: 'SĐT',
    social: 'Link người bán',
    chat: 'Tin nhắn',
    image: 'Ảnh/video',
    price: 'Giá'
  };

  const FIELD_NAMES = {
    value: 'Thông tin', bank: 'Ngân hàng', bankAccount: 'Số tài khoản', phone: 'Số điện thoại',
    social: 'Link người bán', chat: 'Nội dung chat', product: 'Tên sản phẩm', price: 'Giá bán',
    market: 'Giá tham khảo', productLink: 'Link ảnh/video',
    chatFile: 'Ảnh chat', imageFile: 'Ảnh/video',
    fullChatFile: 'Ảnh chat', fullProductFile: 'Ảnh/video sản phẩm',
    media: 'Ảnh/video'      // hồ sơ lưu từ bản cũ
  };

  const SAMPLE_MEDIA = {
    chat:    { name: 'sample-chat.svg',    path: 'assets/sample-chat.svg',    mime: 'image/svg+xml' },
    product: { name: 'sample-product.svg', path: 'assets/sample-product.svg', mime: 'image/svg+xml' },
    video:   { name: 'sample-video.mp4',   path: 'assets/sample-video.mp4',   mime: 'video/mp4' }
  };

  // Mỗi yếu tố có `short` (hiển thị trên kết quả) và `note` (mô tả đầy đủ, dùng khi sao chép).
  const SCENARIOS = {
    low: {
      bankAccount: 'DEMO-STK-A01', bank: 'MB', phone: 'DEMO-SDT-A01',
      social: 'https://example.com/seller-demo-a',
      chat: 'Bạn cọc 30% giữ hàng, nhận hàng kiểm tra rồi chuyển nốt nhé.',
      product: 'Poster có chữ ký', price: '1610000', market: '1840000',
      productLink: 'https://example.com/shieldpay-demo/product-a',
      factors: [
        { cat: 'social', short: 'Tài khoản người bán khá mới',        note: '6–24 tháng (tình huống mẫu)',                     points: 3,  sev: 'warn' },
        { cat: 'chat',   short: 'Người bán yêu cầu đặt cọc',          note: 'Đặt cọc một phần (dữ liệu mẫu)',                  points: 7,  sev: 'warn' },
        { cat: 'price',  short: 'Giá hợp lý so với giá tham khảo', note: 'Thấp hơn khoảng 13% trong bảng giá giả lập',      points: 0,  sev: 'good' },
        { cat: 'price',  short: 'Giá trị giao dịch vừa phải',      note: '1.610.000đ (mẫu)',                                points: 0,  sev: 'good' },
        { cat: 'bank',   short: 'Tên chủ STK khác tên người bán',     note: 'Không khớp trong tình huống hư cấu',              points: 10, sev: 'bad'  },
        { cat: 'chat',   short: 'Tin nhắn chưa có từ ngữ lạ',      note: 'Chưa có từ ngữ đáng chú ý theo quy tắc mẫu',      points: 0,  sev: 'good' },
        { cat: 'phone',  short: 'SĐT chưa bị báo cáo',             note: 'Chưa có báo cáo trùng trong dữ liệu hư cấu',      points: 0,  sev: 'good' },
        { cat: 'social', short: 'Từng giao dịch thành công (mẫu)', note: '9 giao dịch hoàn thành, CHỈ LÀ DỮ LIỆU MẪU',      points: -8, sev: 'good' }
      ],
      advice: [
        'Hỏi vì sao tên chủ tài khoản khác tên người bán.',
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
        { cat: 'chat',   short: 'Người bán giục đặt cọc trong 10 phút',  note: 'Yêu cầu đặt cọc trong 10 phút (mẫu)',           points: 20, sev: 'warn' },
        { cat: 'bank',   short: 'Thông tin nhận tiền không nhất quán', note: 'Không nhất quán trong tình huống hư cấu',       points: 16, sev: 'bad'  },
        { cat: 'price',  short: 'Giá thấp hơn nhiều so với tham khảo', note: 'Chênh lệch lớn trong bộ giá giả lập',           points: 10, sev: 'warn' },
        { cat: 'social', short: 'Chưa xác minh được trang người bán',     note: 'Chưa có nguồn xác minh độc lập trong bản mô phỏng',     points: 0,  sev: 'neutral' },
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


  // ---------------------------------------------------------------
  // Trạng thái
  // ---------------------------------------------------------------

  let mode = 'bank';
  let sampleKey = null;            // bộ mẫu đang chọn: 'low' | 'medium' | 'high' | null
  let reminded = '';               // câu nhắc vừa hiện, bấm Kiểm tra lần nữa thì bỏ qua
  let currentResult = null;
  let currentSavedId = null;
  let selectedSavedId = null;
  let rating = 0;
  let dbPromise = null;
  let activeFiles = {};            // chỉ nằm trong bộ nhớ cho đến khi người dùng bấm lưu
  let detailObjectUrls = [];       // giải phóng URL tạm khi đổi hồ sơ
  let toastTimeout = null;

  const MEDIA_KEYS = {
    chatFile:        ['chatFile',         'chatPreview'],
    imageFile:       ['imageFile',        'imagePreview'],
    fullChatFile:    ['fullChatFile',     'fullChatPreview'],
    fullProductFile: ['fullProductFile',  'fullProductPreview'],
    proof:           ['proofFile',        'proofPreview']
  };


  // ---------------------------------------------------------------
  // Tiện ích giao diện
  // ---------------------------------------------------------------

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { el.hidden = true; }, 3000);
  }

  function showError(message) {
    const el = $('formError');
    el.textContent = message;
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function cleanError() { $('formError').hidden = true; }

  function nav(to) {
    if (to === 'result' && !currentResult) return;
    $$('.page').forEach(n => { n.hidden = n.id !== `page-${to}`; });
    $$('[data-page]').forEach(n => n.classList.toggle('active', n.dataset.page === to));
    if (to === 'saved') showSavedList();
    window.scrollTo(0, 0);
  }

  function signed(n) { return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'; }

  function levelOf(score) {
    if (score === null || score === undefined) return 'unknown';
    return score >= MOCK_MARKS[1] ? 'high' : score >= MOCK_MARKS[0] ? 'medium' : 'low';
  }

  function colorOf(result) { return result?.color || levelOf(result?.score); }

  function scoreText(result) {
    if (result?.score === null || result?.score === undefined) return result?.label || 'Chưa chấm';
    return result.score + ' điểm';
  }

  function formatDate(t) {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(t);
  }


  // ---------------------------------------------------------------
  // Màn hình nhập
  // ---------------------------------------------------------------

  function setMode(next) {
    mode = next;
    cleanError();
    for (const btn of $$('.method')) {
      const on = btn.dataset.method === next;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      $(btn.dataset.method + 'Panel').hidden = !on;
    }
    $('sampleBar').hidden = next in SERVER_CHECKS;
    $('codeWrap').hidden = !(next in SERVER_CHECKS);
    pickSample(sampleOf(readData()));
  }

  function pickSample(key) {
    sampleKey = key;
    $$('.chip').forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.sample === key)));
  }

  function sampleMedia(which, kind) {
    const m = SAMPLE_MEDIA[kind];
    setMedia(which, { kind: 'sample', name: m.name, path: m.path, mime: m.mime, size: 0, scenario: sampleKey });
  }

  // Một chạm: điền toàn bộ trường của mục mô phỏng đang chọn bằng bộ mẫu.
  function fillSample(key) {
    pickSample(key);
    cleanError();
    const sc = SCENARIOS[key];

    if (mode === 'chat') {
      $('chatText').value = sc.chat;
      sampleMedia('chatFile', 'chat');
    } else if (mode === 'image') {
      sampleMedia('imageFile', 'product');
    } else if (mode === 'price') {
      $('productInput').value = sc.product;
      $('priceInput').value = Number(sc.price).toLocaleString('vi-VN');
      $('marketInput').value = Number(sc.market).toLocaleString('vi-VN');
    } else if (mode === 'full') {
      $('fullBankAccount').value = sc.bankAccount;
      $('fullBank').value = sc.bank;
      $('fullPhone').value = sc.phone;
      $('fullSocial').value = sc.social;
      $('fullChat').value = sc.chat;
      sampleMedia('fullChatFile', 'chat');
      sampleMedia('fullProductFile', 'product');
      $('fullProductLink').value = sc.productLink;
      $('fullProduct').value = sc.product;
      $('fullPrice').value = Number(sc.price).toLocaleString('vi-VN');
      $('fullMarket').value = Number(sc.market).toLocaleString('vi-VN');
      // Thu gọn các nhóm (dấu ✓ cho biết nhóm nào đã có dữ liệu), chỉ mở nhóm đầu.
      $$('#fullPanel .fieldgroup').forEach((g, i) => { g.open = i === 0; });
    }

    syncGroups();
    toast('Đã điền mẫu ' + { low: 'A', medium: 'B', high: 'C' }[key] + '. Bấm Kiểm tra.');
  }

  // Dấu ✓ trên nhóm đã có dữ liệu (chế độ Nhập nhiều mục)
  function syncGroups() {
    $$('#fullPanel .fieldgroup').forEach(group => {
      const typed = Array.from(group.querySelectorAll('input:not([type=file]),textarea,select'))
        .some(n => n.value.trim() !== '');
      const attached = Array.from(group.querySelectorAll('.media-preview')).some(p => !p.hidden);
      group.querySelector('.gcheck').hidden = !(typed || attached);
    });
  }

  function setMedia(which, value) {
    const [inputId, previewId] = MEDIA_KEYS[which];
    const preview = $(previewId);

    if (activeFiles[which]?.objectUrl) URL.revokeObjectURL(activeFiles[which].objectUrl);
    activeFiles[which] = value;
    preview.replaceChildren();

    if (!value) {
      preview.hidden = true;
      syncGroups();
      return;
    }

    const caption = document.createElement('b');
    caption.textContent = (value.kind === 'sample' ? 'Mẫu: ' : '') + value.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'removebtn';
    remove.textContent = 'Bỏ';
    remove.addEventListener('click', () => setMedia(which, null));

    preview.append(caption, remove);

    let url = null;
    if (value.kind === 'sample') {
      url = assetUrl(value.path);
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
    if ($(inputId)) $(inputId).value = '';
    syncGroups();
  }


  // ---------------------------------------------------------------
  // Mục mô phỏng: đọc dữ liệu, kiểm tra hợp lệ, chấm điểm mẫu
  // ---------------------------------------------------------------

  function isUrl(value) {
    try {
      const u = new URL(value);
      return (u.protocol === 'https:' || u.protocol === 'http:') && Boolean(u.hostname);
    } catch (e) {
      return false;
    }
  }

  function numberValue(value) { return String(value || '').replace(/[^0-9]/g, ''); }

  function readData() {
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
      if (activeFiles[key]) {
        attachments[key] = { ...activeFiles[key] };
        delete attachments[key].objectUrl;
        categories.add(cat);
      }
    };

    if (mode === 'full') {
      add('bankAccount', $('fullBankAccount').value, 'bank');
      if (values.bankAccount) add('bank', $('fullBank').value, 'bank');
      add('phone', $('fullPhone').value, 'phone');
      add('social', $('fullSocial').value, 'social');
      add('chat', $('fullChat').value, 'chat');
      put('fullChatFile', 'chat');
      put('fullProductFile', 'image');
      add('productLink', $('fullProductLink').value, 'image');
      add('product', $('fullProduct').value, 'price');
      add('price', $('fullPrice').value, 'price');
      add('market', $('fullMarket').value, 'price');

    } else if (mode === 'chat') {
      add('chat', $('chatText').value, 'chat');
      put('chatFile', 'chat');

    } else if (mode === 'image') {
      put('imageFile', 'image');

    } else if (mode === 'price') {
      add('product', $('productInput').value, 'price');
      add('price', $('priceInput').value, 'price');
      add('market', $('marketInput').value, 'price');
    }

    return { values, attachments, categories: [...categories] };
  }

  function validate(input) {
    const { values, attachments } = input;

    if (!Object.keys(values).length && !Object.keys(attachments).length) {
      return 'Hãy nhập thông tin hoặc bấm A, B, C để dùng mẫu.';
    }
    if (values.social && !isUrl(values.social)) return 'Đây chưa phải link trang người bán. Mở trang của họ rồi chép link trên thanh địa chỉ.';
    if (values.bankAccount && !/^((?=(?:.*[0-9]){6})[0-9A-Z]{6,25}|DEMO-STK-[A-Z0-9]+)$/i.test(values.bankAccount.replace(/[\s.]|-(?=\d)/g, ''))) return 'Số tài khoản cần từ 6 đến 25 ký tự, chỉ gồm chữ số và chữ cái không dấu.';
    if (values.phone && !/^DEMO-SDT-[A-Z0-9]+$/i.test(values.phone)) {
      const { error } = ShieldPayPhoneNumber.parse(values.phone);
      if (error) return error;
    }
    if (values.productLink && !isUrl(values.productLink)) return 'Link ảnh/video chưa hợp lệ.';
    if (values.price && Number(numberValue(values.price)) <= 0) return 'Giá người bán đưa ra phải lớn hơn 0.';
    if (values.market && Number(numberValue(values.market)) <= 0) return 'Giá bạn biết chưa hợp lệ.';
    return '';
  }

  // Bộ mẫu trùng khớp với mọi thứ đã nhập, hoặc null. Chỉ khi đó mới được chấm điểm.
  function sampleOf({ values, attachments }) {
    const fields = Object.entries(values);
    const media = Object.values(attachments);
    if (!fields.length && !media.length) return null;
    const same = (name, value, expected) => name === 'price' || name === 'market' ? numberValue(value) === expected : value === expected;
    return Object.keys(SCENARIOS).find(key =>
      fields.every(([name, value]) => same(name, value, SCENARIOS[key][name])) &&
      media.every(m => m.kind === 'sample' && m.scenario === key)) || null;
  }

  function summarizeInput(data) {
    const v = data.values;
    if (v.social) return v.social;
    if (v.bankAccount) return 'STK ' + v.bankAccount + (v.bank ? ' · ' + v.bank : '');
    if (v.phone) return v.phone;
    if (v.product) return v.product + (v.price ? ' · ' + v.price + 'đ' : '');
    if (v.chat) return 'Nội dung chat đã nhập';
    const files = Object.values(data.attachments);
    if (files.length) return files.map(x => x.name).join(', ');
    return 'Hồ sơ kiểm tra';
  }

  function constructResult(data) {
    const sample = sampleOf(data);
    const demo = Boolean(sample);
    const cats = new Set(data.categories);
    let factors = [];
    let score = null;

    if (demo) {
      const sc = SCENARIOS[sample];
      factors = sc.factors.filter(f => cats.has(f.cat)).map(f => ({ ...f }));
      if (!factors.length) {
        factors = [{ short: 'Chưa có dấu hiệu nào trong dữ liệu mẫu', note: '', points: 0, sev: 'good' }];
      }
      score = Math.max(0, Math.min(100, factors.reduce((sum, f) => sum + f.points, 0)));
    } else {
      factors = [
        { short: 'Chưa có nguồn đối chiếu để chấm điểm', note: 'Mục này còn mô phỏng, chưa kết nối hệ thống tra cứu thật.', points: null, sev: 'neutral' },
        { short: 'Chưa có điểm không có nghĩa là an toàn', note: '', points: null, sev: 'neutral' }
      ];
    }

    return {
      mode,
      scenario: sample,
      demo,
      score,
      factors,
      data,
      scope: [...cats],
      createdAt: Date.now(),
      target: summarizeInput(data),
      advices: demo
        ? SCENARIOS[sample].advice
        : ['Tự đối chiếu qua nguồn đáng tin trước khi chuyển tiền.', 'Bấm A, B, C ở màn hình nhập để xem mẫu có điểm.']
    };
  }


  // ---------------------------------------------------------------
  // Màn hình kết quả
  // ---------------------------------------------------------------

  // places do shared/review.js ghép sẵn: {count, done, undone, remark}
  function placeLines(places) { return places ? [places.count, places.done, places.undone, places.remark].filter(Boolean) : []; }

  function factorRow(f) {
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
      pts.textContent = signed(f.points);
      li.append(pts);
    }
    return li;
  }

  function renderResult() {
    if (!currentResult) return;
    const r = currentResult;
    const level = colorOf(r);

    // Màu đèn giao thông cho toàn trang kết quả
    for (const key of Object.keys(LEVELS)) {
      $('page-result').classList.toggle('lvl-' + key, key === level);
      $('scoreCard').classList.toggle('lvl-' + key, key === level);
    }

    $('targetSummary').textContent = r.target;
    $('scoreValue').textContent = r.score === null ? '—' : String(r.score);
    $('barFill').style.width = r.score === null ? '0%' : r.score + '%';
    $('scoreStatus').textContent = r.label || LEVELS[level].name;
    $('verdict').textContent = r.verdict || (r.demo ? 'Dữ liệu mẫu. ' : '') + LEVELS[level].verdict;

    // Hai vạch trên dải điểm
    const [amber, red] = r.label ? SERVER_MARKS : MOCK_MARKS;
    $('scoreCard').style.setProperty('--amber', amber + '%');
    $('scoreCard').style.setProperty('--red', red + '%');
    $('markAmber').textContent = 'vàng từ ' + amber;
    $('markRed').textContent = 'đỏ từ ' + red;

    // Kết quả thật nói đã tra được mấy nơi, kết quả mô phỏng chỉ nói các mục đã nhập
    $('places').hidden = !r.places;
    $('places').replaceChildren(...placeLines(r.places).map((line, i) => {
      const node = document.createElement(i ? 'span' : 'b');
      node.textContent = line;
      return node;
    }));
    $('scope').hidden = Boolean(r.label);
    const chips = $('coverageChips');
    chips.replaceChildren();
    for (const cat of r.scope) {
      const chip = document.createElement('span');
      chip.textContent = CAT_SHORT[cat] || cat;
      chips.append(chip);
    }

    // Trọng điểm = yếu tố cộng nhiều điểm nhất
    const items = r.factors.map((f, i) => ({ ...f, i }));
    const top = items.filter(f => f.points > 0).sort((a, b) => b.points - a.points || a.i - b.i)[0] || null;
    const rest = items
      .filter(f => f !== top)
      .sort((a, b) => (b.points ?? -999) - (a.points ?? -999) || a.i - b.i);

    // Kết quả từ máy chủ có danh sách dấu hiệu riêng do shared/review.js vẽ.
    $('focusBox').hidden = !top || Boolean(r.label);
    if (top) {
      $('focusText').textContent = top.short;
      $('focusPoints').textContent = signed(top.points);
    }

    $('factorBox').hidden = rest.length === 0 || Boolean(r.label);
    $('factorTitle').textContent = top ? 'Các yếu tố khác' : 'Lý do';

    $('factorList').replaceChildren(...rest.map(factorRow));

    // Nên làm gì
    const advice = $('adviceList');
    advice.replaceChildren();
    for (const text of r.advices) {
      const li = document.createElement('li');
      const line = document.createElement('span');
      if (text.title) {
        const title = document.createElement('b');
        title.textContent = text.title + ': ';
        line.append(title);
      }
      line.append(text.title ? text.text : text);
      li.append(line);
      advice.append(li);
    }

    // Cách tính điểm (thu gọn)
    if (r.formula) {
      $('scoreFormula').textContent = r.formula;
    } else if (r.demo) {
      const terms = r.factors.filter(f => f.points).map(f => signed(f.points));
      const sum = r.factors.reduce((a, f) => a + f.points, 0);
      $('scoreFormula').textContent =
        'Điểm = ' + (terms.length ? terms.join(' ') : '0') + ' = ' + sum +
        (sum !== r.score ? ' → giữ trong khoảng 0–100: ' + r.score : '') +
        '. Chỉ áp dụng cho dữ liệu mẫu.';
    } else {
      $('scoreFormula').textContent = 'Chưa chấm điểm vì chưa có nguồn đối chiếu thật.';
    }

    $('saveBtn').querySelector('span').textContent = currentSavedId ? 'Đã lưu · Mở hồ sơ' : 'Lưu hồ sơ';
  }

  // Kết quả từ máy chủ, mức và điểm do máy chủ quyết định. key là tên cách kiểm tra, target là thứ được kiểm tra.
  // corrected: người mua vừa sửa một dấu hiệu, nên giữ nguyên chỗ đang xem và cập nhật hồ sơ đã lưu.
  async function showServerResult(key, target, result, corrected) {
    const points = result.signals.map(s => s.points);
    const next = {
      mode: key,
      scenario: null,
      demo: false,
      level: result.level,
      label: result.label,
      color: SERVER_COLORS[result.level] || 'unknown',
      verdict: result.verdict,
      score: SERVER_COLORS[result.level] === 'unknown' ? null : result.score,
      formula: result.formula || (points.length ? 'Điểm = ' + points.join(' + ') + ' = ' + points.reduce((a, b) => a + b, 0) + '. ' : 'Không có dấu hiệu nào được cộng điểm. ') +
        'Đỏ: có một dấu hiệu mạnh, hoặc từ 45 điểm với ít nhất hai dấu hiệu vừa, trong đó có người tố hoặc cảnh báo. Vàng: từ 20 điểm. ' +
        (SERVER_CHECKS[key].scoring || 'Xanh: dưới 20 điểm và đọc đủ ảnh. Thiếu ảnh hoặc không đọc rõ dấu hiệu quan trọng thì đèn không sáng.'),
      factors: result.signals.map(s => ({ cat: key, short: s.label, note: s.quote || '', points: s.points, sev: s.strength === 'strong' ? 'bad' : 'warn' })),
      data: { values: { [mainField(key)]: target }, attachments: {}, categories: [key] },
      scope: [key],
      createdAt: Date.now(),
      target,
      tag: result.tag,
      places: result.places,
      saved: result.saved,
      advices: result.advice
    };
    if (!corrected) {
      openResult(next);
      return;
    }
    currentResult = next;
    renderResult();
    if (!currentSavedId) return;
    try {
      const row = await transact('checks', 'get', currentSavedId);
      if (row) await transact('checks', 'put', { ...row, updatedAt: Date.now(), result: savedDataSnapshot() });
    } catch (e) {
      toast('Chưa cập nhật được hồ sơ đã lưu.');
    }
  }

  // Kết quả có sẵn trên máy, không cần hỏi máy chủ.
  function showLocalResult(key, target, result) {
    ShieldPayReview.stop();
    ShieldPayReview.hideReview();
    showServerResult(key, target, result, false);
  }

  function showResult(data) {
    ShieldPayReview.stop();
    ShieldPayReview.hideReview();
    openResult(constructResult(data));
  }

  function openResult(result) {
    currentResult = result;
    currentSavedId = null;
    $('resultTab').disabled = false;
    $('ratingComment').value = '';
    $('page-result').querySelector('.rate').open = false;
    rating = 0;
    updateStars();
    renderResult();
    nav('result');
    $('resultHeading').focus({ preventScroll: true });
  }

  async function readCurrentTab() {
    if (!globalThis.chrome?.tabs?.query) {
      toast('Chức năng này chỉ chạy khi cài thành Chrome Extension.');
      return null;
    }
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const url = tabs?.[0]?.url;
      if (!url || !/^https?:\/\//i.test(url)) {
        toast('Hãy bấm biểu tượng ShieldPay trên thanh công cụ một lần, rồi thử lại.');
        return null;
      }
      return url;
    } catch (e) {
      toast('Chưa có quyền lấy link tab. Hãy dán link.');
      return null;
    }
  }

  function updateStars() {
    $$('[data-star]').forEach(btn => {
      const n = Number(btn.dataset.star);
      btn.classList.toggle('on', n <= rating);
      btn.textContent = n <= rating ? '★' : '☆';
      btn.setAttribute('aria-pressed', n === rating ? 'true' : 'false');
    });
    $('starChoice').textContent = rating ? `Bạn chọn ${rating}/5 sao` : 'Chọn số sao';
  }


  // ---------------------------------------------------------------
  // Lưu cục bộ (IndexedDB) — chỉ ghi khi người dùng chủ động bấm
  // ---------------------------------------------------------------

  function database() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('checks')) db.createObjectStore('checks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('feedback')) db.createObjectStore('feedback', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function transact(store, verb, data) {
    const db = await database();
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

  function safeAttachment(a) {
    if (!a) return null;
    const x = { kind: a.kind, name: a.name, mime: a.mime, scenario: a.scenario || null };
    if (a.kind === 'sample') x.path = a.path;
    else if (a.file) x.file = a.file;
    return x;
  }

  function savedDataSnapshot() {
    const copy = structuredClone(currentResult);
    const attachments = {};
    for (const [k, v] of Object.entries(copy.data.attachments)) attachments[k] = safeAttachment(v);
    copy.data.attachments = attachments;
    return copy;
  }

  function statusName(st) {
    return st === 'success' ? 'Đã nhận đúng hàng (tự khai)'
      : st === 'suspected' ? 'Nghi bị lừa (tự khai)'
      : 'Chưa có kết quả';
  }

  async function loadRecords() {
    try {
      const rows = await transact('checks', 'readAll');
      return rows.sort((a, b) => b.createdAt - a.createdAt);
    } catch (e) {
      toast('Không đọc được dữ liệu đã lưu.');
      return [];
    }
  }

  async function updateCounter() {
    const rows = await loadRecords();
    $('savedCounter').hidden = rows.length === 0;
    $('savedCounter').textContent = rows.length;
  }

  async function saveCurrent() {
    if (!currentResult) return;
    const btn = $('confirmSave');
    btn.disabled = true;
    try {
      const result = savedDataSnapshot();
      const id = globalThis.crypto?.randomUUID?.() || 'saved-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      await transact('checks', 'put', { id, createdAt: Date.now(), updatedAt: Date.now(), status: 'pending', result, proof: null, proofNote: '' });
      currentSavedId = id;
      $('saveBtn').querySelector('span').textContent = 'Đã lưu · Mở hồ sơ';
      $('saveDialog').close();
      await updateCounter();
      toast('Đã lưu trên máy này.');
    } catch (e) {
      toast('Không lưu được: ' + (e?.message || 'hết dung lượng'));
    } finally {
      btn.disabled = false;
    }
  }

  async function showSavedList() {
    detailObjectUrls.forEach(url => URL.revokeObjectURL(url));
    detailObjectUrls = [];
    $('savedListView').hidden = false;
    $('savedDetailView').hidden = true;

    const rows = await loadRecords();
    $('totalSaved').textContent = rows.length;
    $('successSaved').textContent = rows.filter(r => r.status === 'success').length;
    $('pendingSaved').textContent = rows.filter(r => r.status === 'pending').length;
    $('emptySaved').hidden = rows.length > 0;

    const list = $('savedList');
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
      date.textContent = formatDate(r.createdAt);

      const level = colorOf(r.result);
      const pill = document.createElement('span');
      pill.className = 'lvlpill';
      const dot = document.createElement('span');
      dot.className = 'dot ' + ({ low: 'good', medium: 'warn', high: 'bad' }[level] || '');
      const label = document.createElement('span');
      label.textContent = scoreText(r.result);
      pill.append(dot, label);

      meta.append(date, pill);

      const state = document.createElement('span');
      state.className = 'itemstatus';
      state.textContent = statusName(r.status);

      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.textContent = '›';

      node.append(title, meta, state, arrow);
      node.addEventListener('click', () => showSavedDetail(r.id));
      list.append(node);
    });
  }

  async function showSavedDetail(id) {
    detailObjectUrls.forEach(url => URL.revokeObjectURL(url));
    detailObjectUrls = [];
    // Ảnh và ghi chú chọn dở ở hồ sơ trước không được theo sang hồ sơ này.
    setMedia('proof', null);
    $('proofNote').value = '';

    const row = await transact('checks', 'get', id);
    if (!row) {
      toast('Hồ sơ không còn tồn tại.');
      await showSavedList();
      return;
    }

    selectedSavedId = id;
    $('savedListView').hidden = true;
    $('savedDetailView').hidden = false;
    $('detailTitle').textContent = row.result?.target || 'Hồ sơ';
    $('detailDate').textContent = formatDate(row.createdAt);
    $('detailScore').textContent = scoreText(row.result);
    $('detailStatus').textContent = statusName(row.status);
    $('successPanel').hidden = true;
    $('scamPanel').hidden = true;

    const detail = $('detailFields');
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
        url = assetUrl(file.path);
      } else if (file.file) {
        url = URL.createObjectURL(file.file);
        detailObjectUrls.push(url);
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

    for (const [key, val] of Object.entries(values)) addRow(FIELD_NAMES[key] || key, val);
    for (const [name, text] of row.result?.saved?.facts || []) addRow(name, text);

    for (const [key, file] of Object.entries(data.attachments || {})) {
      addRow(FIELD_NAMES[key] || key, file.name + (file.kind === 'sample' ? ' (mẫu)' : ''));
      addMediaPreview(file);
    }

    if (!Object.keys(values).length && !Object.keys(data.attachments || {}).length) addRow('Thông tin', 'Không có dữ liệu');

    if (row.proof) {
      addRow('Minh chứng', row.proof.name + ' (chưa kiểm duyệt)');
      addMediaPreview(row.proof);
    }
    if (row.proofNote) addRow('Ghi chú', row.proofNote);

    showReasons(row.result);
    window.scrollTo(0, 0);
  }

  // Vì sao lúc đó ra kết quả này: dấu hiệu, link các bài tố, và đã tra được những nơi nào.
  function showReasons(result) {
    const factors = result?.factors || [];
    const links = result?.saved?.links || [];
    $('detailReasons').hidden = !factors.length && !links.length && !result?.places;
    $('detailFactors').replaceChildren(...factors.map(factorRow));
    const line = text => {
      const node = document.createElement('p');
      node.className = 'microhint';
      node.textContent = text;
      return node;
    };
    $('detailLinks').replaceChildren(
      ...(factors.length ? [] : [line('Không có dấu hiệu nào.')]),
      ...links.map(({ url, title }) => {
        const node = document.createElement('p');
        node.className = 'microhint';
        node.append(ShieldPaySources.link(url, title));
        return node;
      }),
      ...placeLines(result?.places).slice(1).map(line)
    );
  }

  async function updateStatus(status, proof = null, note = '') {
    const row = await transact('checks', 'get', selectedSavedId);
    if (!row) return;
    row.status = status;
    row.updatedAt = Date.now();
    if (status === 'success') {
      // Bấm ghi nhận lần nữa mà để trống thì giữ ảnh và ghi chú đã có.
      if (proof) row.proof = safeAttachment(proof);
      if (note) row.proofNote = note;
    }
    await transact('checks', 'put', row);
    await updateCounter();
    await showSavedDetail(row.id);
  }

  async function markPending() {
    try {
      await updateStatus('pending');
      toast('Đã cập nhật: chưa có kết quả.');
    } catch (e) {
      toast('Không cập nhật được hồ sơ.');
    }
  }

  async function markSuccess() {
    try {
      await updateStatus('success', activeFiles.proof || null, $('proofNote').value.trim());
      toast('Đã ghi nhận: đã nhận đúng hàng.');
    } catch (e) {
      toast('Không lưu được. Hãy thử lại.');
    }
  }

  // Lúc hoảng thì ba bước phải hiện ra ngay, nên không tự mở trang khác.
  async function markSuspect() {
    try {
      await updateStatus('suspected');
      toast('Đã ghi nhận: nghi bị lừa.');
    } catch (e) {
      toast('Không cập nhật được trạng thái.');
    }
    $('successPanel').hidden = true;
    $('scamPanel').hidden = false;
    $('scamPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function deleteSelected() {
    if (!selectedSavedId) return;
    try {
      await transact('checks', 'delete', selectedSavedId);
      if (currentSavedId === selectedSavedId) {
        currentSavedId = null;
        renderResult();
      }
      selectedSavedId = null;
      $('deleteDialog').close();
      await updateCounter();
      await showSavedList();
      toast('Đã xóa hồ sơ khỏi máy này.');
    } catch (e) {
      toast('Không xóa được hồ sơ.');
    }
  }

  async function saveRating() {
    if (!rating) {
      toast('Hãy chọn từ 1 đến 5 sao.');
      return;
    }
    try {
      await transact('feedback', 'put', {
        id: globalThis.crypto?.randomUUID?.() || 'feedback-' + Date.now(),
        createdAt: Date.now(),
        rating,
        comment: $('ratingComment').value.trim(),
        scenario: currentResult?.demo ? currentResult.scenario : 'custom',
        mode: currentResult?.mode || mode
      });
      toast('Đã lưu đánh giá trên máy này.');
    } catch (e) {
      toast('Không lưu được đánh giá.');
    }
  }

  // Xóa mọi thứ đã nhập ở các mục, trừ mã mời, và ở lại mục đang dùng.
  function doReset() {
    currentResult = null;
    currentSavedId = null;
    reminded = '';
    $('resultTab').disabled = true;

    const code = $('inviteCode').value;
    $('checkForm').reset();
    $('inviteCode').value = code;
    for (const key of Object.keys(activeFiles)) setMedia(key, null);
    for (const check of Object.values(SERVER_CHECKS)) check.reset();

    setMode(mode);
    syncGroups();
    ShieldPayReview.stop();
    ShieldPayReview.hideReview();
    nav('home');
  }

  // Người mua hay dán lời này vào nhóm, nên không ghi điểm và chỉ có bốn số cuối, để không thành lời tố ai.
  async function copyResult() {
    const r = currentResult;
    if (!r) return;
    const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(r.createdAt);
    const asks = r.factors.filter(f => f.points > 0).map(f => /^\p{Lu}\p{Lu}/u.test(f.short) ? f.short : f.short[0].toLowerCase() + f.short.slice(1));
    const text = [
      `ShieldPay ${r.label ? 'tra' : 'mô phỏng'} ngày ${day}: ${r.tag || r.target.replace(/\d{5,}/g, digits => '...' + digits.slice(-4))}`,
      r.places ? [r.places.done, r.places.undone].filter(Boolean).join('. ') + '.' : `Kết quả: ${r.label || LEVELS[levelOf(r.score)].name}.`,
      asks.length ? `Cần hỏi thêm: ${asks.join('; ')}.` : '',
      'Đây không phải kết luận người này lừa đảo.'
    ].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Đã sao chép kết quả.');
    } catch (e) {
      toast('Trình duyệt chưa cho phép sao chép.');
    }
  }


  // ---------------------------------------------------------------
  // Bấm Kiểm tra
  // ---------------------------------------------------------------

  /* Chạy một cách kiểm tra đã có máy chủ. check.prepare() chỉ đọc màn hình nhập và trả về một trong ba loại:
   *   {error}                    chưa kiểm tra được, kèm câu báo
   *   {target, result}           có kết quả ngay trên máy, không cần hỏi máy chủ
   *   {method, target, data, shots, consent, remind}
   *                              cần hỏi máy chủ, bốn trường đầu xem ShieldPayReview.read. consent là tên hộp hỏi đồng ý.
   *                              remind (không bắt buộc) là câu chỉ nhắc một lần, bấm Kiểm tra lần nữa thì cho qua */
  function run(key) {
    const ready = SERVER_CHECKS[key].prepare();
    if (ready.error) return showError(ready.error);
    if (ready.result) return showLocalResult(key, ready.target, ready.result);
    if (!ShieldPayTools.inviteCode()) return showError('Hãy nhập mã mời dùng thử.');
    if (ready.remind && ready.remind !== reminded) {
      reminded = ready.remind;
      return showError(ready.remind);
    }
    ShieldPayTools.withConsent(ready.consent, () => {
      ShieldPayTools.keepCode();
      ShieldPayReview.read(ready.method, ready.target, ready.data, ready.shots);
    });
  }

  // Điền hộ người dùng, và báo cho các phần khác như khi họ tự gõ.
  function fill(id, text) {
    $(id).value = text;
    for (const type of ['input', 'change']) $(id).dispatchEvent(new Event(type, { bubbles: true }));
  }


  // ---------------------------------------------------------------
  // Gắn sự kiện
  // ---------------------------------------------------------------

  $$('[data-page]').forEach(btn => btn.addEventListener('click', () => nav(btn.dataset.page)));
  $$('[data-method]').forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.method)));
  $$('[data-sample]').forEach(btn => btn.addEventListener('click', () => fillSample(btn.dataset.sample)));

  $('fullPanel').addEventListener('input', syncGroups);
  $('fullPanel').addEventListener('change', syncGroups);

  $$('[data-paste]').forEach(btn => btn.addEventListener('click', async () => {
    try {
      fill(btn.dataset.paste, await navigator.clipboard.readText());
      toast('Đã dán.');
    } catch (e) {
      $(btn.dataset.paste).focus();
      toast('Chrome chưa cho dán tự động. Nhấn ⌘V (Mac) hoặc Ctrl+V (Windows).');
    }
  }));

  $$('[data-tab]').forEach(btn => btn.addEventListener('click', async () => {
    const url = await readCurrentTab();
    if (!url) return;
    fill(btn.dataset.tab, url);
    toast('Đã lấy link trang đang mở.');
  }));

  $('sampleVideo').addEventListener('click', () => {
    if (!sampleKey) pickSample('low');
    sampleMedia('imageFile', 'video');
  });

  for (const [key, [inputId]] of Object.entries(MEDIA_KEYS)) {
    $(inputId).addEventListener('change', event => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > MAX_FILE_BYTES) {
        event.target.value = '';
        toast('Tệp quá lớn. Tối đa 8 MB.');
        return;
      }
      if (key === 'proof' && !file.type.startsWith('image/')) {
        event.target.value = '';
        toast('Minh chứng chỉ nhận ảnh.');
        return;
      }
      setMedia(key, { kind: 'user', name: file.name, mime: file.type || 'application/octet-stream', size: file.size, file });
    });
  }

  // Người dùng đang sửa thì câu báo lỗi cũ không còn đúng nữa.
  $('checkForm').addEventListener('input', cleanError);
  $('checkForm').addEventListener('click', event => { if (event.target.closest('button')) cleanError(); });
  $('checkForm').addEventListener('submit', event => {
    event.preventDefault();
    if (mode in SERVER_CHECKS) return run(mode);
    const data = readData();
    const error = validate(data);
    if (error) showError(error); else showResult(data);
  });

  $('editCheck').addEventListener('click', () => nav('home'));

  $('saveBtn').addEventListener('click', () => {
    if (currentSavedId) {
      nav('saved');
      showSavedDetail(currentSavedId);
    } else {
      $('saveDialog').showModal();
    }
  });
  $('cancelSave').addEventListener('click', () => $('saveDialog').close());
  $('confirmSave').addEventListener('click', saveCurrent);

  $('savedBack').addEventListener('click', showSavedList);
  $('emptyBack').addEventListener('click', () => nav('home'));

  $('markSuccess').addEventListener('click', () => {
    $('successPanel').hidden = false;
    $('scamPanel').hidden = true;
    $('successPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('markSuspect').addEventListener('click', markSuspect);
  $('markPending').addEventListener('click', markPending);
  $('confirmSuccess').addEventListener('click', markSuccess);

  $('deleteSaved').addEventListener('click', () => $('deleteDialog').showModal());
  $('cancelDelete').addEventListener('click', () => $('deleteDialog').close());
  $('confirmDelete').addEventListener('click', deleteSelected);

  $$('[data-star]').forEach(btn => btn.addEventListener('click', () => {
    rating = Number(btn.dataset.star);
    updateStars();
  }));
  $('ratingSubmit').addEventListener('click', saveRating);

  $('newCheck').addEventListener('click', doReset);
  $('copyResult').addEventListener('click', copyResult);


  // ---------------------------------------------------------------
  // Khởi động
  // ---------------------------------------------------------------

  const functions = { nav, toast, showError, showResult: showServerResult, showLocalResult };
  for (const part of [ShieldPayTools, ShieldPayPhotos, ...Object.values(SERVER_CHECKS), ShieldPayReview]) part.init(functions);
  // Mục nào chưa có máy chủ thì ghi rõ là mô phỏng.
  $$('.method').filter(btn => !(btn.dataset.method in SERVER_CHECKS)).forEach(btn => {
    const tag = document.createElement('small');
    tag.textContent = 'Mô phỏng';
    btn.append(tag);
  });
  setMode('bank');
  updateStars();
  updateCounter();

})();
