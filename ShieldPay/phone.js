'use strict';

/* Kiểm tra số điện thoại: mở sẵn các trang tra cứu, người mua trả lời thấy gì, máy chủ chấm điểm.
 * Máy chủ ShieldPay chỉ nhận câu trả lời, không nhận số. Trang tra cứu thấy số khi người mua bấm mở.
 */
globalThis.ShieldPayPhone = (() => {

  const { $, stored, keep } = ShieldPayTools;
  const { parse } = ShieldPayPhoneNumber;

  const LINKS = {
    checkscam:    n => 'https://checkscam.vn/?qh_ss=' + encodeURIComponent(n.digits),
    google:       n => 'https://www.google.com/search?q=' + encodeURIComponent(n.forms.map(f => `"${f}"`).join(' OR ')),
    checkaduytin: n => 'https://checkaduytin.vn/search?q=' + encodeURIComponent(n.digits)
  };
  const REQUIRED = ['checkscam', 'google'];
  const SITES = ['checkscam', 'google', 'checkaduytin'];

  const METHOD = {
    id: 'phone',
    photos: {
      number: ['Loại số'], checkscam: ['checkscam.vn'], google: ['Google'], checkaduytin: ['checkaduytin.vn'],
      ntrust: ['ứng dụng nTrust'], call: ['gọi thử']
    },
    optional: ['checkaduytin', 'ntrust', 'call'],
    manyPeople: [],
    hiddenBy: { one_report: 'many_reports', old_report: ['many_reports', 'one_report'] },
    unclearChoices: {},
    extraCheck: () => ({}),
    // Người mua đã trả lời ở màn hình nhập, nên sửa cũng ở đó.
    editInForm: true,
    words: {
      reading: 'Đang chấm điểm', readingNote: 'Chỉ mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: 'Chưa kiểm tra', need: 'Chưa có câu trả lời: ',
      privacy: 'Không lưu số điện thoại.'
    }
  };

  let app = null;
  let answers = {};      // {tên câu hỏi: giá trị nút đã chọn}
  let answeredFor = '';  // số mà các câu trả lời đang nói về
  let missingAccepted = false;  // đã được báo chưa xem đủ trang và vẫn muốn tiếp tục

  function number() { return parse($('singleValue').value); }

  function hasReports() { return SITES.some(site => answers[site] === 'found'); }

  function render() {
    const current = number();
    const typed = $('singleValue').value.trim() !== '';
    // Câu trả lời thuộc về một số cụ thể. Đổi số thì phải tra lại.
    if ((current.key || '') !== answeredFor) {
      answeredFor = current.key || '';
      answers = {};
      missingAccepted = false;
    }
    $('phoneKind').hidden = !typed || Boolean(current.error);
    if (!current.error) $('phoneKind').textContent = current.label + (current.warned ? `. Đầu số ${current.warned} hay bị cảnh báo lừa đảo.` : '.');
    $('phoneSteps').hidden = Boolean(current.error);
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

  // Đổi câu trả lời thành nguồn đã xem và dấu hiệu, đúng tên trong rules.json của máy chủ.
  function toCheck(current) {
    const yes = condition => ({ state: condition ? 'yes' : 'no' });
    const unknown = { state: 'unreadable' };
    const seen = name => name in answers;
    const reports = hasReports() ? answers.reports : 'none';
    const looked = SITES.some(seen);
    const photos = { number: 'ok' };
    for (const name of [...SITES, 'ntrust', 'call']) photos[name] = seen(name) ? 'ok' : 'missing';
    return {
      photos,
      signals: {
        many_reports:    looked ? yes(reports === 'many') : unknown,
        one_report:      looked ? yes(reports === 'one') : unknown,
        old_report:      looked ? yes(reports === 'old') : unknown,
        ntrust_warning:  seen('ntrust') ? yes(answers.ntrust === 'warned') : unknown,
        foreign_number:  yes(current.foreign && answers.athome === 'yes'),
        warned_prefix:   yes(current.warned),
        internet_number: yes(current.kind === 'internet'),
        unreachable:     seen('call') ? yes(answers.call === 'failed') : unknown
      }
    };
  }

  function start(text) {
    const current = parse(text);
    const code = $('inviteCode').value.trim();
    if (current.error) return app.showError(current.error);
    render();
    if (hasReports() && !answers.reports) return app.showError('Hãy chọn có mấy người tố số này.');
    if (current.foreign && !answers.athome) return app.showError('Hãy chọn người bán có nói đang bán hàng ở Việt Nam không.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    keep('sp-code', code);

    const missing = REQUIRED.filter(site => !answers[site]);
    if (missing.length && !missingAccepted) {
      missingAccepted = true;
      return app.showError(`Bạn chưa trả lời: ${missing.map(site => METHOD.photos[site][0]).join(', ')}. Hãy mở xem rồi chọn, hoặc bấm Kiểm tra lần nữa để tiếp tục.`);
    }
    ShieldPayReview.read(METHOD, text, toCheck(current), {});
  }

  function reset() {
    answers = {};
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
    scoring: 'Xanh: dưới 20 điểm và đã xem cả checkscam.vn và Google. Chưa xem đủ hai trang thì đèn không sáng.'
  };
})();
