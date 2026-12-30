'use strict';
/* Mô hình 3D của Shieldy, dựng bằng three.js (js/vendor/three.min.js).
   Đơn vị giống bản vẽ 2D: khung 300 × 340, trục giữa x = 150, y đi xuống. ShieldyModel.at() đổi sang tọa độ 3D. */

/** Biến một đoạn SVG thành khối 3D: nét thành ống tròn, mảng màu thành tấm dày có vát cạnh, elip thành cầu dẹt. */
class SvgSolid {
  static NS = 'http://www.w3.org/2000/svg';

  /** depth: bề dày của mảng. step: mỗi lớp sau dày thêm bao nhiêu để nằm trên lớp trước. round: elip thành cầu dẹt hay tấm tròn. */
  static build(art, { depth = 8, step = 1.4, round = true, bevel = 2 } = {}) {
    const root = document.createElementNS(SvgSolid.NS, 'svg');
    root.setAttribute('width', 10);
    root.setAttribute('height', 10);
    root.style.cssText = 'position:absolute;left:0;top:0;overflow:hidden;visibility:hidden';
    root.innerHTML = art;
    document.body.append(root);
    const home = root.getScreenCTM().inverse();
    const group = new THREE.Group();
    [...root.querySelectorAll('path,rect,circle,ellipse,text')].forEach((node, i) => {
      const m = home.multiply(node.getScreenCTM());
      const put = p => { const q = p.matrixTransform(m); return new THREE.Vector2(q.x, -q.y); };
      const top = depth + i * step;
      const size = Math.hypot(m.a, m.b);
      if (node.tagName === 'text') return group.add(SvgSolid.text(node, put, size, top));
      const fill = node.getAttribute('fill') || node.parentNode.getAttribute('fill') || '#000';
      const stroke = node.getAttribute('stroke') || node.parentNode.getAttribute('stroke');
      if (round && /circle|ellipse/.test(node.tagName) && fill !== 'none') {
        const rx = +(node.getAttribute('rx') || node.getAttribute('r')) * size, ry = +(node.getAttribute('ry') || node.getAttribute('r')) * size;
        const c = put(new DOMPoint(+node.getAttribute('cx') || 0, +node.getAttribute('cy') || 0));
        const ball = new THREE.Mesh(ShieldyModel.BALL, ShieldyModel.paint(fill));
        ball.scale.set(rx, ry, Math.min(rx, ry) * .42);
        ball.position.set(c.x, c.y, i * step);
        return group.add(ball);
      }
      SvgSolid.outlines(node).forEach(({ points, closed }) => {
        const flat = points.map(put);
        if (fill !== 'none' && flat.length > 2) {
          const geo = new THREE.ExtrudeGeometry(new THREE.Shape(flat), { depth: Math.max(.5, top - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4 });
          const mesh = new THREE.Mesh(geo, ShieldyModel.paint(fill));
          mesh.position.z = bevel;
          group.add(mesh);
        }
        if (stroke) group.add(SvgSolid.tube(flat.map(p => new THREE.Vector3(p.x, p.y, 0)), +(node.getAttribute('stroke-width') || node.parentNode.getAttribute('stroke-width') || 1) * size / 2, stroke, closed, top, node.getAttribute('stroke-dasharray')));
      });
    });
    root.remove();
    return group;
  }

  /** Lấy điểm dọc theo từng nét liền của một hình. */
  static outlines(node) {
    const parts = node.tagName === 'path' ? node.getAttribute('d').split(/(?=M)/) : [null];
    return parts.map(d => {
      let shape = node;
      if (d) { shape = document.createElementNS(SvgSolid.NS, 'path'); shape.setAttribute('d', d); }
      const closed = !d || /z\s*$/i.test(d);
      const long = shape.getTotalLength();
      const n = Math.max(2, Math.min(160, Math.ceil(long / 1.5)));
      const points = Array.from({ length: closed ? n : n + 1 }, (_, i) => shape.getPointAtLength(long * i / n));
      return { points, closed };
    });
  }

  static tube(points, r, color, closed, z = 0, dash) {
    const group = new THREE.Group();
    const paint = ShieldyModel.paint(color);
    const dot = p => { const b = new THREE.Mesh(ShieldyModel.BALL, paint); b.scale.setScalar(r); b.position.copy(p); group.add(b); };
    group.position.z = z ? Math.max(0, z - r) : 0;
    const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
    if (dash) {
      const gap = dash.split(' ').reduce((a, b) => a + +b, 0), n = Math.round(curve.getLength() / gap);
      for (let i = 0; i <= n; i++) dot(curve.getPointAt(i / n));
      return group;
    }
    if (points.length > 2 || points[0].distanceTo(points[1]) > .3) group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, Math.min(90, points.length * 2)), r, 12, closed), paint));
    if (!closed) { dot(points[0]); dot(points[points.length - 1]); }
    return group;
  }

  static text(node, put, size, z) {
    const px = +node.getAttribute('font-size') * size;
    const c = document.createElement('canvas');
    const pen = c.getContext('2d');
    const font = `800 80px 'Be Vietnam Pro', sans-serif`;
    pen.font = font;
    c.width = pen.measureText(node.textContent).width + 8;
    c.height = 110;
    pen.font = font;
    pen.fillStyle = node.getAttribute('fill') || '#000';
    pen.textBaseline = 'alphabetic';
    pen.fillText(node.textContent, 4, 85);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const k = px / 80;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(c.width * k, c.height * k), new THREE.MeshBasicMaterial({ map, transparent: true }));
    const at = put(new DOMPoint(+node.getAttribute('x') || 0, +node.getAttribute('y') || 0));
    mesh.position.set(at.x, at.y + (85 - 55) * k, z + 1);
    return mesh;
  }
}

