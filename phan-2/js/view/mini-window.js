'use strict';
/* Tiện ích mở ngay: cửa sổ nổi trên mọi ứng dụng, hoặc tấm ghim trên trang. Bên trong là chính index.html với window.name = shieldpay-mini. */

class MiniWindow {
  static NAME = 'shieldpay-mini';

  panel = Ui.$('miniPanel');
  canFloat = 'documentPictureInPicture' in window && window.top === window.self;
  floating = null;   // cửa sổ nổi đang mở
  waiting = 0;
  bar = Ui.$('miniBar');
  opener = null;

  constructor() {
    SP.isMini = window.name === MiniWindow.NAME;

    SP.tellHost = message => parent.postMessage({ sp: MiniWindow.NAME, ...message }, '*');

    if (SP.isMini) return;

    this.listen(window, () => this.panel.querySelector('iframe'));

    this.bar.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || matchMedia('(max-width:640px)').matches) return;
      const r = this.panel.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = m => this.place(m.clientX - dx, m.clientY - dy);
      const stop = () => {
        this.panel.classList.remove('drag');
        this.bar.removeEventListener('pointermove', move);
        this.bar.removeEventListener('pointerup', stop);
        this.bar.removeEventListener('pointercancel', stop);
      };
      this.panel.classList.add('drag');
      this.bar.setPointerCapture(e.pointerId);
      this.bar.addEventListener('pointermove', move);
      this.bar.addEventListener('pointerup', stop);
      this.bar.addEventListener('pointercancel', stop);
    });

    addEventListener('resize', () => {
      if (!this.panel.hidden && this.panel.style.left) this.place(parseFloat(this.panel.style.left), parseFloat(this.panel.style.top));
    });

    Ui.$('miniSize').addEventListener('click', () => this.shrink(!this.panel.classList.contains('small')));

    Ui.$('miniClose').addEventListener('click', () => this.closePanel());

    this.panel.addEventListener('keydown', e => { if (e.key === 'Escape') this.closePanel(); });

    document.querySelectorAll('[data-mini]').forEach(b => b.addEventListener('click', async () => {
      this.opener = b;
      if (this.canFloat) {
        try { await this.openFloating(); return; } catch (e) { console.warn('Không mở được cửa sổ nổi, dùng tấm ghim.', e); }
      }
      this.openPanel();
    }));

    Ui.$('miniWhere').textContent = this.canFloat
      ? 'Nổi trên mọi ứng dụng. Giữ tab ShieldPay mở.'
      : 'Trình duyệt này chỉ ghim được trên trang web.';
  }

  makeFrame(doc) {
    const f = doc.createElement('iframe');
    f.name = MiniWindow.NAME;
    f.title = 'Tiện ích ShieldPay';
    f.src = new URL('index.html', document.baseURI).href;
    f.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#102B53';
    return f;
  }

  // Lời nhắn từ khung nhỏ. Chỉ nhận từ đúng khung do trang này tạo.
  listen(win, getFrame) {
    win.addEventListener('message', e => {
      if (e.source !== getFrame()?.contentWindow || e.data?.sp !== MiniWindow.NAME) return;
      const { type, route, values, row } = e.data;
      if (type === 'ready') { clearTimeout(this.waiting); Ui.$('miniFail').hidden = true; return; }
      if (type === 'saved') { SP.refreshSaved(); return; }
      if (type === 'go') SP.go(route);
      if (type === 'deal') SP.toDeal(values);
      if (type === 'sos') SP.openSos(row);
      if (this.floating) window.focus();
      else if (matchMedia('(max-width:640px)').matches) this.shrink(true);
    });
  }

  mark(open) {
    document.querySelectorAll('[data-mini]').forEach(b => b.setAttribute('aria-pressed', String(open)));
  }

  async openFloating() {
    if (this.floating) { this.floating.focus(); return; }
    const win = await documentPictureInPicture.requestWindow({ width: 380, height: 640 });
    this.floating = win;
    win.document.documentElement.lang = 'vi';
    win.document.title = 'ShieldPay';
    win.document.body.style.cssText = 'margin:0;height:100vh;background:#102B53';
    const frame = this.makeFrame(win.document);
    this.listen(win, () => frame);
    win.document.body.append(frame);
    win.addEventListener('pagehide', () => { this.floating = null; this.mark(false); });
    this.mark(true);
  }

  place(x, y) {
    const r = this.panel.getBoundingClientRect();
    this.panel.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
    this.panel.style.top = Math.max(8, Math.min(y, innerHeight - Math.min(r.height, 60) - 8)) + 'px';
    this.panel.style.right = this.panel.style.bottom = 'auto';
  }

  shrink(on) {
    this.panel.classList.toggle('small', on);
    Ui.$('miniSize').setAttribute('aria-label', on ? 'Mở rộng' : 'Thu nhỏ');
    Ui.$('miniSize').setAttribute('aria-expanded', String(!on));
  }

  openPanel() {
    if (this.panel.hidden) {
      this.panel.hidden = false;
      Ui.$('miniBody').prepend(this.makeFrame(document));
      Ui.$('miniFail').hidden = true;
      this.waiting = setTimeout(() => { Ui.$('miniFail').hidden = false; }, 8000);
    }
    this.shrink(false);
    this.mark(true);
    Ui.$('miniClose').focus({ preventScroll: true });
  }

  closePanel() {
    clearTimeout(this.waiting);
    this.panel.hidden = true;
    this.panel.querySelector('iframe')?.remove();
    this.panel.removeAttribute('style');
    this.mark(false);
    this.opener?.focus({ preventScroll: true });
  }
}

SP.mini = new MiniWindow();
