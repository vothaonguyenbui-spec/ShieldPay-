'use strict';

/* Kiểm tra số điện thoại: nhận ra số chính thức ngay trên máy, còn lại thì tự tra rồi máy chủ chấm điểm.
 * Người mua bỏ được bài tố không đúng, và trả lời thêm những nơi máy không tra được.
 * Lệnh chấm điểm và bản ghi không có số. Chỉ lệnh tìm trên web gửi số qua máy chủ, và máy chủ không lưu.
 */
globalThis.ShieldPayPhone = (() => {

  const { $, el, button, stored, keep, withConsent } = ShieldPayTools;
  const { parse } = ShieldPayPhoneNumber;
  const lookup = ShieldPayPhoneLookup;

  const LINKS = {
    checkscam:    n => lookup.checkscamUrl(n.digits),
    google:       n => 'https://www.google.com/search?q=' + encodeURIComponent(n.forms.map(f => `"${f}"`).join(' OR ')),
    checkaduytin: n => 'https://checkaduytin.vn/search?q=' + encodeURIComponent(n.digits)
  };
  const SITES = ['checkscam', 'google', 'checkaduytin'];

  const METHOD = {
    id: 'phone',
    photos: {
      number: ['Loại số'], checkscam: ['checkscam.vn'], web: ['tìm trên web'], google: ['Google'], checkaduytin: ['checkaduytin.vn'],
      ntrust: ['ứng dụng nTrust'], call: ['gọi thử']
    },
    optional: ['web', 'google', 'checkaduytin', 'ntrust', 'call'],
    manyPeople: [],
    hiddenBy: { one_report: 'many_reports', old_report: ['many_reports', 'one_report'] },
    unclearChoices: {},
    extraCheck: () => ({}),
    // Bài tố sửa ngay ở hộp "Đã tra ở đâu", câu trả lời thêm thì sửa ở màn hình nhập.
    editInForm: true,
    sources,
    words: {
      reading: 'Đang tra số', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: 'Chưa kiểm tra', need: 'Chưa có câu trả lời: ',
      privacy: 'Không lưu số điện thoại.', edit: 'Tự kiểm tra thêm'
    }
  };

  let app = null;
  let answers = {};      // {tên câu hỏi: giá trị nút đã chọn}
  let looked = {};       // {checkscam, web} là kết quả đã tra, xem phone-lookup.js
  let verdicts = {};     // {link bài tố: 'yes' | 'no'} do người mua chọn
  let answeredFor = '';  // số mà mọi thứ ở trên đang nói về

  function number() { return parse($('singleValue').value); }

  function hasReports() { return SITES.some(site => answers[site] === 'found'); }

  function render() {
    const current = number();
    const typed = $('singleValue').value.trim() !== '';
    // Câu trả lời thuộc về một số cụ thể. Đổi số thì phải tra lại.
    if ((current.key || '') !== answeredFor) {
      answeredFor = current.key || '';
      answers = current.foreign ? { athome: 'yes' } : {};
      looked = {};
      verdicts = {};
    }
    const official = !current.error && ShieldPayOfficial.find(current);
    $('phoneKind').hidden = !typed || Boolean(current.error);
    if (!current.error) $('phoneKind').textContent = official ? `Số chính thức của ${official.name}.` : current.label + (current.warned ? `. Đầu số ${current.warned} hay bị cảnh báo lừa đảo.` : '.');
    $('phoneSteps').hidden = Boolean(current.error || official);
    $('phoneCheckscam').hidden = looked.checkscam?.status !== 'error';
    $('phoneForeign').hidden = !current.foreign;
    $('phoneReports').hidden = !hasReports();
    document.querySelectorAll('[data-ask] button').forEach(b =>
      b.setAttribute('aria-pressed', String(answers[b.parentElement.dataset.ask] === b.value)));
  }

  function open(site) {
    const current = number();
    if (current.error) return app.showError(current.error);
    // Mở ngay trong lượt bấm để trình duyệt không chặn thẻ mới.
    window.open(LINKS[site](current), '_blank', 'noopener,noreferrer');
  }

  const RANK = { one: 1, many: 2 };

  // Đổi những gì đã tra và câu trả lời thành nguồn đã xem và dấu hiệu, đúng tên trong rules.json của máy chủ.
  function toCheck(current) {
    const yes = condition => ({ state: condition ? 'yes' : 'no' });
    const unknown = { state: 'unreadable' };
    const seen = name => looked[name]?.status === 'ok' || name in answers;
    const places = ['checkscam', 'web', 'google', 'checkaduytin'];
    const photos = { number: 'ok' };
    for (const name of [...places, 'ntrust', 'call']) photos[name] = seen(name) ? 'ok' : 'missing';

    const counted = lookup.countReports(looked.checkscam, looked.web, verdicts);
    const told = hasReports() ? answers.reports : '';
    // Người mua và máy có thể thấy cùng một bài, nên lấy số lớn hơn chứ không cộng.
    const people = Math.max(counted.recent, RANK[told] || 0);
    const report = condition => places.some(seen) ? yes(condition) : unknown;
    return {
      photos,
      signals: {
        many_reports:    report(people >= 2),
        one_report:      report(people === 1),
        old_report:      report(!people && (counted.any || told === 'old')),
        ntrust_warning:  seen('ntrust') ? yes(answers.ntrust === 'warned') : unknown,
        foreign_number:  yes(current.foreign && answers.athome === 'yes'),
        warned_prefix:   yes(current.warned),
        internet_number: yes(current.kind === 'internet'),
        unreachable:     seen('call') ? yes(answers.call === 'failed') : unknown
      }
    };
  }

  // Nơi đã tra được số này rồi thì không hỏi lại.
  async function lookUp(current, signal) {
    const before = looked;
    const ask = (name, run) => before[name]?.status === 'ok' ? before[name] : run();
    const [checkscam, web] = await Promise.all([
      ask('checkscam', () => lookup.askCheckscam(current.digits, signal)),
      ask('web', () => lookup.askWeb(current, signal))
    ]);
    signal.throwIfAborted();
    looked = { checkscam, web: lookup.withoutRepeats(checkscam, web) };
    render();
    return toCheck(current);
  }

  function start(text) {
    const current = parse(text);
    if (current.error) return app.showError(current.error);
    render();
    const official = ShieldPayOfficial.find(current);
    if (official) return app.showLocalResult('phone', text, ShieldPayOfficial.result(official));

    const code = $('inviteCode').value.trim();
    if (hasReports() && !answers.reports) return app.showError('Hãy chọn có mấy người tố số này.');
    if (current.foreign && !answers.athome) return app.showError('Hãy chọn người bán có nói đang bán hàng ở Việt Nam không.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    withConsent('phone', () => {
      keep('sp-code', code);
      ShieldPayReview.read(METHOD, text, signal => lookUp(current, signal), {});
    });
  }


  // ---------- Hộp "Đã tra ở đâu" dưới kết quả ----------

  const STATUS = {
    checkscam: { error: 'Chưa tra được. Hãy mở trang để tự xem, rồi trả lời ở mục Tự kiểm tra thêm.' },
    web: {
      off: 'Chưa bật, vì máy chủ chưa có khóa Brave Search.',
      limit: 'Đã hết lượt tìm hôm nay.',
      error: 'Chưa tìm được, hãy thử lại sau.'
    }
  };

  function sources() {
    const { checkscam, web } = looked;
    if (!checkscam) return [];
    return [
      place('checkscam.vn', checkscam, STATUS.checkscam, 'Chưa có cảnh báo nào về số này.', n => `Có ${n} cảnh báo về số này.`),
      place('Tìm trên web', web, STATUS.web, 'Không thấy bài tố nào ghi đúng số này.',
        n => `Tìm thấy ${n} bài có thể tố số này. Máy chỉ đọc đoạn trích nên có thể nhầm, hãy mở xem rồi chọn.`)
    ];
  }

  function place(name, { status, posts }, problems, none, some) {
    const box = el('div', 'signal');
    box.append(el('b', '', name), el('p', 'signalnote', problems[status] || (posts.length ? some(posts.length) : none)));
    if (name === 'checkscam.vn') box.append(link(lookup.checkscamUrl(number().digits), 'Mở trang này'));
    box.append(...posts.map(postRow));
    return box;
  }

  function link(url, text) {
    const node = el('a', 'postlink', text);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  }

  function postRow(post) {
    const verdict = verdicts[post.url];
    const row = el('div', 'post' + (verdict === 'no' ? ' dropped' : ''));
    const day = post.date ? post.date.split('-').reverse().join('/') : 'không rõ ngày';
    row.append(link(post.url, post.title || post.url), el('span', 'postdate', day));
    if (post.text) row.append(el('p', 'posttext', post.text));
    const tools = el('div', 'signaltools');
    for (const [label, value] of [['Đúng', 'yes'], ['Sai', 'no']]) {
      const node = button('secondary', label, () => judge(post.url, verdict === value ? undefined : value));
      node.setAttribute('aria-label', `${label}: ${post.title}, ${day}`);
      node.setAttribute('aria-pressed', String(verdict === value));
      tools.append(node);
    }
    row.append(tools);
    return row;
  }

  // Người mua chọn Đúng hoặc Sai cho một bài. Bấm lại nút đang chọn thì bỏ chọn.
  async function judge(url, value) {
    // Đã gõ số khác ở màn hình nhập thì những gì đã tra không còn.
    if (!looked.checkscam) return app.toast('Số điện thoại đã đổi. Hãy bấm Kiểm tra lại.');
    const before = verdicts;
    verdicts = { ...before };
    if (value) verdicts[url] = value; else delete verdicts[url];
    const { signals } = toCheck(number());
    const changed = ['many_reports', 'one_report', 'old_report'].map(id => [id, signals[id].state]);
    if (!await ShieldPayReview.replaceSignals(Object.fromEntries(changed))) verdicts = before;
  }

  function reset() {
    answers = {};
    looked = {};
    verdicts = {};
    answeredFor = '';
    $('inviteCode').value = stored('sp-code', '');
    render();
  }

  function init(functions) {
    app = functions;
    $('singleValue').addEventListener('input', render);
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => open(b.dataset.open)));
    document.querySelectorAll('[data-ask] button').forEach(b => b.addEventListener('click', () => {
      const ask = b.parentElement.dataset.ask;
      // Bấm lại nút đang chọn thì bỏ chọn, quay về chưa trả lời.
      if (answers[ask] === b.value) delete answers[ask]; else answers[ask] = b.value;
      render();
    }));
    reset();
  }

  return {
    init, start, reset, refresh: render,
    scoring: 'Xanh: dưới 20 điểm và đã tra được checkscam.vn. Không tra được trang đó thì đèn không sáng, trừ khi đã có đủ điểm.'
  };
})();
