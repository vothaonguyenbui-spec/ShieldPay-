'use strict';

/* So hai ảnh ngay trên máy người mua: có phải cùng một ảnh, hoặc cùng một khung hình mà chỉ
 * khác một mảng (ví dụ ghép thêm tờ giấy ghi mã). Không kết luận món hàng có giống nhau không.
 */
globalThis.ShieldPaySamePhoto = (() => {

  const SIDE = 128;                 // mỗi ảnh được thu về SIDE x SIDE điểm, thang xám
  const BLOCK = 8;
  const FLAT = 5;                   // độ lệch chuẩn; ô phẳng hơn mức này không so được
  const MIN_TEXTURED = 40;          // ít ô có chi tiết hơn mức này thì không kết luận
  const MATCH = 0.75;               // hệ số tương quan của hai ô giống nhau
  const SAME = 0.93;
  const SAME_FRAME = 0.55;

  const SMALL = 32;                 // cỡ dùng để dò nhanh xem ảnh kia nằm ở đâu khi một ảnh đã bị cắt viền
  const SCALES = [1, 0.96, 0.92, 0.88, 0.84, 0.8, 0.76, 0.72];

  function toGray(rgba) {
    const gray = new Float32Array(SIDE * SIDE);
    for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
    return gray;
  }

  // Lấy phần vuông [left, top, scale] (tính theo tỉ lệ 0..1) của ảnh cỡ from, thu về cỡ to.
  function crop(gray, [left, top, scale], from, to) {
    const out = new Float32Array(to * to);
    for (let y = 0; y < to; y++) {
      const sy = Math.min(from - 1, Math.max(0, (top + (y + 0.5) / to * scale) * from - 0.5));
      const y0 = Math.floor(sy), y1 = Math.min(from - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < to; x++) {
        const sx = Math.min(from - 1, Math.max(0, (left + (x + 0.5) / to * scale) * from - 0.5));
        const x0 = Math.floor(sx), x1 = Math.min(from - 1, x0 + 1), fx = sx - x0;
        out[y * to + x] = (1 - fy) * ((1 - fx) * gray[y0 * from + x0] + fx * gray[y0 * from + x1])
          + fy * ((1 - fx) * gray[y1 * from + x0] + fx * gray[y1 * from + x1]);
      }
    }
    return out;
  }

  function shrink(gray) {
    const out = new Float32Array(SMALL * SMALL), step = SIDE / SMALL;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) out[Math.floor(y / step) * SMALL + Math.floor(x / step)] += gray[y * SIDE + x] / (step * step);
    return out;
  }

  function correlation(a, b) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    const n = a.length;
    for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
    const spread = Math.sqrt(Math.max(0, saa / n - (sa / n) ** 2) * Math.max(0, sbb / n - (sb / n) ** 2));
    return spread < 1 ? -1 : (sab / n - sa * sb / n / n) / spread;
  }

  // Tìm phần của whole khớp với part nhất: dò thưa trên ảnh nhỏ, rồi dò kỹ quanh chỗ tốt nhất.
  function bestPart(whole, part) {
    const small = shrink(whole), target = shrink(part);
    let best = { value: -2, at: [0, 0, 1] };
    const consider = (at, from, to, a, b) => {
      const value = correlation(crop(a, at, from, to), b);
      if (value > best.value) best = { value, at };
    };
    for (const scale of SCALES) {
      const room = 1 - scale, steps = Math.round(room * SMALL);
      for (let y = 0; y <= steps; y++) for (let x = 0; x <= steps; x++) consider([steps ? x / steps * room : 0, steps ? y / steps * room : 0, scale], SMALL, SMALL, small, target);
    }
    const fine = crop(part, [0, 0, 1], SIDE, 64);
    for (const [move, zoom] of [[0.016, 0.02], [0.006, 0.008]]) {
      const [left, top, scale] = best.at;
      best.value = -2;
      for (const ds of [-zoom, 0, zoom]) {
        const size = Math.min(1, scale + ds);
        for (const dy of [-move, 0, move]) for (const dx of [-move, 0, move]) {
          const inside = v => Math.min(1 - size, Math.max(0, v - ds / 2));
          consider([inside(left + dx), inside(top + dy), size], SIDE, 64, whole, fine);
        }
      }
    }
    return best.at;
  }

  // Tỉ lệ ô giống nhau, chỉ tính các ô có chi tiết ở ít nhất một ảnh.
  function matchingShare(a, b) {
    let textured = 0, matching = 0;
    const n = BLOCK * BLOCK;
    for (let by = 0; by < SIDE; by += BLOCK) {
      for (let bx = 0; bx < SIDE; bx += BLOCK) {
        let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
        for (let y = by; y < by + BLOCK; y++) {
          for (let x = bx; x < bx + BLOCK; x++) {
            const p = a[y * SIDE + x], q = b[y * SIDE + x];
            sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
          }
        }
        const da = Math.sqrt(Math.max(0, saa / n - (sa / n) ** 2));
        const db = Math.sqrt(Math.max(0, sbb / n - (sb / n) ** 2));
        if (Math.max(da, db) < FLAT) continue;
        textured++;
        if (da > 1 && db > 1 && (sab / n - sa * sb / n / n) / (da * db) >= MATCH) matching++;
      }
    }
    return textured < MIN_TEXTURED ? null : matching / textured;
  }

  // a, b là kết quả của toGray. Trả { share, verdict }: 'same' | 'same_frame' | 'different' | 'unknown'
  function compare(a, b) {
    let best = matchingShare(a, b);
    if (best === null || best < SAME) {
      for (const share of [matchingShare(crop(a, bestPart(a, b), SIDE, SIDE), b), matchingShare(a, crop(b, bestPart(b, a), SIDE, SIDE))]) {
        if (share !== null && (best === null || share > best)) best = share;
      }
    }
    if (best === null) return { share: null, verdict: 'unknown' };
    return { share: best, verdict: best >= SAME ? 'same' : best >= SAME_FRAME ? 'same_frame' : 'different' };
  }

  return { SIDE, toGray, compare };
})();
