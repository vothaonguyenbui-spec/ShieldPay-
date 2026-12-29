'use strict';

/* Kiểm tra tài khoản ngân hàng: hiện tên chủ tài khoản khi đã có số và ngân hàng, tự tìm bài tố, rồi máy chủ chấm điểm.
 * Tên chủ tài khoản được so ngay trên máy với tên người bán trên mạng xã hội, hoặc với tên chủ shop khi mua của shop.
 * Người mua trả lời ngay dưới kết quả những gì máy không tra được, trước hết là app ngân hàng có cảnh báo không.
 * Lệnh chấm điểm và bản ghi không có số tài khoản hay tên. Tên người bán không rời khỏi máy.
 */
globalThis.ShieldPayBank = (() => {

  const { $, el, button, inviteCode, keepCode, call, hasConsent, withConsent } = ShieldPayTools;
  const { place, postRow, asker } = ShieldPaySources;
  const lookup = ShieldPayPhoneLookup;
  const banks = ShieldPayBanks;

  const METHOD = {
    id: 'bank',
    photos: {
      bank_app: ['app ngân hàng'], name: ['tên chủ tài khoản'], checkscam: ['checkscam.vn'], web: ['tìm trên web'], google: ['Google'],
      ntrust: ['ứng dụng nTrust'], business: ['tài khoản đứng tên ai']
    },
    manyPeople: [],
    hiddenBy: { one_report: ['many_reports', 'unsure_report'], unsure_report: ['many_reports', 'one_report'], name_partial: 'name_mismatch', name_mismatch: 'name_partial' },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    words: {
      reading: 'Đang tra tài khoản', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: '',
      privacy: 'Không lưu số tài khoản hay tên.', edit: 'Sửa thông tin đã nhập', sources: 'Kiểm tra tài khoản này'
    }
  };

  const REPORTS = [['Không có ai tố', 'none'], ['Một bài', 'one'], ['Từ hai bài', 'many']];
  const RANK = { none: 0, one: 1, many: 2 };

  // Vì sao chưa có tên chủ tài khoản. Lý do khác, như máy chủ hết lượt, thì người mua không sửa được nên chỉ nói chung.
  const NAME_PROBLEMS = {
    unsupported: 'ShieldPay chưa lấy được tên ở ngân hàng này.',
    none: 'Không tìm thấy số này ở ngân hàng đã chọn. Hãy xem lại số và ngân hàng.'
  };
  const nameProblem = status => NAME_PROBLEMS[status] || 'Chưa tự lấy được tên.';

  let last = null;             // lượt tra gần nhất, để không tra lại cùng một tài khoản
  let consentAsked = false;    // đã tự mở hộp hỏi đồng ý một lần, sau đó chỉ mở khi người mua bấm
  const names = new Map();     // {số BIN và số tài khoản: câu trả lời}, vì mỗi lần lấy tên trừ một lượt không cấp lại


  // ---------- Tra cứu ----------

  const nameKey = ({ digits, bank }) => bank.bin + ':' + digits;

  // Lượt lấy tên khi đang nhập và lượt khi bấm Kiểm tra dùng chung một câu trả lời.
  function askName(account) {
    if (!account.bank.bin || /[A-Z]/.test(account.digits)) return Promise.resolve({ status: 'unsupported', name: null });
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
      ask('name', () => ShieldPayTools.orAborted(askName(view), signal))
    ]);
    signal.throwIfAborted();
    view.looked = { checkscam, web: lookup.withoutRepeats(checkscam, web), name };
    // Máy đã tra được thì câu người mua trả lời thay lúc trước không còn dùng, và nút đó cũng không còn hiện.
    if (checkscam.status === 'ok') delete view.answers.checkscam;
    last = view;
    return toCheck(view);
  }


  // ---------- Đổi những gì đã tra và câu trả lời thành dấu hiệu, đúng tên trong rules.json của máy chủ ----------

  // Cùng một dãy số có thể có ở hai ngân hàng, nên bài nhắc ngân hàng khác chỉ được tính là chưa chắc.
  function aboutBank(view, post) {
    const codes = banks.named(post.about || nearNumber(`${post.title} . ${post.text}`, view.digits));
    if (!codes.length || !view.bank.bin) return 'unknown';
    return codes.includes(view.bank.code) ? 'this' : 'other';
  }

  // Bài hay nhắc ngân hàng ở chỗ khác, ví dụ tên sự kiện "VPBank K-Star Spark", nên chỉ đọc quanh dãy số.
  function nearNumber(text, digits) {
    const found = text.match(new RegExp(`(?<![0-9a-z])${[...digits].join('[\\s.()-]{0,2}')}(?![0-9a-z])`, 'i'));
    return found ? text.slice(Math.max(0, found.index - 40), found.index + found[0].length + 40) : text;
  }

  function isOtherBank(view, post) { return !view.verdicts[post.url] && aboutBank(view, post) === 'other'; }

  /* Chắc chắn: người mua chọn Đúng, hoặc cảnh báo trên checkscam.vn có ghi đúng ngân hàng này.
   * Bài chưa chắc thì tất cả gộp lại chỉ bằng dấu hiệu unsure_report, không tự làm đèn đỏ. */
  function sortReports(view) {
    const { checkscam, web } = view.looked;
    const isSure = (post, checked) => view.verdicts[post.url] === 'yes' || checked && aboutBank(view, post) === 'this';
    const kept = [...checkscam.posts.map(post => [post, true]), ...web.posts.map(post => [post, false])]
      .filter(([post]) => lookup.isReport(post, view.verdicts[post.url]));
    const sure = kept.filter(([post, checked]) => isSure(post, checked)).map(([post]) => post);
    return { sure, unsure: kept.length - sure.length };
  }

  // Tên chủ tài khoản do VietQR trả về, không có thì là tên người mua gõ theo app ngân hàng.
  function ownerOf({ looked: { name }, answers }) { return name.status === 'ok' ? name.name : answers.owner || ''; }

  // Tên người mua gõ, không có thì là tên máy đọc được ở mục Link khi nhập nhiều mục.
  function sellerOf(view) { return view.seller || view.shown || ''; }

  // Máy so tên. Chưa rõ, ví dụ tên shop hay tên gọi ngắn, thì là undefined và không cộng điểm.
  function comparedNames(view) {
    const owner = ownerOf(view);
    if (!owner || !sellerOf(view)) return undefined;
    const said = ShieldPayFullLinks.bestName(owner, sellerOf(view), view.link || '');
    return said === 'unclear' ? undefined : said;
  }

  /* Nhập nhiều mục đọc được tên và link Facebook của người bán. Mua của shop thì không dùng, vì tên trang là tên shop. */
  function learnSeller(view, { shown, link }) {
    if (!view.shop) Object.assign(view, { shown, link });
  }

  // Shop nói là công ty thì xem tài khoản đứng tên ai. Máy không chắc thì theo câu trả lời của người mua.
  function accountKind(view) {
    if (!view.company) return undefined;
    return ShieldPayBankNames.kindOf(ownerOf(view)) || view.answers.account_kind;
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
    const { sure, unsure } = sortReports(view);
    const reports = Math.max(sure.length, RANK[answers.checkscam] || 0, RANK[answers.google] || 0);
    const searched = seen.checkscam || seen.web || seen.google;
    return {
      photos: Object.fromEntries(Object.entries(seen).map(([source, value]) => [source, value ? 'ok' : 'missing'])),
      signals: {
        bank_warning:     state(seen.bank_app, answers.bank_app === 'warned'),
        bank_unverified:  state(seen.bank_app, answers.bank_app === 'unverified'),
        many_reports:     state(searched, reports >= 2),
        one_report:       state(searched, reports === 1),
        unsure_report:    state(searched, !reports && unsure > 0),
        ntrust_warning:   state(seen.ntrust, answers.ntrust === 'warned'),
        name_mismatch:    state(name, name === 'different'),
        name_partial:     state(name, name === 'partial'),
        personal_account: state(kind, kind === 'person')
      }
    };
  }


  // ---------- Hiện tên chủ tài khoản ngay khi nhập ----------

  function typedAccount() {
    const digits = accountIn($('bankNumber').value);
    const bank = banks.find($('bankPick').value);
    return /^[0-9]{6,19}$/.test(digits) && bank?.bin ? { digits, bank } : null;
  }

  function showOwner(...nodes) {
    $('ownerBox').hidden = !nodes.length;
    $('ownerBox').replaceChildren(...nodes);
  }

  /* Chỉ gọi khi đã nhập xong: chọn ngân hàng, dán số, hoặc rời ô. Đang gõ dở thì không gọi, để không mất lượt.
   * mayAsk: được tự mở hộp hỏi đồng ý. Rời ô thì không, vì hộp đó sẽ nuốt mất cú bấm Kiểm tra. */
  function previewOwner(mayAsk) {
    const account = typedAccount();
    if (!account) return showOwner();
    if (!inviteCode()) return showOwner(el('p', '', 'Nhập mã mời ở dưới để hiện tên chủ tài khoản.'));
    const isCurrent = () => {
      const now = typedAccount();
      return now && nameKey(now) === nameKey(account);
    };
    const load = async () => {
      keepCode();
      showOwner(el('p', '', 'Đang lấy tên chủ tài khoản...'));
      let found;
      try { found = await askName(account); } catch (e) { found = { status: 'error', message: e.message }; }
      if (!isCurrent()) return;
      if (found.status === 'ok') {
        const line = el('p', '', 'Chủ tài khoản: ');
        line.append(el('b', '', found.name));
        return showOwner(line);
      }
      showOwner(el('p', '', found.message || nameProblem(found.status) + ' Bạn nhập được tên này sau khi bấm Kiểm tra.'),
        ...(found.status === 'error' ? [button('textbtn', 'Thử lại', load)] : []));
    };
    if (hasConsent('bank')) return load();
    showOwner(button('textbtn', 'Hiện tên chủ tài khoản', () => withConsent('bank', load)));
    if (mayAsk && !consentAsked) {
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
    $('shopHint').replaceChildren(...(looksLikeShop ? [el('p', '', 'Đây có vẻ là tên shop. Chuyển sang Shop để nhập tên chủ.'), button('textbtn', 'Chuyển sang Shop', () => {
      chooseSeller('shop');
      $('shopOwner').focus();
    })] : []));
  }


  // ---------- Bấm Kiểm tra ----------

  // Số ví ZaloPay, MoMo có chữ, ví dụ 99ZP24M00012345678.
  const WALLET = /^(?=(?:.*[0-9]){6})[0-9A-Z]{5,24}[0-9]$/;

  /* Số tài khoản trong những gì người mua dán, hoặc '' khi không thấy đúng một số.
   * Người bán hay gửi kèm chữ, ví dụ "STK: 0123 456 789 MB NGUYEN VAN A". Không được ghép chữ đó vào số,
   * vì tra một số không có thật thì đèn sẽ xanh sai, và tên sẽ bị gửi đi. */
  function accountIn(text) {
    const clean = text.replace(/\p{Cf}/gu, '').replace(/[^\p{L}\p{M}\d\s.-]/gu, '/').toUpperCase();
    const mixed = clean.split(/[\s/]+/).filter(word => /\d/.test(word) && /\p{L}/u.test(word)).map(word => {
      // "STK0123456789" hay "MB0123456789" chỉ thiếu dấu cách.
      const [, name, digits] = word.match(/^([A-Z]+)(\d{6,19})$/) || [];
      return digits && (/^(STK|TK|SO)$/.test(name) || banks.named(name).length) ? digits : word;
    });
    const plain = (clean.match(/(?<![\p{L}\d])\d(?:[\s.-]?\d){5,}(?![\p{L}\d])/gu) || []).map(run => run.replace(/\D/g, ''));
    const found = [...new Set([...mixed, ...plain])];
    // Hai số chỉ cách nhau một dấu cách thì không được nối thành một.
    if (found.length !== 1 || /\d{8}[\s.-]\d{8}/.test(clean)) return '';
    return /^\d{6,19}$/.test(found[0]) || WALLET.test(found[0]) && /[A-Z]/.test(found[0]) ? found[0] : '';
  }

  // Đọc màn hình nhập, xem run trong app.js.
  // hasLink: người mua đang nhập cả link Facebook, nên không cần nhắc nhập tên người bán.
  function prepare({ hasLink = false } = {}) {
    const digits = accountIn($('bankNumber').value);
    const bank = banks.find($('bankPick').value);
    const shop = isShop();
    const seller = $(shop ? 'shopOwner' : 'sellerName').value.trim();
    if (!$('bankNumber').value.trim()) return { error: 'Hãy nhập số tài khoản.' };
    if (!digits) return { error: 'Hãy dán đúng một số tài khoản, từ 6 đến 25 ký tự, không kèm tên hay số khác.' };
    $('bankNumber').value = digits;
    if (!bank) return { error: 'Hãy chọn ngân hàng.' };

    const same = last?.digits === digits && last.bank === bank ? last : null;
    // Mỗi kết quả giữ riêng dữ liệu của nó, nên sửa màn hình nhập không làm lẫn sang kết quả đang xem.
    const view = {
      digits, bank, seller, shop, company: shop && $('shopCompany').checked,
      looked: { ...same?.looked }, verdicts: lookup.ownVerdicts(same), refused: new Set(same?.refused), answers: { ...same?.answers }, more: false
    };
    const ask = asker(view, toCheck);
    const method = {
      ...METHOD,
      tag: `STK ...${digits.slice(-4)}, ${bank.name}`,
      labels: shop ? { name_mismatch: 'Tên chủ tài khoản khác tên chủ shop', name_partial: 'Tên chủ tài khoản chỉ trùng một phần với tên chủ shop' } : {},
      places: check => [
        ['app ngân hàng', check.photos.bank_app === 'ok'], ['tên chủ', ownerOf(view)],
        ['checkscam.vn', check.photos.checkscam === 'ok'], ['web', [check.photos.web, check.photos.google].includes('ok')]
      ],
      remark: () => ownerOf(view) && !comparedNames(view) ? `Có tên chủ tài khoản nhưng chưa so được với tên ${shop ? 'chủ shop' : 'người bán'}.` : '',
      sources: () => sources(view, ask),
      saved: () => ({
        facts: [['Tên chủ tài khoản', ownerOf(view)], [shop ? 'Tên chủ shop' : 'Tên người bán', sellerOf(view)]].filter(([, text]) => text),
        links: lookup.keptPosts(view)
      }),
      reports: () => sortReports(view).sure.map(post => post.url),
      adopt: verdicts => lookup.adoptDisputes(view, verdicts),
      verdicts: () => lookup.ownVerdicts(view),
      now: () => toCheck(view),
      learnSeller: names => learnSeller(view, names)
    };
    return {
      method, target: `${digits} · ${bank.name}`, consent: 'bank', data: signal => lookUp(view, signal), shots: {},
      remind: shop || seller || hasLink ? '' : 'Chưa có tên người bán trên Facebook, Zalo. Hãy nhập tên đó để so với tên chủ tài khoản, hoặc bấm Kiểm tra lần nữa để bỏ qua.'
    };
  }


  // ---------- Hộp câu hỏi và nơi đã tra dưới kết quả ----------

  function sources(view, ask) {
    const { digits, answers, verdicts, looked: { checkscam, web } } = view;
    const checkscamUrl = lookup.checkscamUrl(digits);
    const google = 'https://www.google.com/search?q=' + encodeURIComponent(`"${digits}" lừa đảo`);
    const posts = found => found.posts.map(post => postRow(post, verdicts[post.url], ask.judge, lookup.whyNotCounted(post, verdicts[post.url]),
      isOtherBank(view, post) ? 'Bài nhắc đúng số này nhưng ghi ngân hàng khác. Mở xem rồi chọn.' : ''));

    return [
      place('App ngân hàng có cảnh báo riêng tài khoản này không?',
        'Mở app, nhập số này như khi chuyển tiền, dừng ở bước xác nhận. Đừng bấm chuyển.' + (answers.bank_app ? '' : ' Điểm chưa tính câu này.'), '',
        [ask.choices('bank_app', [['Không cảnh báo', 'clear'], ['Chỉ ghi chưa xác thực', 'unverified'], ['Nghi lừa đảo, bị chặn', 'warned']])]),
      namePlace(view, ask),
      checkscam.status === 'ok'
        ? place('checkscam.vn', lookup.checkscamText(checkscam.posts), checkscamUrl, posts(checkscam))
        : place('checkscam.vn', 'Chưa tra được. Hãy mở trang, xem có mấy bài tố đúng số và ngân hàng này rồi chọn.', checkscamUrl, [ask.choices('checkscam', REPORTS)]),
      place('Tìm trên web', lookup.webText(web), '', posts(web)),
      ask.more(
        place('Google', 'Đọc vài kết quả đầu, đếm bài tố có đúng số và ngân hàng này.', google, [ask.choices('google', REPORTS)]),
        place('Ứng dụng nTrust', 'Mở nTrust trên điện thoại, gõ số này vào ô tra cứu.', '',
          [ask.choices('ntrust', [['Không cảnh báo', 'clear'], ['Có cảnh báo', 'warned']])])
      )
    ];
  }

  const NAME_RESULTS = {
    same: 'Hai tên khớp nhau, nhưng điều này chưa chứng minh được gì.',
    partial: 'Hai tên chỉ trùng một phần.',
    different: 'Hai tên khác nhau.'
  };

  function namePlace(view, ask) {
    const { looked: { name }, shop, company } = view;
    const owner = ownerOf(view);
    const seller = sellerOf(view);
    const kind = ShieldPayBankNames.kindOf(owner);
    const said = [];
    const nodes = [];
    if (name.status === 'ok') {
      said.push(`Chủ tài khoản: ${owner}.`);
    } else {
      said.push(nameProblem(name.status), 'Hãy nhập tên hiện trong app ngân hàng vào đây, tên này chỉ được so trên máy bạn.');
      nodes.push(ownerInput(owner, ask));
    }
    if (owner) {
      if (seller) said.push(`${shop ? 'Tên chủ shop' : 'Tên trên mạng xã hội'}: ${seller}.`);
      if (kind === 'company') said.push('Tài khoản đứng tên công ty hoặc hộ kinh doanh, hãy xem có đúng là của người bán không.');
      else if (byLink(view)) said.push('Tên này khớp với tên trong link Facebook, nhưng điều này chưa chứng minh được gì.');
      else if (seller) said.push(NAME_RESULTS[comparedNames(view)] || 'Chưa so được, vì đây là tên shop hoặc tên gọi ngắn. Hãy hỏi chủ tài khoản là ai.');
      else if (shop) said.push('Chưa có tên chủ shop nên chưa so được. Hãy hỏi shop người này là ai.');
      else said.push('Bạn chưa nhập tên người bán trên mạng xã hội nên chưa so được.');
    }
    if (company && !kind) {
      said.push('Shop nói là công ty hoặc hộ kinh doanh, vậy tài khoản này đứng tên ai?');
      nodes.push(ask.choices('account_kind', [['Công ty, hộ kinh doanh', 'company'], ['Cá nhân', 'person']]));
    }
    return place('Tên chủ tài khoản', said.join(' '), '', nodes);
  }

  // Hai tên khác nhau, nhưng tên trong link Facebook lại khớp với tên chủ tài khoản.
  function byLink(view) { return comparedNames(view) === 'same' && ShieldPayBankNames.compare(ownerOf(view), sellerOf(view)) !== 'same'; }

  function ownerInput(owner, ask) {
    const form = el('form', 'inputwrap');
    const input = el('input');
    input.type = 'text';
    input.value = owner;
    input.placeholder = 'Ví dụ: NGUYEN VAN A';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.dataset.answer = 'owner';
    input.setAttribute('aria-label', 'Tên hiện trong app ngân hàng');
    const compare = el('button', 'pastebtn', 'So tên');
    form.append(input, compare);
    form.addEventListener('submit', event => {
      event.preventDefault();
      ask.answer('owner', input.value.trim());
    });
    return form;
  }


  // ---------- Khởi động ----------

  // Các ô chữ đã được app.js xóa.
  function reset() {
    last = null;
    showOwner();
    chooseSeller('person');
    hintShop();
  }

  function init() {
    const options = list => list.map(bank => new Option(bank.name, bank.code));
    const group = (label, list) => {
      const node = el('optgroup');
      node.label = label;
      node.append(...options(list));
      return node;
    };
    $('bankPick').append(group('Hay dùng', banks.common), group('Ngân hàng và ví khác', banks.more), new Option('Không có trong danh sách', 'OTHER'));
    $('bankPick').addEventListener('change', () => previewOwner(true));
    // Số đổi thì tên đang hiện không còn đúng.
    $('bankNumber').addEventListener('input', () => showOwner());
    $('bankNumber').addEventListener('change', () => previewOwner(false));
    // Dán thì có ngay cả số, không cần chờ rời ô.
    $('bankNumber').addEventListener('paste', () => setTimeout(() => previewOwner(true)));
    $('inviteCode').addEventListener('change', () => { if (!$('bankPanel').hidden) previewOwner(false); });
    for (const node of $('sellerKind').children) node.addEventListener('click', () => chooseSeller(node.value));
    $('sellerName').addEventListener('input', hintShop);
  }

  return {
    init, prepare, reset, filled: () => Boolean($('bankNumber').value.trim()),
    scoring: 'Xanh: dưới 20 điểm và đã tra được checkscam.vn. Không tra được trang đó thì đèn không sáng, trừ khi đã có đủ điểm.'
  };
})();
