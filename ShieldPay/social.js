'use strict';

/* Kiểm tra tài khoản Facebook: các ảnh cần chụp và những gì chỉ Facebook mới có.
 * Phần chụp ảnh, hiện dấu hiệu, sửa và lưu nằm trong shared/.
 */
globalThis.ShieldPaySocial = (() => {

  const { $ } = ShieldPayTools;

  const PHOTOS = {
    profile_top:      ['Đầu trang', 'Mở trang người bán, để thấy rõ tên và ảnh đại diện.'],
    about:            ['Giới thiệu', 'Mở mục Giới thiệu của hồ sơ.'],
    transparency:     ['Tính minh bạch của Trang', 'Mở Giới thiệu, rồi Tính minh bạch của Trang.'],
    recent_posts:     ['Bốn bài mới nhất', 'Cuộn từ trên xuống, chụp từng màn hình cho đủ bốn bài.'],
    comments:         ['Bình luận', 'Mở bài bán hàng có nhiều bình luận nhất, chọn Tất cả bình luận.'],
    old_posts:        ['Bài cũ hơn 30 ngày', 'Chụp một bài đăng hơn 30 ngày trước, thấy rõ ngày đăng.'],
    official_account: ['Tài khoản chính thức', 'Khi nghi mạo danh, mở tài khoản thật rồi chụp đầu trang.']
  };
  const REQUIRED = {
    personal: ['profile_top', 'about', 'recent_posts', 'comments'],
    page:     ['profile_top', 'transparency', 'recent_posts', 'comments']
  };
  const OPTIONAL = ['old_posts', 'official_account'];

  const METHOD = {
    id: 'social',
    photos: PHOTOS,
    optional: OPTIONAL,
    manyPeople: ['many_accusers', 'similar_praise'],
    // Đã có từ hai người tố thì dòng "một người tố" không còn ý nghĩa.
    hiddenBy: { one_accuser: 'many_accusers' },
    // Câu này hỏi về bài cũ, nên "Có" và "Không" sẽ dễ bị hiểu ngược.
    unclearChoices: { only_recent_posts: [['Có bài cũ hơn', 'no', true], ['Chỉ có bài mới', 'yes', true]] },
    extraCheck: (check, editedTo) => ({
      account_type: check.account_type,
      // Người mua tự chọn "Có" ở dấu hiệu này là xác nhận trang không còn bài cũ hơn.
      reached_page_end: check.reached_page_end || editedTo('only_recent_posts') === 'yes'
    }),
    // AI không đọc được thì người mua tự xem ảnh, nên không có gì để kể.
    places: check => check.read_by === 'buyer' ? [] : REQUIRED[check.account_type].map(name => [PHOTOS[name][0], check.photos[name] === 'ok']),
    words: { places: ['xem', 'phần'] }
  };

  let slots = null;             // các ô ảnh, xem shared/photos.js
  let accountType = 'personal';
  let sent = null;              // {page, urls}: trang và các ảnh của lượt gửi gần nhất


  // ---------- Link người bán ----------

  const NOT_PROFILES = ['share', 'watch', 'reel', 'marketplace', 'photo', 'photo.php', 'events', 'permalink.php', 'story.php', 'stories',
    'messages', 'friends', 'home.php', 'search', 'notifications', 'login', 'help', 'hashtag', 'r', 'story'];

  const cleanLink = text => text.trim()
    .replace(/^(?!https?:\/\/)/i, 'https://')
    .replace(/^(https?:\/\/)(?:www\.|m\.)?fb\.com\//i, '$1www.facebook.com/');

  function pathOf(link) {
    const [, path = ''] = link.match(/^https?:\/\/(?:[a-z0-9-]+\.)*facebook\.com\/([^?#]+)/i) || [];
    return path.split('/').filter(Boolean);
  }

  // Câu báo khi link không mở ra trang của người bán, hoặc ''. Máy chủ (social/reading.py) kiểm lại đúng như vậy.
  function linkProblem(link) {
    const [first = '', second, third] = pathOf(link).map(part => part.toLowerCase());
    if (!first) return 'Đây chưa phải link trang người bán. Mở trang của họ rồi chép link trên thanh địa chỉ.';
    // Bấm tên người bán trong nhóm thì ra /groups/<mã nhóm>/user/<mã người>/
    const isProfile = first === 'groups' ? third === 'user' : first === 'profile.php' ? /[?&]id=\d+/.test(link)
      : ['p', 'people', 'pages'].includes(first) ? Boolean(second) : !NOT_PROFILES.includes(first);
    return isProfile ? '' : 'Đây là link bài viết hoặc link chia sẻ. Bấm vào tên người bán, rồi chép link của trang vừa mở.';
  }

  // Tên ngắn để người mua nhận ra đơn nào: tên trong link, hoặc bốn số cuối khi link chỉ có mã số.
  function nameIn(link) {
    const [first, second, , fourth] = pathOf(link);
    // Trang mới có link kiểu /p/Ten-Trang-61550000000001/
    if (first === 'p') return 'trang ' + second.replace(/-\d{8,}$/, '');
    const id = first === 'groups' ? fourth : first === 'profile.php' ? link.match(/[?&]id=(\d+)/)?.[1] : first;
    if (/^\d+$/.test(id || '')) return 'trang ...' + id.slice(-4);
    try {
      // Tên trang hay có cả số điện thoại, mà tên này đi vào lời sao chép.
      return 'trang ' + decodeURIComponent((['people', 'pages'].includes(first) && second) || first).replace(/\d{5,}/g, digits => '...' + digits.slice(-4));
    } catch (e) {
      return 'trang ' + first;
    }
  }

  // Báo ngay khi rời ô link, trước khi người mua mất công chụp ảnh.
  function checkLink() {
    const text = $('socialLink').value.trim();
    const link = text && cleanLink(text);
    $('socialLink').value = link;
    $('linkHint').textContent = link && linkProblem(link);
    $('linkHint').hidden = !$('linkHint').textContent;
  }


  // ---------- Màn hình nhập ----------

  function setAccountType(type) {
    accountType = type;
    document.querySelectorAll('[data-account]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.account === type)));
    slots.setRequired(REQUIRED[type]);
  }

  // Đọc màn hình nhập, xem run trong app.js.
  function prepare() {
    const text = $('socialLink').value.trim();
    if (!text) return { error: 'Hãy dán link Facebook của người bán.' };
    const link = cleanLink(text);
    const problem = linkProblem(link);
    if (problem) return { error: problem };
    if (!slots.count()) return { error: 'Hãy chụp ít nhất một ảnh của tài khoản này.' };
    const missing = slots.missing();
    const shots = slots.copy();
    const type = accountType;
    const page = pathOf(link).join('/').toLowerCase() + (link.match(/[?&]id=\d+/)?.[0] || '');
    const urls = Object.values(shots).flat();
    const isReused = sent && sent.page !== page && urls.some(url => sent.urls.includes(url));
    return {
      method: { ...METHOD, tag: nameIn(link) },
      target: link, consent: 'photos', shots, isPage: type === 'page',
      // Đọc ảnh mất một lượt AI, nên cùng trang và cùng ảnh thì dùng lại kết quả đã có.
      same: [page, type, ...urls].join('\n'),
      data: () => {
        sent = { page, urls };
        return { link, account_type: type, photos: ShieldPayPhotos.toSend(shots) };
      },
      remind: isReused ? 'Bạn đã đổi link nhưng còn ảnh chụp của trang trước. Hãy xóa và chụp lại, hoặc bấm Kiểm tra lần nữa nếu ảnh vẫn đúng người này.'
        : missing.length ? `Còn thiếu ảnh: ${missing.map(n => PHOTOS[n][0]).join(', ')}. Hãy chụp thêm, hoặc bấm Kiểm tra lần nữa để tiếp tục khi thiếu ảnh.` : ''
    };
  }

  function reset() {
    slots.clear();
    sent = null;
    setAccountType('personal');
    checkLink();
  }

  function init() {
    slots = ShieldPayPhotos.create({
      titles: PHOTOS,
      optional: OPTIONAL,
      boxes: { required: 'requiredSlots', optional: 'optionalSlots', count: 'photoCount' },
      site: /^https:\/\/([a-z0-9-]+\.)*facebook\.com\//i,
      wrongSite: 'Thẻ đang mở không phải Facebook. Hãy mở trang người bán rồi chụp.'
    });
    document.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', () => setAccountType(b.dataset.account)));
    $('socialLink').addEventListener('input', () => { $('linkHint').hidden = true; });
    $('socialLink').addEventListener('change', checkLink);
    setAccountType('personal');
  }

  return { init, prepare, reset, filled: () => Boolean($('socialLink').value.trim() || slots.count()) };
})();
