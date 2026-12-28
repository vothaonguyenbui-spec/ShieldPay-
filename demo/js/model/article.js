'use strict';
/* Bài cảnh báo. PressArticle là bài của tòa soạn: luôn có ngày, tên báo, link gốc và ảnh của bài đó.
   Article thường là mẹo do ShieldPay soạn. Dữ liệu nằm ở content.js. */

class Article {
  constructor(data) { Object.assign(this, data); }
  get route() { return 'bai-' + this.slug; }
  get note() { return 'Mẹo'; }
  get isPress() { return false; }
  /** Chữ dùng để tìm kiếm, đã bỏ dấu. */
  get searchText() { return Words.plain([this.title, this.note, ...this.bad, ...this.good].join(' ')); }
}

class PressArticle extends Article {
  get isPress() { return true; }
  get paper() { return this.src[0]; }
  get link() { return this.src[1]; }
  get day() { return this.date.split('-').reverse().join('/'); }
  get note() { return this.paper + ', ' + this.day; }
  get photoCredit() { return 'Ảnh: ' + (this.photoBy ? this.photoBy + ' / ' : '') + this.paper; }
}

class ArticleLibrary {
  constructor(rows) {
    const all = rows.map(r => r.type === 'news' ? new PressArticle(r) : new Article(r));
    this.press = all.filter(a => a.isPress).sort((a, b) => b.date.localeCompare(a.date));
    this.all = [...this.press, ...all.filter(a => !a.isPress)];
  }
  find(slug) { return this.all.find(a => a.slug === slug); }
  byRoute(route) { return this.all.find(a => a.route === route); }
  search(text, filter) {
    const q = Words.plain(text.trim());
    return this.all.filter(a => (filter === 'all' || a.cat === filter || a.type === filter) && a.searchText.includes(q));
  }
  /** Bài cùng nhóm trước, rồi tới bài khác. */
  related(article, count) {
    const rest = this.all.filter(a => a !== article);
    return [...rest.filter(a => a.cat === article.cat), ...rest.filter(a => a.cat !== article.cat)].slice(0, count);
  }
}

SP.library = new ArticleLibrary(SP.ARTICLES);
