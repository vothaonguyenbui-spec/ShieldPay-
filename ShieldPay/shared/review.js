'use strict';

/* Gửi dữ liệu cho máy chủ đọc, hiện dấu hiệu dưới kết quả, để người mua xác nhận hoặc sửa, rồi xin lưu và hỏi kết cục.
 *
 * Mỗi cách kiểm tra đưa vào một "method":
 *   id              tên trong địa chỉ máy chủ, ví dụ 'social' cho /v1/social/read
 *   photos          {tên ảnh: [tên hiển thị, hướng dẫn]}
 *   optional        [ảnh không bắt buộc]; không cần khi words.closed để trống
 *   manyPeople      [mã dấu hiệu có câu trích gồm lời của nhiều người]
 *   hiddenBy        {mã dấu hiệu: mã hoặc [các mã] dấu hiệu khác, khi có thì ẩn dòng này}
 *   unclearChoices  {mã dấu hiệu: [[chữ trên nút, 'yes' | 'no', true]]}, dùng khi Có/Không dễ hiểu ngược
 *   extraCheck(check, editedTo)  các trường riêng gửi kèm khi chấm lại; editedTo(mã) là câu người mua đã sửa, hoặc false
 *   editInForm      true khi người mua sửa ở màn hình nhập, nên kết quả chỉ có nút quay lại đó
 *   sources()       (không bắt buộc) các phần tử cho hộp "Đã tra ở đâu", vẽ lại mỗi khi điểm đổi
 *   places(check)   [[tên nơi đã tra hoặc phần đã xem, true khi đã có kết quả]], hiện ngay dưới đèn; [] thì không hiện
 *   remark()        (không bắt buộc) một câu đứng sau danh sách đó, ví dụ có tên chủ mà chưa so được
 *   labels          (không bắt buộc) {mã dấu hiệu: tên hiển thị thay cho tên trong rules.json}
 *   tag             tên gọi ngắn không lộ cả số, ví dụ "STK ...0004, MB Bank", dùng khi sao chép và khi hỏi kết cục
 *   saved()         (không bắt buộc) {facts: [[tên, nội dung]], links: [{url, title}]} giữ thêm khi người mua bấm Lưu hồ sơ
 *   words           câu chữ khác với WORDS ở dưới, khi cách kiểm tra không dùng ảnh hay AI
 */
