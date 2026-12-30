'use strict';
/* Shieldy trên trang: nét mặt, dáng, cử động và chỗ đứng. Khối 3D nằm ở shieldy-model.js.
   Máy không chạy được 3D thì dùng ảnh dựng sẵn trong assets/shieldy/. */

/** Dữ liệu tạo hình. Khung 300 × 340, trục giữa x = 150, y đi xuống. */
class ShieldyArt {
  static NAVY = '#102B53';
  static CREAM = '#FFFDF6';
  static PINK = '#FF9DB0';
  static CORAL = '#FF6F7D';
  static BODY = 'M150 50C128 64 100 70 74 70Q58 70 58 87V146C58 204 98 242 150 266C202 242 242 204 242 146V87Q242 70 226 70C200 70 172 64 150 50Z';

  static heart = (x, y, s, fill = ShieldyArt.CORAL) => `<path transform="translate(${x} ${y}) scale(${s})" fill="${fill}" d="M0 9C-7 4-11 0-11-4.500-11-8-8.300-10.500-5.300-10.500-3-10.500-1.200-9.300 0-7.200 1.200-9.300 3-10.500 5.300-10.500 8.300-10.500 11-8 11-4.500 11 0 7 4 0 9Z"/>`;
  static line = (d, w = 6, color = ShieldyArt.NAVY) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Mắt quanh gốc (0, 0); s = -1 là mắt trái, 1 là mắt phải.
  // white: lòng trắng [rộng, cao, dời xuống]. pupil: con ngươi [bán kính, dời xuống]. art: nét vẽ thêm.
  static EYES = {
    open: () => ({ white: [21, 25], pupil: [14, 0] }),
    big: () => ({ white: [22, 27], pupil: [15, 0] }),
    wide: () => ({ white: [25, 26], pupil: [7, 0] }),
    soft: () => ({ art: ShieldyArt.line('M-16 6Q0-16 16 6', 7) }),
    closed: () => ({ art: ShieldyArt.line('M-15 0Q0 13 15 0', 6) }),
    half: () => ({ art: `<path d="M-21-3H21A21 25 0 0 1-21-3Z" fill="${ShieldyArt.CREAM}"/>` + ShieldyArt.line('M-22-4H22', 6), pupil: [9, 8] }),
    squeeze: s => ({ art: ShieldyArt.line(`M${13 * s}-13L${-11 * s} 0L${13 * s} 13`, 7) }),
    heart: () => ({ art: ShieldyArt.heart(0, 2, 2.1) }),
    dizzy: () => ({ white: [21, 21], art: `<g transform="translate(0 0)">${ShieldyArt.line('M0 0a4 4 0 0 1 6 3a8 8 0 0 1-14 1a12 12 0 0 1 12-16a14 14 0 0 1 12 12', 3.6)}</g>` }),
    worry: s => ({ white: [20, 22, 3], pupil: [13, 4], art: ShieldyArt.line(`M${-15 * s}-33L${17 * s}-25`, 6) }),
    stern: s => ({ art: `<path d="M${-20 * s} 0L${20 * s}-14A21 25 0 0 ${s > 0 ? 1 : 0} ${-20 * s} 0Z" fill="${ShieldyArt.CREAM}"/>` + ShieldyArt.line(`M${-21 * s}-3L${21 * s}-18`, 7.5), pupil: [9, 7] })
  };
  static MOUTHS = {
    smile: ShieldyArt.line('M-14 0Q0 14 14 0', 5),
    grin: `<path d="M-16-3H16Q14 18 0 18T-16-3Z" fill="${ShieldyArt.NAVY}"/><path d="M-9 13Q0 5 9 13Q5 18 0 18T-9 13Z" fill="${ShieldyArt.CORAL}"/>`,
    cat: ShieldyArt.line('M-14 0Q-7 11 0 0Q7 11 14 0', 5),
    o: `<ellipse cy="6" rx="7" ry="9" fill="${ShieldyArt.NAVY}"/>`,
    flat: ShieldyArt.line('M-9 5H9', 5),
    side: ShieldyArt.line('M-9 6Q2 8 10 1', 5),
    sad: ShieldyArt.line('M-11 10Q0-2 11 10', 5),
    wave: ShieldyArt.line('M-15 6Q-9-2-4 6T6 6T15 5', 4.6)
  };
  // Dấu trên huy hiệu, vẽ quanh gốc (0, 0).
  static MARKS = {
    check: ShieldyArt.line('M-8 0L-2.500 6L8-6', 5),
    warn: ShieldyArt.line('M0-9V1M0 8.500V8.600', 5.4),
    ask: ShieldyArt.line('M-5-5A5.500 5.500 0 1 1 1 1.500Q0 2 0 4M0 9.500V9.600', 4.2),
    heart: ShieldyArt.heart(0, 1, .95)
  };

