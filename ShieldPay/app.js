'use strict';

/* ShieldPay QuickCheck v0.13 — chỉ lưu khi người dùng chủ động bấm.
 * Tệp này lo các màn hình chung: chọn mục, hiện điểm, hồ sơ đã lưu. Mỗi cách kiểm tra nằm ở tệp riêng, xem SERVER_CHECKS.
 * KHÔNG phải công cụ xác minh người bán hay kết luận lừa đảo.
 */
(() => {

  // ---------------------------------------------------------------
  // Hằng số
  // ---------------------------------------------------------------

  const $ = id => document.getElementById(id);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  const DB_NAME = 'shieldpay-quickcheck-v02';   // giữ nguyên tên để hồ sơ cũ vẫn đọc được
  const MAX_FILE_BYTES = 8 * 1024 * 1024;
  const assetUrl = path => globalThis.__INLINE_ASSETS?.[path] || path;

  // Các cách kiểm tra, tên giống data-method trong sidepanel.html.
  const SERVER_CHECKS = {
    social: ShieldPaySocial, phone: ShieldPayPhone, bank: ShieldPayBank, chat: ShieldPayChat, price: ShieldPayPrice, image: ShieldPayImage,
    full: ShieldPayFull
  };

  // Điểm bắt đầu vàng và đỏ, giống rules.json của máy chủ. Hồ sơ mô phỏng lưu từ bản cũ dùng mốc cũ.
  const MARKS = [20, 45];
  const OLD_MARKS = [30, 65];

  // Tên trường chứa thứ được kiểm tra. Ở mục Tài khoản, trường 'bank' là ngân hàng. Ở mục Giá, trường 'price' là giá bán.
  const mainField = key => ({ bank: 'bankAccount', price: 'product', image: 'media' })[key] || key;

  // Mức do máy chủ trả về, đổi sang màu đèn. Chưa đủ dữ liệu thì không sáng đèn nào.
  const SERVER_COLORS = { high: 'high', caution: 'medium', few_signs: 'low', none_seen: 'low', official: 'low', insufficient: 'unknown', too_new: 'unknown' };

  const FIELD_NAMES = {
    value: 'Thông tin', full: 'Đã kiểm tra', bank: 'Ngân hàng', bankAccount: 'Số tài khoản', phone: 'Số điện thoại',
    social: 'Link người bán', chat: 'Nội dung chat', product: 'Tên sản phẩm', price: 'Giá bán',
    market: 'Giá tham khảo', productLink: 'Link ảnh/video',
    chatFile: 'Ảnh chat',
    fullChatFile: 'Ảnh chat', fullProductFile: 'Ảnh/video sản phẩm',
    media: 'Ảnh/video', imageFile: 'Ảnh/video'      // imageFile: hồ sơ lưu từ bản cũ
  };


  // ---------------------------------------------------------------
  // Trạng thái
  // ---------------------------------------------------------------

  let mode = 'bank';
  let reminded = '';               // câu nhắc vừa hiện, bấm Kiểm tra lần nữa thì bỏ qua
  let isInside = false;            // đang xem một mục của Nhập nhiều mục, mở từ kết quả chung
  let currentResult = null;
  let currentSavedId = null;
  let selectedSavedId = null;
  let rating = 0;
  let dbPromise = null;
  let activeFiles = {};            // chỉ nằm trong bộ nhớ cho đến khi người dùng bấm lưu
  let detailObjectUrls = [];       // giải phóng URL tạm khi đổi hồ sơ
  let toastTimeout = null;

  const MEDIA_KEYS = {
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
    return score >= OLD_MARKS[1] ? 'high' : score >= OLD_MARKS[0] ? 'medium' : 'low';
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
    ShieldPayFull.arrange(next === 'full');
  }

  function setMedia(which, value) {
    const [inputId, previewId] = MEDIA_KEYS[which];
    const preview = $(previewId);

    if (activeFiles[which]?.objectUrl) URL.revokeObjectURL(activeFiles[which].objectUrl);
    activeFiles[which] = value;
    preview.replaceChildren();

    if (!value) {
      preview.hidden = true;
      return;
    }

    const caption = document.createElement('b');
    caption.textContent = value.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'removebtn';
    remove.textContent = 'Bỏ';
    remove.addEventListener('click', () => setMedia(which, null));

    preview.append(caption, remove);

    if (value.file) {
      const url = value.objectUrl = URL.createObjectURL(value.file);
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
    for (const key of ['low', 'medium', 'high', 'unknown']) {
      $('page-result').classList.toggle('lvl-' + key, key === level);
      $('scoreCard').classList.toggle('lvl-' + key, key === level);
    }

    $('targetSummary').textContent = r.target;
    $('scoreValue').textContent = r.score === null ? '—' : String(r.score);
    $('barFill').style.width = r.score === null ? '0%' : r.score + '%';
    $('scoreStatus').textContent = r.label;
    $('verdict').textContent = r.verdict;

    // Hai vạch trên dải điểm
    const [amber, red] = MARKS;
    $('scoreCard').style.setProperty('--amber', amber + '%');
    $('scoreCard').style.setProperty('--red', red + '%');
    $('markAmber').textContent = 'vàng từ ' + amber;
    $('markRed').textContent = 'đỏ từ ' + red;

    // Đã tra được mấy nơi, là những nơi nào
    $('places').hidden = !r.places;
    $('places').replaceChildren(...placeLines(r.places).map((line, i) => {
      const node = document.createElement(i ? 'span' : 'b');
      node.textContent = line;
      return node;
    }));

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
    $('scoreFormula').textContent = r.formula;

    $('saveBtn').querySelector('span').textContent = currentSavedId ? 'Đã lưu · Mở hồ sơ' : 'Lưu hồ sơ';
  }

  // Màu và chữ của một mức, ví dụ chấm vàng "25 điểm".
  function levelPill(level, text) {
    const pill = document.createElement('span');
    pill.className = 'lvlpill';
    const dot = document.createElement('span');
    dot.className = 'dot ' + ({ low: 'good', medium: 'warn', high: 'bad' }[level] || '');
    const label = document.createElement('span');
    label.textContent = text;
    pill.append(dot, label);
    return pill;
  }

  // Kết quả từ máy chủ, mức và điểm do máy chủ quyết định. key là tên cách kiểm tra, target là thứ được kiểm tra.
  // corrected: người mua vừa sửa một dấu hiệu, nên giữ nguyên chỗ đang xem và cập nhật hồ sơ đã lưu.
  // inside: đây là một mục của Nhập nhiều mục, nên chỉ để xem và sửa. Lưu và sao chép thì làm ở kết quả chung.
  async function showServerResult(key, target, result, corrected, inside = false) {
    const points = result.signals.map(s => s.points);
    const next = {
      mode: key,
      level: result.level,
      label: result.label,
      color: SERVER_COLORS[result.level] || 'unknown',
      verdict: result.verdict,
      score: SERVER_COLORS[result.level] === 'unknown' ? null : result.score,
      formula: result.formula || (points.length ? 'Điểm = ' + points.join(' + ') + ' = ' + points.reduce((a, b) => a + b, 0) + '. ' : 'Không có dấu hiệu nào được cộng điểm. ') +
        'Đỏ: có một dấu hiệu mạnh, hoặc từ 45 điểm với ít nhất hai dấu hiệu vừa, trong đó có ' + (SERVER_CHECKS[key].direct || 'người tố hoặc cảnh báo') + '. Vàng: từ 20 điểm. ' +
        (SERVER_CHECKS[key].scoring || 'Xanh: dưới 20 điểm và đọc đủ ảnh. Thiếu ảnh hoặc không đọc rõ dấu hiệu quan trọng thì đèn không sáng.'),
      factors: [...result.signals, ...(result.light || [])].map(s => ({ cat: key, short: s.label, note: s.quote || '', points: s.points, sev: s.strength === 'strong' ? 'bad' : 'warn' })),
      data: { values: { [mainField(key)]: target }, attachments: {}, categories: [key] },
      createdAt: Date.now(),
      target,
      tag: result.tag,
      places: result.places,
      saved: result.saved,
      advices: result.advice
    };
    isInside = inside;
    $('editCheck').textContent = inside ? '← Kết quả chung' : '← Sửa thông tin';
    $('resultActions').hidden = inside;
    if (!corrected && !inside) {
      openResult(next);
      return;
    }
    currentResult = next;
    renderResult();
    if (inside && !corrected) {
      window.scrollTo(0, 0);
      $('resultHeading').focus({ preventScroll: true });
    }
    if (!currentSavedId || inside) return;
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

  function openResult(result) {
    $('resultActions').hidden = false;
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

      meta.append(date, levelPill(colorOf(r.result), scoreText(r.result)));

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
      `ShieldPay tra ngày ${day}: ${r.tag || r.target.replace(/\d{5,}/g, digits => '...' + digits.slice(-4))}`,
      r.places ? [r.places.done, r.places.undone].filter(Boolean).join('. ') + '.' : `Kết quả: ${r.label}.`,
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
    if (SERVER_CHECKS[key].run) return SERVER_CHECKS[key].run();
    const ready = SERVER_CHECKS[key].prepare();
    if (ready.error) return showError(ready.error);
    if (ready.result) return showLocalResult(key, ready.target, ready.result);
    if (!ShieldPayTools.inviteCode()) return showError('Hãy nhập mã mời dùng thử.');
    if (remindOnce(ready.remind)) return;
    ShieldPayTools.withConsent(ready.consent, () => {
      ShieldPayTools.keepCode();
      ShieldPayReview.read(ready.method, ready.target, ready.data, ready.shots);
    });
  }

  // Nhắc một lần. Trả về true khi vừa nhắc, để dừng ở đó.
  function remindOnce(text) {
    if (!text || text === reminded) return false;
    reminded = text;
    showError(text);
    return true;
  }

  // Điền hộ người dùng, và báo cho các phần khác như khi họ tự gõ.
  function fill(id, text) {
    $(id).value = text;
    for (const type of ['input', 'change']) $(id).dispatchEvent(new Event(type, { bubbles: true }));
  }


  // Mở mục Tài khoản hoặc SĐT với số lấy từ đoạn chat.
  function openCheck(key, value, bank) {
    // Đang xem một mục của Nhập nhiều mục thì điền vào nhóm cùng màn hình đó.
    if (isInside || mode === 'full') {
      ShieldPayFull.openGroup(key);
    } else {
      nav('home');
      setMode(key);
    }
    if (key === 'bank') $('bankPick').value = bank || '';
    fill(key === 'bank' ? 'bankNumber' : 'phoneNumber', value);
  }


  // ---------------------------------------------------------------
  // Gắn sự kiện
  // ---------------------------------------------------------------

  $$('[data-page]').forEach(btn => btn.addEventListener('click', () => nav(btn.dataset.page)));
  $$('[data-method]').forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.method)));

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
    run(mode);
  });

  $('editCheck').addEventListener('click', () => isInside ? ShieldPayFull.back() : nav('home'));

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

  const functions = {
    nav, setMode, toast, showError, remindOnce, run, showResult: showServerResult, showLocalResult, openCheck,
    levelPill: (level, text) => levelPill(SERVER_COLORS[level], text)
  };
  for (const part of [ShieldPayTools, ShieldPayPhotos, ...Object.values(SERVER_CHECKS), ShieldPayReview]) part.init(functions);
  setMode('bank');
  updateStars();
  updateCounter();

})();