/** Một Shieldy duy nhất; mỗi chỗ trên trang đặt lại dáng rồi vẽ ra ảnh của mình. */
class ShieldyModel {
  static MID = [150, 145];       // tâm thân khiên
  static FRONT = 50;             // độ phồng mặt trước
  static BACK = 38;
  static SHOULDER = [66, 152];
  static UPPER = 42;
  static FORE = 40;
  static BALL = new THREE.SphereGeometry(1, 32, 22);
  static paints = new Map();

  static at(x, y, z = 0) { return new THREE.Vector3(x - 150, 160 - y, z); }

  /** Chất liệu nhựa bóng, dùng chung theo màu. */
  static paint(color, more = {}) {
    const key = color + JSON.stringify(more);
    if (!ShieldyModel.paints.has(key)) ShieldyModel.paints.set(key, new THREE.MeshPhysicalMaterial({ color, roughness: .42, clearcoat: .55, clearcoatRoughness: .25, ...more }));
    return ShieldyModel.paints.get(key);
  }

  constructor() {
    this.root = new THREE.Group();       // cả người: nhảy, xoay
    this.head = new THREE.Group();       // thân khiên cùng mặt, tay: nghiêng theo ánh nhìn
    this.root.add(this.head);
    this.edge = this.sampleEdge();
    this.buildBody();
    this.buildFace();
    this.buildLimbs();
    this.buildExtras();
    this.root.traverse(n => { if (n.isMesh && !n.userData.plain) { n.castShadow = true; n.receiveShadow = true; } });
  }

  mesh(geo, color, more) { return new THREE.Mesh(geo, ShieldyModel.paint(color, more)); }
  ball(color, x, y, z, more) { const b = this.mesh(ShieldyModel.BALL, color, more); b.scale.set(x, y, z); return b; }

  /* ----- Thân ----- */
  sampleEdge() {
    const path = document.createElementNS(SvgSolid.NS, 'path');
    path.setAttribute('d', ShieldyArt.BODY);
    const long = path.getTotalLength(), [mx, my] = ShieldyModel.MID;
    return Array.from({ length: 180 }, (_, i) => {
      const p = path.getPointAtLength(long * i / 180);
      return { x: p.x - mx, y: p.y - my, a: Math.atan2(p.y - my, p.x - mx), r: Math.hypot(p.x - mx, p.y - my) };
    });
  }

