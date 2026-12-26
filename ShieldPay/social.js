'use strict';

/* Kiểm tra tài khoản Facebook: chụp ảnh, gửi máy chủ đọc, người mua xác nhận, nhận kết quả.
 * Ảnh chỉ nằm trong bộ nhớ của thanh bên. Mỗi lần bấm chụp đúng một màn hình đang thấy.
 */
globalThis.ShieldPaySocial = (() => {

  const $ = id => document.getElementById(id);
  const API = globalThis.SHIELDPAY_API;
  const MAX_IMAGES = 12;
  const MAX_WIDTH = 1400;
  const MAX_HEIGHT = 12000;
  const LARGE_PNG = 4 * 1024 * 1024;       // độ dài chuỗi, quá mức này thì đổi sang JPEG
  const ASK_AFTER_DAYS = 14;
  const KEEP_DAYS = 365;

  const PHOTOS = {
    profile_top:      ['Đầu trang', 'Mở trang người bán, để thấy rõ tên và ảnh đại diện.'],
    about:            ['Giới thiệu', 'Mở mục Giới thiệu của hồ sơ.'],
    transparency:     ['Tính minh bạch của Trang', 'Mở Giới thiệu, rồi Tính minh bạch của Trang.'],
    recent_posts:     ['Bốn bài mới nhất', 'Cuộn từ trên xuống, chụp từng màn hình cho đủ bốn bài.'],
    comments:         ['Bình luận', 'Mở một bài bán hàng, chọn Tất cả bình luận.'],
    old_posts:        ['Bài cũ hơn', 'Cuộn xuống các bài cũ, tới cuối trang nếu được.'],
    official_account: ['Tài khoản chính thức', 'Khi nghi mạo danh, mở tài khoản thật rồi chụp đầu trang.']
  };
  const REQUIRED = {
    personal: ['profile_top', 'about', 'recent_posts', 'comments'],
    page:     ['profile_top', 'transparency', 'recent_posts', 'comments']
  };
  const OPTIONAL = ['old_posts', 'official_account'];

  const PROBLEMS = {
    ai_error:    'AI đang không đọc được ảnh.',
    daily_limit: 'ShieldPay đã hết lượt đọc ảnh hôm nay.',
    code_limit:  'Mã mời này đã hết lượt đọc ảnh hôm nay.'
  };
  const ANSWERS = [['yes', 'Có'], ['no', 'Không'], ['unreadable', 'Không rõ']];
  const OUTCOMES = [['received', 'Đã nhận hàng'], ['scammed', 'Bị lừa'], ['not_bought', 'Không mua']];

  let app = null;               // các hàm của app.js: nav, toast, showError, showResult
  let accountType = 'personal';
  let photos = {};              // {tên ảnh: [data URL]}
  let missingAccepted = false;  // đã được báo thiếu ảnh và vẫn muốn tiếp tục
  let reading = null;           // {link, check, questions, problem, answers}
  let running = null;           // AbortController của lượt đang đọc
  let lastShare = null;         // phần có thể lưu của kết quả đang hiện


  // ---------- Tiện ích ----------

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

  function names() { return [...REQUIRED[accountType], ...OPTIONAL]; }

  function given() { return names().filter(n => photos[n]?.length); }

  function photoCount() { return given().reduce((sum, n) => sum + photos[n].length, 0); }

  async function call(method, path, data, signal) {
    let response;
    try {
      response = await fetch(API + '/v1/social/' + path, {
        method,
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


  // ---------- Chụp và chọn ảnh ----------

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Không mở được ảnh này.'));
      image.src = url;
    });
  }

  function toUrl(canvas) {
    const png = canvas.toDataURL('image/png');
    return png.length > LARGE_PNG ? canvas.toDataURL('image/jpeg', 0.92) : png;
  }

  // Vẽ lại để ảnh về cỡ vừa đủ đọc và không còn thông tin ẩn như vị trí chụp.
  async function redraw(url, width) {
    const image = await loadImage(url);
    const scale = Math.min(1, (width || MAX_WIDTH) / image.naturalWidth, MAX_WIDTH / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    if (canvas.height > MAX_HEIGHT) throw new Error('Ảnh quá dài. Hãy cắt thành vài ảnh.');
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return toUrl(canvas);
  }

  function addPhoto(name, url) {
    (photos[name] ||= []).push(url);
    missingAccepted = false;
    renderSlots();
  }

  function hasRoom() {
    if (photoCount() < MAX_IMAGES) return true;
    app.toast(`Mỗi lượt tối đa ${MAX_IMAGES} ảnh. Hãy xóa bớt.`);
    return false;
  }

  async function capture(name) {
    if (!hasRoom()) return;
    if (!globalThis.chrome?.tabs?.captureVisibleTab) {
      app.toast('Nút chụp chỉ chạy khi cài thành Chrome Extension.');
      return;
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) {
        app.showError('Chrome chưa cho chụp thẻ này. Hãy bấm biểu tượng ShieldPay trên thanh công cụ một lần, rồi chụp lại.');
        return;
      }
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com\//i.test(tab.url)) {
        app.showError('Thẻ đang mở không phải Facebook. Hãy mở trang người bán rồi chụp.');
        return;
      }
      const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      addPhoto(name, await redraw(shot, tab.width));
      $('formError').hidden = true;
    } catch (e) {
      app.toast(/quota/i.test(e.message) ? 'Bấm hơi nhanh. Chờ một giây rồi chụp lại.' : 'Không chụp được. Hãy tải lại trang rồi thử lại.');
    }
  }

  async function pickFiles(name, files) {
    for (const file of files) {
      if (!hasRoom()) return;
      const url = URL.createObjectURL(file);
      try {
        addPhoto(name, await redraw(url));
      } catch (e) {
        app.toast(e.message);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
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

  function slot(name) {
    const [title, hint] = PHOTOS[name];
    const list = photos[name] || [];
    const box = el('div', 'slot' + (list.length ? ' done' : ''));
    box.dataset.photo = name;
    box.append(el('b', '', title), el('p', '', hint));

    if (list.length) {
      const row = el('div', 'thumbs');
      list.forEach((url, i) => {
        const label = `${title}, ảnh ${i + 1}`;
        const item = el('div', 'thumbitem');
        const cover = button('', 'Che', () => openCover(name, i));
        const remove = button('', 'Xóa', () => { list.splice(i, 1); renderSlots(); });
        cover.setAttribute('aria-label', 'Che bớt: ' + label);
        remove.setAttribute('aria-label', 'Xóa: ' + label);
        const tools = el('div', 'thumbtools');
        tools.append(cover, remove);
        item.append(thumbnail(url, label), tools);
        row.append(item);
      });
      box.append(row);
    }

    const actions = el('div', 'slotactions');
    const input = el('input', 'sronly');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/webp';
    input.addEventListener('change', () => pickFiles(name, [...input.files]));
    const pick = el('label', 'pick', 'Chọn tệp');
    pick.append(input);
    actions.append(button('secondary capture', list.length ? 'Chụp thêm' : 'Chụp màn hình này', () => capture(name)), pick);
    box.append(actions);
    return box;
  }

  function renderSlots() {
    $('requiredSlots').replaceChildren(...REQUIRED[accountType].map(slot));
    $('optionalSlots').replaceChildren(...OPTIONAL.map(slot));
    $('photoCount').textContent = `${photoCount()}/${MAX_IMAGES} ảnh`;
  }

  function setAccountType(type) {
    accountType = type;
    missingAccepted = false;
    document.querySelectorAll('[data-account]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.account === type)));
    renderSlots();
  }


  // ---------- Che bớt ảnh ----------

  const cover = { name: '', index: 0, image: null, boxes: [], start: null };

  async function openCover(name, index) {
    Object.assign(cover, { name, index, image: await loadImage(photos[name][index]), boxes: [], start: null });
    const canvas = $('coverCanvas');
    canvas.width = cover.image.naturalWidth;
    canvas.height = cover.image.naturalHeight;
    drawCover();
    $('coverDialog').showModal();
  }

  function drawCover(extra) {
    const pen = $('coverCanvas').getContext('2d');
    pen.drawImage(cover.image, 0, 0);
    pen.fillStyle = '#000';
    for (const box of extra ? [...cover.boxes, extra] : cover.boxes) pen.fillRect(...box);
  }

  function coverPoint(event) {
    const canvas = $('coverCanvas');
    const area = canvas.getBoundingClientRect();
    return [(event.clientX - area.left) * canvas.width / area.width, (event.clientY - area.top) * canvas.height / area.height];
  }

  function coverBox(event) {
    const [x, y] = coverPoint(event);
    const [a, b] = cover.start;
    return [Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)];
  }

  function bindCover() {
    const canvas = $('coverCanvas');
    canvas.addEventListener('pointerdown', e => {
      cover.start = coverPoint(e);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => { if (cover.start) drawCover(coverBox(e)); });
    canvas.addEventListener('pointerup', e => {
      if (!cover.start) return;
      cover.boxes.push(coverBox(e));
      cover.start = null;
      drawCover();
    });
    canvas.addEventListener('pointercancel', () => { cover.start = null; drawCover(); });
    $('coverUndo').addEventListener('click', () => { cover.boxes.pop(); drawCover(); });
    $('coverCancel').addEventListener('click', () => $('coverDialog').close());
    $('coverDone').addEventListener('click', () => {
      photos[cover.name][cover.index] = toUrl(canvas);
      $('coverDialog').close();
      renderSlots();
    });
  }


  // ---------- Gửi ảnh cho máy chủ đọc ----------

  function start(link) {
    const code = $('inviteCode').value.trim();
    if (!/^(https?:\/\/)?([a-z0-9-]+\.)*facebook\.com\/./i.test(link)) return app.showError('Hiện chỉ kiểm tra được link Facebook.');
    if (!photoCount()) return app.showError('Hãy chụp ít nhất một ảnh của tài khoản này.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    keep('sp-code', code);

    const missing = REQUIRED[accountType].filter(n => !photos[n]?.length);
    if (missing.length && !missingAccepted) {
      missingAccepted = true;
      return app.showError(`Còn thiếu ảnh: ${missing.map(n => PHOTOS[n][0]).join(', ')}. Hãy chụp thêm, hoặc bấm Kiểm tra lần nữa để tiếp tục khi thiếu ảnh.`);
    }
    if (!stored('sp-consent', false)) {
      $('consentDialog').dataset.link = link;
      $('consentDialog').showModal();
      return;
    }
    read(link);
  }

  async function read(link) {
    running?.abort();
    const mine = running = new AbortController();
    $('confirmLoading').hidden = false;
    $('confirmBody').hidden = true;
    app.nav('confirm');
    try {
      const sent = Object.fromEntries(given().map(n => [n, photos[n].map(url => url.slice(url.indexOf(',') + 1))]));
      const answer = await call('POST', 'read', { link, account_type: accountType, photos: sent }, mine.signal);
      if (running !== mine) return;
      // Ảnh dùng để đối chiếu phải là ảnh đã gửi, kể cả khi người mua sửa ảnh sau đó.
      reading = { link, ...answer, answers: {}, shots: Object.fromEntries(given().map(n => [n, [...photos[n]]])) };
      renderConfirm();
    } catch (e) {
      if (running !== mine || e.name === 'AbortError') return;
      app.nav('home');
      app.showError(e.message);
    }
  }

  function cancelRead() {
    running?.abort();
    running = null;
    app.nav('home');
  }


  // ---------- Xác nhận từng dấu hiệu ----------

  // Hai dấu hiệu này gồm câu của nhiều người. Tên người bình luận không được trả về.
  function quotesOf(id, quote) {
    if (!quote) return [];
    if (id !== 'many_accusers' && id !== 'similar_praise') return [quote];
    return quote.split(' / ').map((text, i) => `Người ${i + 1}: ${text}`);
  }

  function question(q) {
    const signal = reading.check.signals[q.id];
    const row = el('fieldset', 'question');
    row.append(el('legend', '', q.label));
    row.append(...quotesOf(q.id, signal.quote).map(text => el('blockquote', '', text)));

    const shots = q.photos.flatMap(n => (reading.shots[n] || []).map((url, i) => thumbnail(url, `${PHOTOS[n][0]}, ảnh ${i + 1}`)));
    if (shots.length) {
      const thumbs = el('div', 'thumbs');
      thumbs.append(...shots);
      row.append(thumbs);
    }

    const choices = el('div', 'choices');
    for (const [value, text] of ANSWERS) {
      const label = el('label');
      const input = el('input');
      input.type = 'radio';
      input.name = 'q-' + q.id;
      input.value = value;
      input.checked = reading.answers[q.id] === value;
      input.addEventListener('change', () => {
        reading.answers[q.id] = value;
        $('confirmError').hidden = true;
      });
      label.append(input, el('span', '', text));
      choices.append(label);
    }
    row.append(choices);
    return row;
  }

  function group(title, hint, questions, folded) {
    if (!questions.length) return null;
    const box = el(folded ? 'details' : 'div', 'box');
    box.append(el(folded ? 'summary' : 'div', 'boxtitle', title));
    if (hint) box.append(el('p', 'grouphint', hint));
    box.append(...questions.map(question));
    return box;
  }

  function renderConfirm() {
    const { check, questions, problem } = reading;
    const byBuyer = check.read_by === 'buyer';
    const open = questions.filter(q => q.can_answer);
    const state = q => check.signals[q.id].state;
    // Dấu hiệu nặng không được chọn sẵn, người mua phải tự bấm.
    for (const q of open) if (!(q.must_confirm && state(q) === 'yes')) reading.answers[q.id] = state(q);

    $('confirmProblem').hidden = !problem;
    if (problem) $('confirmProblem').textContent = PROBLEMS[problem] + ' Bạn có thể tự xem ảnh và chọn từng dấu hiệu. Kết quả sẽ ghi rõ là dựa trên câu trả lời của bạn.';

    const seen = open.filter(q => state(q) === 'yes');
    const unclear = open.filter(q => state(q) === 'unreadable');
    const absent = open.filter(q => state(q) === 'no');
    $('confirmGroups').replaceChildren(...[
      group('Cần bạn xác nhận', 'So câu trích với ảnh rồi chọn. AI có thể đọc nhầm.', seen.filter(q => q.must_confirm)),
      group('AI thấy trong ảnh', 'Sửa lại nếu không đúng.', seen.filter(q => !q.must_confirm)),
      byBuyer
        ? group('Bạn thấy gì trong ảnh?', '', unclear)
        : group('AI không đọc rõ', 'Nếu bạn thấy rõ trong ảnh thì chọn giúp.', unclear),
      group(`AI không thấy (${absent.length})`, 'Sửa lại nếu bạn thấy có.', absent, true)
    ].filter(Boolean));

    const closed = questions.filter(q => !q.can_answer);
    $('confirmMissing').hidden = !closed.length;
    $('confirmMissing').textContent = 'Chưa kiểm tra được vì thiếu ảnh hoặc ảnh không đọc được: ' + closed.map(q => q.label.toLowerCase()).join('; ') + '.';
    $('confirmError').hidden = true;
    $('confirmLoading').hidden = true;
    $('confirmBody').hidden = false;
    window.scrollTo(0, 0);
  }

  async function score() {
    const { check, questions, answers, link } = reading;
    const open = questions.filter(q => q.can_answer);
    const waiting = open.filter(q => !answers[q.id]);
    if (waiting.length) {
      $('confirmError').textContent = 'Hãy trả lời: ' + waiting.map(q => q.label.toLowerCase()).join('; ') + '.';
      $('confirmError').hidden = false;
      return;
    }

    const signals = {};
    for (const q of open) signals[q.id] = { state: answers[q.id], confirmed_by_buyer: true };
    const sent = {
      account_type: check.account_type,
      read_by: check.read_by,
      photos: check.photos,
      signals,
      // Dấu hiệu này có nghĩa là đã cuộn hết trang, nên người mua chọn "Có" là xác nhận cả hai.
      reached_page_end: check.reached_page_end || signals.only_recent_posts?.state === 'yes'
    };
    $('scoreNow').disabled = true;
    try {
      const result = await call('POST', 'score', sent);
      const edited = check.read_by === 'ai' ? open.filter(q => answers[q.id] !== check.signals[q.id].state).map(q => q.id) : [];
      lastShare = { check: sent, edited, level: result.label };
      for (const s of result.signals) s.quotes = check.signals[s.id].state === 'yes' ? quotesOf(s.id, check.signals[s.id].quote) : [];
      const labels = Object.fromEntries(questions.map(q => [q.id, q.label]));
      app.showResult(link, result, {
        retake: result.photos_to_retake.map(n => PHOTOS[n][0]),
        unchecked: [...result.unreadable, ...result.not_checked].map(id => labels[id])
      });
      renderShare();
    } catch (e) {
      $('confirmError').textContent = e.message;
      $('confirmError').hidden = false;
    } finally {
      $('scoreNow').disabled = false;
    }
  }


  // ---------- Xin lưu, hỏi kết cục, xóa ----------

  function records() {
    const oldest = Date.now() - KEEP_DAYS * 864e5;
    return stored('sp-records', []).filter(r => r.at > oldest);
  }

  function changeRecord(id, change) {
    keep('sp-records', records().flatMap(r => r.id !== id ? [r] : change ? [{ ...r, ...change }] : []));
    renderRecords();
  }

  function renderShare(savedId) {
    const box = $('shareBox');
    box.hidden = !lastShare;
    if (!lastShare) return;
    if (savedId) {
      box.replaceChildren(
        el('p', '', 'Đã lưu phần chấm điểm. Cảm ơn bạn.'),
        button('textbtn', 'Xóa bản ghi này', async () => { if (await remove(savedId)) box.hidden = true; })
      );
      return;
    }
    const row = el('div', 'actionrow');
    row.append(button('secondary', 'Đồng ý', share), button('secondary', 'Không', () => { box.hidden = true; }));
    box.replaceChildren(
      el('div', 'boxtitle', 'Giúp ShieldPay chấm đúng hơn?'),
      el('p', '', 'Bạn có đồng ý cho ShieldPay lưu phần chấm điểm này để cải thiện cách chấm không? Không lưu ảnh, tên hay link. Bản ghi tự xóa sau 12 tháng, và bạn xóa được bất cứ lúc nào.'),
      row
    );
  }

  async function share(event) {
    event.target.disabled = true;
    const sharing = lastShare;
    try {
      const { id } = await call('POST', 'records', { check: sharing.check, edited: sharing.edited });
      keep('sp-records', [...records(), { id, at: Date.now(), level: sharing.level, outcome: null }]);
      renderRecords();
      if (lastShare === sharing) renderShare(id);
    } catch (e) {
      event.target.disabled = false;
      app.toast(e.message);
    }
  }

  async function remove(id) {
    try {
      await call('DELETE', 'records/' + encodeURIComponent(id));
      changeRecord(id, null);
      app.toast('Đã xóa bản ghi trên máy chủ.');
      return true;
    } catch (e) {
      app.toast(e.message);
      return false;
    }
  }

  async function sendOutcome(id, outcome) {
    try {
      await call('PATCH', 'records/' + encodeURIComponent(id), { outcome });
      changeRecord(id, { outcome });
      app.toast('Cảm ơn bạn đã cho biết.');
    } catch (e) {
      if (e.status === 404) changeRecord(id, null);
      app.toast(e.message);
    }
  }

  function when(at) { return new Date(at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }); }

  function renderRecords() {
    const all = records();
    const due = all.find(r => !r.outcome && !r.later && Date.now() - r.at >= ASK_AFTER_DAYS * 864e5);
    const ask = $('outcomeAsk');
    ask.hidden = !due;
    if (due) {
      const row = el('div', 'outcomerow');
      row.append(
        ...OUTCOMES.map(([value, text]) => button('secondary', text, () => sendOutcome(due.id, value))),
        button('textbtn', 'Chưa có kết quả, đừng hỏi lại', () => changeRecord(due.id, { later: true }))
      );
      ask.replaceChildren(el('div', 'boxtitle', 'Lần mua đó thế nào?'), el('p', '', `Bạn đã kiểm tra một người bán lúc ${when(due.at)}, kết quả “${due.level}”.`), row);
    }

    $('sharedBox').hidden = !all.length;
    $('sharedList').replaceChildren(...all.map(r => {
      const row = el('div', 'sharedrow');
      const outcome = OUTCOMES.find(([value]) => value === r.outcome)?.[1] || 'Chưa có kết quả mua';
      const text = el('div');
      text.append(el('b', '', when(r.at)), el('span', '', `${r.level} · ${outcome}`));
      row.append(text, button('textbtn', 'Xóa', () => remove(r.id)));
      return row;
    }));
  }


  // ---------- Khởi động ----------

  function reset() {
    running?.abort();
    running = reading = lastShare = null;
    photos = {};
    $('inviteCode').value = stored('sp-code', '');
    $('shareBox').hidden = true;
    setAccountType('personal');
  }

  function init(functions) {
    app = functions;
    document.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', () => setAccountType(b.dataset.account)));
    bindCover();
    $('viewerClose').addEventListener('click', () => $('viewerDialog').close());
    $('consentNo').addEventListener('click', () => $('consentDialog').close());
    $('consentYes').addEventListener('click', () => {
      keep('sp-consent', true);
      $('consentDialog').close();
      read($('consentDialog').dataset.link);
    });
    $('cancelRead').addEventListener('click', cancelRead);
    $('confirmBack').addEventListener('click', () => app.nav('home'));
    $('scoreNow').addEventListener('click', score);
    reset();
    renderRecords();
  }

  function hideShare() {
    lastShare = null;
    $('shareBox').hidden = true;
  }

  return { init, start, reset, hideShare };
})();