globalThis.ShieldPayReview = (() => {

  const { $, el, button, stored, keep, call, thumbnail } = ShieldPayTools;
  const ASK_AFTER_DAYS = 14;
  const KEEP_DAYS = 365;

  const PROBLEMS = {
    ai_error:    'AI đang không đọc được ảnh.',
    daily_limit: 'ShieldPay đã hết lượt đọc ảnh hôm nay.',
    code_limit:  'Mã mời này đã hết lượt đọc ảnh hôm nay.'
  };
  const OUTCOMES = [['received', 'Đã nhận đúng hàng'], ['scammed', 'Bị lừa'], ['not_bought', 'Không mua']];

  const WORDS = {
    reading: 'Đang đọc ảnh',
    readingNote: 'Thường mất 10 đến 30 giây.',
    found: 'Dấu hiệu phát hiện trong ảnh',
    absent: 'Dấu hiệu không phát hiện trong ảnh',
    // Để trống thì không hiện khung này, khi các chỗ còn thiếu đã được hỏi ở nơi khác.
    closed: 'Chưa kiểm tra vì thiếu ảnh hoặc ảnh không đọc được',
    need: 'Cần ảnh: ',
    privacy: 'Không lưu ảnh, tên hay link.',
    edit: 'Sửa câu trả lời',
    sources: 'Đã tra ở đâu',
    places: ['tra', 'nơi']      // thành "Mới tra được 2 trên 4 nơi.", "Đã tra: ...", "Chưa tra được: ..."
  };

  let app = null;               // các hàm của app.js: nav, toast, showError, showResult
  let reading = null;           // {method, target, check, questions, problem, result, answers, confirmed, shots}
  let waiting = Promise.resolve();   // các việc sửa và lưu đang chờ, xem inOrder


  // ---------- Gửi cho máy chủ đọc ----------

  let running = null;           // AbortController của lượt đang đọc

  // Máy chủ đang chạy vẫn giữ mã cũ sau khi cập nhật, nên hỏi trước để không chấm bằng bảng điểm cũ.
  async function checkServer(signal) {
    let version = 0;
    try {
      ({ version } = await call('POST', 'version', undefined, signal));
    } catch (e) {
      if (e.status !== 404) throw e;   // máy chủ trước khi có lệnh này trả về 404
    }
    if (version < SHIELDPAY_SERVER_VERSION) {
      throw new Error('Máy chủ ShieldPay còn chạy bản cũ. Trong Terminal, bấm Control + C, chạy lại bash run_server.sh, đợi hiện Uvicorn running rồi kiểm tra lại.');
    }
    if (version > SHIELDPAY_SERVER_VERSION) {
      throw new Error('Tiện ích ShieldPay còn là bản cũ. Hãy mở chrome://extensions, bấm nút tải lại ở ShieldPay rồi kiểm tra lại.');
    }
  }

  /* Gửi dữ liệu cho máy chủ đọc rồi hiện kết quả.
   * method  cách kiểm tra, xem "method" ở dưới
   * target  thứ được kiểm tra, ví dụ link, hiện ở đầu kết quả
   * data    nội dung gửi lên, hoặc hàm nhận AbortSignal và trả về nội dung đó khi phải tra trước; shots là ảnh đã gửi, để hiện lại ở từng dấu hiệu
   */
  async function read(method, target, data, shots) {
    running?.abort();
    const mine = running = new AbortController();
    const words = { ...WORDS, ...method.words };
    $('readingTitle').textContent = words.reading;
    $('readingNote').textContent = words.readingNote;
    app.nav('reading');
    try {
      await checkServer(mine.signal);
      const sent = typeof data === 'function' ? await data(mine.signal) : data;
      const answer = await call('POST', method.id + '/read', sent, mine.signal);
      if (running !== mine) return;
      const answers = Object.fromEntries(answer.questions.map(q => [q.id, answer.check.signals[q.id].state]));
      reading = { method, target, ...answer, answers, confirmed: new Set(), shots, record: null, declined: false };
      reading.questions = named(method, answer.questions);
      reading.result.signals = named(method, answer.result.signals);
      show(false);
      renderReview();
    } catch (e) {
      if (running !== mine || e.name === 'AbortError') return;
      app.nav('home');
      app.showError(e.message);
    }
  }

  function stop() {
    running?.abort();
    running = null;
  }

  // Tên hiển thị riêng của lượt này, ví dụ "khác tên chủ shop" khi mua của shop.
  function named(method, rows) { return rows.map(row => ({ ...row, label: method.labels?.[row.id] || row.label })); }

  // Đưa cho app.js điểm và mức của máy chủ, kèm những gì chỉ tiện ích biết.
  function show(corrected) {
    const { method, target, check, result } = reading;
    return app.showResult(method.id, target, { ...result, places: placesOf(method, check), tag: method.tag, saved: method.saved?.() }, corrected);
  }

  function placesOf(method, check) {
    const [verb, unit] = { ...WORDS, ...method.words }.places;
    const rows = method.places(check);
    if (!rows.length) return undefined;
    const names = wanted => rows.filter(([, done]) => Boolean(done) === wanted).map(([name]) => name).join(', ');
    const count = rows.filter(([, done]) => done).length;
    return {
      count: count === rows.length ? `Đã ${verb} đủ ${count} ${unit}.` : `Mới ${verb} được ${count} trên ${rows.length} ${unit}.`,
      done: count ? `Đã ${verb}: ${names(true)}` : '',
      undone: count < rows.length ? `Chưa ${verb} được: ${names(false)}` : '',
      remark: method.remark?.() || ''
    };
  }

  // Gửi các câu trả lời hiện tại đi chấm lại.
  async function rescore(mine) {
    const result = await call('POST', mine.method.id + '/score', currentCheck());
    return { ...result, signals: named(mine.method, result.signals) };
  }

  async function showRescored(mine, result) {
    mine.result = result;
    await show(true);
    app.toast(['insufficient', 'too_new'].includes(result.level) ? 'Đã sửa: ' + result.label : `Đã sửa: ${result.score} điểm, ${result.label}`);
  }


  // ---------- Dấu hiệu dưới kết quả, và chỗ để người mua xác nhận hoặc sửa ----------

  // Có dấu hiệu gồm câu của nhiều người. Tên người bình luận không được trả về.
  function quotesOf(id) {
    const quote = reading.check.signals[id].quote;
    if (!quote) return [];
    if (!reading.method.manyPeople.includes(id)) return [quote];
    return quote.split(' / ').map((text, i) => `Người ${i + 1}: ${text}`);
  }

  // Mỗi loại có bộ dấu hiệu riêng, nên mã dấu hiệu có thể không tồn tại.
  function edited(id) { return id in reading.answers && reading.answers[id] !== reading.check.signals[id].state; }

  function currentCheck() {
    const { method, check, answers, confirmed, questions } = reading;
    const signals = {};
    for (const { id } of questions) signals[id] = { state: answers[id], confirmed_by_buyer: confirmed.has(id) };
    return { read_by: check.read_by, photos: check.photos, signals, ...method.extraCheck(check, id => edited(id) && answers[id]) };
  }

  // Người mua bấm nhanh hai nút thì làm lần lượt, không bỏ lần nào. Kết quả đã đổi sang lượt khác thì bỏ qua.
  function inOrder(job) {
    const mine = reading;
    waiting = waiting.then(() => reading === mine && mine ? job(mine) : undefined).catch(e => app.toast(e.message));
    return waiting;
  }

  // Người mua chọn lại một dấu hiệu, máy chủ chấm lại, rồi điểm và đèn đổi theo.
  function answer(id, state, isConfirmed) { return inOrder(mine => change(mine, id, state, isConfirmed)); }

  async function change(mine, id, state, isConfirmed) {
    const before = { state: mine.answers[id], confirmed: new Set(mine.confirmed) };
    mine.answers[id] = state;
    if (isConfirmed) mine.confirmed.add(id); else mine.confirmed.delete(id);
    if (before.state !== state) {
      try {
        const result = await rescore(mine);
        if (reading !== mine) return;
        await showRescored(mine, result);
      } catch (e) {
        mine.answers[id] = before.state;
        mine.confirmed = before.confirmed;
        app.toast(e.message);
        return;
      }
    }
    if (reading !== mine) return;
    renderReview();
    document.querySelector(`[data-signal="${id}"] button:not(.thumb)`)?.focus({ preventScroll: true });
    await updateRecord();
  }

  // Nguồn tra cứu đổi, ví dụ người mua bỏ một bài tố không đúng: thay trạng thái dấu hiệu rồi chấm lại tại chỗ.
  // states là {mã dấu hiệu: trạng thái}, photos (không bắt buộc) là các nguồn đã xem khi có nguồn mới được trả lời.
  // Trả về false khi không chấm lại được, và khi đó giữ nguyên như cũ. Chỉ gọi bên trong inOrder.
  async function replaceSignals(states, photos = reading.check.photos) {
    const mine = reading;
    const before = { answers: mine.answers, photos: mine.check.photos };
    mine.answers = { ...before.answers, ...states };
    mine.check.photos = photos;
    try {
      const result = await rescore(mine);
      if (reading !== mine) return false;
      for (const [id, state] of Object.entries(states)) mine.check.signals[id].state = state;
      for (const q of mine.questions) if (q.id in states) q.can_answer = states[q.id] !== 'unreadable';
      await showRescored(mine, result);
    } catch (e) {
      mine.answers = before.answers;
      mine.check.photos = before.photos;
      app.toast(e.message);
      return false;
    }
    if (reading !== mine) return false;
    renderReview();
    await updateRecord();
    return true;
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
      thumbs.append(...q.photos.flatMap(n => (reading.shots[n] || []).map((url, i) => thumbnail(url, `${reading.method.photos[n][0]}, ảnh ${i + 1}`))));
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
    const { method, check, questions, problem, result, answers, confirmed } = reading;
    const byBuyer = check.read_by === 'buyer';
    const words = { ...WORDS, ...method.words };
    const buttons = list => method.editInForm ? [] : list;
    const byId = Object.fromEntries(questions.map(q => [q.id, q]));
    const counted = new Set(result.signals.map(s => s.id));

    $('reviewProblem').hidden = !problem;
    if (problem) $('reviewProblem').textContent = PROBLEMS[problem] + ' Bạn có thể tự xem ảnh và chọn từng dấu hiệu ở dưới, điểm sẽ đổi theo câu trả lời của bạn.';

    const found = result.signals.map(s => signalRow(byId[s.id], {
      points: s.points,
      evidence: true,
      note: method.editInForm ? '' : confirmed.has(s.id) ? 'Bạn đã xác nhận.' : s.must_confirm ? 'AI đọc được, bạn chưa xác nhận.' : '',
      actions: buttons([['Đúng', 'yes', true, confirmed.has(s.id)], ['Sai', 'no', true]])
    }));
    const foundBox = group(words.found, found.length && !method.editInForm ? 'AI có thể đọc nhầm. Bấm Sai nếu không đúng, điểm sẽ đổi theo.' : '', found);
    if (!found.length) foundBox.append(el('p', 'grouphint', 'Không có dấu hiệu nào.'));
    if (method.editInForm) foundBox.append(button('textbtn', words.edit, () => app.nav('home')));
    $('foundBox').replaceChildren(...foundBox.childNodes);
    $('foundBox').hidden = byBuyer && !found.length && !method.editInForm;

    renderSources(words);

    const rest = questions.filter(q => !counted.has(q.id) && ![].concat(method.hiddenBy[q.id] || []).some(id => counted.has(id)));
    const unclear = rest.filter(q => q.can_answer && answers[q.id] !== 'no');
    const absent = rest.filter(q => q.can_answer && answers[q.id] === 'no');
    const closed = rest.filter(q => !q.can_answer);
    const boxes = [];
    if (unclear.length) {
      boxes.push(group(byBuyer ? 'Bạn thấy gì trong ảnh?' : 'Dấu hiệu chưa đọc rõ', byBuyer ? '' : 'Nếu bạn thấy rõ trong ảnh thì chọn giúp.',
        unclear.map(q => signalRow(q, { title: q.unclear, evidence: true, actions: method.unclearChoices[q.id] || [['Có', 'yes', true], ['Không', 'no', true]] }))));
    }
    if (closed.length && words.closed) {
      boxes.push(group(words.closed, '', closed.map(q => signalRow(q, {
        title: q.unclear,
        note: words.need + q.photos.filter(n => check.photos[n] !== 'ok').map(n => method.photos[n][0] + (method.optional.includes(n) ? ' (không bắt buộc)' : '')).join(', ') + '.',
        actions: []
      }))));
    }
    if (absent.length) {
      boxes.push(group(words.absent, method.editInForm ? '' : 'Bấm vào ảnh để xem lớn. Nếu bạn thấy có trong ảnh thì bấm Có.',
        absent.map(q => signalRow(q, { evidence: true, actions: buttons([['Có', 'yes', true]]) }))));
      boxes.at(-1).classList.add('absent');
    }
    $('reviewMore').replaceChildren(...boxes);
    $('reviewMore').hidden = false;
    renderShare();
  }

  function renderSources(words) {
    const nodes = reading.method.sources?.() || [];
    $('sourcesBox').hidden = !nodes.length;
    $('sourcesBox').replaceChildren(el('div', 'boxtitle', words.sources), ...nodes);
  }

  function hideReview() {
    reading = null;
    for (const id of ['reviewProblem', 'foundBox', 'sourcesBox', 'reviewMore', 'shareBox']) $(id).hidden = true;
  }


  // ---------- Xin lưu, hỏi kết cục, xóa ----------

  function records() {
    const oldest = Date.now() - KEEP_DAYS * 864e5;
    return stored('sp-records', []).filter(r => r.at > oldest);
  }

  function recordPath(method, id) { return `${method}/records/${encodeURIComponent(id)}`; }

  // Bản ghi cũ chưa ghi cách kiểm tra, khi đó chỉ có kiểm tra link.
  function methodOf(id) { return records().find(r => r.id === id)?.method || 'social'; }

  function changeRecord(id, change) {
    keep('sp-records', records().flatMap(r => r.id !== id ? [r] : change ? [{ ...r, ...change }] : []));
    renderRecords();
  }

  function renderShare() {
    const box = $('shareBox');
    box.hidden = reading.declined;
    if (reading.record) {
      box.replaceChildren(
        el('p', '', 'Đã lưu phần chấm điểm. Cảm ơn bạn.' + (reading.method.editInForm ? '' : ' Nếu bạn sửa dấu hiệu, bản lưu cũng đổi theo.')),
        button('textbtn', 'Xóa bản ghi này', () => remove(reading.record))
      );
      return;
    }
    const row = el('div', 'actionrow');
    row.append(button('secondary', 'Đồng ý', event => { event.target.disabled = true; inOrder(() => share(event.target)); }), button('secondary', 'Không', () => { reading.declined = true; box.hidden = true; }));
    box.replaceChildren(
      el('div', 'boxtitle', 'Giúp ShieldPay chấm đúng hơn?'),
      el('p', '', 'Bạn có đồng ý cho ShieldPay lưu phần chấm điểm này để cải thiện cách chấm không? ' + { ...WORDS, ...reading.method.words }.privacy + ' Bản ghi tự xóa sau 12 tháng, và bạn xóa được bất cứ lúc nào.'),
      el('p', '', `Riêng “${reading.method.tag}” chỉ nhớ trên máy bạn, để ${ASK_AFTER_DAYS} ngày sau hỏi lại đúng đơn.`),
      row
    );
  }

  function sendRecord() {
    const changed = reading.check.read_by === 'ai' ? reading.questions.filter(q => edited(q.id)).map(q => q.id) : [];
    return call('POST', reading.method.id + '/records', { check: currentCheck(), edited: changed });
  }

  async function share(pressed) {
    const mine = reading;
    if (mine.record) return;
    try {
      const { id } = await sendRecord();
      keep('sp-records', [...records(), { id, method: mine.method.id, tag: mine.method.tag, at: Date.now(), level: mine.result.label, outcome: null }]);
      mine.record = id;
      renderRecords();
      if (reading === mine) renderShare();
    } catch (e) {
      pressed.disabled = false;
      app.toast(e.message);
    }
  }

  /* Người mua sửa sau khi đã đồng ý lưu: ghi bản mới rồi xóa bản cũ, để dữ liệu không bị sai.
   * Chưa xóa được bản cũ thì giữ nó trong danh sách, để người mua còn tự xóa được. */
  async function updateRecord() {
    const mine = reading;
    const old = mine.record;
    if (!old) return;
    try {
      const { id } = await sendRecord();
      const all = records();
      keep('sp-records', [...all, { ...all.find(r => r.id === old), id, level: mine.result.label }]);
      mine.record = id;
      changeRecord(old, { later: true });
      await call('DELETE', recordPath(mine.method.id, old));
      changeRecord(old, null);
    } catch (e) {
      app.toast('Chưa cập nhật được bản đã lưu trên máy chủ.');
    }
    if (reading === mine) renderShare();
  }

  async function remove(id) {
    try {
      await call('DELETE', recordPath(methodOf(id), id));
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
      await call('PATCH', recordPath(methodOf(id), id), { outcome });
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
    // Hàng đặt trước thường về sau 14 ngày, nên "vẫn đang chờ" thì đếm lại từ lần hỏi gần nhất.
    const due = all.find(r => !r.outcome && !r.later && Date.now() - (r.waiting || r.at) >= ASK_AFTER_DAYS * 864e5);
    const ask = $('outcomeAsk');
    ask.hidden = !due;
    if (due) {
      const row = el('div', 'outcomerow');
      row.append(
        ...OUTCOMES.map(([value, text]) => button('secondary', text, () => sendOutcome(due.id, value))),
        button('secondary', 'Vẫn đang chờ hàng, hỏi lại sau', () => changeRecord(due.id, { waiting: Date.now() })),
        button('textbtn', 'Đừng hỏi lại về đơn này', () => changeRecord(due.id, { later: true }))
      );
      ask.replaceChildren(el('div', 'boxtitle', due.tag ? `Đơn của ${due.tag}, thế nào rồi?` : 'Lần mua đó thế nào?'),
        el('p', '', `Bạn đã kiểm tra lúc ${when(due.at)}, kết quả “${due.level}”.`), row);
    }

    $('sharedBox').hidden = !all.length;
    $('sharedList').replaceChildren(...all.map(r => {
      const row = el('div', 'sharedrow');
      const outcome = OUTCOMES.find(([value]) => value === r.outcome)?.[1] || 'Chưa có kết quả mua';
      const text = el('div');
      text.append(el('b', '', [r.tag, when(r.at)].filter(Boolean).join(' · ')), el('span', '', `${r.level} · ${outcome}`));
      row.append(text, button('textbtn', 'Xóa', () => remove(r.id)));
      return row;
    }));
  }


  // ---------- Khởi động ----------

  function init(functions) {
    app = functions;
    $('cancelRead').addEventListener('click', () => {
      stop();
      app.nav('home');
    });
    renderRecords();
  }

  return { init, read, inOrder, replaceSignals, stop, hideReview };
})();
