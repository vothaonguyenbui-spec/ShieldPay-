'use strict';

/* Những gì chỉ thấy khi so hai mục của cùng một người bán. Chạy trên máy người mua, không gửi tên hay số đi đâu.
 */
globalThis.ShieldPayFullLinks = (() => {

  // Cùng một bài có thể đến với link hơi khác nhau. Link trang tìm kiếm không chỉ ra bài nào nên trả về null.
  function postKey(link) {
    const url = new URL(link);
    if (url.hostname === 'checkscam.vn' && url.searchParams.has('qh_ss')) return null;
    for (const name of [...url.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|ref)$/.test(name)) url.searchParams.delete(name);
    return url.hostname.replace(/^(www|m)\./, '') + url.pathname.replace(/\/+$/, '') + url.search;
  }

  /* Số điện thoại và tài khoản có bị tố ở hai bài khác nhau không?
   * reports là {mục: [link các bài chắc chắn là bài tố]}.
   * true khi mỗi mục có một bài mà mục kia không có. Mục này chỉ lặp lại bài của mục kia thì không có thêm lời tố nào, là false.
   * undefined khi chưa biết: thiếu link của một bài, hoặc chỉ một mục có bài tố. */
  function twoReports(reports) {
    const parts = Object.values(reports).filter(links => links.length).map(links => links.map(postKey));
    if (parts.length < 2) return undefined;
    const hasOwn = (keys, others) => keys.some(key => key && !others.includes(key));
    if (parts.some((a, i) => parts.slice(i + 1).some(b => hasOwn(a, b) && hasOwn(b, a) && !a.includes(null) && !b.includes(null)))) return true;
    return parts.flat().includes(null) ? undefined : false;
  }

  // Tên trong link Facebook, ví dụ "nguyen.van.a.12" thành "nguyen van a". Link chỉ có dãy số thì trả về ''.
  function nameInLink(link) {
    const path = link.trim().match(/^(?:https?:\/\/)?(?:[a-z-]+\.)?facebook\.com\/([^?#]*)/i)?.[1].split('/').filter(Boolean) || [];
    const name = ['people', 'pages', 'p'].includes(path[0]?.toLowerCase()) ? path[1] || '' : path[0] || '';
    if (/^(profile\.php|groups|share)$/i.test(name)) return '';
    try { return decodeURIComponent(name).replace(/[\d._-]+/g, ' ').trim(); } catch (e) { return ''; }
  }

  /* Tên chủ tài khoản khớp với tên hiển thị HOẶC tên trong link thì không coi là khác, vì nhiều người dùng biệt danh.
   * Tên trong link chỉ gỡ bớt nghi ngờ khi khớp, không bao giờ làm kết quả nặng thêm. */
  function bestName(owner, shown, link) {
    const { compare } = ShieldPayBankNames;
    const byShown = shown ? compare(owner, shown) : 'unclear';
    const inLink = nameInLink(link);
    if (!inLink || !['partial', 'different'].includes(byShown)) return byShown;
    const byLink = compare(owner, inLink);
    return byLink === 'same' ? 'same' : byLink === 'partial' ? 'partial' : byShown;
  }

  return { twoReports, nameInLink, bestName };
})();
