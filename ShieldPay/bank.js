'use strict';

/* Kiểm tra tài khoản ngân hàng: tự tìm bài tố và tên chủ tài khoản, so tên ngay trên máy, rồi máy chủ chấm điểm.
 * Người mua trả lời ngay dưới kết quả những gì máy không tra được, trước hết là app ngân hàng có cảnh báo không.
 * Lệnh chấm điểm và bản ghi không có số tài khoản hay tên. Tên người bán đưa không rời khỏi máy.
 */
globalThis.ShieldPayBank = (() => {

  const { $, el, button, stored, keep, call, withConsent } = ShieldPayTools;
  const { place, postRow } = ShieldPaySources;
  const lookup = ShieldPayPhoneLookup;
  const banks = ShieldPayBanks;

  const METHOD = {
    id: 'bank',
    photos: {
      bank_app: ['app ngân hàng'], name: ['tên chủ tài khoản'], checkscam: ['checkscam.vn'], web: ['tìm trên web'], google: ['Google'],
      ntrust: ['ứng dụng nTrust'], business: ['loại người bán']
    },
    optional: ['web', 'google', 'ntrust', 'business'],
    manyPeople: [],
    hiddenBy: { one_report: 'many_reports' },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    sourcesFirst: true,
    words: {
      reading: 'Đang tra tài khoản', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: 'Chưa kiểm tra', need: 'Chưa có câu trả lời: ',
      privacy: 'Không lưu số tài khoản hay tên.', edit: 'Sửa số, ngân hàng hoặc tên', sources: 'Kiểm tra tài khoản này'
    }
  };

  const REPORTS = [['Không có ai tố', 'none'], ['Một bài', 'one'], ['Từ hai bài', 'many']];
  const RANK = { none: 0, one: 1, many: 2 };

  const WEB_PROBLEMS = {
    off: 'Chưa bật, vì máy chủ chưa có khóa Brave Search.',
    limit: 'Đã hết lượt tìm hôm nay.',
    error: 'Chưa tìm được, hãy thử lại sau.'
  };
  const NAME_PROBLEMS = {
    off: 'Máy chủ chưa có khóa Casso nên chưa tự lấy được tên.',
    limit: 'Đã hết lượt lấy tên.',
    sample: 'Khóa Casso đang dùng chỉ trả về tên mẫu nên không dùng được.',
    unsupported: 'ShieldPay chưa lấy được tên ở ngân hàng này.',
    none: 'VietQR không tìm thấy số này ở ngân hàng đã chọn. Hãy xem lại số và ngân hàng.',
    error: 'Chưa lấy được tên.'
  };

  let app = null;
  let reminded = false;        // đã nhắc một lần là chưa có tên người bán đưa
  let last = null;             // lượt tra gần nhất, để không tra lại cùng một tài khoản
  const names = new Map();     // {số BIN và số tài khoản: câu trả lời}, vì mỗi lần lấy tên trừ một lượt không cấp lại


  // ---------- Tra cứu ----------

  async function askName({ digits, bank }, signal) {
    if (!bank.bin) return { status: 'unsupported', name: null };
    const key = bank.bin + ':' + digits;
    if (names.has(key)) return names.get(key);
    let found;
    try {
      found = await call('POST', 'bank/name', { digits, bin: bank.bin }, signal);
    } catch (e) {
      // Mã mời sai hay bị hủy thì dừng cả lượt. Lỗi khác chỉ mất phần tên.
      if (signal.aborted || e.status === 401) throw e;
      return { status: 'error', name: null };
    }
    if (found.status === 'ok' || found.status === 'none') names.set(key, found);
    return found;
  }

  async function lookUp(view, signal) {
    const { digits, looked } = view;
    const ask = (name, run) => looked[name]?.status === 'ok' ? looked[name] : run();
    const [checkscam, web, name] = await Promise.all([
      ask('checkscam', () => lookup.askCheckscam(digits, signal)),
      ask('web', () => lookup.askServer('bank/search', { digits }, signal)),
      ask('name', () => askName(view, signal))
    ]);
    signal.throwIfAborted();
    view.looked = { checkscam, web: lookup.withoutRepeats(checkscam, web), name };
    last = view;
    return toCheck(view);
  }


  // ---------- Đổi những gì đã tra và câu trả lời thành dấu hiệu, đúng tên trong rules.json của máy chủ ----------

  // Cùng một dãy số có thể có ở hai ngân hàng, nên bài chỉ nhắc ngân hàng khác thì không tính.
  function aboutBank(view, post) {
    const codes = banks.named(`${post.title} ${post.text} ${post.about || ''}`);
    if (!codes.length || !view.bank.bin) return 'unknown';
    return codes.includes(view.bank.code) ? 'this' : 'other';
  }

  function isIgnored(view, post) { return !view.verdicts[post.url] && aboutBank(view, post) === 'other'; }

  /* Chắc chắn: người mua chọn Đúng, hoặc cảnh báo trên checkscam.vn có ghi đúng ngân hàng này.
   * Bài chưa chắc thì tất cả gộp lại chỉ bằng một bài, không tự làm đèn đỏ. */
  function countReports(view) {
    const { checkscam, web } = view.looked;
    const isSure = (post, checked) => view.verdicts[post.url] === 'yes' || checked && aboutBank(view, post) === 'this';
    const kept = [...checkscam.posts.map(post => [post, true]), ...web.posts.map(post => [post, false])]
      .filter(([post]) => view.verdicts[post.url] !== 'no' && !isIgnored(view, post));
    const sure = kept.filter(([post, checked]) => isSure(post, checked)).length;
    return sure || Number(kept.length > 0);
  }

  // Máy so tên, người mua sửa được. Chưa rõ thì là undefined.
  function nameAnswer({ answers, looked, seller }) {
    if (answers.name) return answers.name;
    if (looked.name.status !== 'ok' || !seller) return undefined;
    const said = ShieldPayBankNames.compare(looked.name.name, seller);
    return said === 'unclear' ? undefined : said;
  }

  function toCheck(view) {
    const { answers, looked } = view;
    const name = nameAnswer(view);
    const seen = {
      bank_app: answers.bank_app, name,
      checkscam: looked.checkscam.status === 'ok' || answers.checkscam,
      web: looked.web.status === 'ok',
      google: answers.google, ntrust: answers.ntrust, business: answers.business
    };
    const state = (wasSeen, condition) => ({ state: !wasSeen ? 'unreadable' : condition ? 'yes' : 'no' });
    // Người mua và máy có thể thấy cùng một bài, nên lấy số lớn hơn chứ không cộng.
    const reports = Math.max(countReports(view), RANK[answers.checkscam] || 0, RANK[answers.google] || 0);
    const searched = seen.checkscam || seen.web || seen.google;
    return {
      photos: Object.fromEntries(Object.entries(seen).map(([source, value]) => [source, value ? 'ok' : 'missing'])),
      signals: {
        bank_warning:     state(seen.bank_app, answers.bank_app === 'warned'),
        many_reports:     state(searched, reports >= 2),
        one_report:       state(searched, reports === 1),
        ntrust_warning:   state(seen.ntrust, answers.ntrust === 'warned'),
        name_mismatch:    state(name, name === 'different'),
        personal_account: state(seen.business, answers.business === 'yes')
      }
    };
  }


  // ---------- Bấm Kiểm tra ----------

  function start(text) {
    const digits = text.replace(/[\s.-]/g, '');
    const bank = banks.find($('singleBank').value);
    const seller = $('sellerName').value.trim();
    const code = $('inviteCode').value.trim();
    if (!/^[0-9]{6,19}$/.test(digits)) return app.showError('Số tài khoản cần 6–19 chữ số.');
    if (!bank) return app.showError('Hãy chọn ngân hàng.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    if (!seller && !reminded) {
      reminded = true;
      return app.showError('Chưa có tên người bán đưa. Hãy hỏi người bán tên chủ tài khoản, hoặc bấm Kiểm tra lần nữa để bỏ qua.');
    }
    withConsent('bank', () => {
      keep('sp-code', code);
      const same = last?.digits === digits && last.bank === bank ? last : null;
      const answers = { ...same?.answers };
      if (same?.seller !== seller) delete answers.name;
      // Mỗi kết quả giữ riêng dữ liệu của nó, nên sửa màn hình nhập không làm lẫn sang kết quả đang xem.
      const view = { digits, bank, seller, looked: { ...same?.looked }, verdicts: { ...same?.verdicts }, answers, more: false };
      const method = { ...METHOD, sources: () => sources(view) };
      ShieldPayReview.read(method, `${digits} · ${bank.name}`, signal => lookUp(view, signal), {});
    });
  }


  // ---------- Hộp câu hỏi và nơi đã tra dưới kết quả ----------

  // Thay câu trả lời hoặc đánh giá bài tố, chấm lại, và quay về như cũ nếu không chấm lại được.
  async function change(view, field, key, value, focus) {
    const before = view[field];
    view[field] = { ...before };
    if (value) view[field][key] = value; else delete view[field][key];
    const { photos, signals } = toCheck(view);
    const states = Object.fromEntries(Object.entries(signals).map(([id, signal]) => [id, signal.state]));
    if (!await ShieldPayReview.replaceSignals(states, photos)) view[field] = before;
    else if (focus) document.querySelector(`[data-answer="${focus}"]`)?.focus({ preventScroll: true });
  }

  // Bấm lại nút đang chọn thì bỏ chọn, quay về chưa trả lời.
  function choices(view, ask, options, chosen = view.answers[ask]) {
    const row = el('div', 'segment');
    row.setAttribute('role', 'group');
    row.style.gridTemplateColumns = `repeat(${options.length}, 1fr)`;
    row.append(...options.map(([label, value]) => {
      const node = button('', label, () => change(view, 'answers', ask, view.answers[ask] === value ? undefined : value, `${ask}-${value}`));
      node.dataset.answer = `${ask}-${value}`;
      node.setAttribute('aria-pressed', String(chosen === value));
      return node;
    }));
    return row;
  }

  function sources(view) {
    const { checkscam, web } = view.looked;
    const checkscamUrl = lookup.checkscamUrl(view.digits);
    const posts = found => found.posts.map(post => postRow(post, view.verdicts[post.url],
      (url, value) => change(view, 'verdicts', url, value),
      isIgnored(view, post) ? 'Bài này ghi ngân hàng khác nên không tính. Nếu vẫn là tài khoản này thì bấm Đúng.' : ''));

    return [
      place('App ngân hàng của bạn có cảnh báo không?',
        'Mở app ngân hàng, nhập số này như khi chuyển tiền rồi dừng ở bước xác nhận. Đừng chuyển.', '',
        [choices(view, 'bank_app', [['Không cảnh báo', 'clear'], ['Có cảnh báo', 'warned']])]),
      namePlace(view),
      checkscam.status === 'ok'
        ? place('checkscam.vn', checkscam.posts.length ? `Có ${checkscam.posts.length} cảnh báo về số này.` : 'Chưa có cảnh báo nào về số này.', checkscamUrl, posts(checkscam))
        : place('checkscam.vn', 'Chưa tra được. Hãy mở trang, xem có mấy bài tố đúng số và ngân hàng này rồi chọn.', checkscamUrl, [choices(view, 'checkscam', REPORTS)]),
      place('Tìm trên web', WEB_PROBLEMS[web.status] || (web.posts.length
        ? `Tìm thấy ${web.posts.length} bài có thể tố số này. Máy chỉ đọc đoạn trích nên có thể nhầm, hãy mở xem rồi chọn.`
        : 'Không thấy bài tố nào ghi đúng số này.'), '', posts(web)),
      more(view)
    ];
  }

  function namePlace(view) {
    const { looked: { name }, seller } = view;
    const answer = nameAnswer(view);
    let text;
    if (name.status !== 'ok') {
      text = `${NAME_PROBLEMS[name.status] || NAME_PROBLEMS.error} Xem tên hiện trong app ngân hàng rồi so với tên người bán đưa${seller ? ` (${seller})` : ''}.`;
    } else if (!seller) {
      text = `Chủ tài khoản: ${name.name}. Có đúng tên người bán đưa cho bạn không?`;
    } else {
      const said = { same: 'Hai tên khớp nhau.', different: 'Hai tên khác nhau.' }[answer] || 'Máy chưa chắc hai tên này là một, bạn chọn giúp.';
      text = `Chủ tài khoản: ${name.name}. Người bán đưa: ${seller}. ${said}`;
    }
    return place('Tên chủ tài khoản', text, '', [choices(view, 'name', [['Khớp', 'same'], ['Khác', 'different']], answer)]);
  }

  function more(view) {
    const box = el('details', 'moreslots');
    box.open = view.more;
    box.addEventListener('toggle', () => { view.more = box.open; });
    const google = 'https://www.google.com/search?q=' + encodeURIComponent(`"${view.digits}" lừa đảo`);
    box.append(
      el('summary', '', 'Kiểm tra thêm (không bắt buộc)'),
      place('Google', 'Đọc vài kết quả đầu, đếm bài tố có đúng số và ngân hàng này.', google, [choices(view, 'google', REPORTS)]),
      place('Ứng dụng nTrust', 'Mở nTrust trên điện thoại, gõ số này vào ô tra cứu.', '',
        [choices(view, 'ntrust', [['Không cảnh báo', 'clear'], ['Có cảnh báo', 'warned']])]),
      place('Loại người bán', 'Shop xưng là công ty hoặc hộ kinh doanh, nhưng tài khoản đứng tên cá nhân?', '',
        [choices(view, 'business', [['Không', 'no'], ['Có', 'yes']])])
    );
    return box;
  }


  // ---------- Khởi động ----------

  function reset() {
    reminded = false;
    last = null;
    $('inviteCode').value = stored('sp-code', '');
  }

  function init(functions) {
    app = functions;
    const options = list => list.map(bank => new Option(bank.name, bank.code));
    const group = (label, list) => {
      const node = el('optgroup');
      node.label = label;
      node.append(...options(list));
      return node;
    };
    $('singleBank').append(group('Hay dùng', banks.common), group('Ngân hàng và ví khác', banks.more), new Option('Không có trong danh sách', 'OTHER'));
    reset();
  }

  return {
    init, start, reset,
    scoring: 'Xanh: dưới 20 điểm, đã tra được checkscam.vn, đã so tên và đã trả lời về app ngân hàng. Thiếu một trong ba thì đèn không sáng, trừ khi đã có đủ điểm.'
  };
})();
