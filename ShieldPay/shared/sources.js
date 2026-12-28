'use strict';

/* Hộp "Đã tra ở đâu" dưới kết quả: một nơi đã tra, và từng bài tố tìm được để người mua mở xem rồi chọn Đúng hoặc Sai.
 */
globalThis.ShieldPaySources = (() => {

  const { el, button } = ShieldPayTools;

  // text là câu kết luận của nơi đó, url (không bắt buộc) là trang để tự mở, nodes là phần thêm ở dưới.
  function place(name, text, url, nodes) {
    const box = el('div', 'signal');
    box.append(el('b', '', name), el('p', 'signalnote', text));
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

  /* verdict là 'yes', 'no' hoặc undefined khi người mua chưa chọn. Bấm lại nút đang chọn thì judge nhận undefined.
   * ignored (không bắt buộc) là lý do bài này không được tính. */
  function postRow(post, verdict, judge, ignored) {
    const row = el('div', 'post' + (verdict === 'no' || ignored ? ' dropped' : ''));
    const day = post.date ? post.date.split('-').reverse().join('/') : 'không rõ ngày';
    row.append(link(post.url, post.title || post.url), el('span', 'postdate', day));
    if (post.text) row.append(el('p', 'posttext', post.text));
    if (ignored) row.append(el('p', 'posttext', ignored));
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

  return { place, link, postRow };
})();
