'use strict';

/* Hộp "Đã tra ở đâu" dưới kết quả: từng nơi đã tra, từng bài tố để người mua mở xem rồi đánh giá,
 * và những câu chỉ người mua trả lời được. Trả lời xong thì chấm lại tại chỗ, không phải quay về màn hình nhập.
 */
globalThis.ShieldPaySources = (() => {

  const { el, button } = ShieldPayTools;

  // text là câu kết luận của nơi đó, url (không bắt buộc) là trang để tự mở, nodes là phần thêm ở dưới.
  function place(name, text, url, nodes = []) {
    const box = el('div', 'signal');
    box.append(el('b', '', name));
    if (text) box.append(el('p', 'signalnote', text));
    if (url) box.append(link(url, 'Mở trang này'));
    box.append(...nodes);
    return box;
  }

  function link(url, text) {
    const node = el('a', 'postlink', text);
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  }

  const VERDICTS = [['Đúng', 'yes'], ['Chỉ là tranh chấp', 'dispute'], ['Sai', 'no']];

  /* verdict là 'yes', 'dispute', 'no' hoặc undefined khi người mua chưa chọn. Bấm lại nút đang chọn thì judge nhận undefined.
   * choices là các nút, khi trang tìm được không phải bài tố thì đưa vào các nút khác.
   * ignored (không bắt buộc) là lý do bài này không được tính; note là điều cần biết về một bài vẫn được tính. */
  function postRow(post, verdict, judge, ignored, note, choices = VERDICTS) {
    const row = el('div', 'post' + (verdict === 'no' || ignored ? ' dropped' : ''));
    const day = post.date ? post.date.split('-').reverse().join('/') : 'không rõ ngày';
    const said = verdict === 'dispute' ? 'Bạn đọc thấy chỉ là tranh chấp, nên bài này không tính điểm.' : ignored || note;
    row.append(link(post.url, post.title || post.url), el('span', 'postdate', day));
    if (post.text) row.append(el('p', 'posttext', post.text));
    if (said) row.append(el('p', 'posttext', said));
    const tools = el('div', 'signaltools');
    for (const [label, value] of choices) {
      const node = button('secondary', label, () => judge(post.url, verdict === value ? undefined : value, value));
      node.setAttribute('aria-label', `${label}: ${post.title}, ${day}`);
      node.dataset.answer = `${value} ${post.url}`;
      node.setAttribute('aria-pressed', String(verdict === value));
      tools.append(node);
    }
    row.append(tools);
    return row;
  }

  /* Hỏi ngay dưới kết quả. view giữ mọi thứ của một lượt kiểm tra, trong đó
   *   answers   {câu hỏi: câu trả lời} của người mua. Trả lời bằng một hàm thì hàm đó nhận câu trả lời hiện có
   *   verdicts  {link bài: 'yes' | 'dispute' | 'no'}
   *   more      mục "Tự kiểm tra thêm" đang mở hay đóng
   * toCheck(view) đổi các thứ đó thành {photos, signals} cho máy chủ chấm lại. */
  function asker(view, toCheck) {

    // Thay một câu trả lời hoặc một đánh giá, chấm lại, và quay về như cũ nếu không chấm lại được.
    const change = (field, key, value, focus) => ShieldPayReview.inOrder(async () => {
      const before = view[field];
      view[field] = { ...before };
      const next = typeof value === 'function' ? value(before[key]) : value;
      if (next) view[field][key] = next; else delete view[field][key];
      const { photos, signals } = toCheck(view);
      const states = Object.fromEntries(Object.entries(signals).map(([id, signal]) => [id, signal.state]));
      if (!await ShieldPayReview.replaceSignals(states, photos)) view[field] = before;
      else if (focus) document.querySelector(`[data-answer="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    });

    const judge = (url, value, pressed) => change('verdicts', url, value, `${pressed} ${url}`);
    const answer = (ask, value) => change('answers', ask, value, ask);

    // options là [[chữ trên nút, giá trị]]. Bấm lại nút đang chọn thì bỏ chọn, quay về chưa trả lời.
    function choices(ask, options) {
      const row = el('div', 'segment');
      row.setAttribute('role', 'group');
      row.style.gridTemplateColumns = `repeat(${options.length > 3 ? 2 : options.length}, 1fr)`;
      row.append(...options.map(([label, value]) => {
        const chosen = view.answers[ask] === value;
        const node = button('', label, () => change('answers', ask, chosen ? undefined : value, `${ask}-${value}`));
        node.dataset.answer = `${ask}-${value}`;
        node.setAttribute('aria-pressed', String(chosen));
        return node;
      }));
      return row;
    }

    function more(...places) {
      const box = el('details', 'moreslots');
      box.open = view.more;
      box.addEventListener('toggle', () => { view.more = box.open; });
      box.append(el('summary', '', 'Tự kiểm tra thêm (không bắt buộc)'), ...places);
      return box;
    }

    return { judge, answer, choices, more };
  }

  return { place, link, postRow, asker };
})();
