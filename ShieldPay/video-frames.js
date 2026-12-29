'use strict';

/* Mở video ngay trên máy người mua, lấy vài khung hình rõ để tra như ảnh, và xem video có phải chỉ
 * là một tấm ảnh đứng yên không. Cả video không bao giờ được gửi đi.
 */
globalThis.ShieldPayVideoFrames = (() => {

  const { SIDE, toGray, compare } = ShieldPaySamePhoto;
  const SAMPLES = 18;               // số chỗ xem thử, rải đều cả video
  const KEEP = 3;                   // số khung hình giữ lại
  const MAX_SIZE = 1400;
  const WAIT = 8000;
  const BLOCK = 8;
  const MOVED = 6;                  // một ô đổi trung bình quá mức này (trên 255) là có chuyển động

  const UNREADABLE = 'Chrome không mở được video này. Hãy phát video rồi chụp màn hình vài cảnh, và đưa ảnh vào đây.';

  function once(video, name, start) {
    return new Promise((resolve, reject) => {
      const done = (act, value) => {
        clearTimeout(timer);
        video.removeEventListener(name, good);
        video.removeEventListener('error', bad);
        act(value);
      };
      const good = () => done(resolve);
      const bad = () => done(reject, new Error(UNREADABLE));
      const timer = setTimeout(bad, WAIT);
      video.addEventListener(name, good);
      video.addEventListener('error', bad);
      start();
    });
  }

  function canvas(width, height) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }

  // Độ nét và độ sáng, để bỏ khung mờ, đen hoặc trắng xóa.
  function quality(gray) {
    let edges = 0, light = 0;
    for (let y = 1; y < SIDE - 1; y++) {
      for (let x = 1; x < SIDE - 1; x++) {
        const i = y * SIDE + x;
        light += gray[i];
        edges += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - SIDE] - gray[i + SIDE]);
      }
    }
    const n = (SIDE - 2) ** 2;
    return light / n < 25 || light / n > 235 ? 0 : edges / n;
  }

  // Ô đổi nhiều nhất giữa hai khung hình.
  function largestChange(a, b) {
    let most = 0;
    for (let by = 0; by < SIDE; by += BLOCK) {
      for (let bx = 0; bx < SIDE; bx += BLOCK) {
        let sum = 0;
        for (let y = by; y < by + BLOCK; y++) for (let x = bx; x < bx + BLOCK; x++) sum += Math.abs(a[y * SIDE + x] - b[y * SIDE + x]);
        most = Math.max(most, sum / BLOCK ** 2);
      }
    }
    return most;
  }

  // Mỗi phần ba video chọn khung rõ nhất, bỏ khung giống hệt khung đã chọn.
  function choose(samples) {
    const picked = [];
    for (let part = 0; part < KEEP; part++) {
      const group = samples.slice(Math.floor(part * samples.length / KEEP), Math.floor((part + 1) * samples.length / KEEP));
      const best = group.sort((a, b) => b.quality - a.quality)[0];
      if (best?.quality > 0 && !picked.some(p => compare(p.gray, best.gray).verdict === 'same')) picked.push(best);
    }
    return picked.length ? picked : [...samples].sort((a, b) => b.quality - a.quality).slice(0, 1);
  }

  /* Trả { frames: [data URL], still, seconds }. Lỗi thì ném Error với câu để hiện cho người mua. */
  async function read(file) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    try {
      await once(video, 'loadeddata', () => { video.src = url; });
      // Video tự quay trong trình duyệt có khi không ghi độ dài; nhảy tới cuối thì Chrome mới tính ra.
      if (video.duration === Infinity) await once(video, 'durationchange', () => { video.currentTime = 1e7; });
      const { duration, videoWidth: width, videoHeight: height } = video;
      if (!width || !height || !Number.isFinite(duration) || duration <= 0) throw new Error(UNREADABLE);

      const small = canvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true });
      small.imageSmoothingQuality = 'high';
      const samples = [];
      for (let i = 0; i < SAMPLES; i++) {
        const time = duration * (i + 0.5) / SAMPLES;
        await once(video, 'seeked', () => { video.currentTime = time; });
        small.drawImage(video, 0, 0, SIDE, SIDE);
        const gray = toGray(small.getImageData(0, 0, SIDE, SIDE).data);
        samples.push({ time, gray, quality: quality(gray) });
      }
      const change = Math.max(...samples.map(s => largestChange(samples[0].gray, s.gray)));

      const scale = Math.min(1, MAX_SIZE / Math.max(width, height));
      const large = canvas(Math.round(width * scale), Math.round(height * scale));
      const frames = [];
      for (const { time } of choose(samples)) {
        await once(video, 'seeked', () => { video.currentTime = time; });
        large.getContext('2d').drawImage(video, 0, 0, large.width, large.height);
        frames.push(large.toDataURL('image/jpeg', 0.92));
      }
      return { frames, still: duration >= 2 && change < MOVED, seconds: duration };
    } finally {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }

  return { read };
})();
