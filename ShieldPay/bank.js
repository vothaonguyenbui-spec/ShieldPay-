'use strict';

/* Kiểm tra tài khoản ngân hàng: hiện tên chủ tài khoản khi đã có số và ngân hàng, tự tìm bài tố, rồi máy chủ chấm điểm.
 * Tên chủ tài khoản được so ngay trên máy với tên người bán trên mạng xã hội, hoặc với tên chủ shop khi mua của shop.
 * Người mua trả lời ngay dưới kết quả những gì máy không tra được, trước hết là app ngân hàng có cảnh báo không.
 * Lệnh chấm điểm và bản ghi không có số tài khoản hay tên. Tên người bán không rời khỏi máy.
 */
globalThis.ShieldPayBank = (() => {

  const { $, el, button, stored, keep, call, hasConsent, withConsent } = ShieldPayTools;
  const { place, postRow } = ShieldPaySources;
  const lookup = ShieldPayPhoneLookup;
  const banks = ShieldPayBanks;

  const METHOD = {
    id: 'bank',
    photos: {
      bank_app: ['app ngân hàng'], name: ['tên chủ tài khoản'], checkscam: ['checkscam.vn'], web: ['tìm trên web'], google: ['Google'],
      ntrust: ['ứng dụng nTrust'], business: ['tài khoản đứng tên ai']
    },
    manyPeople: [],
    hiddenBy: { one_report: 'many_reports', name_partial: 'name_mismatch', name_mismatch: 'name_partial' },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    sourcesFirst: true,
    words: {
      reading: 'Đang tra tài khoản', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: '',
      privacy: 'Không lưu số tài khoản hay tên.', edit: 'Sửa thông tin đã nhập', sources: 'Kiểm tra tài khoản này'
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
  let reminded = false;        // đã nhắc một lần là chưa có tên người bán
  let last = null;             // lượt tra gần nhất, để không tra lại cùng một tài khoản
  let consentAsked = false;    // đã tự mở hộp hỏi đồng ý một lần, sau đó chỉ mở khi người mua bấm
  const names = new Map();     // {số BIN và số tài khoản: câu trả lời}, vì mỗi lần lấy tên trừ một lượt không cấp lại


  // ---------- Tra cứu ----------

  const nameKey = ({ digits, bank }) => bank.bin + ':' + digits;

  // Lượt lấy tên khi đang nhập và lượt khi bấm Kiểm tra dùng chung một câu trả lời.
  function askName(account) {
    if (!account.bank.bin) return Promise.resolve({ status: 'unsupported', name: null });
    const key = nameKey(account);
    if (!names.has(key)) {
      const asking = fetchName(account).then(found => {
        if (found.status !== 'ok' && found.status !== 'none') names.delete(key);
        return found;
      }, error => {
        names.delete(key);
        throw error;
      });
      names.set(key, asking);
    }
    return names.get(key);
  }

  async function fetchName({ digits, bank }) {
    try {
      return await call('POST', 'bank/name', { digits, bin: bank.bin });
    } catch (e) {
      // Mã mời sai thì dừng cả lượt. Lỗi khác chỉ mất phần tên.
      if (e.status === 401) throw e;
      return { status: 'error', name: null, message: e.message };
    }
  }

  async function lookUp(view, signal) {
    const { digits, looked } = view;
    const ask = (name, run) => looked[name]?.status === 'ok' ? looked[name] : run();
    const [checkscam, web, name] = await Promise.all([
      ask('checkscam', () => lookup.askCheckscam(digits, signal)),
      ask('web', () => lookup.askServer('bank/search', { digits }, signal)),
      ask('name', () => askName(view))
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

  // Máy so tên. Chưa rõ, ví dụ tên shop hay biệt danh, thì là undefined và không cộng điểm.
  function comparedNames({ looked: { name }, seller }) {
    if (name.status !== 'ok' || !seller) return undefined;
    const said = ShieldPayBankNames.compare(name.name, seller);
    return said === 'unclear' ? undefined : said;
  }

  // Shop nói là công ty thì xem tài khoản đứng tên ai. Máy không chắc thì theo câu trả lời của người mua.
  function accountKind({ looked: { name }, answers, company }) {
    if (!company) return undefined;
    return name.status === 'ok' && ShieldPayBankNames.kindOf(name.name) || answers.account_kind;
  }

  function toCheck(view) {
    const { answers, looked } = view;
    const name = comparedNames(view);
    const kind = accountKind(view);
    const seen = {
      bank_app: answers.bank_app, name,
      checkscam: looked.checkscam.status === 'ok' || answers.checkscam,
      web: looked.web.status === 'ok',
      google: answers.google, ntrust: answers.ntrust, business: kind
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
        name_partial:     state(name, name === 'partial'),
        personal_account: state(kind, kind === 'person')
      }
    };
  }


  // ---------- Hiện tên chủ tài khoản ngay khi nhập ----------

  function typedAccount() {
    const digits = toDigits($('singleValue').value);
    const bank = banks.find($('singleBank').value);
    return /^[0-9]{6,19}$/.test(digits) && bank?.bin ? { digits, bank } : null;
  }

  function showOwner(...nodes) {
    $('ownerBox').hidden = !nodes.length;
    $('ownerBox').replaceChildren(...nodes);
  }

  // Số hay ngân hàng đổi thì tên đang hiện không còn đúng.
  function refresh() { showOwner(); }

  /* Chỉ gọi khi đã nhập xong: chọn ngân hàng, dán số, hoặc rời ô số. Đang gõ dở thì không gọi, để không mất lượt. */
  function previewOwner() {
    const account = typedAccount();
    if (!account) return refresh();
    const code = $('inviteCode').value.trim();
    if (!code) return showOwner(el('p', '', 'Nhập mã mời ở dưới để hiện tên chủ tài khoản.'));
    const isCurrent = () => {
      const now = typedAccount();
      return now && nameKey(now) === nameKey(account);
    };
    const load = async () => {
      keep('sp-code', code);
      showOwner(el('p', '', 'Đang lấy tên chủ tài khoản...'));
      let found;
      try { found = await askName(account); } catch (e) { found = { status: 'error', message: e.message }; }
      if (!isCurrent()) return;
      if (found.status === 'ok') {
        const line = el('p', '', 'Chủ tài khoản: ');
        line.append(el('b', '', found.name));
        return showOwner(line);
      }
      showOwner(el('p', '', found.message || NAME_PROBLEMS[found.status] || NAME_PROBLEMS.error),
        ...(found.status === 'error' ? [button('textbtn', 'Thử lại', load)] : []));
    };
    if (hasConsent('bank')) return load();
    showOwner(button('textbtn', 'Hiện tên chủ tài khoản', () => withConsent('bank', load)));
    if (!consentAsked) {
      consentAsked = true;
      withConsent('bank', load);
    }
  }


  // ---------- Mua của cá nhân hay shop ----------

  const isShop = () => !$('shopSeller').hidden;

  // Chỉ đổi ô nhập. Số tài khoản và tên đã lấy giữ nguyên, nên không mất thêm lượt lấy tên.
  function chooseSeller(kind) {
    for (const node of $('sellerKind').children) node.setAttribute('aria-pressed', String(node.value === kind));
    $('personSeller').hidden = kind !== 'person';
    $('shopSeller').hidden = kind !== 'shop';
  }

  function hintShop() {
    const looksLikeShop = ShieldPayBankNames.looksLikeShop($('sellerName').value);
    if (looksLikeShop === !$('shopHint').hidden) return;
    $('shopHint').hidden = !looksLikeShop;
    $('shopHint').replaceChildren(...(looksLikeShop ? [el('p', '', 'Đây có vẻ là tên shop.'), button('textbtn', 'Chuyển sang Shop', () => {
      chooseSeller('shop');
      $('shopOwner').focus();
    })] : []));
  }

  function clearSeller() {
    $('sellerName').value = $('shopOwner').value = '';
    $('shopCompany').checked = false;
    chooseSeller('person');
    hintShop();
  }


  // ---------- Bấm Kiểm tra ----------

  function toDigits(text) { return text.replace(/[\s.-]/g, ''); }

  function start(text) {
    const digits = toDigits(text);
    const bank = banks.find($('singleBank').value);
    const shop = isShop();
    const seller = $(shop ? 'shopOwner' : 'sellerName').value.trim();
    const company = shop && $('shopCompany').checked;
    const code = $('inviteCode').value.trim();
    if (!/^[0-9]{6,19}$/.test(digits)) return app.showError('Số tài khoản cần 6–19 chữ số.');
    if (!bank) return app.showError('Hãy chọn ngân hàng.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    if (!shop && !seller && !reminded) {
      reminded = true;
      return app.showError('Chưa có tên người bán trên Facebook, Zalo. Hãy nhập tên đó để so với tên chủ tài khoản, hoặc bấm Kiểm tra lần nữa để bỏ qua.');
    }
    withConsent('bank', () => {
      keep('sp-code', code);
      const same = last?.digits === digits && last.bank === bank ? last : null;
      // Mỗi kết quả giữ riêng dữ liệu của nó, nên sửa màn hình nhập không làm lẫn sang kết quả đang xem.
      const view = { digits, bank, seller, shop, company, looked: { ...same?.looked }, verdicts: { ...same?.verdicts }, answers: { ...same?.answers }, more: false };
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
  function choices(view, ask, options) {
    const row = el('div', 'segment');
    row.setAttribute('role', 'group');
    row.style.gridTemplateColumns = `repeat(${options.length}, 1fr)`;
    row.append(...options.map(([label, value]) => {
      const node = button('', label, () => change(view, 'answers', ask, view.answers[ask] === value ? undefined : value, `${ask}-${value}`));
      node.dataset.answer = `${ask}-${value}`;
      node.setAttribute('aria-pressed', String(view.answers[ask] === value));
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
        (view.answers.bank_app ? '' : 'Điểm ở trên chưa tính câu này. ') + 'Mở app ngân hàng, nhập số này như khi chuyển tiền rồi dừng ở bước xác nhận. Đừng chuyển.', '',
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

  const NAME_RESULTS = { same: 'Hai tên khớp nhau.', partial: 'Hai tên chỉ trùng một phần.', different: 'Hai tên khác nhau.' };

  function namePlace(view) {
    const { looked: { name }, seller, shop, company } = view;
    const known = name.status === 'ok';
    const kind = known ? ShieldPayBankNames.kindOf(name.name) : undefined;
    const label = shop ? 'Tên chủ shop' : 'Tên trên mạng xã hội';
    const said = [];
    if (!known) {
      said.push(NAME_PROBLEMS[name.status] || NAME_PROBLEMS.error,
        `Hãy xem tên hiện trong app ngân hàng, rồi so với ${shop ? 'tên chủ shop' : 'tên người bán trên mạng xã hội'}${seller ? ` (${seller})` : ''}.`);
    } else {
      said.push(`Chủ tài khoản: ${name.name}.`);
      if (seller) said.push(`${label}: ${seller}.`);
      if (kind === 'company') said.push('Tài khoản đứng tên công ty hoặc hộ kinh doanh, hãy xem có đúng là của người bán không.');
      else if (seller) said.push(NAME_RESULTS[comparedNames(view)] || 'Đây có thể là tên shop hoặc tên gọi ngắn, nên máy không cộng điểm.');
      else if (shop) said.push('Chưa có tên chủ shop nên máy chưa so được. Hãy hỏi shop người này là ai.');
      else said.push('Bạn chưa nhập tên người bán trên mạng xã hội nên máy chưa so được.');
    }
    const ask = company && !kind;
    if (ask) said.push('Shop nói là công ty hoặc hộ kinh doanh, vậy tài khoản này đứng tên ai?');
    return place('Tên chủ tài khoản', said.join(' '), '',
      ask ? [choices(view, 'account_kind', [['Công ty, hộ kinh doanh', 'company'], ['Cá nhân', 'person']])] : []);
  }

  function more(view) {
    const box = el('details', 'moreslots');
    box.open = view.more;
    box.addEventListener('toggle', () => { view.more = box.open; });
    const google = 'https://www.google.com/search?q=' + encodeURIComponent(`"${view.digits}" lừa đảo`);
    box.append(
      el('summary', '', 'Tự kiểm tra thêm (không bắt buộc)'),
      place('Google', 'Đọc vài kết quả đầu, đếm bài tố có đúng số và ngân hàng này.', google, [choices(view, 'google', REPORTS)]),
      place('Ứng dụng nTrust', 'Mở nTrust trên điện thoại, gõ số này vào ô tra cứu.', '',
        [choices(view, 'ntrust', [['Không cảnh báo', 'clear'], ['Có cảnh báo', 'warned']])])
    );
    return box;
  }


  // ---------- Khởi động ----------

  function reset() {
    reminded = false;
    last = null;
    refresh();
    clearSeller();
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
    $('singleBank').addEventListener('change', previewOwner);
    for (const node of $('sellerKind').children) node.addEventListener('click', () => chooseSeller(node.value));
    $('sellerName').addEventListener('input', hintShop);
    const inBank = run => () => { if (!$('singleBankExtra').hidden) run(); };
    $('singleValue').addEventListener('input', inBank(refresh));
    $('singleValue').addEventListener('change', inBank(previewOwner));
    // Dán thì có ngay cả số, không cần chờ rời ô.
    $('singleValue').addEventListener('paste', inBank(() => setTimeout(previewOwner)));
    $('inviteCode').addEventListener('change', inBank(previewOwner));
    reset();
  }

  return {
    init, start, reset, refresh, clearSeller,
    scoring: 'Xanh: dưới 20 điểm và đã tra được checkscam.vn. Không tra được trang đó thì đèn không sáng, trừ khi đã có đủ điểm.'
  };
})();
