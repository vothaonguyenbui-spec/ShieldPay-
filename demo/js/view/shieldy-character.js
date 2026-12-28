'use strict';
/* Nhân vật Shieldy: đầu, thân, tay, chân là các lớp ảnh riêng; nét mặt, mũ và đồ cầm tay vẽ bằng SVG.
   Một trang có thể có nhiều Shieldy; ShieldyCast điều khiển cả nhóm. */

/** Hình vẽ của nét mặt và dáng tay chân. Tọa độ theo ảnh gốc 230 × 315. */
class ShieldyArt {
  static INK = '#FFE0DD';
  static PINK = '#FF9DB0';
  static heart = (x, y, s, fill = '#FF6F8B') => `<path transform="translate(${x} ${y}) scale(${s})" fill="${fill}" d="M0 9C-7 4-11 0-11-4.500-11-8-8.300-10.500-5.300-10.500-3-10.500-1.200-9.300 0-7.200 1.200-9.300 3-10.500 5.300-10.500 8.300-10.500 11-8 11-4.500 11 0 7 4 0 9Z"/>`;
  static line = (d, w = 4) => `<path d="${d}" fill="none" stroke="${ShieldyArt.INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Mắt vẽ quanh gốc (0, 0); s = -1 là mắt trái, 1 là mắt phải.
  static EYES = {
    open: () => `<ellipse rx="8" ry="13.500" fill="${ShieldyArt.INK}"/>`,
    wide: () => `<circle r="13.500" fill="${ShieldyArt.INK}"/><circle r="5.500" fill="#29272a"/>`,
    soft: () => ShieldyArt.line('M-9 2Q0-9 9 2'),
    closed: () => ShieldyArt.line('M-9-1Q0 7 9-1'),
    half: () => `<path d="M-9 0H9A9 11 0 0 1-9 0Z" fill="${ShieldyArt.INK}"/>`,
    squeeze: s => ShieldyArt.line(`M${7 * s}-8L${-6 * s} 0L${7 * s} 8`),
    heart: () => ShieldyArt.heart(0, 0, 1.2),
    dizzy: () => ShieldyArt.line('M0 0a3 3 0 0 1 5 2a6 6 0 0 1-11 1a9 9 0 0 1 9-12a11 11 0 0 1 10 9', 3),
    worry: s => `<ellipse cy="3" rx="7.500" ry="11" fill="${ShieldyArt.INK}"/>` + ShieldyArt.line(`M${-9 * s}-17L${8 * s}-12`, 3.5),
    stern: s => `<ellipse cy="3" rx="7.500" ry="10" fill="${ShieldyArt.INK}"/>` + ShieldyArt.line(`M${-9 * s}-9L${9 * s}-16`, 4)
  };
  static MOUTHS = {
    smile: ShieldyArt.line('M-6 0Q0 9 6 0', 3.4),
    grin: `<path d="M-10-2H10Q8 12 0 12T-10-2Z" fill="${ShieldyArt.INK}"/>`,
    cat: ShieldyArt.line('M-10 0Q-5 8 0 0Q5 8 10 0', 3.4),
    o: `<ellipse cy="4" rx="5" ry="6.500" fill="${ShieldyArt.INK}"/>`,
    flat: ShieldyArt.line('M-6 4H6', 3.4),
    sad: ShieldyArt.line('M-7 7Q0-1 7 7', 3.4),
    wave: ShieldyArt.line('M-10 4Q-6-1-3 4T4 4T10 3', 3.2)
  };
  // [mắt trái, mắt phải, miệng, có má hồng, cử động, dáng tay chân]
  static MOODS = {
    idle: ['open', 'open', 'smile', false, 'wave', 'greet'],
    wink: ['soft', 'open', 'smile', true, 'wave', 'hip'],
    happy: ['soft', 'soft', 'grin', true, 'cheer', 'cheer'],
    giggle: ['squeeze', 'squeeze', 'cat', true, 'wiggle', 'mouth'],
    love: ['heart', 'heart', 'grin', true, 'hop', 'cheeks'],
    dizzy: ['dizzy', 'dizzy', 'wave', false, 'sway', 'spread'],
    wow: ['wide', 'wide', 'o', false, 'hop', 'wide'],
    think: ['half', 'open', 'flat', false, 'tap', 'chin'],
    worry: ['worry', 'worry', 'sad', false, 'tremble', 'cheeks'],
    alert: ['stern', 'stern', 'flat', false, 'shake', 'stop'],
    shy: ['closed', 'closed', 'smile', true, '', 'cover'],
    sleep: ['closed', 'closed', 'o', false, 'nap', 'sit']
  };

  /* Dáng: góc xoay (độ) và độ vươn của tay trái, tay phải; góc xoay chân trái, chân phải; độ hạ người.
     Tay: 0 là giơ chào, dương là đưa vào mặt, âm là buông xuống. Chân: dương là dang ra ngoài. */
  static POSES = {
    greet: { arms: [[0, 1], [-98, 1]], legs: [0, 0], drop: 0 },
    hip: { arms: [[12, 1.05], [-62, 1]], legs: [0, 12], drop: 0 },
    cheer: { arms: [[14, 1.25], [14, 1.25]], legs: [9, 9], drop: 0 },
    mouth: { arms: [[74, 1.2], [74, 1.2]], legs: [-5, -5], drop: 0 },
    cheeks: { arms: [[50, 1.18], [50, 1.18]], legs: [-4, -4], drop: 0 },
    spread: { arms: [[-42, 1.15], [-42, 1.15]], legs: [14, 14], drop: 2 },
    wide: { arms: [[2, 1.2], [2, 1.2]], legs: [15, 15], drop: 0 },
    chin: { arms: [[-98, 1], [84, 1.02]], legs: [0, 8], drop: 0 },
    stop: { arms: [[30, 1.55], [-66, 1]], legs: [10, 10], drop: 0 },
    cover: { arms: [[61, 1.9], [66, 1.9]], legs: [-5, -5], drop: 0 },
    sit: { arms: [[-84, 1], [-84, 1]], legs: [34, 34], drop: 9 }
  };
}

class ShieldyCharacter {
  constructor(host) {
    this.host = host;
    this.mood = '';
    this.gaze = [0, 0];
    host.classList.add('shieldy');
    host.innerHTML = `<svg viewBox="-46 -30 290 346" aria-hidden="true">
      <ellipse class="sh-shadow" cx="114" cy="306" rx="66" ry="6"/>
      <g class="sh-all"><g class="sh-pose">
        <g class="sh-leg l"><g class="sh-kick"><image href="assets/shieldy-leg-l.webp" width="230" height="315"/></g></g>
        <g class="sh-leg r"><g class="sh-kick"><image href="assets/shieldy-leg-r.webp" width="230" height="315"/></g></g>
        <ellipse cx="114" cy="262" rx="42" ry="13" fill="#262426"/>
        <image href="assets/shieldy-body.webp" width="230" height="315"/>
        <g class="sh-head"><image href="assets/shieldy-head.webp" width="230" height="315"/>
          <g transform="translate(107.500 134) rotate(6)"><g class="sh-face"><g class="sh-blush" fill="${ShieldyArt.PINK}"><ellipse cx="-49" cy="17" rx="8" ry="4.500"/><ellipse cx="50" cy="17" rx="8" ry="4.500"/></g>
            <g transform="translate(-33 0)"><g class="sh-eye"></g></g><g transform="translate(33 0)"><g class="sh-eye"></g></g><g class="sh-mouth" transform="translate(-1 13) scale(1.25)"></g></g></g></g>
        <g transform="translate(224) scale(-1 1)"><g class="sh-arm r"><g class="sh-move"><image href="assets/shieldy-arm.webp" width="230" height="315"/></g></g></g>
        <g class="sh-arm l"><g class="sh-move"><image href="assets/shieldy-arm.webp" width="230" height="315"/></g></g>
      </g></g>
      <g class="sh-fx"></g></svg>`;
    this.eyes = host.querySelectorAll('.sh-eye');
    this.setMood('idle');
  }

  part(name) { return this.host.querySelector('.sh-' + name); }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    const [left, right, mouth, blush, move, pose] = ShieldyArt.MOODS[mood];
    this.eyes[0].innerHTML = ShieldyArt.EYES[left](-1);
    this.eyes[1].innerHTML = ShieldyArt.EYES[right](1);
    this.part('mouth').innerHTML = ShieldyArt.MOUTHS[mouth];
    this.host.classList.toggle('blushing', blush);
    this.host.dataset.move = move;
    this.host.dataset.mood = mood;
    this.strike(ShieldyArt.POSES[pose]);
    this.part('fx').innerHTML = mood === 'love' ? [[40, 60], [120, 20], [196, 70]].map(([x, y]) => `<g>${ShieldyArt.heart(x, y, 1.1)}</g>`).join('')
      : mood === 'sleep' ? [[186, 48, 20], [200, 24, 26], [216, -4, 32]].map(([x, y, s]) => `<g><text x="${x}" y="${y}" font-size="${s}">z</text></g>`).join('') : '';
  }

  /** Đặt tay chân vào một dáng; CSS lo phần chuyển động mượt. */
  strike({ arms: [[al, as], [ar, rs]], legs: [ll, lr], drop }) {
    const set = (name, value) => this.host.style.setProperty(name, value);
    set('--arm-l', al + 'deg'); set('--arm-r', ar + 'deg');
    set('--reach-l', as); set('--reach-r', rs);
    set('--leg-l', ll + 'deg'); set('--leg-r', -lr + 'deg');
    set('--drop', drop + 'px');
  }

  /** Nhìn về một điểm trên màn hình. */
  lookAt(x, y) {
    const r = this.host.getBoundingClientRect();
    if (!r.width) return;
    const dx = x - (r.left + r.width * .53), dy = y - (r.top + r.height * .47), far = Math.hypot(dx, dy) || 1;
    const pull = Math.min(1, far / 260);
    const [gx, gy] = [dx / far * pull, dy / far * pull];
    this.host.style.setProperty('--gx', (gx * 8).toFixed(1) + 'px');
    this.host.style.setProperty('--gy', (gy * 7).toFixed(1) + 'px');
    this.host.style.setProperty('--lean', (gx * 4).toFixed(1) + 'deg');
  }
}

/** Cảnh nền phía sau Shieldy lớn: trời, trăng, sao và những thứ rơi theo dịp lễ. */
class ShieldySky {
  static FALL = {
    mai: ['<svg viewBox="-12 -12 24 24">' + [0, 72, 144, 216, 288].map(r => `<ellipse cy="-6" rx="4.500" ry="6" fill="#FFD53D" transform="rotate(${r})"/>`).join('') + '<circle r="3" fill="#E2571E"/></svg>'],
    hoa: ['<svg viewBox="-8 -8 16 16"><path d="M0-7Q8 0 0 7-8 0 0-7Z" fill="#FF9DB0"/></svg>', '<svg viewBox="-8 -8 16 16"><path d="M0-7Q8 0 0 7-8 0 0-7Z" fill="#FFF"/></svg>'],
    la: ['<svg viewBox="-8 -8 16 16"><path d="M-7 5Q-4-8 7-6 6 6-7 5Z" fill="#7FB069"/></svg>', '<svg viewBox="-8 -8 16 16"><path d="M-7 5Q-4-8 7-6 6 6-7 5Z" fill="#E2A33B"/></svg>'],
    tuyet: ['<svg viewBox="-8 -8 16 16"><circle r="5" fill="#fff"/></svg>'],
    'giay-mau': ['#DA251D', '#F7EC8D', '#5E84E2', '#8FD3B0'].map(c => `<svg viewBox="-8 -8 16 16"><rect x="-3" y="-6" width="6" height="12" fill="${c}"/></svg>`)
  };

  constructor(hero) {
    this.box = document.createElement('div');
    this.box.className = 'sky';
    this.box.setAttribute('aria-hidden', 'true');
    hero.prepend(this.box);
  }

  static spots(count, make) { return Array.from({ length: count }, (_, i) => make(i, (i * 61.8 + 7) % 100)).join(''); }

  draw({ phase, holiday }) {
    const look = holiday?.look || {};
    const fall = ShieldySky.FALL[look.fall];
    this.box.innerHTML = (phase.sky === 'night'
      ? ShieldySky.spots(26, (i, x) => `<i class="twinkle" style="left:${x}%;top:${(i * 37) % 82}%;--d:${i % 5 * .7}s"></i>`)
      : '') + `<i class="orb${look.moon ? ' full' : ''}"></i>`
      + (fall ? ShieldySky.spots(13, (i, x) => `<b style="left:${x}%;--d:${-(i * 1.7) % 12}s;--t:${9 + i % 5}s;--s:${13 + i % 4 * 3}px">${fall[i % fall.length]}</b>`) : '');
  }
}

/** Đạo diễn: mọi Shieldy trên trang cùng nét mặt, cùng nhìn theo con trỏ. */
class ShieldyCast {
  static NAP_AFTER = 45000;
  static TAPS = [
    ['wink', 'Hi hi, mình đây!'], ['giggle', 'Nhột quá!'], ['happy', 'Vui ghê, chạm nữa đi!'],
    ['love', 'Thương bạn nhất luôn!'], ['dizzy', 'Ối, chóng mặt rồi...'], ['wow', 'Ủa, bạn chạm mình hoài vậy?']
  ];

  constructor(calendar) {
    this.calendar = calendar;
    this.stages = [...document.querySelectorAll('.stage')];
    this.actors = [...document.querySelectorAll('[data-shieldy]')].map(n => new ShieldyCharacter(n));
    this.skies = [...document.querySelectorAll('.hero')].map(n => new ShieldySky(n));
    this.taps = 0;
    this.lineNo = 0;
    this.refresh();
    this.listen();
    setInterval(() => this.refresh(), 60000);
    setInterval(() => this.nextLine(), 9000);
  }

  listen() {
    let frame = 0;
    addEventListener('pointermove', e => {
      this.wake();
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (this.base !== 'shy') this.lookAt(e.clientX, e.clientY); });
    }, { passive: true });
    addEventListener('keydown', () => this.wake());
    addEventListener('scroll', () => this.wake(), { passive: true });
    // Nhìn vào ô đang gõ; gặp ô mật khẩu thì nhắm mắt.
    document.addEventListener('focusin', e => {
      if (!e.target.matches?.('input, textarea')) return;
      const r = e.target.getBoundingClientRect();
      this.lookAt(r.left + r.width / 2, r.top + r.height / 2);
      this.settle(e.target.matches('[type=password]') ? 'shy' : 'idle');
    });
    document.addEventListener('focusout', () => { if (this.base === 'shy') this.settle('idle'); });
    this.stages.forEach(s => s.querySelector('.stage-body').addEventListener('click', () => this.tap()));
  }

  refresh() {
    const now = this.calendar.now();
    const key = now.phase.id + '/' + (now.holiday?.id || '');
    if (key === this.key) return;
    this.key = key;
    this.now = now;
    document.documentElement.dataset.sky = now.phase.sky;
    this.skies.forEach(s => s.draw(now));
    this.lineNo = 0;
    this.speak(this.lines[0]);
    this.wake();
  }

  get lines() { return [...(this.now.holiday?.say || []), ...this.now.phase.say]; }
  speak(text) { this.stages.forEach(s => { s.querySelector('.stage-say').textContent = text; }); }
  nextLine() { if (!this.busy && !document.hidden) this.speak(this.lines[++this.lineNo % this.lines.length]); }

  setMood(mood) { this.actors.forEach(a => a.setMood(mood)); }
  lookAt(x, y) { this.actors.forEach(a => a.lookAt(x, y)); }

  /** Nét mặt nền, giữ cho tới khi đổi. */
  settle(mood) {
    this.base = mood;
    if (mood === 'shy') { clearTimeout(this.busy); this.busy = 0; }
    if (!this.busy) this.setMood(mood);
  }

  /** Biểu cảm trong chốc lát, kèm câu nói nếu có, rồi trở lại nét mặt nền. */
  react(mood, text, ms = 2600) {
    clearTimeout(this.busy);
    this.setMood(mood);
    if (text) this.speak(text);
    this.busy = setTimeout(() => { this.busy = 0; this.setMood(this.base || 'idle'); this.wake(); }, ms);
    this.wake();
  }

  tap() {
    clearTimeout(this.tapRest);
    this.tapRest = setTimeout(() => { this.taps = 0; }, 6000);
    const [mood, text] = ShieldyCast.TAPS[this.taps++ % ShieldyCast.TAPS.length];
    this.react(mood, text);
  }

  wake() {
    clearTimeout(this.nap);
    if (this.asleep) { this.asleep = false; if (!this.busy) this.setMood(this.base || 'idle'); }
    this.nap = setTimeout(() => { if (!this.busy && this.base !== 'shy') { this.asleep = true; this.setMood('sleep'); } }, ShieldyCast.NAP_AFTER);
  }
}

SP.cast = new ShieldyCast(SP.calendar);
