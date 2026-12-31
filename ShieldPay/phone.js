'use strict';

/* Kiểm tra số điện thoại: nhận ra số chính thức ngay trên máy, còn lại thì tự tra rồi máy chủ chấm điểm.
 * Người mua đánh giá từng bài tố và trả lời thêm ngay dưới kết quả.
 * Lệnh chấm điểm và bản ghi không có số. Chỉ lệnh tìm trên web gửi số qua máy chủ, và máy chủ không lưu.
 */
globalThis.ShieldPayPhone = (() => {

  const { $, isWeb } = ShieldPayTools;
  const { place, postRow, asker } = ShieldPaySources;
  const { parse } = ShieldPayPhoneNumber;
  const lookup = ShieldPayPhoneLookup;

  const METHOD = {
    id: 'phone',
    photos: {
      number: ['Loại số'], checkscam: ['checkscam.vn'], web: ['tìm trên web'], google: ['Google'], checkaduytin: ['checkaduytin.vn'],
      ntrust: ['ứng dụng nTrust'], call: ['gọi thử']
    },
    manyPeople: [],
    hiddenBy: {
      one_report: ['many_reports', 'unsure_report'], unsure_report: ['many_reports', 'one_report'], old_report: ['many_reports', 'one_report', 'unsure_report']
    },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    words: {
      reading: 'Đang tra số', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: '',
      privacy: 'Không lưu số điện thoại.', edit: 'Sửa thông tin đã nhập'
    }
  };

  const REPORTS = [['Không có ai tố', 'none'], ['Một người', 'one'], ['Từ hai người', 'many'], ['Chỉ có bài cũ hơn', 'old']];
  const RANK = { one: 1, many: 2 };
  const HOW_TO_COUNT = 'Đếm người tố đúng số này trong 12 tháng gần đây, một người tố nhiều lần chỉ tính một.';

  let answers = {};      // câu trả lời ở màn hình nhập: from là ai đưa số, athome là người bán có nói đang bán ở Việt Nam không
  let answeredFor = '';  // số mà các câu trả lời đó đang nói về
  let last = null;       // lượt tra gần nhất, để không tra lại cùng một số


  // ---------- Màn hình nhập ----------

  function render() {
    const text = $('phoneNumber').value.trim();
    const number = parse(text);
    // Câu trả lời thuộc về một số cụ thể.
    if ((number.key || '') !== answeredFor) {
      answeredFor = number.key || '';
      answers = number.foreign ? { athome: 'yes' } : {};
    }
    const official = !number.error && ShieldPayOfficial.find(number);
    $('phoneKind').hidden = !text || Boolean(number.error);
    if (!number.error) $('phoneKind').textContent = official ? `Số chính thức của ${official.name}.` : number.label + (number.warned ? `. Đầu số ${number.warned} hay bị cảnh báo khi số lạ gọi đến.` : '.');
    $('phoneFrom').hidden = !(official || number.warned);
    $('phoneForeign').hidden = !number.foreign;
    $('phoneHint').hidden = Boolean(official);
    document.querySelectorAll('[data-ask] button').forEach(b =>
      b.setAttribute('aria-pressed', String(answers[b.parentElement.dataset.ask] === b.value)));
  }

  // Đọc màn hình nhập, xem run trong app.js.
  function prepare() {
    const text = $('phoneNumber').value.trim();
    if (!text) return { error: 'Hãy nhập số điện thoại.' };
    const number = parse(text);
    if (number.error) return { error: number.error };
    const official = ShieldPayOfficial.find(number);
    if ((official || number.warned) && !answers.from) return { error: 'Hãy chọn ai đưa bạn số này.' };
    if (official) return { target: number.key, result: ShieldPayOfficial.result(official, answers.from === 'seller'), notTheirs: answers.from === 'seller' };
    if (number.foreign && !answers.athome) return { error: 'Hãy chọn người bán có nói đang bán hàng ở Việt Nam không.' };

    const same = last?.number.key === number.key ? last : null;
    // Mỗi kết quả giữ riêng dữ liệu của nó, nên sửa màn hình nhập không làm lẫn sang kết quả đang xem.
    const view = { number, from: answers.from, athome: answers.athome, looked: { ...same?.looked }, verdicts: lookup.ownVerdicts(same), refused: new Set(same?.refused), answers: { ...same?.answers }, more: false };
    const ask = asker(view, toCheck);
    const method = {
      ...METHOD,
      tag: 'SĐT ...' + number.digits.slice(-4),
      places: () => [['checkscam.vn', isSeen(view, 'checkscam')], ['web', ['web', 'google', 'checkaduytin'].some(name => isSeen(view, name))]],
      remark: () => isWebEnough(view) ? 'Điểm này dựa vào kết quả tìm trên web, chưa có checkscam.vn. Muốn chắc hơn thì mở trang đó ở phần “Đã tra ở đâu”.' : lookup.nextStep(isSeen(view, 'checkscam')),
      sources: () => sources(view, ask),
      saved: () => ({ links: lookup.keptPosts(view) }),
      reports: () => lookup.sureReports(view),
      adopt: verdicts => lookup.adoptDisputes(view, verdicts),
      verdicts: () => lookup.ownVerdicts(view),
      now: () => toCheck(view)
    };
    return { method, target: number.key, consent: 'phone', data: signal => lookUp(view, signal), shots: {} };
  }


  // ---------- Tra cứu, rồi đổi thành dấu hiệu, đúng tên trong rules.json của máy chủ ----------

  // Nơi đã tra được số này rồi thì không hỏi lại.
  async function lookUp(view, signal) {
    const { number: { digits, foreign }, looked } = view;
    const ask = (name, run) => looked[name]?.status === 'ok' ? looked[name] : run();
    const [checkscam, web] = await Promise.all([
      ask('checkscam', () => lookup.askCheckscam(digits, signal)),
      ask('web', () => lookup.askServer('phone/search', { digits, foreign }, signal))
    ]);
    signal.throwIfAborted();
    view.looked = { checkscam, web: lookup.withoutRepeats(checkscam, web) };
    // Máy đã tra được thì câu người mua trả lời thay lúc trước không còn dùng, và nút đó cũng không còn hiện.
    if (checkscam.status === 'ok') delete view.answers.checkscam;
    last = view;
    return toCheck(view);
  }

  function isSeen({ looked, answers }, name) { return looked[name]?.status === 'ok' || name in answers; }

  // Trang web không tự tra checkscam.vn được, nên ở đó tìm được trên web là đủ để có điểm. Tiện ích thì vẫn cần checkscam.vn.
  function isWebEnough(view) { return isWeb && isSeen(view, 'web') && !isSeen(view, 'checkscam'); }

  function toCheck(view) {
    const { number, from, athome, looked, verdicts, answers } = view;
    const seen = name => isSeen(view, name);
    const state = (wasSeen, condition) => ({ state: !wasSeen ? 'unreadable' : condition ? 'yes' : 'no' });
    const photos = { number: 'ok' };
    for (const name of ['checkscam', 'web', 'google', 'checkaduytin', 'ntrust', 'call']) photos[name] = seen(name) ? 'ok' : 'missing';
    if (isWebEnough(view)) photos.web_enough = 'ok';

    const counted = lookup.countReports(looked.checkscam, looked.web, verdicts);
    const told = ['checkscam', 'google', 'checkaduytin'].map(name => answers[name]);
    // Người mua và máy có thể thấy cùng một bài, nên lấy số lớn hơn chứ không cộng.
    const people = Math.max(counted.recent, ...told.map(answer => RANK[answer] || 0));
    const unsure = !people && counted.unsure > 0;
    const searched = ['checkscam', 'web', 'google', 'checkaduytin'].some(seen);
    return {
      photos,
      signals: {
        many_reports:    state(searched, people >= 2),
        one_report:      state(searched, people === 1),
        unsure_report:   state(searched, unsure),
        old_report:      state(searched, !people && !unsure && (counted.any || told.includes('old'))),
        ntrust_warning:  state(seen('ntrust'), answers.ntrust === 'warned'),
        foreign_number:  state(true, number.foreign && athome === 'yes'),
        // Các cảnh báo về đầu số nói về cuộc gọi lạ gọi đến, không nói về số người bán đưa.
        warned_prefix:   state(true, number.warned && from === 'caller'),
        internet_number: state(true, number.kind === 'internet'),
        // Có chuông mà không ai nghe thì người bán có thể đang bận.
        unreachable:     state(seen('call'), answers.call === 'failed')
      }
    };
  }


  // ---------- Hộp "Đã tra ở đâu" dưới kết quả ----------

  function sources(view, ask) {
    const { number, looked: { checkscam, web }, verdicts } = view;
    const checkscamUrl = lookup.checkscamUrl(number.digits);
    const google = 'https://www.google.com/search?q=' + encodeURIComponent(number.forms.map(form => `"${form}"`).join(' OR '));
    const checkaduytin = 'https://checkaduytin.vn/search?q=' + encodeURIComponent(number.digits);
    const posts = found => found.posts.map(post => postRow(post, verdicts[post.url], ask.judge, lookup.whyNotCounted(post, verdicts[post.url]),
      !post.date && found === web ? 'Bài không rõ ngày. Bấm Đúng thì tính như bài cũ.' : ''));
    return [
      checkscam.status === 'ok'
        ? place('checkscam.vn', lookup.checkscamText(checkscam.posts), checkscamUrl, posts(checkscam))
        : place('checkscam.vn', lookup.NO_CHECKSCAM + ' Hãy mở trang rồi chọn. ' + HOW_TO_COUNT, checkscamUrl, [ask.choices('checkscam', REPORTS)]),
      place('Tìm trên web', lookup.webText(web), '', posts(web)),
      ask.more(
        place('Google', 'Đọc vài kết quả đầu. ' + HOW_TO_COUNT, google, [ask.choices('google', REPORTS)]),
        place('checkaduytin.vn', 'Một trang tố cáo khác. ' + HOW_TO_COUNT, checkaduytin, [ask.choices('checkaduytin', REPORTS)]),
        place('Ứng dụng nTrust', 'Mở nTrust trên điện thoại, gõ số này vào ô tra cứu.', '',
          [ask.choices('ntrust', [['Không cảnh báo', 'clear'], ['Có cảnh báo', 'warned']])]),
        place('Gọi thử', 'Gọi số này xem có liên lạc được không.', '',
          [ask.choices('call', [['Gọi được', 'ok'], ['Có chuông, không ai nghe', 'no_answer'], ['Số không tồn tại hoặc tắt máy', 'failed']])])
      )
    ];
  }


  // ---------- Khởi động ----------

  function reset() {
    last = null;
    render();
  }

  function init() {
    $('phoneNumber').addEventListener('input', render);
    document.querySelectorAll('[data-ask] button').forEach(b => b.addEventListener('click', () => {
      const ask = b.parentElement.dataset.ask;
      // Bấm lại nút đang chọn thì bỏ chọn, quay về chưa trả lời.
      if (answers[ask] === b.value) delete answers[ask]; else answers[ask] = b.value;
      render();
    }));
    render();
  }

  return {
    init, prepare, reset, filled: () => Boolean($('phoneNumber').value.trim())
  };
})();