  // [mắt trái, mắt phải, miệng, có má hồng, cử động, dáng tay chân, dấu huy hiệu, vòng khóa mở]
  static MOODS = {
    idle: ['open', 'open', 'smile', true, 'wave', 'greet', 'check', false],
    wink: ['open', 'soft', 'cat', true, 'wave', 'hip', 'check', false],
    happy: ['soft', 'soft', 'grin', true, 'cheer', 'cheer', 'check', false],
    giggle: ['squeeze', 'squeeze', 'cat', true, 'wiggle', 'mouth', 'check', false],
    love: ['heart', 'heart', 'grin', true, 'hop', 'cheeks', 'heart', false],
    dizzy: ['dizzy', 'dizzy', 'wave', false, 'sway', 'spread', 'ask', true],
    wow: ['wide', 'wide', 'o', false, 'hop', 'wide', 'warn', true],
    think: ['half', 'big', 'side', false, 'look', 'inspect', 'ask', false],
    worry: ['worry', 'worry', 'sad', false, 'tremble', 'cheeks', 'warn', true],
    alert: ['stern', 'stern', 'flat', false, 'shake', 'stop', 'warn', true],
    shy: ['closed', 'closed', 'smile', true, '', 'cover', 'check', false],
    sleep: ['closed', 'closed', 'o', false, 'nap', 'rest', 'check', false]
  };

  /* Dáng. arms: vị trí bàn tay [x, y, cỡ tay, độ sâu nếu cần] cho tay trái rồi tay phải, tính theo nửa bên trái; tay phải tự lật gương.
     Khuỷu tay và độ sâu do ShieldyModel tính. legs: góc xoay chân ra ngoài. drop: hạ người xuống. */
  static POSES = {
    greet: { arms: [[8, 84, 1], [34, 214, 1]], legs: [0, 0], drop: 0 },
    hip: { arms: [[14, 88, 1], [68, 208, 1]], legs: [0, 14], drop: 0 },
    cheer: { arms: [[22, 74, 1.1], [22, 74, 1.1]], legs: [10, 10], drop: 0 },
    mouth: { arms: [[124, 184, 1.05], [124, 184, 1.05]], legs: [-6, -6], drop: 0 },
    cheeks: { arms: [[86, 176, 1.05], [86, 176, 1.05]], legs: [-5, -5], drop: 0 },
    spread: { arms: [[-14, 164, 1.05], [-14, 164, 1.05]], legs: [16, 16], drop: 2 },
    wide: { arms: [[0, 100, 1.2], [0, 100, 1.2]], legs: [16, 16], drop: 0 },
    inspect: { arms: [[66, 206, 1], [76, 188, 1, 78]], legs: [0, 8], drop: 0 },
    stop: { arms: [[6, 108, 1.75], [66, 208, 1]], legs: [12, 12], drop: 0 },
    cover: { arms: [[114, 140, 1.7], [114, 140, 1.7]], legs: [-6, -6], drop: 0 },
    rest: { arms: [[40, 220, 1], [40, 220, 1]], legs: [30, 30], drop: 10 }
  };
}

/** Một Shieldy ở một chỗ trên trang. ShieldyLoop gọi frame() để biết dáng của từng khung hình. */
class ShieldyCharacter {
  static RED = 'alert';
  // Khung vẽ rộng hơn chỗ đứng để tay và cú nhảy không bị cắt.
  static ROOM = 1.24;