  /** Độ cao mặt trước của khiên tại một điểm (tọa độ bản vẽ). */
  surface(x, y) {
    const dx = x - ShieldyModel.MID[0], dy = y - ShieldyModel.MID[1], a = Math.atan2(dy, dx);
    let best = this.edge[0], gap = 9;
    for (const e of this.edge) { const d = Math.abs(Math.atan2(Math.sin(e.a - a), Math.cos(e.a - a))); if (d < gap) { gap = d; best = e; } }
    const t = Math.hypot(dx, dy) / best.r;
    return t < 1 ? ShieldyModel.FRONT * Math.sqrt(1 - t ** 2.7) : -1;
  }

  buildBody() {
    const RINGS = 28, N = this.edge.length, [mx, my] = ShieldyModel.MID;
    const half = depth => {
      const pos = [], idx = [];
      for (let r = 0; r <= RINGS; r++) {
        const t = Math.sin(r / RINGS * Math.PI / 2);       // dày điểm ở mép cho mép tròn
        for (const e of this.edge) { const p = ShieldyModel.at(mx + e.x * t, my + e.y * t, depth * Math.sqrt(Math.max(0, 1 - t ** 2.7))); pos.push(p.x, p.y, p.z); }
      }
      for (let r = 0; r < RINGS; r++) for (let i = 0; i < N; i++) {
        const a = r * N + i, b = r * N + (i + 1) % N, c = a + N, d = b + N;
        depth > 0 ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const shade = (geo, stops) => {
      const p = geo.attributes.position, out = [], c = stops.map(s => new THREE.Color(s)), mix = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const t = Math.min(1, Math.max(0, (p.getX(i) + 92) / 184 * .4 + (110 - p.getY(i)) / 216 * .6));
        t < .5 ? mix.lerpColors(c[0], c[1], t * 2) : mix.lerpColors(c[1], c[2], t * 2 - 1);
        out.push(mix.r, mix.g, mix.b);
      }
      const g = geo.clone();
      g.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
      return g;
    };
    const skin = { vertexColors: true, roughness: .34, clearcoat: .8 };
    const front = half(ShieldyModel.FRONT), back = half(-ShieldyModel.BACK);
    this.calm = new THREE.Group();
    this.angry = new THREE.Group();
    [[this.calm, ['#84A9FF', '#5F7DF2', '#8A55D6']], [this.angry, ['#FF9198', '#FF6272', '#E2465F']]].forEach(([g, stops]) => {
      g.add(this.mesh(shade(front, stops), '#fff', skin), this.mesh(shade(back, stops), '#fff', skin));
      this.head.add(g);
    });
    const rim = new THREE.CatmullRomCurve3(this.edge.filter((_, i) => i % 2 === 0).map(e => ShieldyModel.at(150 + e.x * 1.01, 145 + e.y * 1.01)), true, 'centripetal');
    this.head.add(this.mesh(new THREE.TubeGeometry(rim, 240, 9, 16, true), ShieldyArt.CREAM));
    const hole = SvgSolid.build(`<circle r="17" fill="${ShieldyArt.NAVY}"/><path d="M-6 6H6L11 40H-11Z" fill="${ShieldyArt.NAVY}"/>`, { depth: 6 });
    hole.rotation.y = Math.PI;
    hole.position.copy(ShieldyModel.at(150, 138, -ShieldyModel.BACK + 1));
    this.head.add(hole);

    // Vòng khóa: chân phải là bản lề.
    this.lock = new THREE.Group();
    const U = [[-32, 0], [-32, 34]];
    for (let i = 1; i < 12; i++) { const a = Math.PI * (1 - i / 12); U.push([Math.cos(a) * 32, 34 + Math.sin(a) * 32]); }
    U.push([32, 34], [32, 0], [32, -14]);
    const bow = this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(U.map(([x, y]) => new THREE.Vector3(x - 32, y, 0))), 70, 9, 18), '#D3DBF2', { metalness: .55, roughness: .22 });
    const tip = this.ball('#D3DBF2', 9, 9, 9, { metalness: .55, roughness: .22 });
    tip.position.set(-64, 0, 0);
    this.lock.add(bow, tip);
    this.lock.position.copy(ShieldyModel.at(182, 80));
    this.head.add(this.lock);
  }

  /* ----- Mặt ----- */
  buildFace() {
    this.face = new THREE.Group();
    this.head.add(this.face);
    const spot = (x, y, lift = 0) => { const g = new THREE.Group(); g.position.copy(ShieldyModel.at(x, y, this.surface(x, y) + lift)); g.rotation.y = (x - 150) / 200; g.rotation.x = (y - 145) / 330; this.face.add(g); return g; };
    this.eyes = [spot(116, 136), spot(184, 136)].map((holder, i) => {
      const side = i ? 1 : -1, kinds = {};
      for (const [name, draw] of Object.entries(ShieldyArt.EYES)) {
        const { art, white, pupil } = draw(side);
        const g = kinds[name] = new THREE.Group();
        if (white) { const w = this.ball(ShieldyArt.CREAM, white[0], white[1], 9); w.position.y = -(white[2] || 0); g.add(w); }
        if (art) { const solid = SvgSolid.build(art, { depth: 9, bevel: 2.5 }); g.add(solid); }
        if (pupil) {
          const p = new THREE.Group(), r = pupil[0];
          const dark = this.ball(ShieldyArt.NAVY, r, r, 4.5, { roughness: .15 });
          const shine = this.ball('#fff', r * .32, r * .32, 2);
          shine.position.set(r * .36, r * .42, 4);
          p.add(dark, shine);
          p.userData = { y: -(pupil[1] || 0), z: 7.5 };
          g.add(p);
          g.userData.pupil = p;
        }
        holder.add(g);
      }
      return { holder, kinds };
    });
    const set = (holder, arts, o) => Object.fromEntries(Object.entries(arts).map(([k, art]) => { const g = SvgSolid.build(art, o); holder.add(g); return [k, g]; }));
    this.mouths = set(spot(150, 174, -1.5), ShieldyArt.MOUTHS, { depth: 4, bevel: 1.5, step: 2 });
    this.badge = spot(150, 222, -3);
    this.badge.rotation.x = .02;
    const coin = this.mesh(new THREE.CylinderGeometry(20, 20, 8, 48), '#FFFDF6'), gold = this.mesh(new THREE.CylinderGeometry(16.5, 16.5, 10, 48), '#FFC24D', { roughness: .3, emissive: '#F6A93A', emissiveIntensity: .22 });
    [coin, gold].forEach(c => { c.rotation.x = Math.PI / 2; c.position.z = 4; this.badge.add(c); });
    const marks = new THREE.Group();
    marks.position.z = 7;
    this.badge.add(marks);
    this.marks = set(marks, ShieldyArt.MARKS, { depth: 4, bevel: 1.2 });
    this.blush = [84, 216].map(x => { const b = this.ball(ShieldyArt.PINK, 12, 7.5, 2.5, { transparent: true, opacity: .9 }); b.userData.plain = true; const h = spot(x, 168, -.5); h.rotation.y = (x - 150) / 95; h.add(b); return b; });
  }

  /* ----- Tay chân ----- */
  buildLimbs() {
    const BLUE = '#5870CE';
    const rod = (r, tall) => { const g = new THREE.CylinderGeometry(r, r, 1, 18); g.translate(0, -.5, 0); const m = this.mesh(g, BLUE); m.scale.y = tall; return m; };
    this.arms = [-1, 1].map(side => {
      const parts = { side, upper: rod(7.5, 1), fore: rod(7.5, 1), shoulder: this.ball(BLUE, 8.5, 8.5, 8.5), elbow: this.ball(BLUE, 7.6, 7.6, 7.6), hand: new THREE.Group(), glove: new THREE.Group() };
      const glove = (x, y, z, sx, sy, sz, turn = 0) => { const b = this.ball(ShieldyArt.CREAM, sx, sy, sz); b.position.set(x, y, z); b.rotation.z = turn; parts.glove.add(b); };
      const cuff = this.mesh(new THREE.TorusGeometry(8.5, 4, 14, 28), ShieldyArt.CREAM);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 9;
      parts.glove.add(cuff);
      glove(0, -3, 0, 14, 13, 10);
      glove(-8.5, -14, 0, 5.4, 9.5, 5.8, -.16);
      glove(0, -16.5, 0, 5.6, 10.5, 6);
      glove(8.5, -14, 0, 5.4, 9.5, 5.8, .16);
      glove(side * -14, -2, 3, 5.2, 9, 5.4, side * -.75);     // ngón cái hướng vào trong người
      parts.hand.add(parts.glove);
      this.head.add(parts.upper, parts.fore, parts.shoulder, parts.elbow, parts.hand);
      return parts;
    });
    this.legs = [-1, 1].map(side => {
      const leg = new THREE.Group();
      leg.position.copy(ShieldyModel.at(150 + side * 30, 244));
      const bone = rod(8, 48);
      const boot = this.mesh(new THREE.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), '#F9E97A');
      boot.scale.set(18, 25, 25);
      boot.position.set(0, -60, 7);
      const sole = this.mesh(new THREE.CylinderGeometry(1, 1, 7, 40), ShieldyArt.CREAM);
      sole.scale.set(19.5, 1, 26.5);
      sole.position.set(0, -62, 7);
      const cuff = this.mesh(new THREE.TorusGeometry(9.5, 4, 12, 26), '#F9E97A');
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -36;
      leg.add(bone, boot, sole, cuff);
      this.root.add(leg);
      return leg;
    });
  }

  buildExtras() {
    // Kính lúp, đứng trước mắt phải khi đang kiểm tra.
    this.lens = new THREE.Group();
    const ring = this.mesh(new THREE.TorusGeometry(34, 5, 16, 48), ShieldyArt.NAVY, { roughness: .25 });
    const glass = this.mesh(new THREE.CylinderGeometry(33, 33, 1.5, 40), '#DDEBFF', { transparent: true, opacity: .22, roughness: .05 });
    glass.rotation.x = Math.PI / 2;
    glass.userData.plain = true;
    const grip = SvgSolid.tube([new THREE.Vector3(24, -28, 0), new THREE.Vector3(44, -62, 0)], 6.5, '#F6A93A', false);
    this.lens.add(ring, glass, grip);
    this.lens.position.copy(ShieldyModel.at(184, 137, 70));
    this.head.add(this.lens);
    // Tim bay và chữ z.
    const heart = ShieldyArt.heart(0, 0, 1.3), zed = '<path d="M-8-8H8L-8 8H8" fill="none" stroke="#FFFDF6" stroke-width="5"/>';
    this.hearts = [[34, 60], [150, -4], [266, 60]].map(([x, y]) => this.floaty(heart, x, y, 1));
    this.zeds = [[232, 58, .9], [252, 34, 1.15], [274, 8, 1.4]].map(([x, y, s]) => this.floaty(zed, x, y, s));
  }

  floaty(art, x, y, size) {
    const g = SvgSolid.build(art, { depth: 8, bevel: 3 });
    g.userData = { x, y, size };
    this.root.add(g);
    return g;
  }

  /* ----- Đặt dáng ----- */

  /** Khuỷu tay cho bàn tay ở (x, y): tay giơ lên thì khuỷu trễ xuống, tay đưa vào người thì khuỷu chìa ra. */
  static elbow(x, y) {
    const { UPPER: a, FORE: b, SHOULDER: [sx, sy] } = ShieldyModel;
    const dx = x - sx, dy = y - sy, far = Math.min(a + b - .5, Math.max(4, Math.hypot(dx, dy)));
    const inner = Math.acos(Math.min(1, Math.max(-1, (a * a + far * far - b * b) / (2 * a * far))));
    const aim = Math.atan2(dy, dx) + (dy < 0 && dx < 0 ? -inner : inner);
    return [sx + Math.cos(aim) * a, sy + Math.sin(aim) * a];
  }

  /** Độ sâu để một điểm nằm trước mặt khiên một khoảng, ngoài khiên thì ngang vai. */
  depthAt(x, y, lift) { const z = this.surface(x, y); return z < 0 ? 8 : z + lift; }

  static UP = new THREE.Vector3(0, -1, 0);
  link(rod, a, b) {
    const d = b.clone().sub(a);
    rod.position.copy(a);
    rod.scale.y = d.length() || 1;
    rod.quaternion.setFromUnitVectors(ShieldyModel.UP, d.normalize());
  }

  /** s: trạng thái một khung hình, xem ShieldyCharacter.frame(). */
  pose(s) {
    const show = (set, name) => { for (const k in set) set[k].visible = k === name; };
    this.calm.visible = !s.red;
    this.angry.visible = s.red;
    this.root.position.set(s.shift, s.rise, 0);
    this.root.rotation.set(0, s.turn, s.roll);
    this.root.scale.set(s.wide, s.tall, s.wide);
    this.root.position.y -= (1 - s.tall) * 158;
    this.head.position.set(0, -s.drop, 0);
    this.head.rotation.set(s.gy * .16 + (s.nod || 0), s.gx * .34 + (s.look || 0), (s.tilt || 0) - s.gx * .04);
    this.lock.rotation.z = -s.open * .42;
    this.lock.position.y = 80 + s.open * 9;
    this.eyes.forEach(({ kinds }, i) => {
      const name = s.eyes[i];
      show(kinds, name);
      const eye = kinds[name], p = eye.userData.pupil;
      eye.scale.y = s.blink && p ? .08 : 1;
      eye.rotation.z = name === 'dizzy' ? -s.time * 5 : 0;
      if (p) p.position.set(s.gx * 6, p.userData.y - s.gy * 7, p.userData.z);
    });
    show(this.mouths, s.mouth);
    show(this.marks, s.mark);
    this.badge.scale.setScalar(s.beat);
    this.blush.forEach(b => { b.visible = s.blush; });
    this.lens.visible = s.lens;
    this.arms.forEach((arm, i) => this.poseArm(arm, s.arms[i], s));
    this.legs.forEach((leg, i) => { leg.rotation.z = (i ? 1 : -1) * s.legs[i] * Math.PI / 180; leg.rotation.x = -(s.kick[i] || 0); leg.visible = !s.bust; });
    this.floatUp(this.hearts, s.fx === 'love', s.time);
    this.floatUp(this.zeds, s.fx === 'sleep', s.time);
  }

  poseArm(arm, { x, y, size, z, flap = 0 }, s) {
    const { side } = arm, [sx, sy] = ShieldyModel.SHOULDER;
    [arm.upper, arm.fore, arm.shoulder, arm.elbow, arm.hand].forEach(n => { n.visible = !s.bust; });
    if (s.bust) return;
    if (flap) { const c = Math.cos(flap), n = Math.sin(flap), dx = x - sx, dy = y - sy; x = sx + dx * c - dy * n; y = sy + dx * n + dy * c; }
    const far = Math.hypot(x - sx, y - sy), max = ShieldyModel.UPPER + ShieldyModel.FORE;
    if (far > max) { x = sx + (x - sx) * max / far; y = sy + (y - sy) * max / far; }
    const [ex, ey] = ShieldyModel.elbow(x, y);
    const put = (px, py, pz) => { const v = ShieldyModel.at(px, py, pz); if (side > 0) v.x = -v.x; return v; };
    const hz = z ?? this.depthAt(x, y, 15);
    const S = put(sx, sy, 6), E = put(ex, ey, Math.max(6, Math.min(60, this.depthAt(ex, ey, 9)) * .8)), H = put(x, y, hz);
    this.link(arm.upper, S, E);
    this.link(arm.fore, E, H);
    arm.shoulder.position.copy(S);
    arm.elbow.position.copy(E);
    arm.hand.position.copy(H);
    arm.hand.scale.setScalar(size * 1.06);
    const up = y < 150;
    const d = H.clone().sub(E);
    arm.hand.rotation.set(0, 0, Math.atan2(d.x, -d.y));
    arm.glove.scale.x += ((up ? -1 : 1) - arm.glove.scale.x);     // tay giơ lên thì xoay lòng bàn tay, ngón cái vào trong
  }

  floatUp(set, on, time) {
    set.forEach((g, i) => {
      g.visible = on;
      if (!on) return;
      const t = ((time / 2.2 + i / 3) % 1), { x, y, size } = g.userData;
      g.position.copy(ShieldyModel.at(x, y + 14 - t * 44, 30));
      g.scale.setScalar(size * Math.min(1, t * 5) * Math.min(1, (1 - t) * 4) || .001);
      g.rotation.y = Math.sin(time * 2 + i) * .5;
    });
  }
}

