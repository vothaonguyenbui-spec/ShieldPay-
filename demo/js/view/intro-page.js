'use strict';
/* Trang giới thiệu, trang đầu tiên khi mở web: cảnh báo mới nhất từ báo chí, chỉ lấy bài có ảnh của tòa soạn. */

class IntroPage {
  static PRESS_COUNT = 6;

  /** @param {Site} site dùng chung cách vẽ thẻ bài viết với trang Cảnh báo */
  constructor(site) {
    const [lead, ...rest] = SP.library.press.filter(a => a.photo).slice(0, IntroPage.PRESS_COUNT);
    const first = site.card(lead);
    first.classList.add('lead');
    Ui.$('introPress').append(first, ...rest.map(a => site.card(a)));
  }
}
