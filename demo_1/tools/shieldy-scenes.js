'use strict';
/* Xưởng dựng ảnh minh họa, chỉ chạy khi cần làm ảnh mới, không nằm trên web.
   Mở tools/index.html qua một máy chủ tĩnh, bấm vào hình để tải ảnh .webp rồi chép vào assets/shieldy/.
   Thêm hình mới: thêm một mục trong ShieldyScene.ALL. Khung 560 × 350, Shieldy đứng giữa, chân chạm y = 316. */
class ShieldyScene {
  static N = ShieldyArt.NAVY;
  static C = ShieldyArt.CREAM;
  static RED = ShieldyArt.CORAL;
  static BLUE = '#5E84E2';
  static SKY = '#C9D8FF';
  static LEMON = '#F7EC8D';
  static GOLD = '#F6A93A';
  static GREEN = '#6CCB9A';
  static CARD = '#D99B5E';

  static box = (x, y, w, h, fill, r = 6, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
  static at = (x, y, art, turn = 0, size = 1) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">${art}</g>`;
  static disc = (x, y, r, fill, mark, size = r / 15) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>` + ShieldyScene.at(x, y, ShieldyArt.MARKS[mark], 0, size);

  // Đồ vật dùng chung, gốc ở giữa.
  static phone = (inside = '') => ShieldyScene.box(-48, -88, 96, 176, ShieldyScene.N, 15) + ShieldyScene.box(-40, -76, 80, 150, ShieldyScene.C, 8) + inside;
  static handset = ShieldyScene.box(-17, -31, 34, 62, ShieldyScene.N, 8) + ShieldyScene.box(-12, -25, 24, 44, ShieldyScene.GREEN, 4);
  static parcel = ShieldyScene.box(-62, -40, 124, 80, ShieldyScene.CARD, 7) + ShieldyScene.box(-13, -40, 26, 80, '#F2C48D', 0) + ShieldyScene.box(28, 14, 24, 16, ShieldyScene.C, 3);
  static station = `<path d="M-92-46 0-100 92-46Z" fill="${ShieldyScene.N}"/>` + ShieldyScene.box(-78, -46, 156, 106, ShieldyScene.C, 0) + ShieldyScene.box(-22, 2, 44, 58, ShieldyScene.N, 4)
    + [-60, 34].map(x => ShieldyScene.box(x, -8, 26, 28, ShieldyScene.BLUE, 3)).join('') + ShieldyScene.box(-56, -40, 112, 25, ShieldyScene.BLUE, 5)
    + `<text y="-21" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">CÔNG AN</text>`;
  static friend = (body, eyes) => `<path d="${ShieldyArt.BODY}" fill="${body}" stroke="${ShieldyScene.C}" stroke-width="13" stroke-linejoin="round"/>`
    + [117, 183].map(x => ShieldyScene.at(x, 136, eyes)).join('') + ShieldyScene.at(150, 172, ShieldyArt.MOUTHS.grin)
    + [120, 180].map(x => `<path d="M${x} 262V304" stroke="${ShieldyScene.N}" stroke-width="13" stroke-linecap="round"/>`).join('');
  static lines = (x, y, widths, color = ShieldyScene.SKY, gap = 17) => widths.map((w, i) => ShieldyScene.box(x, y + i * gap, w, 8, color, 4)).join('');

  /* mood: nét mặt. arms, legs: thay dáng của nét mặt, cùng cách ghi với ShieldyArt.POSES.
     back: vẽ sau lưng. held: cầm trên tay, đi theo thân. front: vẽ trước mặt. */
  static get ALL() {
    const { N, C, RED, BLUE, SKY, LEMON, GOLD, GREEN, CARD, box, at, disc, phone, handset, parcel, station, friend, lines } = ShieldyScene;
    const { line, MARKS } = ShieldyArt;
    const smile = line('M-16 6Q0-16 16 6', 8), round = `<circle r="21" fill="${C}"/><circle r="13" fill="${N}"/><circle cx="5" cy="-5" r="4" fill="#fff"/>`;
    return {
      // Trang giới thiệu
      soi: { mood: 'think', back: at(330, 226, phone(box(-32, -64, 64, 46, LEMON, 6) + lines(-32, -8, [64, 44]) + box(-32, 34, 64, 22, RED, 6)), 6) + at(388, 116, disc(0, 0, 21, RED, 'warn')) },
      hang: { mood: 'wink', arms: [[90, 226, 1.1, 96], [90, 226, 1.1, 96]], legs: [-4, 14], thick: { held: 46 }, held: at(150, 226, parcel),
        back: line('M-96 300Q-40 250 10 292', 6, N).replace('/>', ' stroke-dasharray="2 15"/>') + at(-96, 262, `<path d="M0 34C-30 2-28-32 0-32S30 2 0 34Z" fill="${RED}"/><circle cy="-6" r="10" fill="${C}"/>`) + at(364, 244, `<path d="M-46-16 0-56 46-16V68H-46Z" fill="${C}"/><path d="M-58-10 0-62 58-10" fill="none" stroke="${GOLD}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>` + box(-15, 18, 30, 50, BLUE, 4)) },
      goi: { mood: 'worry', arms: [[30, 78, 1.1], [70, 178, 1.1, 78]], held: at(238, 148, handset, 14, 1.35),
        back: at(-62, 282, `<path d="M-30 22V-6A30 30 0 0 1 30-6V22Z" fill="${RED}"/>` + box(-42, 20, 84, 16, N, 5) + line('M0-54V-70M-42-38L-54-50M42-38L54-50', 7, RED)) + line('M296 116Q314 140 298 166M320 100Q348 140 322 182', 7, N) },
      ro: { mood: 'idle', arms: [[34, 214, 1], [26, 210, 1.1, 80]], held: at(306, 158, box(-44, -58, 88, 122, N, 9) + box(-36, -46, 72, 102, C, 4) + box(-18, -66, 36, 18, GOLD, 6) + [-24, 4, 32].map((y, i) => at(-20, y, at(0, 0, i === 1 ? MARKS.warn : MARKS.check, 0, .8)) + box(-4, y - 4, 32, 8, i === 1 ? RED : SKY, 4)).join(''), 7) },
      cung: { mood: 'happy', arms: [[4, 128, 1.1], [4, 128, 1.1]], back: at(-128, 116, friend(GOLD, smile), -5, .7) + at(220, 92, friend(RED, round), 5, .7) },
      dung: { mood: 'idle', arms: [[68, 208, 1], [-2, 142, 1.1]], back: at(338, 256, station, 0, .92) },
      // Scam SOS
      nganhang: { mood: 'worry', arms: [[30, 196, 1.1, 80], [70, 178, 1.1, 78]], held: at(238, 148, handset, 14, 1.35) + at(-8, 176, box(-58, -36, 116, 72, N, 9) + box(-58, -20, 116, 15, BLUE, 0) + box(-46, 8, 44, 9, LEMON, 3), -10), back: line('M296 116Q314 140 298 166M320 100Q348 140 322 182', 7, N) },
      matkhau: { mood: 'idle', arms: [[34, 214, 1], [4, 148, 1.1]], back: at(344, 244, `<path d="M-30-24V-50A30 30 0 0 1 30-50V-24" fill="none" stroke="${N}" stroke-width="15"/>` + box(-56, -28, 112, 98, GOLD, 14) + [-30, -10, 10, 30].map(x => `<circle cx="${x}" cy="20" r="7" fill="${N}"/>`).join('')) + at(-52, 210, line('M30-14A34 34 0 1 0 34 10M34-34V-12H12', 10, N)) },
      bangchung: { mood: 'wink', arms: [[22, 212, 1.1, 80], [22, 212, 1.1, 80]], held: at(-14, 158, phone(box(-32, -62, 48, 20, SKY, 7) + box(-14, -34, 46, 20, LEMON, 7) + box(-32, -6, 54, 20, SKY, 7) + box(-32, 22, 40, 20, RED, 7)), -7, .8) + at(312, 168, `<path d="M-38-58H38V56L25 44 13 56 0 44-13 56-25 44-38 56Z" fill="${C}"/>` + lines(-24, -40, [48, 34, 48], SKY, 20) + at(14, 26, disc(0, 0, 15, GREEN, 'check')), 7) },
      congan: { mood: 'happy', arms: [[34, 214, 1], [6, 132, 1.1]], back: at(338, 256, station, 0, .92) },
      // Các trang khác
      bao: { mood: 'wow', arms: [[72, 236, 1.1, 82], [72, 236, 1.1, 82]], legs: [0, 0], held: at(150, 230, box(-84, -36, 168, 82, C, 5, `stroke="${N}" stroke-width="4"`) + box(-72, -24, 144, 13, N, 3) + box(-72, -2, 58, 36, GOLD, 3) + lines(-4, -2, [76, 76, 50], SKY, 14)) },
      chi: { mood: 'happy', arms: [[34, 104, 1.1], [68, 208, 1]], legs: [0, 0], held: line('M36 100L8 74', 8, N), back: at(-50, 190, line('M-34 60L-50 126M34 60L50 126', 9, N) + box(-66, -78, 132, 146, N, 12) + box(-56, -68, 112, 126, C, 6) + [-42, -4, 34].map((y, i) => `<circle cx="-34" cy="${y}" r="13" fill="${GOLD}"/><text x="-34" y="${y + 6}" text-anchor="middle" font-size="17" font-weight="800" fill="${N}">${i + 1}</text>` + box(-12, y - 5, [56, 40, 50][i], 10, SKY, 5)).join('')) },
      trong: { mood: 'sleep', arms: [[52, 212, 1.1], [52, 212, 1.1]], back: box(34, 214, 232, 60, '#A9713B', 4),
        front: `<path d="M24 224H276L264 326H36Z" fill="${CARD}"/><path d="M24 224 -26 252 -14 268 36 246ZM276 224 326 252 314 268 264 246Z" fill="#F2C48D"/>` + box(128, 262, 44, 34, '#F2C48D', 5) + line('M140 279H160', 5, N) },
      lac: { mood: 'dizzy', arms: [[72, 244, 1.1, 82], [72, 244, 1.1, 82]], legs: [0, 0], held: at(150, 242, `<path d="M-82-32-28-44 28-32 82-44V34L28 46-28 34-82 46Z" fill="${C}" stroke="${N}" stroke-width="4" stroke-linejoin="round"/><path d="M-28-44V34M28-32V46" stroke="${SKY}" stroke-width="4"/>` + line('M-62 22Q-30-24 0 10T46 2', 5, BLUE).replace('/>', ' stroke-dasharray="2 11"/>') + line('M50-18L66-2M66-18L50-2', 6, RED)),
        back: at(-34, 96, MARKS.ask, -14, 3) + at(334, 78, MARKS.ask, 14, 3.6) },
      xong: { mood: 'happy', back: at(352, 276, parcel, 0, .95) + [[-80, 90, GOLD, 20], [-50, 190, GREEN, -30], [340, 70, RED, 35], [380, 160, GOLD, -20], [-100, 270, SKY, 50], [290, 20, SKY, 10]].map(([x, y, c, t]) => at(x, y, box(-11, -6, 22, 12, c, 3), t)).join('') }
    };
  }

  /** Dựng một cảnh bằng mô hình 3D, trả về ảnh webp. Đồ vật vẽ bằng SVG ở trên, SvgSolid đắp dày thành khối. */
  static render(studio, name, width = 960) {
    const scene = ShieldyScene.ALL[name];
    const actor = new ShieldyCharacter(document.createElement('span'));
    actor.setMood(scene.mood);
    actor.whirl = 0;
    if (scene.arms) actor.target = { arms: scene.arms, legs: scene.legs || [0, 0], drop: 0 };
    const state = { ...actor.frame(0, 9, true), rise: 0, gx: scene.look?.[0] || 0, gy: scene.look?.[1] || 0, time: scene.mood === 'sleep' || scene.mood === 'love' ? 1.1 : 0, fx: scene.mood };
    if (scene.mood === 'sleep') Object.assign(state, { tilt: -.1, nod: .1 });
    const layers = [['back', -46, studio.props], ['held', scene.hold ?? 58, studio.model.head], ['front', 64, studio.props]].map(([key, z, parent]) => {
      if (!scene[key]) return null;
      const g = SvgSolid.build(scene[key], { depth: scene.thick?.[key] ?? (key === 'back' ? 20 : 9), step: 2.2, round: false });
      g.position.copy(ShieldyModel.at(0, 0, z));
      g.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
      parent.add(g);
      return g;
    });
    const shot = studio.draw(state, width, width * .625, { tall: 372, cx: 150, cy: 156, side: scene.side ?? -190, high: 90 });
    const c = document.createElement('canvas');
    c.width = shot.w; c.height = shot.h;
    ShieldyStudio.copy(shot, c.getContext('2d'));
    layers.forEach(g => g?.removeFromParent());
    return c.toDataURL('image/webp', .88);
  }

  /** Ảnh dựng sẵn của từng biểu cảm, dùng khi máy không chạy được 3D. */
  static still(studio, mood, width = 640) {
    const actor = new ShieldyCharacter(document.createElement('span'));
    actor.setMood(mood);
    actor.whirl = 0;
    const state = { ...actor.frame(0, 9, true), time: 1.1 };
    if (mood === 'dizzy') state.time = 0;
    if (mood === 'sleep') Object.assign(state, { tilt: -.1, nod: .1 });
    const shot = studio.draw(state, width, width * 1.1, { tall: 352 * ShieldyCharacter.ROOM });
    const c = document.createElement('canvas');
    c.width = shot.w; c.height = shot.h;
    ShieldyStudio.copy(shot, c.getContext('2d'));
    return c.toDataURL('image/webp', .88);
  }
}