/** Sân khấu 3D dùng chung: một bối cảnh ánh sáng, vẽ xong thì chép ảnh sang từng chỗ. */
class ShieldyStudio {
  constructor() {
    const gl = this.gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, 1, 300, 2400);
    this.light();
    this.model = new ShieldyModel();
    this.scene.add(this.model.root);
    this.props = new THREE.Group();
    this.scene.add(this.props);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(230, 120), new THREE.MeshBasicMaterial({ map: ShieldyStudio.blot(), transparent: true, depthWrite: false }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, -159, 6);
    this.scene.add(this.ground);
  }

  /** Vệt bóng mềm dưới chân. */
  static blot() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const pen = c.getContext('2d'), g = pen.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(11,33,66,.5)');
    g.addColorStop(.5, 'rgba(11,33,66,.24)');
    g.addColorStop(1, 'rgba(11,33,66,0)');
    pen.fillStyle = g;
    pen.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  light() {
    // Vài tấm sáng làm phản chiếu cho lớp nhựa bóng.
    const room = new THREE.Scene();
    const panel = (color, power, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: '#8E93A8', side: THREE.BackSide })));
    panel('#ffffff', 5, 8, 6, -7, 9, 9);
    panel('#FFE9C8', 2.4, 5, 10, 13, 2, 5);
    panel('#C9D8FF', 2.2, 10, 5, 0, 4, -13);
    const pm = new THREE.PMREMGenerator(this.gl);
    this.scene.environment = pm.fromScene(room, .03).texture;
    this.scene.environmentIntensity = 1.15;
    const key = new THREE.DirectionalLight('#FFF6E8', 2.1);
    key.position.set(-190, 380, 420);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -300, right: 300, top: 260, bottom: -260, near: 50, far: 1100 });
    key.shadow.radius = 5;
    key.shadow.bias = -.0006;
    key.shadow.normalBias = 1.2;
    this.scene.add(key, new THREE.HemisphereLight('#ffffff', '#8C86B8', .55));
  }

  static copy(shot, pen) { pen.clearRect(0, 0, shot.w, shot.h); pen.drawImage(shot.image, shot.x, shot.y, shot.w, shot.h, 0, 0, shot.w, shot.h); }

  /** Vẽ khung cao `tall` đơn vị, tâm ở (cx, cy) của bản vẽ, máy quay lệch lên `high` và sang `side`, ra w × h điểm ảnh. Trả về ảnh và vùng cần chép. */
  draw(state, w, h, { tall = 352, cx = 150, cy = 160, high = 26, side = 0 } = {}) {
    // Vùng vẽ chỉ lớn lên, chỗ nhỏ vẽ vào một góc, để không phải cấp lại bộ nhớ giữa các khung.
    const size = this.size ||= { w: 0, h: 0 };
    if (w > size.w || h > size.h) { size.w = Math.max(w, size.w); size.h = Math.max(h, size.h); this.gl.setSize(size.w, size.h, false); }
    this.gl.setViewport(0, 0, w, h);
    const far = tall / 2 / Math.tan(Math.PI / 18), mid = ShieldyModel.at(cx, cy);
    this.camera.aspect = w / h;
    this.camera.position.set(mid.x + side, mid.y + high, far);
    this.camera.lookAt(mid);
    this.camera.updateProjectionMatrix();
    this.ground.visible = !state.bust;
    this.ground.scale.setScalar(1 - state.rise / 90);
    this.model.pose(state);
    this.gl.render(this.scene, this.camera);
    return { image: this.gl.domElement, x: 0, y: size.h - h, w, h };
  }
}
