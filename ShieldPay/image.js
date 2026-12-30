'use strict';

/* Kiểm tra ảnh và video người bán gửi. Hai câu chính: đã đăng công khai ở nơi khác chưa, và có phải do AI tạo không.
 * Người mua có thể đưa thêm ảnh check (món hàng cạnh tờ giấy ghi mã) để biết người bán có giữ món hàng không.
 *
 * Trên máy người mua: đọc lời khai trong tệp, tách khung hình video, so ảnh check với ảnh rao bán.
 * Qua máy chủ: tìm ảnh trùng, dò ảnh AI, và nhờ Gemini xem loại ảnh. Ảnh check không gửi cho Gemini vì có tên người bán.
 * Lệnh chấm điểm và bản ghi không có ảnh, link hay tên.
 */
globalThis.ShieldPayImage = (() => {

  const { $, el, button, stored, keep, call, thumbnail } = ShieldPayTools;
  const { place, link } = ShieldPaySources;
  const photos = ShieldPayPhotos;

  const METHOD = {
    id: 'image',
    photos: {
      web: ['tìm ảnh trùng'], pages: ['trang có ảnh trùng'], ai: ['dò ảnh AI'], proof: ['ảnh check'], file: ['thông tin trong tệp'], look: ['loại ảnh'],
      check: ['ảnh check'], asked: ['câu trả lời của người bán']
    },
    manyPeople: [],
    hiddenBy: {
      seen_elsewhere: ['taken_photo', 'borrowed_photo'], taken_photo: ['seen_elsewhere', 'borrowed_photo'], borrowed_photo: ['taken_photo', 'seen_elsewhere'],
      ai_guess: 'ai_file', ai_file: 'ai_guess', check_ai_guess: 'check_ai_file', check_ai_file: 'check_ai_guess',
      check_same_frame: 'check_pasted', check_pasted: 'check_same_frame'
    },
    unclearChoices: {},
    extraCheck: check => ({ kind: check.kind }),
    editInForm: true,
    places: ({ photos: seen }) => [['ảnh trùng trên mạng', seen.web === 'ok'], ['dấu hiệu AI', seen.ai === 'ok'], ['ảnh check', seen.proof === 'ok']],
    words: {
      unclear: '', reading: 'Đang kiểm tra ảnh', readingNote: 'Thường mất 10 đến 20 giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: '',
      privacy: 'Không lưu ảnh, link hay tên.', edit: 'Sửa ảnh đã đưa vào', sources: 'Kiểm tra từng câu', places: ['xem', 'phần']
    }
  };

  // Mọi ảnh đưa vào đều được tra, nên số ảnh phải nhỏ để không hết lượt miễn phí.
  const SLOTS = {
    listing: { max: 4, title: 'Ảnh hoặc video người bán gửi, đăng', hint: 'Ảnh gốc cho kết quả đúng hơn ảnh chụp màn hình. Muốn dán: bấm chuột phải vào ảnh, chọn Sao chép hình ảnh, bấm vào ô này rồi dán.' },
    check: { max: 2, title: 'Ảnh hoặc video check (nếu có)', hint: 'Ảnh chụp món hàng cạnh tờ giấy ghi mã và tên người bán. Chưa có thì để trống.' }
  };
  const MAX_PHOTO_BYTES = 30 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
  const CODE_DAYS = 7;

  const NO_KEY = 'Chưa kiểm tra, vì máy chủ chưa có khóa.';
  const PROBLEMS = {
    off: NO_KEY,
    key: 'Chưa kiểm tra được, vì khóa trên máy chủ không dùng được.',
    limit: 'Chưa kiểm tra hết, vì đã hết lượt miễn phí.',
    error: 'Chưa kiểm tra được, hãy thử lại sau.'
  };

  let app = null;
  let kind = 'stock';
  let given = { listing: [], check: [] };   // [{ url, mark, video: null | { name, still } }]
  let opening = 0;                           // số tệp đang mở
  let target = 'listing';                    // ô người mua vừa bấm vào, để biết dán ảnh vào đâu
  const answers = { search: new Map(), ai: new Map(), look: new Map() };   // {địa chỉ ảnh: câu trả lời}, để bấm lại không tốn lượt
  const told = new Map();                    // {ảnh hay trang + câu hỏi: điều người mua đã chọn}, để kiểm tra lại không phải trả lời lại
  const ids = new Map();                     // {địa chỉ ảnh: số}, vì địa chỉ ảnh rất dài
  let last_id = 0;                           // không quay về 0, để câu trả lời đến muộn không rơi vào ảnh khác

  function idOf(url) {
    if (!ids.has(url)) ids.set(url, ++last_id);
    return ids.get(url);
  }


  // ---------- Đưa ảnh và video vào ----------

  const isVideo = file => file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name || '');

  function room(slot) {
    const left = SLOTS[slot].max - given[slot].length;
    if (left <= 0) app.toast(`Ô này nhận tối đa ${SLOTS[slot].max} ảnh. Hãy xóa bớt.`);
    return Math.max(0, left);
  }

  async function open(file) {
    if (isVideo(file) ? file.size > MAX_VIDEO_BYTES : file.size > MAX_PHOTO_BYTES) {
      throw new Error(isVideo(file) ? 'Video quá lớn. Tối đa 300 MB.' : 'Ảnh quá lớn. Tối đa 30 MB.');
    }
    // Đọc lời khai trên tệp gốc, vì vẽ lại ảnh thì phần này mất.
    const mark = await ShieldPayFileMarks.read(file).catch(() => null);
    if (isVideo(file)) {
      const { frames, still } = await ShieldPayVideoFrames.read(file);
      const video = { name: file.name || 'Video', still };
      return frames.map(url => ({ url, mark, video }));
    }
    const address = URL.createObjectURL(file);
    try { return [{ url: await photos.redraw(address), mark, video: null }]; } finally { URL.revokeObjectURL(address); }
  }

  async function add(slot, files) {
    const list = given[slot];                // bấm Kiểm tra mới trong lúc đang mở thì ảnh không rơi vào lượt mới
    for (const file of files) {
      if (!room(slot)) return;
      opening++;
      render();
      try {
        const shots = await open(file);
        const left = Math.max(0, SLOTS[slot].max - list.length);
        if (shots.length > left) app.toast(`Ô này chỉ còn chỗ cho ${left} trong ${shots.length} cảnh của video.`);
        list.push(...shots.slice(0, left));
      } catch (e) {
        app.showError(e.message);
      } finally {
        opening--;
        render();
      }
    }
  }

  async function capture(slot) {
    if (!room(slot)) return;
    const url = await photos.shoot();
    if (!url || !room(slot)) return;         // có thể đã đầy trong lúc chờ chụp
    given[slot].push({ url, mark: null, video: null });
    render();
    // Ảnh chụp cả trang thì khó tìm trùng, nên mở luôn phần cắt.
    edit(slot, given[slot].length - 1, photos.openCrop);
  }

  function edit(slot, index, openEditor) {
    const shot = given[slot][index];
    const holder = [shot.url];
    openEditor(holder, 0, () => { shot.url = holder[0]; render(); });
  }

  // word là ' check' cho ảnh check, để không lẫn với ảnh rao bán.
  function names(list, word = '') {
    const videos = [...new Set(list.map(s => s.video).filter(Boolean))];
    return list.map((shot, i) => {
      const before = list.slice(0, i).filter(s => s.video === shot.video).length;
      if (!shot.video) return `Ảnh${word} ${before + 1}`;
      const several = list.filter(s => s.video === shot.video).length > 1;
      return `Video${word} ${videos.indexOf(shot.video) + 1}` + (several ? `, cảnh ${before + 1}` : '');
    });
  }

  function slotBox(slot) {
    const { title, hint, max } = SLOTS[slot];
    const list = given[slot];
    const box = el('div', 'slot' + (list.length ? ' done' : ''));
    box.dataset.slot = slot;
    box.tabIndex = -1;                       // bấm vào ô thì ô nhận lệnh dán
    box.append(el('b', '', title), el('p', '', hint));
    if (list.length) {
      const row = el('div', 'thumbs');
      const labels = names(list, slot === 'check' ? ' check' : '');
      list.forEach((shot, i) => {
        const item = el('div', 'thumbitem');
        const tools = el('div', 'thumbtools');
        for (const [text, run] of [['Cắt', () => edit(slot, i, photos.openCrop)], ['Che', () => edit(slot, i, photos.openCover)], ['Xóa', () => { list.splice(i, 1); render(); }]]) {
          const node = button('', text, run);
          node.setAttribute('aria-label', `${text}: ${labels[i]}`);
          tools.append(node);
        }
        item.append(thumbnail(shot.url, labels[i]), el('span', 'thumbname', labels[i]), tools);
        row.append(item);
      });
      box.append(row);
    }
    const actions = el('div', 'slotactions');
    const input = el('input', 'sronly');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime';
    input.addEventListener('change', () => add(slot, [...input.files]));
    const pick = el('label', 'pick', 'Chọn tệp');
    pick.append(input);
    actions.append(button('secondary capture', 'Chụp màn hình này', () => capture(slot)), pick, el('span', 'thumbname', `${list.length}/${max}`));
    box.append(actions);
    return box;
  }

  function render() {
    $('imageSlots').replaceChildren(slotBox('listing'), slotBox('check'));
    $('imageOpening').hidden = !opening;
    $('imageRequest').replaceChildren(...(given.check.length ? [] : [requestBox(kind)]));
  }


  // ---------- Câu xin ảnh check ----------

  // Mã giữ vài ngày, vì người bán có thể trả lời sau khi thanh bên đã đóng.
  function request() {
    const old = stored('sp-check-code', null);
    if (old && Date.now() - old.at < CODE_DAYS * 864e5) return old;
    const at = Date.now();
    const code = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
    const fresh = { code, day: new Date(at).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), at };
    keep('sp-check-code', fresh);
    return fresh;
  }

  function requestBox(forKind) {
    const { code, day } = request();
    const what = forKind === 'stock' ? 'món này' : 'lô hàng trước hoặc hóa đơn đặt hàng';
    const text = `Dạ cho mình xin 1 ảnh hoặc video ngắn quay liền một lần, có ${what} nằm cạnh tờ giấy viết tay: mã ${code}, ngày ${day} và tên tài khoản của bạn nha. Mình xin để yên tâm chuyển tiền, cảm ơn bạn nhiều ạ!`;
    const box = el('details', 'moreslots');
    const copy = button('secondary', 'Sao chép câu này', async () => {
      try {
        await navigator.clipboard.writeText(text);
        app.toast('Đã sao chép. Dán vào khung chat với người bán.');
      } catch (e) {
        app.toast('Chrome chưa cho sao chép. Hãy bôi đen câu trên rồi chép.');
      }
    });
    box.append(el('summary', '', 'Chưa có ảnh check? Gửi câu này cho người bán'), el('blockquote', 'askseller', text), copy);
    return box;
  }


  // ---------- Bấm Kiểm tra ----------

  // Ảnh hay video đang mở dở cũng là đã nhập, để Nhập nhiều mục không bỏ qua mục này.
  const filled = () => opening + given.listing.length + given.check.length > 0;

  function describe() {
    const all = [...given.listing, ...given.check];
    const videos = new Set(all.map(s => s.video).filter(Boolean)).size;
    const stills = all.filter(s => !s.video).length;
    return [stills && `${stills} ảnh`, videos && `${videos} video`].filter(Boolean).join(', ');
  }

  // Chỉ đọc màn hình nhập. Không chuyển trang, không hỏi đồng ý, không gọi máy chủ.
  function prepare() {
    if (opening) return { error: 'Đang mở ảnh hoặc video, chờ một chút rồi bấm lại.' };
    if (!given.listing.length) return { error: 'Hãy đưa vào ít nhất một ảnh hoặc video người bán gửi, đăng.' };
    // Mỗi kết quả giữ riêng dữ liệu của nó, nên sửa màn hình nhập không làm lẫn sang kết quả đang xem.
    const copy = list => list.map(shot => ({ ...shot, memo: idOf(shot.url), pages: [], score: null, look: null, stamp: null, same_frame: null, still: Boolean(shot.video?.still) }));
    const view = {
      kind, listing: copy(given.listing), check: copy(given.check), request: request(),
      search: null, ai: null, self_search: null, self_check: null, code: null, name: null, refused: false
    };
    // Câu trả lời đi theo đúng những ảnh đã xem khi trả lời.
    const about = list => list.map(s => s.memo).join('+');
    const [listing, check] = [about(view.listing), about(view.check)];
    view.memo = { self_search: listing, self_check: check, code: check, name: check, refused: `${listing} ${check}` };
    for (const key of Object.keys(view.memo)) recall(view, key);
    const target = describe();
    const method = { ...METHOD, tag: target, sources: () => sources(view), saved: () => ({ links: keptPages(view) }) };
    return { method, target, data: signal => lookUp(view, signal), shots: {}, consent: 'image' };
  }

  // Khi người mua lưu hồ sơ thì giữ link những trang họ đã xác nhận là có ảnh này.
  function keptPages(view) {
    return [...view.listing, ...view.check].flatMap(shot => shot.pages)
      .filter(page => page.answer === 'other' || page.answer === 'promo').map(({ url, title }) => ({ url, title }));
  }

  // Hỏi máy chủ về những ảnh chưa có câu trả lời. Trả về trạng thái chung cho mọi ảnh.
  async function ask(what, shots, signal) {
    const known = answers[what];
    const waiting = [...new Set(shots.map(s => s.url))].filter(url => !known.has(url));
    if (!waiting.length) return 'ok';
    try {
      const { status, answers: said } = await call('POST', 'image/' + what, { pictures: waiting.map(url => url.slice(url.indexOf(',') + 1)) }, signal);
      waiting.forEach((url, i) => { if (said[i] !== null) known.set(url, said[i]); });
      return status;
    } catch (e) {
      // Mã mời sai hoặc người mua bấm hủy thì dừng cả lượt. Lỗi khác chỉ mất phần này.
      if (e.status === 401 || e.name === 'AbortError') throw e;
      return 'error';
    }
  }

  async function lookUp(view, signal) {
    const all = [...view.listing, ...view.check];
    const [search, ai, look] = await Promise.all([ask('search', all, signal), ask('ai', all, signal), ask('look', view.listing, signal), compareFrames(view)]);
    signal.throwIfAborted();
    Object.assign(view, { search, ai, looked: look });
    // Máy tra được thì bỏ điều người mua tự tìm trước đó.
    if (search === 'ok') Object.assign(view, { self_search: null, self_check: null });
    for (const shot of all) {
      shot.pages = (answers.search.get(shot.url) || []).filter(page => hostOf(page.url))
        .map(page => recall({ ...page, answer: null, memo: `${shot.memo} ${page.url}` }, 'answer'));
      shot.score = answers.ai.get(shot.url) ?? null;
    }
    for (const shot of view.listing) {
      const look = answers.look.get(shot.url);
      shot.look = look ? recall({ ...look, memo: shot.memo }, 'kind') : null;
      recall(shot, 'stamp');
      shot.promo = look?.kind === 'promo';
    }
    return toCheck(view);
  }

  const toCheck = view => ({ kind: view.kind, ...ShieldPayImageSignals.build(view) });

  // Ảnh check cùng khung hình với ảnh rao bán thì có thể chỉ là ảnh cũ ghép thêm tờ giấy.
  async function compareFrames(view) {
    const listing = await Promise.all(view.listing.map(s => grayOf(s.url)));
    for (const shot of view.check) {
      const mine = await grayOf(shot.url);
      const twin = listing.findIndex(other => ['same', 'same_frame'].includes(ShieldPaySamePhoto.compare(other, mine).verdict));
      if (twin < 0) continue;
      Object.assign(shot, { same_frame: 'maybe', twin: view.listing[twin].url, pair: `${shot.memo} ${view.listing[twin].memo}` });
      recall(shot, 'same_frame');
    }
  }

  async function grayOf(url) {
    const side = ShieldPaySamePhoto.SIDE;
    const image = await photos.loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, side, side);
    return ShieldPaySamePhoto.toGray(pen.getImageData(0, 0, side, side).data);
  }


  // ---------- Hộp câu hỏi dưới kết quả ----------

  // Câu hỏi về hai ảnh giống nhau đi theo cả cặp ảnh, các câu khác đi theo một ảnh, một trang hoặc cả nhóm ảnh.
  function noteOf(holder, key) {
    const about = key === 'same_frame' ? holder.pair : typeof holder.memo === 'object' ? holder.memo[key] : holder.memo;
    return `${key} ${about}`;
  }

  // Lấy lại điều người mua đã chọn ở lần kiểm tra trước, nếu vẫn là ảnh hay trang đó.
  function recall(holder, key) {
    const note = noteOf(holder, key);
    if (told.has(note)) holder[key] = told.get(note);
    return holder;
  }

  // Google có thể trả về địa chỉ mà Chrome không đọc được.
  function hostOf(address) {
    try { return new URL(address).hostname; } catch { return ''; }
  }

  // Thay một câu trả lời, chấm lại, và quay về như cũ nếu không chấm lại được. holder là view, một ảnh hoặc một trang.
  const change = (view, holder, key, value, focus) => ShieldPayReview.inOrder(async () => {
    const before = holder[key];
    holder[key] = value;
    const { photos: seen, signals } = toCheck(view);
    const states = Object.fromEntries(Object.entries(signals).map(([id, signal]) => [id, signal.state]));
    if (!await ShieldPayReview.replaceSignals(states, seen)) holder[key] = before;
    else {
      told.set(noteOf(holder, key), value);
      document.querySelector(`[data-answer="${focus}"]`)?.focus({ preventScroll: true });
    }
  });

  // options là [[chữ, giá trị]]. Bấm lại nút đang chọn thì bỏ chọn, về giá trị empty.
  function choices(view, holder, key, id, options, empty = null) {
    const row = el('div', 'segment');
    row.setAttribute('role', 'group');
    if (options.length === 3) row.style.gridTemplateColumns = '1fr';
    row.append(...options.map(([label, value]) => {
      const node = button('', label, () => change(view, holder, key, holder[key] === value ? empty : value, `${id}-${value}`));
      node.dataset.answer = `${id}-${value}`;
      node.setAttribute('aria-pressed', String(holder[key] === value));
      return node;
    }));
    return row;
  }

  function sources(view) {
    const shots = [
      ...names(view.listing).map((name, i) => ({ name, shot: view.listing[i], id: `l${i}` })),
      ...names(view.check, ' check').map((name, i) => ({ name, shot: view.check[i], id: `c${i}` }))
    ];
    return [searchPlace(view, shots), aiPlace(view, shots), checkPlace(view)];
  }

  function searchPlace(view, shots) {
    const found = shots.filter(({ shot }) => shot.pages.length);
    const count = found.reduce((sum, { shot }) => sum + shot.pages.length, 0);
    const said = [];
    if (view.search !== 'ok') said.push(PROBLEMS[view.search] || PROBLEMS.error);
    if (count) said.push(`Có ${count} trang có thể đang đăng ảnh này. Google hay đưa nhầm, nên hãy so hai ảnh, mở trang rồi chọn trang đó của ai.`);
    else if (view.search === 'ok') said.push('Không thấy trang công khai nào có ảnh này. Google không thấy ảnh trong nhóm kín và tin nhắn riêng, nên đây chưa có nghĩa là ảnh thật.');

    if (view.looked !== 'ok') said.push('Chưa nhờ được AI của Google xem ảnh chụp thật hay ảnh quảng cáo.');

    const nodes = found.map(({ name, shot, id }) => {
      const box = el('div', 'matchgroup');
      const head = el('div', 'matchhead');
      head.append(thumbnail(shot.url, name), el('b', '', name));
      box.append(head, ...shot.pages.map((page, i) => pageRow(view, page, `${id}p${i}`)));
      return box;
    });
    if (view.search !== 'ok') {
      nodes.push(
        el('p', 'signalnote', 'Bạn có thể tự tìm: mở Google Hình ảnh, bấm biểu tượng máy ảnh, đưa ảnh người bán vào rồi chọn điều bạn thấy.'),
        link('https://www.google.com/imghp', 'Mở Google Hình ảnh'),
        choices(view, view, 'self_search', 'self', [['Không thấy ở đâu', 'none'], ['Thấy ở trang của người khác', 'other'], ['Chỉ thấy ở trang của hãng', 'promo']])
      );
      if (view.check.length) {
        nodes.push(el('p', 'signalnote', 'Tìm thêm ảnh check bằng cách đó. Bạn thấy gì?'),
          choices(view, view, 'self_check', 'selfcheck', [['Không thấy ở đâu', 'none'], ['Có ở trang khác', 'other']]));
      }
    }
    const asked = new Set();                 // các cảnh của một video thường có cùng một chữ: chỉ hỏi một lần
    for (const { name, shot, id } of shots) {
      if (shot.promo && view.kind === 'stock' && !view.check.length) {
        nodes.push(el('p', 'signalnote', `${name} trông như ảnh quảng cáo, không phải ảnh tự chụp. Đúng không?`),
          choices(view, shot.look, 'kind', `${id}k`, [['Đúng, ảnh quảng cáo', 'promo'], ['Không, ảnh chụp thật', 'real']], 'promo'));
      }
      const printed = (shot.look?.shops || []).join('”, “');
      if (!printed || asked.has(printed)) continue;
      asked.add(printed);
      nodes.push(el('p', 'signalnote', `${name} có in chữ “${printed}”. Đây có phải tên người bán không?`),
        choices(view, shot, 'stamp', `${id}s`, [['Đúng', 'own'], ['Tên người khác', 'other']]));
    }
    return place('Đã đăng ở nơi khác chưa?', said.join(' '), '', nodes);
  }

  function pageRow(view, page, id) {
    const row = el('div', 'post' + (page.answer === 'wrong' ? ' dropped' : ''));
    const line = el('div', 'matchpage');
    if (page.image) {
      const image = el('img');
      image.alt = 'Ảnh trên trang này';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => image.remove());
      image.src = page.image;
      line.append(image);
    }
    const text = el('div');
    text.append(link(page.url, page.title), el('span', 'postdate', hostOf(page.url) + (page.part ? ' · chỉ trùng một phần ảnh' : '')));
    line.append(text);
    row.append(line, choices(view, page, 'answer', id, [
      ['Của người khác', 'other'], ['Của người bán này', 'own'], ['Của hãng, ảnh quảng cáo', 'promo'], ['Không phải ảnh này', 'wrong']]));
    row.lastChild.classList.add('pairs');
    return row;
  }

  function aiPlace(view, shots) {
    const list = el('ul', 'verdicts');
    let suspected = false;
    for (const { name, shot } of shots) {
      const isCheck = view.check.includes(shot);
      const likely = shot.score >= ShieldPayImageSignals.AI_LIKELY;
      const labelled = Boolean(shot.look?.ai_label);
      suspected ||= likely || labelled || shot.mark === 'created';
      const said = shot.mark === 'created' ? 'tệp tự ghi là do AI tạo.'
        : labelled ? 'trên ảnh có ghi là do AI tạo.'
        : likely ? 'máy dò nghi là do AI tạo. Máy có thể nhầm.'
        : shot.mark === 'edited' && isCheck ? 'tệp ghi là có chỉnh sửa bằng AI, nên chưa dùng làm bằng chứng được. Hãy xin ảnh chưa chỉnh sửa.'
        : shot.mark === 'edited' ? 'tệp ghi là có chỉnh sửa bằng AI. Nhiều người chỉnh ảnh cho đẹp nên không cộng điểm.'
        : shot.score === null ? 'tệp không ghi gì về AI, chưa dò được phần hình.'
        : shot.score > 1 - ShieldPayImageSignals.AI_LIKELY ? 'máy dò không chắc.'
        : 'chưa thấy dấu AI.';
      list.append(el('li', '', `${name}: ${said}`));
    }
    const note = view.ai === 'ok' ? '' : (PROBLEMS[view.ai] || PROBLEMS.error) + ' Vẫn đọc được lời khai trong tệp. ';
    const nodes = [list];
    if (suspected) nodes.push(link('https://synthid.com/', 'Tự xem thêm bằng SynthID của Google (tiếng Anh, cần đăng nhập)'));
    return place('Có phải do AI tạo không?', note + 'Không thấy dấu AI chưa có nghĩa là ảnh thật.', '', nodes);
  }

  function checkPlace(view) {
    if (!view.check.length) {
      return place('Người bán có đang giữ món hàng không?', 'Chưa biết, vì chưa có ảnh check. Có ảnh check thì sửa ảnh đã đưa vào rồi kiểm tra lại.', '', [
        requestBox(view.kind), choices(view, view, 'refused', 'refused', [['Người bán không chịu gửi', true]], false)]);
    }
    const nodes = [
      el('p', 'signalnote', `Trên tờ giấy có mã ${view.request.code}, hoặc đúng câu bạn đã yêu cầu không?`),
      choices(view, view, 'code', 'code', [['Có, đúng', 'right'], ['Không có hoặc sai', 'wrong']]),
      el('p', 'signalnote', 'Tờ giấy ghi tên ai?'),
      choices(view, view, 'name', 'name', [['Tên người bán', 'right'], ['Tên một người khác, không phải bạn', 'other'], ['Không ghi tên người bán', 'none']])
    ];
    if (view.check.some(s => s.still)) nodes.push(el('p', 'signalnote', 'Video này đứng yên từ đầu tới cuối, giống một tấm ảnh.'));
    view.check.forEach((shot, i) => {
      if (!shot.twin) return;
      const pair = el('div', 'thumbs');
      pair.append(thumbnail(shot.twin, 'ảnh rao bán'), thumbnail(shot.url, 'ảnh check'));
      nodes.push(el('p', 'signalnote', 'Hai ảnh này gần như cùng một khung hình. Ảnh check có phải là ảnh rao bán ghép thêm tờ giấy không?'), pair,
        choices(view, shot, 'same_frame', `frame${i}`, [['Đúng, chỉ khác tờ giấy', 'yes'], ['Không, chụp lại thật', 'no']], 'maybe'));
    });
    const text = view.code && view.name ? '' : 'Hãy xem ảnh check và trả lời hai câu dưới đây, điểm sẽ được tính lại.';
    return place('Người bán có đang giữ món hàng không?', text, '', nodes);
  }


  // ---------- Khởi động ----------

  function chooseKind(value) {
    kind = value;
    for (const node of $('imageKind').children) node.setAttribute('aria-pressed', String(node.value === value));
    render();
  }

  function reset() {
    given = { listing: [], check: [] };
    for (const known of [...Object.values(answers), told, ids]) known.clear();
    target = 'listing';
    chooseKind('stock');
  }

  function init(functions) {
    app = functions;
    for (const node of $('imageKind').children) node.addEventListener('click', () => chooseKind(node.value));
    document.addEventListener('paste', event => {
      // Ở Nhập nhiều mục thì khung này còn nằm trong một nhóm đang gấp hay mở.
      if (!$('imageSlots').checkVisibility()) return;
      const files = [...event.clipboardData.files].filter(f => f.type.startsWith('image/') || isVideo(f));
      if (!files.length) return;
      event.preventDefault();
      app.toast(`Đang dán vào ô “${SLOTS[target].title}”.`);
      add(target, files);
    });
    for (const kind of ['pointerdown', 'focusin']) {
      $('imageSlots').addEventListener(kind, event => { target = event.target.closest('[data-slot]')?.dataset.slot || target; });
    }
    reset();
  }

  return {
    init, prepare, filled, reset,
    direct: 'ảnh đã xác nhận là lấy của người khác, hoặc tệp tự ghi là do AI tạo',
    scoring: 'Xanh: dưới 20 điểm, đã tìm ảnh trùng, đã dò ảnh AI, và có ảnh check đúng mã, đúng tên. Thiếu một trong các phần đó thì đèn không sáng.'
  };
})();