  constructor(host) {
    this.host = host;
    this.mood = '';
    this.gaze = { x: 0, y: 0 };
    this.view = { x: 0, y: 0 };
    this.spin = 0;             // góc xoay thêm khi kéo hoặc khi vui
    this.bust = host.classList.contains('bot-mini');
    host.classList.add('shieldy');
    host.innerHTML = '<img alt="" draggable="false">';
    this.image = host.firstChild;
    this.setMood('idle');
  }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.since = performance.now() / 1000;
    const [left, right, mouth, blush, move, pose, mark, open] = ShieldyArt.MOODS[mood];
    Object.assign(this, { eyes: [left, right], mouth, blush, move, mark, open, target: ShieldyArt.POSES[pose] });
    this.host.dataset.mood = mood;
    if (!this.canvas) this.image.src = `assets/shieldy/${mood}.webp`;
    if (mood === 'happy' || mood === 'love') this.whirl = 1;
    this.fresh = true;
  }

  /** Nhìn về một điểm trên màn hình. */
  lookAt(x, y) {
    const r = this.host.getBoundingClientRect();
    if (!r.width) return;
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * .42), far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 220);
    this.gaze = { x: dx / far * pull, y: dy / far * pull };
    this.fresh = true;
  }

  /** Dáng ở thời điểm `now`, `dt` giây sau khung trước; still: máy đặt giảm chuyển động. */
  frame(now, dt, still) {
    const t = still ? 0 : now - this.since, ease = still ? 1 : 1 - Math.exp(-dt * 11);
    const near = (from, to) => from + (to - from) * ease;
    const goal = this.target;
    this.now ||= { arms: goal.arms.map(a => a.slice(0, 3)), legs: [...goal.legs], drop: goal.drop, open: +this.open };
    this.now.arms.forEach((a, i) => a.forEach((v, k) => { a[k] = near(v, goal.arms[i][k]); }));
    this.now.legs = this.now.legs.map((v, i) => near(v, goal.legs[i]));
    this.now.drop = near(this.now.drop, goal.drop);
    this.now.open = near(this.now.open, +this.open);
    this.view.x = near(this.view.x, this.gaze.x);
    this.view.y = near(this.view.y, this.gaze.y);
    if (!this.held) this.spin *= Math.exp(-dt * 3.5);
    if (this.whirl > 0) this.whirl = still ? 0 : Math.max(0, this.whirl - dt / .8);

    const wave = (speed, size, shift = 0) => still ? 0 : Math.sin(t * speed + shift) * size;
    const s = {
      time: t, eyes: this.eyes, mouth: this.mouth, mark: this.mark, blush: this.blush, bust: this.bust,
      red: this.mood === ShieldyCharacter.RED, lens: this.mood === 'think', fx: this.mood,
      gx: this.view.x, gy: this.view.y, open: this.now.open, drop: this.now.drop, legs: this.now.legs, kick: [0, 0],
      arms: this.now.arms.map(([x, y, size], i) => ({ x, y, size, z: goal.arms[i][3] })),
      shift: 0, rise: 2.5 + (still ? 0 : Math.sin(now * 1.75) * 2.5), roll: 0, wide: 1, tall: 1, beat: 1,
      turn: this.spin + (this.whirl > 0 ? Math.PI * 2 * (1 - (1 - this.whirl) ** 2 * (3 - 2 * (1 - this.whirl))) : 0),
      blink: !still && (now % 4.6) < .13
    };
    ShieldyCharacter.MOVES[this.move]?.(s, wave, t);
    return s;
  }

  // Cử động lặp lại. s: dáng đang tính, wave(tốc độ, biên độ, lệch pha), t: số giây từ lúc đổi biểu cảm.
  static MOVES = {
    wave: (s, wave, t) => { if (t % 4 < 1.9) s.arms[0].flap = wave(10, .2); s.look = wave(.8, .1); },
    cheer: (s, wave) => {
      s.arms.forEach((a, i) => { a.flap = wave(11, .16, i * 3); });
      s.kick = [Math.max(0, wave(11, .6)), Math.max(0, wave(11, -.6))];
      s.rise += Math.abs(wave(5.5, 13));
      s.tilt = wave(5.5, .06);
    },
    hop: (s, wave) => { s.rise += Math.abs(wave(5.5, 13)); s.look = wave(2.7, .16); if (s.fx === 'love') s.beat = 1 + Math.abs(wave(5.5, .2)); else s.arms.forEach(a => { a.flap = wave(8, .12); }); },
    wiggle: (s, wave) => { s.roll = wave(24, .035); s.look = wave(6, .12); },
    sway: (s, wave) => { s.roll = wave(5, .08); s.look = wave(2.5, .4); s.arms.forEach((a, i) => { a.flap = wave(5, .16, i * 3); }); },
    tremble: (s, wave) => { s.shift = wave(40, .9); s.look = wave(1.6, .12); },
    shake: (s, wave, t) => { s.look = t < 1.6 ? wave(15, .34) : wave(1.5, .06); s.arms[0].size *= 1 + Math.abs(wave(5, .1)); s.beat = 1 + Math.abs(wave(5, .16)); },
    look: (s, wave) => { s.look = wave(1.7, .2); s.nod = .07 + wave(1.1, .04); s.tilt = wave(1.7, -.04); },
    nap: (s, wave) => { s.tilt = -.1; s.nod = .14; s.tall = 1 + wave(1.6, .014); s.wide = 1 - wave(1.6, .01); s.gx = s.gy = 0; }
  };

  /** Chép khung hình 3D vào chỗ của mình. */
  paint(studio, state, ratio) {
    const box = this.host.clientWidth * ShieldyCharacter.ROOM;
    const w = Math.round(box * ratio), h = Math.round(w * 1.1);
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.host.append(this.canvas);
      this.host.classList.add('live');
      this.pen = this.canvas.getContext('2d');
    }
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    ShieldyStudio.copy(studio.draw(state, w, h, this.bust ? { tall: 330, cy: 138 } : { tall: 352 * ShieldyCharacter.ROOM }), this.pen);
  }

  /** Trở về ảnh dựng sẵn. */
  rest() {
    this.canvas?.remove();
    this.canvas = null;
    this.host.classList.remove('live');
    this.image.src = `assets/shieldy/${this.mood}.webp`;
  }
}

