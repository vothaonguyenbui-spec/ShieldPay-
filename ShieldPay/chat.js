'use strict';

/* Kiểm tra tin nhắn: đọc đoạn chat ngay trên máy, tìm dấu hiệu bằng khuôn câu, rồi máy chủ chấm điểm.
 * Khuôn câu bỏ sót nhiều cách nói mới, nên người mua luôn được hỏi lại bằng danh sách dấu hiệu ở dưới kết quả.
 * Khuôn câu cũng có lúc nhầm, nên dấu hiệu nặng do máy hay AI thấy chỉ đủ điểm sau khi người mua bấm Đúng.
 * Máy chủ chỉ nhận trạng thái từng dấu hiệu. Chữ trong đoạn chat chỉ rời máy khi người mua xem bản đã che rồi bấm nhờ AI đọc.
 */
globalThis.ShieldPayChat = (() => {

  const { $, el, button, call } = ShieldPayTools;
  const { place } = ShieldPaySources;
  const text = ShieldPayChatText;
  const signs = ShieldPayChatSigns;

  const METHOD = {
    id: 'chat',
    photos: { chat: ['đoạn chat'], enough: ['đoạn chat dài hơn'], confirmed: ['câu trả lời của bạn'], paid: ['đã chuyển tiền'] },
    manyPeople: [],
    hiddenBy: { not_sent: 'blocked' },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    words: {
      reading: 'Đang đọc đoạn chat', readingNote: 'Đọc ngay trên máy bạn, không gửi đi đâu.',
      found: 'Dấu hiệu tìm thấy', absent: '', closed: '',
      privacy: 'Không lưu đoạn chat hay ảnh.', edit: 'Sửa đoạn chat đã nhập', sources: 'Kiểm tra đoạn chat này'
    }
  };

  // [mã, câu hỏi cho người mua, ví dụ]. Thứ tự là thứ tự hiện ra.
  const AFTER_PAYING = [
    ['pay_again', 'Bảo chuyển tiền lần nữa', 'Sai nội dung, lỗi hệ thống, chuyển thêm mới hoàn được'],
    ['blocked', 'Chặn bạn', ''],
    ['extra_fee', 'Đòi thêm khoản phí không nói từ đầu', 'Phí bảo hiểm, phí xác minh, phí giữ hàng'],
    ['no_reply', 'Khất nhiều lần hoặc im lặng', ''],
    ['changed_deal', 'Hẹn trả khi nhận hàng, rồi đòi trả hết trước', ''],
    ['not_sent', 'Tin nhắn của bạn không gửi được nữa', '']
  ];
  const ALWAYS = [
    ['take_access', 'Xin mã OTP, mật khẩu, số thẻ, hoặc bảo cài ứng dụng', ''],
    ['pay_to_receive', 'Bảo bấm link, quét mã để nhận lại tiền', ''],
    ['threat', 'Dọa bóc phốt, báo công an, phạt tiền', ''],
    ['no_proof', 'Không chịu cho xem hàng thật', 'Từ chối quay video, chụp ảnh kèm tên bạn'],
    ['own_middleman', 'Từ chối trung gian của nhóm, hoặc chỉ chịu trung gian của họ', ''],
    ['other_account', 'Nhận tiền bằng tài khoản người khác, hoặc đổi tài khoản', '']
  ];
  const SMALL = [
    ['rush', 'Thúc chuyển tiền ngay trong vài phút', ''],
    ['hard_to_trace', 'Nhận tiền bằng thẻ cào, thẻ quà tặng, tiền ảo', ''],
    ['deleted', 'Xóa hoặc thu hồi tin nhắn', ''],
    ['no_check', 'Không nhận COD hoặc không cho kiểm hàng', ''],
    ['move_app', 'Rủ sang ứng dụng khác', '']
  ];
  // Người bán làm thật thì đèn đỏ, nên câu máy thấy phải được người mua đọc lại.
  const HEAVY = new Set(['take_access', 'pay_to_receive', 'pay_again', 'extra_fee']);
  const ONLY_AFTER = new Set(AFTER_PAYING.map(([id]) => id));
  const ALL = [...AFTER_PAYING, ...ALWAYS, ...SMALL].map(([id]) => id);
  const SPEAKERS = { seller: 'Người bán', buyer: 'Bạn', note: 'Ứng dụng' };
  const AI_PROBLEMS = {
    ai_error: 'AI đang không đọc được. Kết quả ở trên vẫn dùng được.',
    daily_limit: 'ShieldPay đã hết lượt nhờ AI hôm nay.',
    code_limit: 'Mã mời này đã hết lượt nhờ AI hôm nay.'
  };

  let app = null;
  let album = null;             // các ảnh chat đang chọn, xem shared/photos.js
  let last = null;              // {pasted, pictures, view, method} của lượt gần nhất, để sửa mục khác rồi kiểm tra lại thì không mất câu trả lời


  // ---------- Bấm Kiểm tra ----------

  const typed = () => $('chatText').value.trim();
  const filled = () => Boolean(typed()) || (album.copy().chat || []).length > 0;

  // Đọc màn hình nhập, xem run trong app.js.
  function prepare() {
    const pasted = typed();
    const pictures = album.copy().chat || [];
    if (!pasted && !pictures.length) return { error: 'Hãy dán đoạn chat hoặc chọn ảnh chụp đoạn chat.' };
    const isSame = last?.pasted === pasted && last.pictures.join() === pictures.join();
    /* Mọi thứ của một lượt kiểm tra nằm ở đây.
     * names  các tên trong đoạn chat khi máy không biết ai là người mua, me là tên người mua đã chọn, '' là không có tên nào
     * paid   'yes' | 'no' khi người mua đã chọn, chưa chọn thì theo máy đoán
     * ticks  {mã: 'yes' | 'no'} những dấu hiệu người mua đã trả lời khác với máy
     * done   người mua đã xem hết danh sách và nói không còn điều nào
     * ai     {mã: câu trích} do AI tìm thêm
     * hide   các tên người mua muốn che thêm, draft là bản đã che mà họ tự sửa
     */
    const view = isSame ? { ...last.view, open: new Set(last.view.open), asking: false } : {
      messages: [], unsure: false, empty: 0, isEmptySeen: false, names: [], me: undefined, paid: undefined, ticks: {}, done: false,
      ai: {}, aiNote: '', hide: '', draft: null, asking: false, open: new Set()
    };
    const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit' }).format(new Date());
    const method = {
      ...METHOD,
      tag: 'đoạn chat ngày ' + day.replace('-', '/'),
      progress: ({ photos }) => progress(view, photos),
      sources: () => sources(view, method),
      quotes: id => quotes(view, id),
      // Số và link người bán gửi, để Nhập nhiều mục so với số người mua đã nhập. Chưa biết ai là người mua thì chưa nói được số của ai.
      now: () => toCheck(view),
      contacts: () => mustAskName(view) || view.unsure ? null : text.contacts(view.messages)
    };
    const data = async signal => {
      if (!isSame) await gather(view, { pasted, pictures }, signal);
      last = { pasted, pictures, view, method };
      return toCheck(view);
    };
    return { method, target: 'Đoạn chat với người bán', data, shots: {} };
  }

  async function gather(view, { pasted, pictures }, signal) {
    const read = pasted ? text.fromPaste(pasted) : { messages: [], unsure: false, names: [] };
    let shown = { messages: [], empty: 0 };
    if (pictures.length) {
      shown = await ShieldPayChatOcr.read(pictures, (i, all) => {
        $('readingNote').textContent = `Đang đọc ảnh ${i}/${all} ngay trên máy bạn, không gửi ảnh đi đâu.`;
      }, signal);
    }
    const gap = shown.messages.length && read.messages.length ? [{ who: 'note', kind: 'gap', text: 'Phần dưới là chữ bạn dán' }] : [];
    view.messages = [...shown.messages, ...gap, ...read.messages];
    view.unsure = read.unsure;
    view.names = read.names;
    view.empty = shown.empty;
    if (view.unsure || view.names.length) view.open.add('chat');
    if (!view.messages.some(m => m.who !== 'note')) {
      throw new Error(pictures.length ? 'Không thấy tin nhắn nào trong ảnh. Hãy chụp gần hơn, chỉ lấy phần đoạn chat, hoặc dán chữ.' : 'Không thấy tin nhắn nào. Hãy dán lại đoạn chat.');
    }
  }


  // ---------- Đổi đoạn chat và câu trả lời thành dấu hiệu, đúng tên trong rules.json của máy chủ ----------

  const NOTHING = { kind: 'before', enough: false, found: {}, later: [] };

  const mustAskName = view => view.names.length > 0 && view.me === undefined;

  // Chưa biết ai là người mua thì lời của người mua có thể bị coi là lời người bán, nên chưa tìm gì.
  const readingOf = view => mustAskName(view) ? NOTHING : signs.read(view.messages, view.paid);

  // 'yes' tính đủ điểm, 'asked' là máy thấy dấu hiệu nặng mà người mua chưa trả lời, 'no' là không có.
  function stateOf(view, reading, id) {
    // Chưa trả lời câu "đã chuyển tiền chưa" mà máy thấy lời đòi chuyển lại thì vẫn hỏi.
    if (ONLY_AFTER.has(id) && reading.kind !== 'after') return !view.paid && !view.ticks[id] && reading.found[id] ? 'asked' : 'no';
    if (view.ticks[id]) return view.ticks[id];
    if (!reading.found[id] && !view.ai[id]) return 'no';
    return HEAVY.has(id) ? 'asked' : 'yes';
  }

  // Máy đoán sai chuyện trả tiền thì danh sách thiếu câu, nên phải có câu trả lời đó mới coi là đã xem hết.
  const isDone = view => view.done && Boolean(view.paid);

  const asked = (view, reading) => ALL.filter(id => stateOf(view, reading, id) === 'asked');

  function toCheck(view) {
    const reading = readingOf(view);
    const known = !mustAskName(view);
    const isAfter = reading.kind === 'after';
    const ok = condition => condition ? 'ok' : 'missing';
    const signals = { unsure_words: { state: !known ? 'unreadable' : asked(view, reading).length ? 'yes' : 'no' } };
    for (const id of ALL) signals[id] = { state: !known || ONLY_AFTER.has(id) && !isAfter ? 'unreadable' : stateOf(view, reading, id) === 'yes' ? 'yes' : 'no' };
    return { photos: { chat: ok(known), enough: ok(known && reading.enough && (!view.empty || view.isEmptySeen)), confirmed: ok(known && isDone(view)), paid: ok(isAfter) }, signals };
  }

  function quotes(view, id) {
    const reading = readingOf(view);
    if (id === 'unsure_words') return asked(view, reading).flatMap(name => quotesOf(view, reading, name));
    return view.ticks[id] === 'yes' && !HEAVY.has(id) ? [] : quotesOf(view, reading, id);
  }

  function quotesOf(view, reading, id) {
    const found = reading.found[id];
    if (found) return found.slice(0, 3).map(m => (m.who === 'note' ? '' : SPEAKERS[m.who] + ': ') + m.text);
    return view.ai[id] ? ['AI đọc được, bạn xem lại giúp: ' + view.ai[id]] : [];
  }


  // Lời dưới điểm: máy đã làm gì, và người mua cần làm gì tiếp. done và undone dùng khi lưu hoặc chia sẻ kết quả.
  function progress(view, photos) {
    if (photos.chat !== 'ok') {
      return {
        count: 'Bạn là ai trong đoạn chat?', hint: 'Kéo xuống phần "Kiểm tra đoạn chat này" và chọn tên của bạn, để máy biết đâu là lời người bán.',
        done: '', undone: 'Chưa biết ai là người bán trong đoạn chat'
      };
    }
    const isAnswered = photos.confirmed === 'ok', isEnough = photos.enough === 'ok';
    const more = view.empty && !view.isEmptySeen ? 'Có ảnh máy không đọc được, xem ở phần "Kiểm tra đoạn chat này".' : 'Đoạn chat còn ngắn, hãy thêm phần nói về tiền và giao hàng.';
    return {
      count: isAnswered ? isEnough ? 'Đã kiểm tra xong đoạn chat.' : 'Cần thêm đoạn chat.' : `Máy cần bạn trả lời thêm ${view.paid ? 1 : 2} câu hỏi.`,
      hint: [
        isAnswered ? '' : 'Máy đã đọc đoạn chat nhưng có thể bỏ sót. Kéo xuống phần "Kiểm tra đoạn chat này" để trả lời, điểm sẽ được tính lại.',
        isEnough ? '' : more,
        promised(view, readingOf(view)).length ? 'Người bán hẹn cho xem hàng sau, hãy chờ có ảnh hoặc video rồi mới chuyển tiền.' : ''
      ].filter(Boolean).join(' '),
      done: 'Đã đọc đoạn chat',
      undone: [isAnswered ? '' : 'Người mua chưa trả lời các câu hỏi thêm', isEnough ? '' : 'Đoạn chat chưa đủ để kết luận'].filter(Boolean).join('. ')
    };
  }


  // ---------- Người mua trả lời hoặc sửa, rồi chấm lại ----------

  /* Nơi duy nhất gọi chấm lại. newValues() chạy khi tới lượt, để bấm nhanh hai nút thì nút sau thấy kết quả của nút trước.
   * Không chấm được thì trả mọi thứ về như cũ. */
  const change = (view, newValues, focus) => ShieldPayReview.inOrder(async () => {
    const values = newValues();
    if (!values) return;
    const before = { ...view };
    const { kind } = readingOf(view);
    Object.assign(view, values);
    // Trước và sau khi trả tiền có danh sách khác nhau, nên đổi rồi thì người mua cần xem lại.
    if (readingOf(view).kind !== kind) view.done = false;
    const { photos, signals } = toCheck(view);
    const states = Object.fromEntries(Object.entries(signals).map(([id, { state }]) => [id, state]));
    if (!await ShieldPayReview.replaceSignals(states, photos)) return Object.assign(view, { ...before, asking: view.asking });
    if (focus) document.querySelector(`#sourcesBox [data-answer="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  });

  const answer = (view, id, value, focus) => change(view, () => ({
    ticks: { ...view.ticks, [id]: value },
    // Đúng là bị đòi chuyển lại thì người mua đã chuyển rồi.
    ...(value === 'yes' && ONLY_AFTER.has(id) ? { paid: 'yes' } : {})
  }), focus);

  const tick = (view, id) => change(view, () => ({ ticks: { ...view.ticks, [id]: stateOf(view, readingOf(view), id) === 'yes' ? 'no' : 'yes' } }), id);

  function choice(label, value, isOn, onClick) {
    const node = button('', label, onClick);
    node.dataset.answer = value;
    node.setAttribute('aria-pressed', String(isOn));
    return node;
  }

  function namesPlace(view) {
    if (!view.names.length) return [];
    const pick = me => () => change(view, () => ({ me, messages: text.withMe(view.messages, me), ticks: {}, paid: undefined, done: false, draft: null, ai: {}, aiNote: '' }), 'me-' + me);
    const row = el('div', 'names');
    row.setAttribute('role', 'group');
    for (const [label, me] of [...view.names.map(name => [name, name]), ['Không có tên mình', '']]) {
      const node = choice(label, 'me-' + me, view.me === me, pick(me));
      node.className = 'secondary';
      row.append(node);
    }
    return [place('Bạn là ai trong đoạn chat?', mustAskName(view) ? 'Chọn xong thì máy mới tìm dấu hiệu trong lời người bán.' : '', '', [row])];
  }

  // Câu máy thấy giống dấu hiệu nặng, chờ người mua đọc lại.
  function askedPlaces(view, reading) {
    return asked(view, reading).map(id => {
      const [, label] = [...AFTER_PAYING, ...ALWAYS].find(([name]) => name === id);
      const row = el('div', 'signaltools');
      for (const [word, value] of [['Đúng', 'yes'], ['Sai', 'no']]) {
        const node = button('secondary', word, () => answer(view, id, value, id));
        node.dataset.answer = `${id}-${value}`;
        node.setAttribute('aria-label', `${word}: ${label}`);
        row.append(node);
      }
      return place('Máy thấy câu này, có đúng không?', label + '.', '', [...quotesOf(view, reading, id).map(quote => el('blockquote', '', quote)), row]);
    });
  }

  function emptyPlace(view) {
    if (!view.empty) return [];
    const node = choice('Mấy ảnh đó không có tin nhắn', 'empty', view.isEmptySeen, () => change(view, () => ({ isEmptySeen: !view.isEmptySeen }), 'empty'));
    node.className = 'secondary';
    return [place(`Có ${view.empty} ảnh máy không đọc được tin nhắn nào`, 'Hãy bấm "Sửa đoạn chat đã nhập" rồi chụp gần hơn, hoặc dán chữ.', '', [node])];
  }

  // Người bán mới hẹn cho xem hàng: không tính điểm, chỉ nhắc chờ. Người mua đã nói họ không chịu cho xem thì thôi nhắc.
  const promised = (view, reading) => stateOf(view, reading, 'no_proof') === 'yes' ? [] : reading.later.slice(-2);

  function laterPlace(view, reading) {
    const said = promised(view, reading);
    if (!said.length) return [];
    const wait = `Chưa có ảnh hay video thì đừng chuyển ${reading.kind === 'after' ? 'thêm ' : ''}tiền.`;
    return [place('Người bán hẹn cho xem hàng sau', `Không tính điểm vì họ mới hẹn, chưa từ chối. ${wait} Nếu họ hẹn mãi mà không gửi, hãy chọn "Không chịu cho xem hàng thật" ở danh sách dưới.`, '',
      said.map(m => el('blockquote', '', SPEAKERS[m.who] + ': ' + m.text)))];
  }

  function paidPlace(view, reading) {
    const row = el('div', 'segment');
    row.setAttribute('role', 'group');
    const pick = paid => () => change(view, () => ({ paid }), 'paid-' + paid);
    row.append(choice('Chưa', 'paid-no', view.paid === 'no', pick('no')), choice('Rồi, cọc hoặc trả đủ', 'paid-yes', view.paid === 'yes', pick('yes')));
    return place('Bạn đã chuyển tiền cho người bán chưa?', view.paid ? '' : `Máy đoán là ${reading.kind === 'after' ? 'đã chuyển' : 'chưa chuyển'}. Bạn chọn thì máy mới hỏi đúng dấu hiệu.`, '', [row]);
  }

  function checklist(view, reading) {
    const list = rows => {
      const box = el('div', 'ticks');
      box.append(...rows.map(([id, label, example]) => {
        const node = choice(label, id, stateOf(view, reading, id) === 'yes', () => tick(view, id));
        if (example) node.append(el('small', '', example));
        return node;
      }));
      return box;
    };
    const smallCount = SMALL.filter(([id]) => stateOf(view, reading, id) === 'yes').length;
    const small = fold(view, 'small', 'Điều nhỏ hơn' + (smallCount ? ` (đang chọn ${smallCount})` : ''), [list(SMALL)]);
    const done = button('secondary', isDone(view) ? 'Đã xem hết danh sách' : 'Không còn điều nào khác', () => {
      if (view.paid) return change(view, () => ({ done: !view.done }), 'done');
      app.toast('Hãy chọn bạn đã chuyển tiền chưa trước đã.');
      document.querySelector('[data-answer=paid-no]').focus();
    });
    done.dataset.answer = 'done';
    done.setAttribute('aria-pressed', String(isDone(view)));
    const hint = 'Máy chỉ nhận ra một số cách nói quen thuộc nên hay bỏ sót. Bấm vào điều bạn đã gặp.';
    return place('Người bán có làm điều nào dưới đây không?', hint, '', [list(reading.kind === 'after' ? [...AFTER_PAYING, ...ALWAYS] : ALWAYS), small, done]);
  }

  function fold(view, name, title, nodes) {
    const box = el('details', 'moreslots');
    box.open = view.open.has(name);
    box.addEventListener('toggle', () => { if (box.open) view.open.add(name); else view.open.delete(name); });
    box.append(el('summary', '', title), ...nodes);
    return box;
  }


  // ---------- Đoạn chat máy đọc được ----------

  function transcript(view) {
    const count = view.messages.filter(m => m.who !== 'note').length;
    const hint = mustAskName(view) ? 'Hãy trả lời câu Bạn là ai ở trên trước.' : view.unsure ? 'Máy chưa biết tin nào của ai. Hãy bấm vào những tin bạn nhắn.' : 'Tin của bạn nằm bên phải. Nằm sai bên thì bấm vào tin đó.';
    const list = el('div', 'chatlines');
    list.append(...view.messages.map((message, i) => {
      if (message.who === 'note') return el('p', 'chatnote', message.text);
      const isMine = message.who === 'buyer';
      const node = button('chatline' + (isMine ? ' mine' : ''), message.text, () => {
        const flipped = () => view.messages.map((m, j) => j !== i ? m : { ...m, who: m.who === 'buyer' ? 'seller' : 'buyer' });
        // Câu "Sai" trả lời cho lời của người khác nên không còn dùng được.
        const kept = () => Object.fromEntries(Object.entries(view.ticks).filter(([, value]) => value === 'yes'));
        change(view, () => ({ messages: flipped(), ticks: kept(), draft: null, ai: {}, aiNote: '' }), 'line-' + i);
      });
      node.disabled = mustAskName(view);
      node.dataset.answer = 'line-' + i;
      node.setAttribute('aria-label', `${SPEAKERS[message.who]}: ${message.text}. Bấm để đổi người nhắn.`);
      return node;
    }));
    return fold(view, 'chat', `Đoạn chat máy đọc được (${count} tin)`, [el('p', 'signalnote', hint), list]);
  }


  // ---------- Số tài khoản, số điện thoại, link người bán gửi ----------

  function contacts(view) {
    const { accounts, phones, links } = text.contacts(view.messages);
    const row = (label, action) => {
      const line = el('div', 'chatcontact');
      line.append(el('span', '', label), ...(action ? [action] : []));
      return line;
    };
    const rows = [
      ...accounts.map(a => row('Tài khoản ' + a.digits + (a.bank ? ' · ' + ShieldPayBanks.find(a.bank).name : ''), button('textbtn', 'Kiểm tra số này', () => app.openCheck('bank', a.digits, a.bank)))),
      ...phones.map(p => row('Số điện thoại ' + p.digits, button('textbtn', 'Kiểm tra số này', () => app.openCheck('phone', p.digits)))),
      ...links.map(({ link }) => row(link, null))
    ];
    if (!rows.length) return [];
    const hint = links.length ? 'Đừng mở link lạ và đừng nhập mật khẩu hay số thẻ vào đó.' : '';
    return [place('Người bán đã gửi', hint, '', rows)];
  }


  // ---------- Nhờ AI đọc thêm, chỉ khi người mua muốn ----------

  // Người mua đã sửa bản nháp thì che thêm trên bản đó, không lấy lại những gì họ đã xóa.
  function draftOf(view) {
    const names = view.hide.split(',').map(n => n.trim()).filter(Boolean);
    return text.masked(view.draft === null ? view.messages : toLines(view.draft), names).map(m => `${SPEAKERS[m.who]}: ${m.text}`).join('\n');
  }

  function toLines(draft) {
    const lines = [];
    for (const line of draft.split('\n')) {
      const [, name, said] = line.match(/^(Người bán|Bạn|Ứng dụng):\s*(.*)$/) || [];
      if (name) lines.push({ who: Object.keys(SPEAKERS).find(k => SPEAKERS[k] === name), text: said });
      else if (lines.length && line.trim()) lines.at(-1).text += ' ' + line.trim();
    }
    return lines.filter(l => l.text.trim());
  }

  function assistant(view, method) {
    const names = el('input', 'field');
    names.type = 'text';
    names.placeholder = 'Ví dụ: Lan, Mây Store';
    names.value = view.hide;
    names.setAttribute('aria-label', 'Tên cần che thêm, cách nhau bằng dấu phẩy');
    const draft = el('textarea', 'chatdraft');
    draft.rows = 8;
    draft.value = view.draft ?? draftOf(view);
    draft.setAttribute('aria-label', 'Đoạn chat đã che, sẽ gửi cho AI');
    names.addEventListener('input', () => {
      view.hide = names.value;
      draft.value = draftOf(view);
      if (view.draft !== null) view.draft = draft.value;
    });
    draft.addEventListener('input', () => { view.draft = draft.value; });
    const send = button('secondary', view.asking ? 'AI đang đọc...' : 'Gửi đoạn này cho AI', () => askAi(view, method, draft.value, send));
    send.dataset.answer = 'ai';
    send.disabled = view.asking;
    return fold(view, 'ai', 'Nhờ AI đọc thêm (không bắt buộc)', [
      el('p', 'signalnote', 'Số, link và một số tên đã được che. Đoạn dưới sẽ gửi tới Gemini của Google. Google có thể dùng nội dung này để cải thiện sản phẩm và cho nhân viên xem, nên hãy xóa mọi tên, địa chỉ hay chuyện riêng còn sót.'),
      el('span', 'label', 'Tên cần che thêm'), names, draft, send,
      ...(view.aiNote ? [el('p', 'signalnote', view.aiNote)] : [])
    ]);
  }

  /* Trong lúc AI đọc, người mua có thể đã sửa đoạn chat hoặc kiểm tra đoạn khác, khi đó câu trả lời này bỏ đi. */
  async function askAi(view, method, draft, send) {
    const lines = toLines(draft);
    if (!lines.some(l => l.who === 'seller')) return app.toast('Đoạn gửi đi cần có tin của người bán.');
    const { messages } = view;
    const { kind } = readingOf(view);
    view.draft = draft;
    view.asking = send.disabled = true;
    send.textContent = 'AI đang đọc...';
    let got, failure;
    try {
      got = await call('POST', 'chat/assist', { lines, paid: kind === 'after' });
    } catch (e) {
      failure = e.message;
    }
    view.asking = false;
    // Trong lúc AI đọc, người mua có thể đã bấm Kiểm tra lại đúng đoạn này, khi đó câu trả lời là cho lượt mới.
    if (last && last.view !== view && last.view.messages === messages) [view, method] = [last.view, last.method];
    let isHeard = false;
    const heard = () => {
      isHeard = true;
      const reading = readingOf(view);
      if (failure) return { aiNote: failure };
      if (view.messages !== messages || reading.kind !== kind) return { aiNote: 'Bạn vừa sửa đoạn chat nên phần AI đọc không còn khớp. Hãy gửi lại nếu cần.' };
      // AI cũng có thể coi lời hẹn là lời từ chối.
      if (got.found.no_proof && signs.isLater(got.found.no_proof)) delete got.found.no_proof;
      const added = Object.keys(got.found).filter(id => stateOf(view, reading, id) === 'no' && !view.ticks[id]).length;
      return {
        ai: got.found,
        aiNote: AI_PROBLEMS[got.problem] || (added ? `AI thấy thêm ${added} dấu hiệu. AI có thể nhầm, hãy xem lại ở danh sách trên.` : 'AI không thấy thêm dấu hiệu nào.')
      };
    };
    if (ShieldPayReview.isShown(method)) await change(view, heard, 'ai');
    // Người mua đang xem màn hình khác, ví dụ kết quả chung của Nhập nhiều mục: giữ lại rồi báo cho kết quả chung.
    if (!isHeard) {
      Object.assign(view, heard());
      return ShieldPayFull.refresh(method);
    }
    // Không chấm lại được thì nút này chưa được vẽ lại.
    send.disabled = false;
    send.textContent = 'Gửi đoạn này cho AI';
  }

  function sources(view, method) {
    if (mustAskName(view)) return [...namesPlace(view), transcript(view)];
    const reading = readingOf(view);
    const short = reading.enough ? [] : [place('Đoạn chat còn ngắn', 'Hãy bấm "Sửa đoạn chat đã nhập" và thêm phần nói về tiền, tài khoản và giao hàng.', '', [])];
    return [
      ...namesPlace(view), ...emptyPlace(view), ...askedPlaces(view, reading), ...laterPlace(view, reading), paidPlace(view, reading), checklist(view, reading), ...short,
      ...contacts(view), transcript(view), assistant(view, method)
    ];
  }


  // ---------- Khởi động ----------

  function reset() {
    last = null;
    album.clear();
    album.setRequired(['chat']);
    ShieldPayChatOcr.close();
  }

  function init(functions) {
    app = functions;
    album = ShieldPayPhotos.create({
      titles: { chat: ['Ảnh chụp đoạn chat', 'Chụp cả đoạn, từ lúc hỏi mua. Ảnh cũ chọn trước, ảnh mới chọn sau.'] },
      optional: [],
      boxes: { required: 'chatSlots', optional: 'chatSlotsMore' },
      onAdd: () => {}
    });
    reset();
  }

  return {
    init, prepare, filled, reset,
    direct: 'người bán xin mã OTP, bảo chuyển tiền lần nữa, hoặc đòi thêm phí không nói từ đầu',
    scoring: 'Xanh: dưới 20 điểm, đoạn chat có nói về tiền và bạn đã xem hết danh sách dấu hiệu. Thiếu một trong hai thì đèn không sáng. ' +
      'Câu máy thấy giống dấu hiệu nặng chỉ là nghi ngờ cho tới khi bạn bấm Đúng.'
  };
})();
