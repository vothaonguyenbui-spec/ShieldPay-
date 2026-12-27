'use strict';

/* Kiểm tra tài khoản Facebook: chụp ảnh, gửi máy chủ đọc, hiện kết quả, rồi người mua xác nhận hoặc sửa.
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
    old_posts:        ['Bài cũ hơn 30 ngày', 'Chụp một bài đăng hơn 30 ngày trước, thấy rõ ngày đăng.'],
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
  // Đổi nơi nhận ảnh thì đổi tên này để hỏi lại người dùng.
  const CONSENT = 'sp-consent-google';
  // Câu này hỏi về bài cũ, nên "Có" và "Không" sẽ dễ bị hiểu ngược.
  const UNCLEAR_CHOICES = { only_recent_posts: [['Có bài cũ hơn', 'no', true], ['Chỉ có bài mới', 'yes', true]] };
  const OUTCOMES = [['received', 'Đã nhận hàng'], ['scammed', 'Bị lừa'], ['not_bought', 'Không mua']];

  let app = null;               // các hàm của app.js: nav, toast, showError, showResult
  let accountType = 'personal';
  let photos = {};              // {tên ảnh: [data URL]}
  let missingAccepted = false;  // đã được báo thiếu ảnh và vẫn muốn tiếp tục
  let reading = null;           // {link, check, questions, problem, result, answers, confirmed, shots}
  let running = null;           // AbortController của lượt đang đọc
  let busy = false;             // đang chấm lại sau khi người mua sửa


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
    if (!stored(CONSENT, false)) {
      $('consentDialog').dataset.link = link;
      $('consentDialog').showModal();
      return;
    }
    read(link);
  }

  async function read(link) {
    running?.abort();
    const mine = running = new AbortController();
    app.nav('reading');
    try {
      const sent = Object.fromEntries(given().map(n => [n, photos[n].map(url => url.slice(url.indexOf(',') + 1))]));
      const answer = await call('POST', 'read', { link, account_type: accountType, photos: sent }, mine.signal);
      if (running !== mine) return;
      const answers = Object.fromEntries(answer.questions.map(q => [q.id, answer.check.signals[q.id].state]));
      // Ảnh dùng để đối chiếu phải là ảnh đã gửi, kể cả khi người mua sửa ảnh sau đó.
      reading = { link, ...answer, answers, confirmed: new Set(), shots: Object.fromEntries(given().map(n => [n, [...photos[n]]])), record: null, declined: false };
      app.showResult(link, answer.result, false);
      renderReview();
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


  // ---------- Dấu hiệu dưới kết quả, và chỗ để người mua xác nhận hoặc sửa ----------

  // Hai dấu hiệu này gồm câu của nhiều người. Tên người bình luận không được trả về.
  function quotesOf(id) {
    const quote = reading.check.signals[id].quote;
    if (!quote) return [];
    if (id !== 'many_accusers' && id !== 'similar_praise') return [quote];
    return quote.split(' / ').map((text, i) => `Người ${i + 1}: ${text}`);
  }

  // Trang không có vài dấu hiệu của hồ sơ cá nhân, nên mã dấu hiệu có thể không tồn tại.
  function edited(id) { return id in reading.answers && reading.answers[id] !== reading.check.signals[id].state; }

  function currentCheck() {
    const { check, answers, confirmed, questions } = reading;
    const signals = {};
    for (const { id } of questions) signals[id] = { state: answers[id], confirmed_by_buyer: confirmed.has(id) };
    return {
      account_type: check.account_type,
      read_by: check.read_by,
      photos: check.photos,
      signals,
      // Người mua tự chọn "Có" ở dấu hiệu này là xác nhận trang không còn bài cũ hơn.
      reached_page_end: check.reached_page_end || (edited('only_recent_posts') && answers.only_recent_posts === 'yes')
    };
  }

  // Người mua chọn lại một dấu hiệu, máy chủ chấm lại, rồi điểm và đèn đổi theo.
  async function answer(id, state, isConfirmed) {
    if (busy) return;
    const mine = reading;
    const before = { state: mine.answers[id], confirmed: new Set(mine.confirmed) };
    mine.answers[id] = state;
    if (isConfirmed) mine.confirmed.add(id); else mine.confirmed.delete(id);
    if (before.state !== state) {
      busy = true;
      try {
        const result = await call('POST', 'score', currentCheck());
        if (reading !== mine) return;
        mine.result = result;
        await app.showResult(mine.link, result, true);
        app.toast(result.level === 'insufficient' ? 'Đã sửa: ' + result.label : `Đã sửa: ${result.score}/100, ${result.label}`);
      } catch (e) {
        mine.answers[id] = before.state;
        mine.confirmed = before.confirmed;
        app.toast(e.message);
        return;
      } finally {
        busy = false;
      }
    }
    if (reading !== mine) return;
    renderReview();
    document.querySelector(`[data-signal="${id}"] button:not(.thumb)`)?.focus({ preventScroll: true });
    updateRecord();
  }

  function signalRow(q, { title, note, points, evidence, actions }) {
    const row = el('div', 'signal');
    row.dataset.signal = q.id;
    const head = el('div', 'signalhead');
    head.append(el('b', '', title || q.label));
    if (points) head.append(el('span', 'pts', '+' + points));
    row.append(head);
    if (evidence) {
      // Câu trích là của AI. Người mua tự chọn "Có" thì không có câu trích nào để dẫn.
      if (!edited(q.id)) row.append(...quotesOf(q.id).map(text => el('blockquote', '', text)));
      const thumbs = el('div', 'thumbs');
      thumbs.append(...q.photos.flatMap(n => (reading.shots[n] || []).map((url, i) => thumbnail(url, `${PHOTOS[n][0]}, ảnh ${i + 1}`))));
      row.append(thumbs);
    }
    const text = edited(q.id) ? 'Bạn đã sửa.' : note;
    if (text) row.append(el('p', 'signalnote', text));
    const tools = el('div', 'signaltools');
    tools.append(...actions.map(([label, state, isConfirmed, pressed]) => {
      const node = button('secondary', label, () => answer(q.id, state, isConfirmed));
      node.setAttribute('aria-label', `${label}: ${q.label}`);
      if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
      return node;
    }));
    if (edited(q.id)) tools.append(button('textbtn', 'Hoàn tác', () => answer(q.id, reading.check.signals[q.id].state, false)));
    if (tools.childElementCount) row.append(tools);
    return row;
  }

  function group(title, hint, rows) {
    const box = el('div', 'box');
    box.append(el('div', 'boxtitle', title));
    if (hint) box.append(el('p', 'grouphint', hint));
    box.append(...rows);
    return box;
  }

  function renderReview() {
    const { check, questions, problem, result, answers, confirmed } = reading;
    const byBuyer = check.read_by === 'buyer';
    const byId = Object.fromEntries(questions.map(q => [q.id, q]));
    const counted = new Set(result.signals.map(s => s.id));

    $('reviewProblem').hidden = !problem;
    if (problem) $('reviewProblem').textContent = PROBLEMS[problem] + ' Bạn có thể tự xem ảnh và chọn từng dấu hiệu ở dưới, điểm sẽ đổi theo câu trả lời của bạn.';

    const found = result.signals.map(s => signalRow(byId[s.id], {
      points: s.points,
      evidence: true,
      note: confirmed.has(s.id) ? 'Bạn đã xác nhận.' : s.must_confirm ? 'AI đọc được, bạn chưa xác nhận.' : '',
      actions: [['Đúng', 'yes', true, confirmed.has(s.id)], ['Sai', 'no', true]]
    }));
    const foundBox = group('Dấu hiệu phát hiện trong ảnh', found.length ? 'AI có thể đọc nhầm. Bấm Sai nếu không đúng, điểm sẽ đổi theo.' : '', found);
    if (!found.length) foundBox.append(el('p', 'grouphint', 'Không có dấu hiệu nào.'));
    $('foundBox').replaceChildren(...foundBox.childNodes);
    $('foundBox').hidden = byBuyer && !found.length;

    // Đã có từ hai người tố thì dòng "một người tố" không còn ý nghĩa.
    const rest = questions.filter(q => !counted.has(q.id) && !(q.id === 'one_accuser' && counted.has('many_accusers')));
    const unclear = rest.filter(q => q.can_answer && answers[q.id] !== 'no');
    const absent = rest.filter(q => q.can_answer && answers[q.id] === 'no');
    const closed = rest.filter(q => !q.can_answer);
    const boxes = [];
    if (unclear.length) {
      boxes.push(group(byBuyer ? 'Bạn thấy gì trong ảnh?' : 'Dấu hiệu chưa đọc rõ', byBuyer ? '' : 'Nếu bạn thấy rõ trong ảnh thì chọn giúp.',
        unclear.map(q => signalRow(q, { title: q.unclear, evidence: true, actions: UNCLEAR_CHOICES[q.id] || [['Có', 'yes', true], ['Không', 'no', true]] }))));
    }
    if (closed.length) {
      boxes.push(group('Chưa kiểm tra vì thiếu ảnh hoặc ảnh không đọc được', '', closed.map(q => signalRow(q, {
        title: q.unclear,
        note: 'Cần ảnh: ' + q.photos.filter(n => check.photos[n] !== 'ok').map(n => PHOTOS[n][0] + (OPTIONAL.includes(n) ? ' (không bắt buộc)' : '')).join(', ') + '.',
        actions: []
      }))));
    }
    if (absent.length) {
      boxes.push(group('Dấu hiệu không phát hiện trong ảnh', 'Bấm vào ảnh để xem lớn. Nếu bạn thấy có trong ảnh thì bấm Có.',
        absent.map(q => signalRow(q, { evidence: true, actions: [['Có', 'yes', true]] }))));
      boxes.at(-1).classList.add('absent');
    }
    $('reviewMore').replaceChildren(...boxes);
    $('reviewMore').hidden = false;
    renderShare();
  }

  function hideReview() {
    reading = null;
    for (const id of ['reviewProblem', 'foundBox', 'reviewMore', 'shareBox']) $(id).hidden = true;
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

  function renderShare() {
    const box = $('shareBox');
    box.hidden = reading.declined;
    if (reading.record) {
      box.replaceChildren(
        el('p', '', 'Đã lưu phần chấm điểm. Cảm ơn bạn. Nếu bạn sửa dấu hiệu, bản lưu cũng đổi theo.'),
        button('textbtn', 'Xóa bản ghi này', () => remove(reading.record))
      );
      return;
    }
    const row = el('div', 'actionrow');
    row.append(button('secondary', 'Đồng ý', share), button('secondary', 'Không', () => { reading.declined = true; box.hidden = true; }));
    box.replaceChildren(
      el('div', 'boxtitle', 'Giúp ShieldPay chấm đúng hơn?'),
      el('p', '', 'Bạn có đồng ý cho ShieldPay lưu phần chấm điểm này để cải thiện cách chấm không? Không lưu ảnh, tên hay link. Bản ghi tự xóa sau 12 tháng, và bạn xóa được bất cứ lúc nào.'),
      row
    );
  }

  function sendRecord() {
    const changed = reading.check.read_by === 'ai' ? reading.questions.filter(q => edited(q.id)).map(q => q.id) : [];
    return call('POST', 'records', { check: currentCheck(), edited: changed });
  }

  async function share(event) {
    event.target.disabled = true;
    const mine = reading;
    try {
      const { id } = await sendRecord();
      keep('sp-records', [...records(), { id, at: Date.now(), level: mine.result.label, outcome: null }]);
      mine.record = id;
      renderRecords();
      if (reading === mine) renderShare();
    } catch (e) {
      event.target.disabled = false;
      app.toast(e.message);
    }
  }

  // Người mua sửa sau khi đã đồng ý lưu: ghi bản mới rồi xóa bản cũ, để dữ liệu không bị sai.
  async function updateRecord() {
    const mine = reading;
    const old = mine.record;
    if (!old) return;
    busy = true;
    try {
      const { id } = await sendRecord();
      mine.record = id;
      changeRecord(old, { id, level: mine.result.label });
      await call('DELETE', 'records/' + encodeURIComponent(old));
    } catch (e) {
      app.toast('Chưa cập nhật được bản đã lưu trên máy chủ.');
    } finally {
      busy = false;
    }
    if (reading === mine) renderShare();
  }

  async function remove(id) {
    try {
      await call('DELETE', 'records/' + encodeURIComponent(id));
      changeRecord(id, null);
      if (reading?.record === id) {
        reading.record = null;
        reading.declined = true;
        renderShare();
      }
      app.toast('Đã xóa bản ghi trên máy chủ.');
    } catch (e) {
      app.toast(e.message);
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
    running = null;
    photos = {};
    $('inviteCode').value = stored('sp-code', '');
    hideReview();
    setAccountType('personal');
  }

  function init(functions) {
    app = functions;
    document.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', () => setAccountType(b.dataset.account)));
    bindCover();
    $('viewerClose').addEventListener('click', () => $('viewerDialog').close());
    $('consentNo').addEventListener('click', () => $('consentDialog').close());
    $('consentYes').addEventListener('click', () => {
      keep(CONSENT, true);
      $('consentDialog').close();
      read($('consentDialog').dataset.link);
    });
    $('cancelRead').addEventListener('click', cancelRead);
    reset();
    renderRecords();
  }

  return { init, start, reset, hideReview };
})();