/** Vòng lặp vẽ: chỉ vẽ những Shieldy đang thấy trên màn hình, tự giảm độ nét khi máy chậm. */
class ShieldyLoop {
  static SLOW = 24;       // mili giây mỗi khung

  constructor(actors) {
    this.actors = actors;
    this.ratio = Math.min(2, devicePixelRatio || 1);
    this.calm = matchMedia('(prefers-reduced-motion:reduce)');
    this.cost = 0;
    this.count = 0;
    setTimeout(() => this.start(), 250);        // để trang hiện xong với ảnh dựng sẵn rồi mới dựng 3D
  }

  start() {
    try { this.studio = new ShieldyStudio(); } catch { return; }      // không có WebGL: giữ ảnh dựng sẵn
    this.studio.gl.domElement.addEventListener('webglcontextlost', () => this.stop());
    this.last = performance.now();
    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  seen(actor) {
    const { host } = actor, view = host.ownerDocument.defaultView;
    if (!view || !host.clientWidth) return false;
    const r = host.getBoundingClientRect();
    return r.bottom > 0 && r.top < view.innerHeight && getComputedStyle(host).visibility !== 'hidden';
  }

  tick(ms) {
    if (!this.studio) return;
    requestAnimationFrame(this.tick);
    if (ms - this.last < (this.pace || 15)) return;
    const dt = Math.min(.1, (ms - this.last) / 1000), start = performance.now();
    this.last = ms;
    let drawn = 0;
    for (const actor of this.actors) {
      if (!this.seen(actor) || (this.calm.matches && !actor.fresh && actor.canvas)) continue;
      actor.paint(this.studio, actor.frame(ms / 1000, dt, this.calm.matches), this.ratio);
      actor.fresh = false;
      drawn++;
    }
    if (drawn) this.measure(performance.now() - start);
  }

  /** Máy chậm: hạ độ nét, rồi hạ số khung hình, cuối cùng về ảnh dựng sẵn. */
  measure(cost) {
    if (this.count++ < 4) return;          // vài khung đầu còn dựng vật liệu
    this.cost += (cost - this.cost) * .1;
    if (this.count < 40 || this.cost < ShieldyLoop.SLOW || ShieldyLoop.keep) return;
    this.count = 4;
    this.cost = 0;
    if (this.ratio > 1) this.ratio = 1;
    else if (!this.pace) this.pace = 45;
    else this.stop();
  }

  stop() {
    this.studio = null;
    this.actors.forEach(a => a.rest());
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
    this.loop = new ShieldyLoop(this.actors);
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
    this.stages.forEach(s => this.turnable(s.querySelector('.stage-body')));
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

  /** Chạm để chào, kéo ngang để xoay Shieldy. */
  turnable(button) {
    const actor = this.actors.find(a => button.contains(a.host));
    let from = null, moved = false;
    button.addEventListener('pointerdown', e => { from = { x: e.clientX, spin: actor.spin }; moved = false; });
    button.addEventListener('pointermove', e => {
      if (!from) return;
      const dx = e.clientX - from.x;
      if (!moved && Math.abs(dx) < 8) return;
      if (!moved) { moved = true; button.setPointerCapture(e.pointerId); }
      actor.held = true;
      actor.fresh = true;
      actor.spin = from.spin + dx / 60;
    });
    const drop = () => {
      from = null;
      if (!actor.held) return;
      actor.held = false;
      actor.spin = Math.atan2(Math.sin(actor.spin), Math.cos(actor.spin));     // quay về theo đường ngắn nhất
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => button.addEventListener(n, drop));
    button.addEventListener('click', () => { if (!moved) this.tap(); moved = false; });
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
