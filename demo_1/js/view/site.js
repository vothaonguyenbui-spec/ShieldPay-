'use strict';
/* Điều hướng theo #, cảnh báo, bài viết, hướng dẫn, Scam SOS. */

class Site {
  static TITLES = {
    'gioi-thieu': 'ShieldPay, kiểm tra người bán trước khi chuyển tiền',
    'kiem-tra': 'Kiểm tra nhanh', 'ket-qua': 'Kết quả', 'da-luu': 'Hồ sơ đã lưu', 'giao-dich': 'Giao dịch',
    'canh-bao': 'Cảnh báo', 'huong-dan': 'Hướng dẫn', 'scam-sos': 'Scam SOS', 'dang-nhap': 'Đăng nhập', 'dang-ky': 'Đăng ký',
    'tai-khoan': 'Tài khoản', 've-chung-toi': 'Về chúng tôi', 'hop-cau-hoi': 'Hộp câu hỏi'
  };
  // Hiện trang ngay, rồi mới ghi hash; hashchange sau đó thấy trang đã đúng nên bỏ qua.
  // Cửa sổ tiện ích chỉ giữ phần kiểm tra; trang khác thì nhờ web chính mở.
  static MINI_PAGES = ['kiem-tra', 'ket-qua', 'da-luu'];
  static PER_PAGE = 6;
  static FILTERS = [['all', 'Tất cả'], ['news', 'Báo chí'], ...Object.entries(SP.CATS).map(([k, c]) => [k, c.name])];

  shown = null;
  current = 'gioi-thieu';
  filter = 'all';
  pageNo = 1;
  // Ẩn Shieldy nổi khi Shieldy lớn đang hiện trên màn hình.
  bigBots = new Set();
  heroWatch = new IntersectionObserver(list => {
    list.forEach(e => this.bigBots[e.isIntersecting ? 'add' : 'delete'](e.target));
    Ui.$('bot').classList.toggle('atHero', this.bigBots.size > 0);
  }, { threshold: .4 });
  records = [];

