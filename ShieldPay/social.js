'use strict';

/* Kiểm tra tài khoản Facebook: các ảnh cần chụp và những gì chỉ Facebook mới có.
 * Phần chụp ảnh, hiện dấu hiệu, sửa và lưu nằm trong shared/.
 */
globalThis.ShieldPaySocial = (() => {

  const { $, stored, keep, withConsent } = ShieldPayTools;

  const PHOTOS = {
    profile_top:      ['Đầu trang', 'Mở trang người bán, để thấy rõ tên và ảnh đại diện.'],
    about:            ['Giới thiệu', 'Mở mục Giới thiệu của hồ sơ.'],
    transparency:     ['Tính minh bạch của Trang', 'Mở Giới thiệu, rồi Tính minh bạch của Trang.'],
    recent_posts:     ['Bốn bài mới nhất', 'Cuộn từ trên xuống, chụp từng màn hình cho đủ bốn bài.'],
    comments:         ['Bình luận', 'Mở một bài bán hàng, chọn Tất cả bình luận.'],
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
    })
  };

  let app = null;               // các hàm của app.js: showError
  let slots = null;             // các ô ảnh, xem shared/photos.js
  let accountType = 'personal';
  let missingAccepted = false;  // đã được báo thiếu ảnh và vẫn muốn tiếp tục

  function setAccountType(type) {
    accountType = type;
    missingAccepted = false;
    document.querySelectorAll('[data-account]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.account === type)));
    slots.setRequired(REQUIRED[type]);
  }

  function start(link) {
    const code = $('inviteCode').value.trim();
    if (!/^(https?:\/\/)?([a-z0-9-]+\.)*facebook\.com\/./i.test(link)) return app.showError('Hiện chỉ kiểm tra được link Facebook.');
    if (!slots.count()) return app.showError('Hãy chụp ít nhất một ảnh của tài khoản này.');
    if (!code) return app.showError('Hãy nhập mã mời dùng thử.');
    keep('sp-code', code);

    const missing = slots.missing();
    if (missing.length && !missingAccepted) {
      missingAccepted = true;
      return app.showError(`Còn thiếu ảnh: ${missing.map(n => PHOTOS[n][0]).join(', ')}. Hãy chụp thêm, hoặc bấm Kiểm tra lần nữa để tiếp tục khi thiếu ảnh.`);
    }
    withConsent('photos', () => {
      const shots = slots.copy();
      ShieldPayReview.read(METHOD, link, { link, account_type: accountType, photos: ShieldPayPhotos.toSend(shots) }, shots);
    });
  }

  function reset() {
    slots.clear();
    $('inviteCode').value = stored('sp-code', '');
    setAccountType('personal');
  }

  function init(functions) {
    app = functions;
    slots = ShieldPayPhotos.create({
      titles: PHOTOS,
      optional: OPTIONAL,
      boxes: { required: 'requiredSlots', optional: 'optionalSlots', count: 'photoCount' },
      site: /^https:\/\/([a-z0-9-]+\.)*facebook\.com\//i,
      wrongSite: 'Thẻ đang mở không phải Facebook. Hãy mở trang người bán rồi chụp.',
      onAdd: () => { missingAccepted = false; }
    });
    document.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', () => setAccountType(b.dataset.account)));
    reset();
  }

  return { init, start, reset };
})();
