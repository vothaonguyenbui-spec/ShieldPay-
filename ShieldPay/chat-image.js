'use strict';

/* Tìm tin nhắn trong ảnh chụp đoạn chat, ngay trên máy người mua.
 * Bong bóng là mảng màu liền nhau khác màu nền. Bong bóng nằm sát bên phải là của người mua, còn lại là của người bán.
 * Chữ trong các bong bóng được xếp lại thành một cột chữ đen nền trắng, để phần đọc chữ chỉ phải đọc chữ.
 * File này chỉ tính trên điểm ảnh, không cần trình duyệt, nên chạy thử được bằng Node.
 */
globalThis.ShieldPayChatImage = (() => {

  const SAME = 3;              // hai ô cạnh nhau lệch màu không quá mức này là cùng một mảng, nên nền đổi màu dần vẫn liền
  const FLAT = 12;             // ảnh nén JPEG bị nhiễu: ô lệch không quá mức này so với một màu chính thì coi là màu đó
  const LINE = 38;             // độ cao một dòng chữ sau khi phóng, Tesseract đọc tốt nhất quanh mức này
  const PAGE = 5000;           // độ cao tối đa của một cột chữ gửi đi đọc

  const width = box => box.x1 - box.x0;
  const height = box => box.y1 - box.y0;
  const inside = (a, b) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;
  const middle = numbers => numbers.slice().sort((a, b) => a - b)[numbers.length >> 1];


  // ---------- Các mảng màu ----------

  function joiner(size) {
    const parent = new Int32Array(size).map((_, i) => i);
    const root = i => {
      while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
      return i;
    };
    return { root, join(a, b) { parent[root(a)] = root(b); } };
  }

  const gapOf = (data, p, q) => Math.max(Math.abs(data[p] - data[q]), Math.abs(data[p + 1] - data[q + 1]), Math.abs(data[p + 2] - data[q + 2]));

  // Ảnh nén JPEG có rất nhiều điểm lệch màu chút ít so với điểm bên cạnh. Ảnh gốc thì các mảng màu phẳng hoàn toàn.
  function isNoisy({ width: W, height: H, data }) {
    const samples = 20000;
    let slight = 0;
    for (let i = 0; i < samples; i++) {
      const p = (Math.floor(i / samples * (H - 1)) * W + (i * 7919) % (W - 1)) * 4;
      const d = gapOf(data, p, p + 4);
      if (d > 0 && d < 8) slight++;
    }
    return slight / samples > 0.012;
  }

  // Các màu chính của ảnh, rồi số thứ tự màu chính gần nhất của từng ô (0 là không gần màu nào).
  function mainColours(data, at, cells) {
    const seen = new Map();
    for (let i = 0; i < cells; i++) {
      const p = at(i), key = (data[p] >> 2) << 12 | (data[p + 1] >> 2) << 6 | data[p + 2] >> 2;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    const main = [];
    for (const [key, count] of [...seen].sort((a, b) => b[1] - a[1])) {
      if (count < cells * 0.0015 || main.length >= 24) break;
      const colour = [(key >> 12) * 4 + 2, (key >> 6 & 63) * 4 + 2, (key & 63) * 4 + 2];
      if (main.every(m => difference(colour, 0, m) >= FLAT)) main.push(colour);
    }
    return Uint8Array.from({ length: cells }, (_, i) => {
      let best = 0, least = FLAT + 1;
      main.forEach((m, k) => { const d = difference(data, at(i), m); if (d < least) { least = d; best = k + 1; } });
      return best;
    });
  }

  function colourRegions({ width: W, height: H, data }, step) {
    const w = Math.floor(W / step), h = Math.floor(H / step);
    const at = i => ((Math.floor(i / w) * step + (step >> 1)) * W + (i % w) * step + (step >> 1)) * 4;
    const colours = mainColours(data, at, w * h);
    const near = (a, b) => colours[a] || colours[b] ? colours[a] === colours[b] : gapOf(data, at(a), at(b)) <= SAME;
    const { root, join } = joiner(w * h);
    for (let i = 0; i < w * h; i++) {
      if (i % w && near(i, i - 1)) join(i, i - 1);
      if (i >= w && near(i, i - w)) join(i, i - w);
    }
    joinShades(w, h, root, join, (a, b) => gapOf(data, at(a), at(b)) <= SAME + 2);
    const found = new Map();
    for (let i = 0; i < w * h; i++) {
      const id = root(i), p = at(i), x = i % w, y = Math.floor(i / w);
      let r = found.get(id);
      if (!r) found.set(id, r = { cells: 0, x0: x, x1: x, y0: y, y1: y, colour: [0, 0, 0] });
      r.cells++;
      r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y1 = y;
      for (let c = 0; c < 3; c++) r.colour[c] += data[p + c];
    }
    return [...found.values()].filter(r => r.cells >= 12).map(r => ({
      x0: r.x0 * step, x1: Math.min(W, (r.x1 + 1) * step), y0: r.y0 * step, y1: Math.min(H, (r.y1 + 1) * step),
      area: r.cells * step * step, colour: r.colour.map(v => Math.round(v / r.cells))
    }));
  }


  /* Bong bóng đổi màu dần bị chia thành nhiều dải khi gom theo màu chính. Hai dải của cùng bong bóng tiếp nhau rất êm
   * trên cả một đoạn dài, còn mép bong bóng với nền thì lệch màu rõ. */
  function joinShades(w, h, root, join, smooth) {
    const borders = new Map();
    for (let i = w; i < w * h; i++) {
      const a = root(i), b = root(i - w);
      if (a === b) continue;
      const key = a < b ? a * (w * h) + b : b * (w * h) + a;
      const border = borders.get(key) || borders.set(key, { a, b, cells: 0, smooth: 0 }).get(key);
      border.cells++;
      if (smooth(i, i - w)) border.smooth++;
    }
    for (const { a, b, cells, smooth: soft } of borders.values()) if (cells >= 8 && soft >= cells * 0.6) join(a, b);
  }


  // ---------- Khung chat và bong bóng ----------

  function bubblesIn(pane, regions, step) {
    const wide = width(pane);
    const boxes = regions.filter(r => r !== pane && inside(r, pane)
      && width(r) >= wide * 0.05 && width(r) <= wide * 0.93 && height(r) >= 20 && height(r) >= step * 5
      && r.x0 >= pane.x0 + step && r.x1 <= pane.x1 - step
      && r.area / (width(r) * height(r)) >= 0.35);
    // Ảnh đại diện là mảng gần vuông nằm cạnh một bong bóng. Mỗi hàng chỉ có một tin nên tin ngắn như "ok" không bị nhầm.
    const isAvatar = b => width(b) < height(b) * 1.3 && boxes.some(o => o.area > b.area && (o.x0 >= b.x1 || o.x1 <= b.x0)
      && Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) >= height(b) * 0.5);
    return boxes.filter(b => !isAvatar(b) && !boxes.some(o => o !== b && o.area > b.area && inside(b, o)));
  }

  /* Mép chung là vị trí ngoài cùng có từ hai bong bóng thẳng hàng: mép trái của tin người bán, mép phải của tin người mua.
   * side là -1 cho mép trái, 1 cho mép phải. */
  function commonEdge(numbers, gap, side) {
    for (const n of numbers.slice().sort((a, b) => (b - a) * side)) {
      const same = numbers.filter(m => Math.abs(m - n) <= gap);
      if (same.length > 1) return { count: same.length, value: middle(same) };
    }
    return { count: 0, value: 0 };
  }

  /* Khung chat là mảng nền chứa nhiều bong bóng thẳng hàng nhất. Nhờ vậy ảnh chụp cả trang web, có cột danh sách
   * bên cạnh hay cửa sổ chat nhỏ ở góc, vẫn lấy đúng phần tin nhắn. */
  function findPane(regions, image, step) {
    const whole = image.width * image.height;
    let best = null;
    for (const pane of regions) {
      if (pane.area < whole * 0.03 || width(pane) < 150 || height(pane) < 80) continue;
      const bubbles = bubblesIn(pane, regions, step);
      const gap = Math.max(3, width(pane) * 0.012);
      const left = commonEdge(bubbles.map(b => b.x0), gap, -1), right = commonEdge(bubbles.map(b => b.x1), gap, 1);
      // Hình gần vuông có thể là ảnh đại diện trong danh sách bạn bè, nên không dùng để chọn khung.
      // Mảng không thẳng hàng với mảng khác, như chữ trong một bong bóng lớn, cũng không tính.
      const messages = bubbles.filter(b => width(b) >= height(b) * 1.3
        && (left.count && Math.abs(b.x0 - left.value) <= gap || right.count && Math.abs(b.x1 - right.value) <= gap)).length;
      const score = messages * 2 + (left.count && right.count ? 3 : 0) + pane.area / whole;
      if (!best || score > best.score) best = { pane, bubbles, left, right, gap, score };
    }
    return best;
  }

  /* Mỗi hàng trong một đoạn chat chỉ có một tin. Hai mảng cùng hàng mà tách rời là dấu hiệu ảnh có cột bên cạnh cùng
   * màu nền với khung chat. Khi đó gom các mảng chồng nhau theo chiều ngang thành từng cột và lấy cột đông nhất. */
  function withoutSideColumns(bubbles) {
    const sameRow = (a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > Math.min(height(a), height(b)) * 0.5 && (a.x1 <= b.x0 || b.x1 <= a.x0);
    if (!bubbles.some(a => bubbles.some(b => a !== b && sameRow(a, b)))) return bubbles;
    const columns = [];
    for (const b of bubbles.slice().sort((a, b) => a.x0 - b.x0)) {
      const last = columns.at(-1);
      if (last && b.x0 < last.x1) { last.bubbles.push(b); last.x1 = Math.max(last.x1, b.x1); } else columns.push({ x1: b.x1, bubbles: [b] });
    }
    return columns.reduce((a, b) => b.bubbles.length > a.bubbles.length ? b : a).bubbles;
  }

  function layout(image) {
    const { width: W, height: H } = image;
    // Hai tin liền nhau trên máy tính chỉ cách 2 điểm ảnh, nên ảnh ngang phải xem kỹ hơn ảnh chụp điện thoại.
    const step = Math.max(1, H > W * 1.2 ? Math.round(W / 420) : Math.floor(W / 1100));
    const noisy = isNoisy(image);
    const regions = colourRegions(image, step);
    const found = findPane(regions, image, step);
    if (!found) return { bubbles: [], step, noisy, pane: null };
    const { pane, gap } = found;
    const bubbles = withoutSideColumns(found.bubbles);
    const left = commonEdge(bubbles.map(b => b.x0), gap, -1), right = commonEdge(bubbles.map(b => b.x1), gap, 1);
    const isWhole = bubbles.length === found.bubbles.length;
    const from = left.count ? Math.min(left.value, ...bubbles.map(b => b.x0)) : isWhole ? pane.x0 : Math.min(...bubbles.map(b => b.x0));
    const to = right.count ? Math.max(right.value, ...bubbles.map(b => b.x1)) : isWhole ? pane.x1 : Math.max(...bubbles.map(b => b.x1));
    for (const b of bubbles) b.mine = to - b.x1 < b.x0 - from;
    // Mảng nhỏ nằm trong bong bóng là đoạn trích hay ảnh xem trước, không phải lời của tin này.
    for (const b of bubbles) b.holes = regions.filter(r => r !== b && inside(r, b) && width(r) >= width(b) * 0.3 && height(r) >= step * 5 && r.area / (width(r) * height(r)) >= 0.35);
    bubbles.sort((a, b) => a.y0 - b.y0);
    return { bubbles, step, noisy, pane: { x0: from, x1: to, y0: pane.y0, y1: pane.y1 } };
  }


  // ---------- Chữ thành ảnh xám: nền trắng, chữ đen ----------

  // Màu gặp nhiều nhất trên một hàng là màu nền ở hàng đó, nên bong bóng đổi màu dần vẫn đọc được.
  function rowColour(image, y, from, to, skip) {
    const { width: W, data } = image;
    const seen = new Map();
    let best = -1, most = 0;
    for (let x = from; x < to; x++) {
      const jump = skip?.find(s => x >= s.x0 && x < s.x1);
      if (jump) { x = jump.x1 - 1; continue; }
      const p = (y * W + x) * 4;
      const key = (data[p] >> 2) << 12 | (data[p + 1] >> 2) << 6 | data[p + 2] >> 2;
      const n = (seen.get(key) || 0) + 1;
      seen.set(key, n);
      if (n > most) { most = n; best = p; }
    }
    return best < 0 ? null : [data[best], data[best + 1], data[best + 2]];
  }

  function difference(data, p, colour) {
    return Math.max(Math.abs(data[p] - colour[0]), Math.abs(data[p + 1] - colour[1]), Math.abs(data[p + 2] - colour[2]));
  }

  function inkOf(image, box, edge) {
    const { width: W, data } = image;
    const w = width(box), h = height(box);
    const far = new Float32Array(w * h);
    let most = 0;
    for (let y = 0; y < h; y++) {
      const colour = rowColour(image, box.y0 + y, box.x0, box.x1);
      // Góc bo tròn: phần nằm ngoài bong bóng ở hai đầu mỗi hàng là nền của ảnh, không phải chữ.
      let a = 0, b = w - 1;
      const at = x => difference(data, ((box.y0 + y) * W + box.x0 + x) * 4, colour);
      while (a < w && at(a) > edge) a++;
      while (b > a && at(b) > edge) b--;
      for (let x = a + 1; x < b - 1; x++) {
        if (box.holes?.some(o => box.x0 + x >= o.x0 - 2 && box.x0 + x < o.x1 + 2 && box.y0 + y >= o.y0 - 2 && box.y0 + y < o.y1 + 2)) continue;
        most = Math.max(most, far[y * w + x] = at(x));
      }
    }
    const scale = most > 24 ? 255 / most : 0;
    const gray = new Uint8ClampedArray(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - far[i] * scale;
    return { w, h, gray };
  }

  function rowsWithInk({ w, h, gray }) {
    const runs = [];
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const has = y < h && gray.subarray(y * w, (y + 1) * w).some(v => v < 110);
      if (has && start < 0) start = y;
      if (!has && start >= 0) { runs.push(y - start); start = -1; }
    }
    return runs;
  }

  function resized({ w, h, gray }, scale) {
    const tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(h * scale));
    const out = new Uint8ClampedArray(tw * th);
    const fx = w / tw, fy = h / th;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      if (scale < 1) {
        const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.min(h, Math.ceil((y + 1) * fy)));
        const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.min(w, Math.ceil((x + 1) * fx)));
        let sum = 0;
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) sum += gray[j * w + i];
        out[y * tw + x] = sum / ((y1 - y0) * (x1 - x0));
      } else {
        const sy = Math.max(0, Math.min(h - 1, (y + 0.5) * fy - 0.5)), j = Math.floor(sy), j1 = Math.min(h - 1, j + 1), dy = sy - j;
        const sx = Math.max(0, Math.min(w - 1, (x + 0.5) * fx - 0.5)), i = Math.floor(sx), i1 = Math.min(w - 1, i + 1), dx = sx - i;
        out[y * tw + x] = (gray[j * w + i] * (1 - dx) + gray[j * w + i1] * dx) * (1 - dy) + (gray[j1 * w + i] * (1 - dx) + gray[j1 * w + i1] * dx) * dy;
      }
    }
    return { w: tw, h: th, gray: out };
  }


  // ---------- Dòng chữ nhỏ nằm ngoài bong bóng: giờ gửi, "đã xóa một tin nhắn", "Không thể gửi" ----------

  function smallText(image, { bubbles, pane }, line) {
    const { width: W, data } = image;
    const from = Math.max(0, Math.round(pane.x0 - line * 3)), to = Math.min(W, Math.round(pane.x1 + line * 2));
    const y0 = Math.max(0, Math.round((bubbles[0]?.y0 ?? 0) - line * 8)), y1 = Math.min(image.height, Math.round((bubbles.at(-1)?.y1 ?? image.height) + line * 6));
    const parts = [];
    const { root, join } = joiner(200000);
    let count = 0, above = [];
    for (let y = y0; y < y1; y++) {
      const skip = bubbles.filter(b => y >= b.y0 - 1 && y <= b.y1);
      const colour = rowColour(image, y, from, to, skip);
      const row = [];
      for (let x = from; colour && x < to; x++) {
        const jump = skip.find(s => x >= s.x0 - 1 && x <= s.x1);
        if (jump) { x = jump.x1; continue; }
        if (difference(data, (y * W + x) * 4, colour) < 48) continue;
        const start = x;
        while (x + 1 < to && difference(data, (y * W + x + 1) * 4, colour) >= 48) x++;
        if (count >= 199999) return [];
        const run = { x0: start, x1: x + 1, y, id: count++ };
        for (const up of above) if (up.x0 <= run.x1 && up.x1 >= run.x0) join(run.id, up.id);
        row.push(run);
        parts.push(run);
      }
      above = row;
    }
    const shapes = new Map();
    for (const run of parts) {
      const id = root(run.id);
      const s = shapes.get(id);
      if (!s) shapes.set(id, { x0: run.x0, x1: run.x1, y0: run.y, y1: run.y + 1 });
      else { s.x0 = Math.min(s.x0, run.x0); s.x1 = Math.max(s.x1, run.x1); s.y1 = run.y + 1; }
    }
    // Chỉ giữ hình cỡ con chữ. Viền ô, ảnh đại diện và ảnh trong chat lớn hơn nên bị bỏ.
    const letters = [...shapes.values()].filter(s => height(s) <= line * 1.4 && width(s) <= line * 5).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const lines = [];
    for (const s of letters) {
      const centre = (s.y0 + s.y1) / 2;
      const near = lines.find(l => centre >= l.y0 - line * 0.25 && centre <= l.y1 + line * 0.25 && s.x0 - l.x1 < line * 1.6 && l.x0 - s.x1 < line * 1.6);
      if (near) { near.x0 = Math.min(near.x0, s.x0); near.x1 = Math.max(near.x1, s.x1); near.y0 = Math.min(near.y0, s.y0); near.y1 = Math.max(near.y1, s.y1); near.letters++; near.shapes.push(s); }
      else lines.push({ ...s, letters: 1, shapes: [s] });
    }
    return mergeLines(lines, line).filter(l => l.letters >= 4 && width(l) >= line * 2.5 && height(l) >= line * 0.3 && height(l) <= line * 1.7);
  }

  function mergeLines(lines, line) {
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i], b = lines[j];
      const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (overlap < Math.min(height(a), height(b)) * 0.4 || b.x0 - a.x1 > line * 1.6 || a.x0 - b.x1 > line * 1.6) continue;
      a.x0 = Math.min(a.x0, b.x0); a.x1 = Math.max(a.x1, b.x1); a.y0 = Math.min(a.y0, b.y0); a.y1 = Math.max(a.y1, b.y1);
      a.letters += b.letters; a.shapes.push(...b.shapes);
      lines.splice(j, 1);
      j = i;
    }
    return lines;
  }

  // Chỉ lấy đúng các con chữ của dòng này, nên viền ô nằm sát chữ không lẫn vào.
  function inkOfLine(image, line) {
    const box = { x0: line.x0, x1: line.x1, y0: line.y0, y1: line.y1 };
    const { width: W, data } = image;
    const w = width(box), h = height(box);
    const gray = new Uint8ClampedArray(w * h).fill(255);
    let most = 25;
    const far = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const colour = rowColour(image, box.y0 + y, Math.max(0, box.x0 - h * 2), Math.min(W, box.x1 + h * 2));
      for (const s of line.shapes) if (box.y0 + y >= s.y0 - 1 && box.y0 + y <= s.y1) for (let x = Math.max(0, s.x0 - 1 - box.x0); x < Math.min(w, s.x1 + 1 - box.x0); x++) {
        most = Math.max(most, far[y * w + x] = difference(data, ((box.y0 + y) * W + box.x0 + x) * 4, colour));
      }
    }
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - far[i] * 255 / most;
    return { w, h, gray };
  }


  // ---------- Xếp thành cột chữ ----------

  /* Trả về các trang { w, h, gray, spans } và danh sách mảnh { mine, note, box }, mỗi span là khoảng dọc của một mảnh trên trang. */
  function pieces(image) {
    const found = layout(image);
    if (!found.pane) return [];
    const inks = found.bubbles.map(b => inkOf(image, b, found.noisy ? 16 : 6));
    const tall = inks.flatMap(rowsWithInk).filter(h => h >= 7);
    const line = tall.length ? middle(tall) : Math.max(12, image.width / 28);
    const result = found.bubbles.map((box, i) => ({ box, mine: box.mine, note: false, ink: inks[i], scale: LINE / line }));
    for (const small of smallText(image, found, line)) {
      result.push({ box: small, mine: null, note: true, ink: inkOfLine(image, small), scale: LINE / Math.max(9, height(small)) });
    }
    return result.sort((a, b) => a.box.y0 + a.box.y1 - b.box.y0 - b.box.y1);
  }

  function pages(parts, pad = 24, gap = 18) {
    const result = [];
    let group = [], tall = 0;
    const flush = () => {
      if (!group.length) return;
      const w = Math.max(...group.map(g => g.ink.w)) + pad * 2, h = tall + pad * 2;
      const gray = new Uint8ClampedArray(w * h).fill(255);
      let y = pad;
      const spans = group.map(({ part, ink }) => {
        for (let j = 0; j < ink.h; j++) gray.set(ink.gray.subarray(j * ink.w, (j + 1) * ink.w), (y + j) * w + pad);
        const span = { part, y0: y, y1: y + ink.h };
        y += ink.h + gap;
        return span;
      });
      result.push({ w, h, gray, spans });
      group = []; tall = 0;
    };
    for (const part of parts) {
      const ink = resized(part.ink, Math.min(4, part.scale));
      if (tall + ink.h > PAGE) flush();
      group.push({ part, ink });
      tall += ink.h + gap;
    }
    flush();
    return result;
  }

  return { layout, pieces, pages, _: { colourRegions, inkOf, smallText } };
})();