  constructor() {
    SP.current = () => this.current;

    SP.go = route => {
      if (SP.isMini) {
        if (Site.MINI_PAGES.includes(route)) this.show(route); else SP.tellHost({ type: 'go', route });
        return;
      }
      this.show(route);
      if (location.hash.slice(1) !== route) location.hash = route;
    };

    addEventListener('hashchange', () => {
      const r = location.hash.slice(1);
      if (r === 'main') return;
      if (r !== this.shown) this.show(r);
    });

    // Bấm lại mục đang mở (ví dụ logo) thì về đầu trang.
    document.addEventListener('click', e => {
      const a = e.target.closest?.('a[href^="#"]');
      if (!a) return;
      if (a.classList.contains('skip')) { e.preventDefault(); Ui.$('main').focus(); return; }
      if (SP.isMini) { e.preventDefault(); SP.go(a.hash.slice(1)); return; }
      if (a.hash.slice(1) === this.shown) { e.preventDefault(); this.show(this.shown); }
    });

    this.intro = new IntroPage(this);

    Ui.$('filters').append(...Site.FILTERS.map(([k, name]) =>
      this.el('button', { type: 'button', 'data-f': k, onclick: () => { this.filter = k; this.pageNo = 1; this.renderList(); } }, name)));

    Ui.$('q').addEventListener('input', () => { this.pageNo = 1; this.renderList(); });

    Ui.$('clearFind').addEventListener('click', () => { Ui.$('q').value = ''; this.filter = 'all'; this.pageNo = 1; this.renderList(); Ui.$('q').focus(); });

    Ui.$('guideTabs').append(...SP.GUIDES.map(g => this.el('a', { href: '#' + g.id, role: 'tab', 'data-g': g.id }, g.name)));

    Ui.$('homeGuide').append(...SP.GUIDES.find(g => g.id === 'huong-dan-tien-ich').steps.map(s => this.shot(s, '#102B53')));

    Ui.$('sosSteps').append(...SP.SOS_STEPS.map(([scene, cap]) => this.el('li', {}, this.el('img', { class: 'shieldy-scene tile', src: `assets/shieldy/canh-${scene}.webp`, width: 960, height: 600, alt: '', loading: 'lazy' }), this.el('p', {}, cap))));

    Ui.$('journey').append(...SP.FLOW.map(([name, d]) => this.el('li', {}, this.icon(d), name)));

    this.$$('#steps button').forEach((b, i) => b.append(this.icon(SP.FLOW[i][1]), this.el('span', {}, SP.FLOW[i][0])));

    SP.renderSelfChecks = r => {
      const box = Ui.$('selfChecks');
      box.hidden = r.demo;
      if (r.demo) return;
      // Chưa có điểm thì phần lý do lặp lại lời ở thẻ điểm, nên ẩn đi.
      Ui.$('factorBox').hidden = true;
      const found = SP.findReports(r.data.values);
      if (found) SP.shieldy.notice('alert', 'Khoan! Thông tin này có trong báo cáo.');
      box.replaceChildren(
        found === null ? '' : this.el('p', { class: 'found' + (found ? ' hit' : '') }, found ? 'Trùng ' + found + ' vụ báo cáo' : 'Chưa thấy trong báo cáo'),
        this.el('button', { type: 'button', class: 'primary', onclick: () => SP.isMini ? SP.tellHost({ type: 'deal', values: r.data.values }) : SP.toDeal(r.data.values) }, 'Chấm điểm đầy đủ'),
        ...r.scope.map(cat => {
          const a = SP.library.find(SP.SELF_CHECKS[cat]);
          return this.el('a', { class: 'mini', href: '#' + a.route }, this.picture(a.scene, SP.CATS[a.cat].bg), a.title);
        }));
    };

    this.$$('.stage').forEach(s => this.heroWatch.observe(s));

    Ui.$('sosPick').addEventListener('change', e => this.applyRecord(this.records.find(r => r.id === e.target.value)));

    SP.openSos = async row => {
      if (SP.isMini) {
        SP.tellHost({ type: 'sos', row: { id: row.id, result: { data: { values: row.result?.data?.values || {} } } } });
        return;
      }
      this.resetSos();
      this.applyRecord(row);
      SP.go('scam-sos');
      await this.fillPicker();
      Ui.$('sosPick').value = row.id;
    };

    Ui.$('sosForm').addEventListener('submit', e => {
      e.preventDefault();
      const v = id => Ui.$(id).value.trim();
      Ui.$('sosError').hidden = true;
      ['sosStory', 'sosAmount', 'sosAcc'].forEach(id => Ui.$(id).removeAttribute('aria-invalid'));

      if (v('sosAmount') && !Number(this.digits(v('sosAmount')))) return this.sosFail('Số tiền cần là số lớn hơn 0.', 'sosAmount');
      if (v('sosStory').length < 10) return this.sosFail('Hãy kể ngắn gọn chuyện đã xảy ra.', 'sosStory');
      if (![v('sosAcc'), v('sosPhone'), v('sosLink')].some(Boolean)) return this.sosFail('Cần số tài khoản, số điện thoại hoặc link.', 'sosAcc');

      const or = (s, blank = '(không rõ)') => s || blank;
      const when = v('sosTime') ? new Date(v('sosTime')).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '(không rõ)';
      const money = this.digits(v('sosAmount'));
      Ui.$('sosText').value = [
        'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc', '',
        'ĐƠN TRÌNH BÁO', '(V/v có dấu hiệu lừa đảo chiếm đoạt tài sản)', '',
        'Kính gửi: Công an ........................................', '',
        'Họ và tên: ........................................', 'Ngày sinh: ....................', 'Số căn cước: ....................',
        'Nơi cư trú: ........................................', 'Số điện thoại: ....................', '',
        '1. Thời điểm chuyển tiền: ' + when,
        '2. Số tiền: ' + (money ? Number(money).toLocaleString('vi-VN') + ' đồng' : '(không rõ)'),
        '3. Tài khoản nhận tiền: ' + or(v('sosAcc')) + (v('sosBank') ? ' - ' + SP.bankName(v('sosBank')) : ''),
        '4. Số điện thoại bên kia: ' + or(v('sosPhone')), '5. Trang hoặc tài khoản: ' + or(v('sosLink')), '',
        'Diễn biến:', v('sosStory'), '',
        'Tài liệu kèm theo: ảnh chụp tin nhắn, biên lai chuyển khoản, sao kê (nếu có).', '',
        'Tôi đề nghị cơ quan công an xem xét, xác minh. Tôi cam đoan nội dung trên đúng sự thật.', '',
        '............, ngày ..... tháng ..... năm .....', 'Người trình báo (ký, ghi rõ họ tên)'
      ].join('\n');

      const phone = this.digits(v('sosPhone'));
      Ui.$('sosSms').hidden = phone.length < 8 || /[a-z]/i.test(v('sosPhone'));
      Ui.$('sosSmsText').textContent = 'LD ' + phone + ' lua dao mua ban qua mang';
      Ui.$('sosOut').hidden = false;
      Ui.$('sosOut').scrollIntoView({ block: 'start' });
      Ui.$('sosText').focus({ preventScroll: true });
    });

    Ui.$('sosCopy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(Ui.$('sosText').value);
        SP.toast('Đã sao chép. Điền các chỗ trống trước khi nộp.');
      } catch (e) {
        Ui.$('sosText').select();
        SP.toast('Nội dung đã được chọn, nhấn Ctrl+C để sao chép.');
      }
    });

    Ui.$('sosReset').addEventListener('click', () => { this.resetSos(); Ui.$('sosPick').value = ''; Ui.$('sosAmount').focus(); });

    if (SP.isMini) {
      this.show('kiem-tra', true);
      SP.tellHost({ type: 'ready' });
    } else this.show(location.hash.slice(1), true);
  }

  $$(s) { return Array.from(document.querySelectorAll(s)); }

  // Tạo phần tử; nội dung luôn là text nên không có đường chèn HTML.
  el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null) n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.filter(k => k !== null && k !== undefined));
    return n;
  }

  // Hình minh họa: tên tệp trong assets/guide, hoặc tên hình vẽ trong SCENES (hằng số của content.js).
  picture(name, bg, alt = '') {
    const box = this.el('div', { class: 'pic', style: 'background:' + bg });
    if (name.includes('.')) box.append(this.el('img', { src: 'assets/guide/' + name, alt, width: 960, height: 600, loading: 'lazy' }));
    else box.innerHTML = `<svg class="draw" viewBox="0 0 320 180" aria-hidden="true">${SP.SCENES[name]}</svg>`;
    return box;
  }

  icon(d) { const b = this.el('span', { class: 'fi' }); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return b; }

  /** Ảnh của bài: ảnh tòa soạn kèm nguồn; không tải được thì thay bằng hình vẽ. */
  articlePicture(a, big = false) {
    const drawn = () => this.picture(a.scene, SP.CATS[a.cat].bg);
    if (!a.photo) return drawn();
    const box = this.el('div', { class: 'pic photo' });
    const img = this.el('img', { alt: '', loading: big ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => box.replaceWith(drawn()));
    img.src = a.photo;
    box.append(img, this.el('small', {}, a.photoCredit));
    return box;
  }

  show(route, first = false) {
    let page = route || 'gioi-thieu';
    if (page === 'ket-qua' && !SP.hasResult()) page = 'kiem-tra';
    if (page === 'tai-khoan' && !SP.account.user) page = 'dang-nhap';
    if ((page === 'dang-nhap' || page === 'dang-ky') && SP.account.user) page = 'tai-khoan';
    let title = Site.TITLES[page];
    let nav = page;

    if (page.startsWith('bai-')) {
      const a = SP.library.byRoute(page);
      if (a) { this.renderArticle(a); title = a.title; page = 'bai'; nav = 'canh-bao'; } else page = '404';
    } else if (page.startsWith('huong-dan')) {
      const g = SP.GUIDES.find(x => x.id === page);
      if (g) { this.renderGuide(g); title = 'Hướng dẫn: ' + g.name.toLowerCase(); page = nav = 'huong-dan'; } else page = '404';
    } else if (!title) page = '404';

    this.shown = route;
    this.current = page;
    this.$$('.page').forEach(p => { p.hidden = p.id !== 'page-' + page; });
    this.$$('[data-nav]').forEach(a => {
      if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = page === 'gioi-thieu' ? title : (title || 'Không tìm thấy trang') + ' · ShieldPay';

    if (page === 'da-luu') SP.showSavedList();
    if (page === 'scam-sos') { this.fillPicker(); if (!first) SP.shieldy.notice('worry', 'Bình tĩnh nhé. Gọi ngân hàng trước.'); }
    if (page === 'canh-bao') this.renderList();
    if (page === 'hop-cau-hoi') SP.questionPage.render();
    if (page === 'tai-khoan') SP.account.renderProfile();
    if (!first) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      Ui.$('main').focus({ preventScroll: true });
    }
  }

  card(a) {
    return this.el('a', { class: 'acard', href: '#' + a.route },
      this.articlePicture(a),
      this.el('div', {}, this.el('h3', {}, a.title), this.el('small', {}, a.note)));
  }

  renderList() {
    const hits = SP.library.search(Ui.$('q').value, this.filter);
    const pages = Math.max(1, Math.ceil(hits.length / Site.PER_PAGE));
    this.pageNo = Math.min(this.pageNo, pages);

    this.$$('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === this.filter)));
    Ui.$('count').textContent = hits.length + ' bài viết';
    Ui.$('articles').replaceChildren(...hits.slice((this.pageNo - 1) * Site.PER_PAGE, this.pageNo * Site.PER_PAGE).map(a => this.card(a)));
    Ui.$('noArticles').hidden = hits.length > 0;
    Ui.$('pager').hidden = pages < 2;
    Ui.$('pager').replaceChildren(...Array.from({ length: pages }, (_, i) =>
      this.el('button', {
        type: 'button', 'aria-label': 'Trang ' + (i + 1), 'aria-current': i + 1 === this.pageNo ? 'page' : null,
        onclick: () => { this.pageNo = i + 1; this.renderList(); Ui.$('count').scrollIntoView({ block: 'center' }); }
      }, String(i + 1))));
  }

  renderArticle(a) {
    const more = SP.library.related(a, 3);
    const list = (cls, name, items) => this.el('div', { class: cls }, this.el('h2', {}, name), this.el('ul', {}, ...items.map(t => this.el('li', {}, t))));
    Ui.$('article').replaceChildren(
      this.el('div', { class: 'band' }, this.el('div', { class: 'wrap ahead' },
        this.articlePicture(a, true),
        this.el('div', {},
          this.el('a', { href: '#canh-bao' }, '← Cảnh báo'),
          this.el('h1', {}, a.title),
          a.isPress ? this.el('p', { class: 'srcline' }, a.note) : null,
          a.isPress ? this.el('a', { class: 'btn dark', href: a.link, target: '_blank', rel: 'noopener' }, 'Đọc bài gốc trên ' + a.paper + ' ↗') : null)),
        this.el('div', { class: 'wrap dodont' }, list('dont', 'Dấu hiệu', a.bad), list('do', 'Nên làm', a.good)),
        this.el('div', { class: 'wrap' }, this.el('a', { class: 'btn', href: '#kiem-tra' }, 'Kiểm tra người bán'))),
      this.el('div', { class: 'band more' }, this.el('div', { class: 'wrap' }, this.el('div', { class: 'cards' }, ...more.map(a => this.card(a))))));
  }

  shot([img, cap], bg) { return this.el('li', {}, this.picture(img, bg), this.el('p', {}, cap)); }

  renderGuide(g) {
    this.$$('[data-g]').forEach(a => a.setAttribute('aria-selected', String(a.dataset.g === g.id)));
    Ui.$('guide').setAttribute('aria-label', g.name);
    Ui.$('guideAction').hidden = g.id !== 'huong-dan-tien-ich';
    const bg = g.id === 'huong-dan-vneid' ? '#7D9FC0' : g.id === 'huong-dan-tien-ich' ? '#CEB5D4' : '#102B53';
    Ui.$('guideSteps').replaceChildren(...g.steps.map(s => this.shot(s, bg)));
    Ui.$('guideNote').textContent = g.note || '';
  }

  digits(s) { return s.replace(/\D/g, ''); }

  async fillPicker() {
    this.records = await SP.loadRecords();
    const pick = Ui.$('sosPick');
    const keep = pick.value;
    Ui.$('sosPickWrap').hidden = this.records.length === 0;
    pick.replaceChildren(this.el('option', { value: '' }, 'Không dùng hồ sơ'),
      ...this.records.map(r => this.el('option', { value: r.id }, r.result?.target || 'Hồ sơ kiểm tra')));
    pick.value = this.records.some(r => r.id === keep) ? keep : '';
  }

  applyRecord(row) {
    const v = row?.result?.data?.values || {};
    if (v.bankAccount) Ui.$('sosAcc').value = v.bankAccount;
    if (v.bank) { Ui.$('sosBank').value = v.bank; SP.syncBanks(); }
    if (v.phone) Ui.$('sosPhone').value = v.phone;
    if (v.social) Ui.$('sosLink').value = v.social;
    if (v.price) Ui.$('sosAmount').value = v.price;
    if (!Ui.$('sosStory').value.trim()) {
      Ui.$('sosStory').value = [v.product && 'Món hàng: ' + v.product + '.', v.chat && 'Bên kia nhắn: “' + v.chat + '”'].filter(Boolean).join('\n');
    }
  }

  resetSos() {
    Ui.$('sosForm').reset();
    SP.syncBanks();
    Ui.$('sosOut').hidden = true;
    Ui.$('sosError').hidden = true;
    Ui.$('sosStory').removeAttribute('aria-invalid');
  }

  sosFail(msg, field) {
    Ui.$('sosError').textContent = msg;
    Ui.$('sosError').hidden = false;
    Ui.$(field).setAttribute('aria-invalid', 'true');
    Ui.$(field).focus();
  }
}

SP.site = new Site();
