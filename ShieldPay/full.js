'use strict';

/* Nhập nhiều mục: chạy cùng lúc các mục người mua đã nhập, rồi máy chủ gộp thành một kết quả (backend/shieldpay/full/).
 * Mỗi mục vẫn là đúng mã của mục đó: cùng khung nhập, cùng cách tra, cùng màn hình kết quả khi bấm vào xem.
 * Sửa một mục rồi quay lại thì kết quả chung được chấm lại.
 */
globalThis.ShieldPayFull = (() => {

  const { $, el, button } = ShieldPayTools;
  const review = ShieldPayReview;
  const { twoReports } = ShieldPayFullLinks;

  // Thứ tự nhập, cũng là thứ tự gợi ý kiểm tra thêm: mục dễ có và dễ thấy lời tố đứng trước.
  const PARTS = {
    bank:   { check: ShieldPayBank,   name: 'Tài khoản nhận tiền', short: 'Tài khoản', add: 'Có số tài khoản họ đưa thì tìm được bài tố và tên chủ tài khoản.' },
    phone:  { check: ShieldPayPhone,  name: 'Số điện thoại',       short: 'SĐT',       add: 'Có số điện thoại hoặc Zalo của họ thì tìm được bài tố.' },
    social: { check: ShieldPaySocial, name: 'Link Facebook',       short: 'Link',      add: 'Có link Facebook của họ thì xem được bình luận và bài cũ.' },
    chat:   { check: ShieldPayChat,   name: 'Tin nhắn',            short: 'Tin nhắn',  add: 'Dán đoạn chat thì máy tìm được lời thúc ép và lời né cho xem hàng.' },
    image:  { check: ShieldPayImage,  name: 'Ảnh, video món hàng', short: 'Ảnh/video', add: 'Có ảnh món hàng thì biết ảnh đã đăng ở nơi khác chưa và có phải do AI tạo không.' },
    price:  { check: ShieldPayPrice,  name: 'Giá',                 short: 'Giá',       add: 'Có tên món và giá thì biết người bán có bán rẻ bất thường không.' }
  };
  const KEYS = Object.keys(PARTS);
  const REASONS_SHOWN = 4;

  // Còn thiếu gì, nói ngắn hơn lời của từng mục.
  const MISSING = {
    chat: ({ chat, enough, confirmed }) => chat !== 'ok' ? 'Bấm Xem và sửa rồi trả lời câu "Bạn là ai trong đoạn chat?".' : [
      confirmed === 'ok' ? '' : 'Bấm Xem và sửa, trả lời câu "Bạn đã chuyển tiền chưa?" và xem hết danh sách dấu hiệu.',
      enough === 'ok' ? '' : 'Thêm phần chat nói về tiền, tài khoản và giao hàng, vì đoạn này còn ngắn hoặc có ảnh máy không đọc được.'
    ].filter(Boolean).join(' '),
    image: () => 'Bấm Xem và sửa để xem phần nào chưa kiểm tra được. Ảnh cần có thêm ảnh check, tức ảnh món hàng cạnh tờ giấy ghi mã và tên người bán.',
    price: () => 'Bấm Xem và sửa rồi thêm một giá bạn thấy ở nơi khác.'
  };

  // Dấu hiệu cho biết có người tố. Hai mục cùng có mà máy không so được bài thì hỏi người mua.
  const REPORTED = ['many_reports', 'one_report', 'old_report', 'many_accusers', 'one_accuser'];

  let app = null;
  let current = null;           // lượt đang hiện ở màn hình kết quả, xem newRun
  let waitingRun = null;        // lượt đang chạy. Dừng giữa chừng thì lượt trước còn nguyên


  // ---------- Màn hình nhập ----------

  // Khung nhập của từng mục được chuyển vào nhóm của nó, nên không có ô nhập thứ hai và chữ đã gõ còn nguyên.
  function arrange(isFull) {
    for (const key of KEYS) {
      const panel = $(key + 'Panel');
      const home = isFull ? groupOf(key).querySelector('.groupbody') : $('fullPanel').parentElement;
      if (panel.parentElement !== home) home.insertBefore(panel, isFull ? null : $('fullPanel'));
      if (isFull) panel.hidden = false;
    }
    if (isFull) showFilled();
  }

  function groupOf(key) { return document.querySelector(`[data-part=${key}]`); }

  function showFilled() {
    for (const key of KEYS) groupOf(key).querySelector('.gcheck').hidden = !PARTS[key].check.filled();
  }

  function openGroup(key) {
    app.nav('home');
    app.setMode('full');
    for (const other of KEYS) groupOf(other).open = other === key;
    groupOf(key).scrollIntoView({ block: 'start' });
  }


  // ---------- Bấm Kiểm tra ----------

  function run() {
    const keys = KEYS.filter(key => PARTS[key].check.filled());
    if (!keys.length) return app.showError('Hãy nhập ít nhất một mục.');
    const ready = {};
    const isPage = Boolean(keys.includes('social') && PARTS.social.check.prepare().isPage);
    for (const key of keys) {
      ready[key] = PARTS[key].check.prepare({ hasLink: keys.includes('social') && !isPage });
      if (!ready[key].error) continue;
      openGroup(key);
      return app.showError(`${PARTS[key].name}: ${ready[key].error}`);
    }
    // Chỉ có một mục thì không có gì để gộp.
    if (keys.length === 1) return app.run(keys[0]);
    if (!ShieldPayTools.inviteCode()) return app.showError('Hãy nhập mã mời dùng thử.');
    if (app.remindOnce(keys.map(key => ready[key].remind).filter(Boolean).join(' '))) return;
    const kinds = [...new Set(keys.map(key => ready[key].consent).filter(Boolean))];
    const names = Object.fromEntries(keys.map(key => [ready[key].consent, PARTS[key].name]));
    ShieldPayTools.withConsents(kinds, () => {
      ShieldPayTools.keepCode();
      // Lượt vừa chạy mà chưa gộp được thì những mục đã xong vẫn dùng lại được, để không tốn thêm một lượt AI.
      const old = [waitingRun, current].flatMap(run => run?.entries || []);
      newRun(keys.map(key => newEntry(key, ready[key], old)), current?.told()).start();
    }, names);
  }

  /* Một mục trong một lượt. made là "reading" của mục đó (xem review.js) khi máy chủ đã trả lời, ready.result là kết quả
   * có ngay trên máy. Không có cả hai là chưa kiểm tra được, problem là lý do. */
  function newEntry(key, ready, old) {
    const before = ready.same && old.find(entry => entry.key === key && entry.ready.same === ready.same && entry.made);
    return { key, ready, made: before ? before.made : null, problem: '', isRunning: false, skip: null };
  }

  const isDone = entry => Boolean(entry.made || entry.ready.result);
  const resultOf = entry => entry.made?.result || entry.ready.result;
  const hasEnough = entry => isDone(entry) && !['insufficient', 'too_new'].includes(resultOf(entry).level);
  // 84912... và 0912... là một số.
  const plainDigits = digits => String(digits || '').replace(/^(84|0)/, '');
  const nameOf = key => PARTS[key]?.name || 'So các mục với nhau';


  // ---------- Một lượt kiểm tra ----------

  /* entries là các mục đã nhập, xem newEntry. before là told() của lượt trước. Trả về {entries, start, showDone, back, told}. */
  function newRun(entries, before) {
    let answered = before;      // {value: 'same' | 'different', about} câu người mua trả lời khi máy không so được hai lời tố, xem sameAccuser
    let sent = '';              // dữ liệu của lần chấm chung gần nhất, để biết có gì đổi không
    // "reading" của kết quả chung, xem review.js
    const overall = { check: { read_by: 'ai', photos: {} }, questions: [], problem: null, answers: {}, confirmed: new Set(), shots: {}, record: null, declined: false };
    const run = { entries, start: () => check(entries.filter(entry => !isDone(entry) || entry.made?.problem)), showDone, back, told: () => answered, has: method => entries.some(entry => entry.made?.method === method), refresh };


    // ---------- Chạy các mục ----------

    // Chạy các mục trong list, so các mục với nhau, rồi hiện kết quả chung.
    async function check(list) {
      const mine = review.begin();
      waitingRun = run;
      for (const entry of list) Object.assign(entry, { isRunning: true, skip: new AbortController(), problem: 'Mục này chưa chạy xong.' });
      showWaiting();
      app.nav('reading');
      try {
        await review.checkServer(mine.signal);
        await Promise.all(list.map(entry => runOne(entry, mine)));
        await review.queued(async () => {
          mine.signal.throwIfAborted();
          // Người mua đang sửa một mục trong lúc chờ thì để yên, bấm quay về là được chấm chung.
          if (isInPart()) {
            return app.toast('Đã thử lại xong. Bấm Kết quả chung để xem.');
          }
          await compareParts();
          await recount(() => !mine.signal.aborted, mine.signal);
        });
      } catch (e) {
        if (mine.signal.aborted) return;
        mine.abort();
        if (isInPart()) return app.toast(e.message);
        // Thử lại một mục mà hỏng thì kết quả đang có vẫn dùng được.
        if (current === run) draw();
        app.nav(current === run ? 'result' : 'home');
        if (current === run) app.toast(e.message); else app.showError(e.message);
      }
    }

    // Người mua đang mở một mục của chính kết quả này.
    function isInPart() {
      return current === run && !$('page-result').hidden && entries.some(entry => entry.made && review.isShown(entry.made.method));
    }

    async function runOne(entry, mine) {
      const { method, target, data, shots } = entry.ready;
      try {
        const made = await review.gather(method, target, data, shots, AbortSignal.any([mine.signal, entry.skip.signal]));
        mine.signal.throwIfAborted();
        made.inside = true;
        // Thử lại mà AI vẫn không đọc được thì giữ những gì người mua đã tự chọn.
        if (!entry.made || !made.problem) entry.made = made;
      } catch (e) {
        // Mã mời sai thì mục nào cũng hỏng, nên dừng cả lượt.
        if (mine.signal.aborted || e.status === 401) throw e;
        entry.problem = entry.skip.signal.aborted ? 'Bạn đã xem kết quả khi mục này chưa xong.' : e.message;
      } finally {
        entry.isRunning = false;
      }
      if (!mine.signal.aborted) showWaiting();
    }

    function showWaiting() {
      const running = entries.filter(entry => entry.isRunning);
      $('readingTitle').textContent = `Đang kiểm tra ${entries.length} mục`;
      $('readingNote').textContent = running.some(entry => entry.key === 'social') || running.some(entry => entry.key === 'image') ? 'Đọc ảnh thường mất 10 đến 30 giây.' : 'Thường mất vài giây.';
      $('readingParts').replaceChildren(...entries.map(entry => el('li', '', `${nameOf(entry.key)}: ${entry.isRunning ? 'đang kiểm tra' : isDone(entry) ? 'xong' : 'chưa được'}`)));
      $('readingParts').hidden = false;
      $('showDone').hidden = !running.length || !entries.some(entry => entry.made && !entry.isRunning);
    }

    // Người mua không muốn chờ thêm. Mục chưa xong được ghi là chưa kiểm tra được, và bấm Thử lại được.
    function showDone() {
      for (const entry of entries) if (entry.isRunning) entry.skip.abort();
    }


    // ---------- So các mục với nhau, rồi chấm chung ----------

    const madeOf = key => entries.find(entry => entry.key === key)?.made;

    async function compareParts() {
      const social = madeOf('social'), bank = madeOf('bank');
      // Tên Trang thường là tên shop, không phải tên người, nên không đem so với tên chủ tài khoản.
      const isPage = entries.some(entry => entry.ready.isPage);
      if (social && !isPage) bank?.method.learnSeller({ shown: social.display_name || '', link: social.target });

      // Một bài có cả số điện thoại và số tài khoản: đã đọc ở mục này thấy chỉ là tranh chấp thì mục kia cũng vậy.
      const own = entries.map(({ made }) => made?.method.verdicts?.() || {});
      const disputes = own.map(verdicts => Object.fromEntries(Object.entries(verdicts).filter(([, value]) => value === 'dispute')));
      entries.forEach(({ made }, i) => made?.method.adopt?.(Object.assign({}, ...disputes.filter((_, j) => j !== i))));
      for (const { made } of entries) await catchUp(made);
    }

    // Dữ liệu của một mục đổi khi mục đó không hiện trên màn hình, hoặc lần trước chưa chấm lại được: chấm lại cho khớp.
    async function catchUp(made) {
      if (made?.method.now) await review.changeQuietly(made, made.method.now());
    }

    function reported() { return entries.filter(entry => entry.made?.result.signals.some(signal => REPORTED.includes(signal.id))); }

    // Hai lời tố có ở hai bài khác nhau không: true, false, hoặc undefined khi máy không so được.
    function areTwoReports() {
      const answer = twoReports(Object.fromEntries(entries.filter(({ made }) => made?.method.reports).map(({ key, made }) => [key, made.method.reports()])));
      // Có thêm một mục bị tố mà không có link, ví dụ trong ảnh bình luận, thì chưa thể nói là chỉ có một người tố.
      return answer || reported().every(({ made }) => made.method.reports?.().length) ? answer : undefined;
    }

    // Những lời tố mà câu trả lời "cùng một người" nói về. Đổi lời tố thì câu trả lời cũ không còn dùng được.
    function accused() {
      return JSON.stringify(reported().map(({ key, ready, made }) => [key, ready.target, made.method.reports?.(), made.result.signals.map(s => s.id).filter(id => REPORTED.includes(id))]));
    }

    // Câu trả lời chỉ dùng cho đúng những lời tố lúc trả lời.
    function sameAccuser() { return answered?.about === accused() ? answered.value : undefined; }

    // Đã đỏ sẵn thì câu trả lời không đổi được gì, nên không hỏi.
    function needsAnswer() {
      return reported().length > 1 && areTwoReports() === undefined && (sameAccuser() || overall.result.level !== 'high');
    }

    function checkNow() {
      const links = {};
      const isTwo = areTwoReports() ?? (sameAccuser() && sameAccuser() === 'different');
      // Người mua có thể vừa bỏ lời tố ở một mục.
      if (isTwo !== undefined && reported().length > 1) links.two_reports = isTwo ? 'yes' : 'no';
      if (entries.some(entry => entry.ready.notTheirs)) links.hotline = 'yes';
      return {
        parts: Object.fromEntries(entries.filter(entry => entry.made).map(({ key, made }) => [key, review.currentCheck(made)])),
        failed: entries.filter(entry => !isDone(entry)).map(entry => entry.key),
        links
      };
    }

    // isStill cho biết người mua còn chờ kết quả này không, để câu trả lời đến muộn không đè lên thứ họ đang xem.
    async function recount(isStill, signal) {
      const now = checkNow();
      const result = await ShieldPayTools.call('POST', 'full/score', now, signal);
      if (!isStill()) return;
      const isNew = current !== run;
      const isChanged = !isNew && JSON.stringify(now) !== sent;
      sent = JSON.stringify(now);
      result.formula = formulaOf(result);
      // Tên riêng của lượt này, ví dụ "khác tên chủ shop".
      const labelOf = (part, id, label) => madeOf(part)?.method.labels?.[id] || label;
      for (const s of result.signals) s.label = labelOf(s.part, s.id, s.label);
      for (const l of result.light_parts) l.labels = l.labels.map((label, i) => labelOf(l.part, l.ids[i], label));
      result.light = result.light_parts.map(l => ({ label: l.labels.join('; '), points: l.points, strength: 'weak' }));
      overall.method = methodNow();
      overall.target = `${entries.length} mục: ${entries.map(entry => PARTS[entry.key].short).join(', ')}`;
      overall.result = result;
      current = run;
      await review.open(overall, !isNew);
      if (signal || !$('page-result').hidden) app.nav('result');
      if (isChanged) await review.updateRecord();
    }

    /* Đổi một điều của cả lượt rồi chấm lại. change chạy khi tới lượt và trả về hàm để quay về như cũ,
     * hoặc không trả về gì khi không còn gì để đổi, ví dụ người mua bấm hai lần. */
    function changeAll(change) {
      return review.inOrder(async () => {
        const isStill = review.watch();
        const undo = change();
        if (!undo) return;
        try {
          await recount(isStill);
        } catch (e) {
          undo();
          if (!isStill()) return;
          draw();
          throw e;
        }
      });
    }


    // ---------- Màn hình kết quả chung ----------

    function methodNow() {
      const tags = entries.map(entry => entry.ready.method?.tag).filter(Boolean);
      const absent = KEYS.filter(key => !entries.some(entry => entry.key === key)).map(key => PARTS[key].short);
      return {
        id: 'full',
        editInForm: true,
        words: { places: ['kiểm tra', 'mục'], privacy: 'Không lưu ảnh, tên, link hay số nào.' },
        // Tên trang là thứ người mua dễ nhớ nhất, không có thì lấy mục đầu.
        tag: tags.find(tag => tag.startsWith('trang ')) || tags[0] || 'nhiều mục',
        places: () => entries.map(entry => [PARTS[entry.key].short, hasEnough(entry)]),
        remark: () => absent.length ? `Chưa nhập: ${absent.join(', ')}` : '',
        saved: () => ({
          facts: entries.flatMap(({ key, ready, made }) => [[nameOf(key), ready.target], ...(made?.method.saved?.().facts || [])]),
          links: entries.flatMap(({ made }) => made?.method.saved?.().links || [])
        }),
        checkNow, draw,
        editedNow: () => entries.filter(entry => entry.made).flatMap(({ key, made }) => review.editedIds(made).map(id => `${key}.${id}`))
      };
    }

    function draw() {
      const { result } = overall;
      $('foundBox').replaceChildren(el('div', 'boxtitle', 'Vì sao'), ...reasons(result));
      $('foundBox').hidden = false;
      const boxes = [needsAnswer() ? question() : null, contactsBox(), missingBox(), box('Kết quả từng mục', ...entries.map(partRow)), result.level === 'high' ? null : suggestion()];
      $('reviewMore').replaceChildren(...boxes.filter(Boolean));
      $('reviewMore').hidden = false;
    }

    function reasons({ signals, light_parts: light, same_fact: same }) {
      const rows = [
        ...signals.map(s => reason(s.label, s.points, nameOf(s.part))),
        ...light.map(l => reason(`Dấu hiệu nhẹ ở ${nameOf(l.part)}`, l.points, l.labels.join('. ') + '.'))
      ];
      const more = rows.splice(REASONS_SHOWN);
      if (more.length) {
        const folded = el('details', 'moreslots');
        folded.append(el('summary', '', `Xem thêm ${more.length} dấu hiệu`), ...more);
        rows.push(folded);
      }
      if (!rows.length) rows.push(el('p', 'grouphint', 'Không có dấu hiệu nào.'));
      const notes = new Set(same.map(s => `${nameOf(s.part)} và ${nameOf(s.counted_in)}: ${s.note}`));
      return [...rows, ...[...notes].map(text => el('p', 'grouphint samefact', text))];
    }

    function partRow(entry) {
      const { key, ready, made, problem } = entry;
      const result = resultOf(entry);
      const row = el('div', 'signal');
      row.dataset.row = key;
      const head = el('div', 'signalhead');
      const said = !result ? 'Chưa kiểm tra được' : hasEnough(entry) && result.score !== null ? `${result.score} điểm` : result.label;
      head.append(el('b', '', nameOf(key)), app.levelPill(result?.level, said));
      const tools = el('div', 'signaltools');
      if (result) tools.append(button('secondary', 'Xem và sửa', () => openPart(entry)));
      if (!result || made?.problem) tools.append(button('secondary', 'Thử lại', () => check([entry])));
      if (!result && entries.some(other => other.made)) tools.append(button('textbtn', 'Bỏ mục này', () => {
        changeAll(() => {
          const at = entries.indexOf(entry);
          if (at < 0) return null;
          entries.splice(at, 1);
          return () => entries.splice(at, 0, entry);
        });
      }));
      row.append(head, el('p', 'signalnote', result ? ready.target : problem), tools);
      return row;
    }

    // Có lời tố ở hai mục mà không so được bài, ví dụ một lời tố nằm trong ảnh bình luận.
    function question() {
      const row = el('div', 'segment');
      row.setAttribute('role', 'group');
      row.append(...[['Khác người', 'different'], ['Cùng một người', 'same']].map(([label, value]) => {
        // Quyết định ngay khi vẽ, để bấm hai lần không thành bỏ chọn.
        const isOn = sameAccuser() === value;
        const node = button('', label, () => changeAll(() => {
          const old = answered;
          if ((sameAccuser() === value) !== isOn) return null;
          answered = isOn ? undefined : { value, about: accused() };
          return () => { answered = old; };
        }));
        node.setAttribute('aria-pressed', String(isOn));
        return node;
      }));
      return box('Có phải cùng một người tố không?', el('p', 'grouphint',
        `${reported().map(entry => nameOf(entry.key)).join(' và ')} đều có lời tố. Mở từng mục, so tên người tố và nội dung. Chưa rõ thì để trống, khi đó chỉ tính một lần.`), row);
    }

    // Đèn không sáng vì mục đã nhập còn thiếu dữ liệu, nên chỉ rõ thiếu gì ở đâu.
    function missingBox() {
      if (overall.result.level !== 'insufficient') return null;
      const rows = entries.filter(entry => isDone(entry) && resultOf(entry).level === 'insufficient').map(entry => {
        const { advice } = resultOf(entry);
        const row = el('div', 'signal');
        row.append(el('b', '', nameOf(entry.key)), el('p', 'signalnote', (MISSING[entry.key]?.(entry.made.check.photos) || advice.find(a => a.title !== 'Trong lúc chờ')?.text || resultOf(entry).verdict)));
        return row;
      });
      return rows.length ? box('Cần thêm để đèn sáng', ...rows) : null;
    }

    /* Số người bán gửi trong đoạn chat khác số người mua đã nhập. Người bán có thể có nhiều tài khoản, nên chỉ chỉ ra để
     * người mua kiểm tra số sắp chuyển tiền, không cộng điểm. */
    function contactsBox() {
      const found = madeOf('chat')?.method.contacts?.();
      if (!found) return null;
      const typed = key => entries.find(entry => entry.key === key)?.ready.target.split(' · ') || [];
      const [account, bankName] = typed('bank');
      const isTyped = ({ digits, bank }) => account?.toUpperCase() === digits.toUpperCase() && (!bank || ShieldPayBanks.find(bank).name === bankName);
      const inAccounts = digits => found.accounts.some(a => plainDigits(a.digits) === plainDigits(digits));
      const rows = [
        ...found.accounts.filter(a => !isTyped(a)).map(a => ['Tài khoản ' + a.digits + (a.bank ? ' · ' + ShieldPayBanks.find(a.bank).name : ''), 'bank', a]),
        ...found.phones.filter(p => plainDigits(typed('phone')[0]) !== plainDigits(p.digits) && !inAccounts(p.digits)).map(p => ['Số điện thoại ' + p.digits, 'phone', p])
      ].map(([label, key, { digits, bank }]) => {
        const row = el('div', 'chatcontact');
        row.append(el('span', '', label), button('textbtn', 'Kiểm tra số này', () => { openGroup(key); app.openCheck(key, digits, bank); }));
        return row;
      });
      if (!rows.length) return null;
      return box('Số trong đoạn chat bạn chưa kiểm tra', el('p', 'grouphint', 'Hãy kiểm tra đúng số tài khoản bạn sắp chuyển tiền vào.'), ...rows);
    }

    function suggestion() {
      const key = KEYS.find(name => !entries.some(entry => entry.key === name));
      return key ? box('Nên kiểm tra thêm: ' + nameOf(key), el('p', 'grouphint', PARTS[key].add), button('secondary', 'Nhập thêm mục này', () => openGroup(key))) : null;
    }


    // ---------- Mở một mục, rồi quay lại ----------

    function openPart({ key, ready, made }) {
      if (made) return review.inOrder(async () => {
        const isStill = review.watch();
        await catchUp(made).catch(e => app.toast(e.message));
        if (isStill()) await review.open(made);
      });
      review.hideReview();
      app.showResult(key, ready.target, ready.result, false, true);
    }

    // Chờ các lần sửa đang chạy xong rồi mới chấm chung. Trong lúc chờ thì khóa màn hình, để không mất câu trả lời bấm thêm.
    async function back() {
      const isStill = review.watch();
      $('page-result').inert = true;
      const unlock = setTimeout(() => { $('page-result').inert = false; }, 8000);
      try {
        await review.inOrder(async () => {
          await compareParts();
          await recount(isStill);
        });
      } finally {
        clearTimeout(unlock);
        if (isStill()) $('page-result').inert = false;
      }
      if (current === run && !$('page-result').hidden) $('resultHeading').focus({ preventScroll: true });
    }

    // Một mục vừa có thêm dữ liệu khi người mua đang xem kết quả chung. Đang xem chỗ khác thì lần quay về sau sẽ chấm lại.
    function refresh() {
      if (!review.isShown(overall.method)) return;
      app.toast('AI đã đọc xong đoạn chat, đang tính lại.');
      return review.inOrder(async () => {
        const isStill = review.watch();
        await compareParts();
        if (isStill()) await recount(isStill);
      });
    }

    return run;
  }

  function box(title, ...nodes) {
    const node = el('div', 'box');
    node.append(el('div', 'boxtitle', title), ...nodes);
    return node;
  }

  function reason(label, points, note) {
    const row = el('div', 'signal');
    const head = el('div', 'signalhead');
    head.append(el('b', '', label), el('span', 'pts', '+' + points));
    row.append(head, el('p', 'signalnote', note));
    return row;
  }

  function formulaOf({ signals, light_parts: light, same_fact: same }) {
    const terms = [...signals.map(s => String(s.points)), ...light.map(l => `${l.points} (dấu hiệu nhẹ ở ${nameOf(l.part)})`)];
    const total = [...signals, ...light].reduce((sum, s) => sum + s.points, 0);
    return [
      terms.length ? `Điểm = ${terms.join(' + ')} = ${total}.` : 'Không có dấu hiệu nào được cộng điểm.',
      same.length ? 'Một việc thấy ở hai mục chỉ tính một lần.' : '',
      'Dấu hiệu nhẹ chỉ tính đủ ở một mục, mỗi mục khác thêm nhiều nhất 5 điểm, vì nhập càng nhiều mục càng dễ gặp vài dấu hiệu nhẹ ở người bán thật.',
      'Đỏ: có một dấu hiệu mạnh, hoặc từ 45 điểm với ít nhất hai dấu hiệu vừa, trong đó có bằng chứng trực tiếp như người tố, cảnh báo, hoặc điều người bán đã làm mà bạn xác nhận. Vàng: từ 20 điểm.',
      signals.some(s => s.id === 'seen_elsewhere') ? 'Ảnh đã có trên trang khác mà chưa rõ của ai thì không góp vào đèn đỏ.' : '',
      'Xanh: dưới 20 điểm và mọi mục đã nhập đều đủ dữ liệu. Kết quả chung không bao giờ nhẹ hơn một mục.'
    ].filter(Boolean).join(' ');
  }


  // ---------- Khởi động ----------

  function reset() {
    current = waitingRun = null;
    showFilled();
  }

  function init(functions) {
    app = functions;
    $('showDone').addEventListener('click', () => waitingRun?.showDone());
    for (const type of ['input', 'change']) $('fullPanel').addEventListener(type, showFilled);
    // Ảnh chụp xong thì không có sự kiện nhập, chỉ thấy ô ảnh đổi.
    new MutationObserver(showFilled).observe($('fullPanel'), { childList: true, subtree: true });
  }

  return { init, run, reset, arrange, openGroup, back: () => current.back(), refresh: method => current?.has(method) && current.refresh() };
})();
