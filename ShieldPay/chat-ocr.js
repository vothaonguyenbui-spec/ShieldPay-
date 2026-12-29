'use strict';

/* Đọc chữ trong ảnh chụp đoạn chat bằng Tesseract, ngay trên máy người mua. Ảnh không được gửi đi đâu.
 * Tệp của Tesseract nằm trong vendor/tesseract và chỉ được nạp ở lần đọc ảnh đầu tiên.
 */
globalThis.ShieldPayChatOcr = (() => {

  const FOLDER = 'vendor/tesseract/';
  let engine = null;            // Promise của bộ đọc, dùng lại cho các ảnh sau

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = path;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Không mở được bộ đọc chữ.'));
      document.head.append(script);
    });
  }

  async function open() {
    if (!globalThis.Tesseract) await loadScript(FOLDER + 'tesseract.min.js');
    const at = name => new URL(FOLDER + name, location.href).href;
    const worker = await Tesseract.createWorker('vie', 1, {
      workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none', gzip: true
    });
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    return worker;
  }

  function getEngine() {
    engine ||= open().catch(error => {
      engine = null;
      throw error instanceof Error ? error : new Error(String(error));
    });
    return engine;
  }

  async function pixels(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0);
    return pen.getImageData(0, 0, canvas.width, canvas.height);
  }

  function toCanvas({ w, h, gray }) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext('2d');
    const picture = pen.createImageData(w, h);
    for (let i = 0; i < gray.length; i++) {
      picture.data.fill(gray[i], i * 4, i * 4 + 3);
      picture.data[i * 4 + 3] = 255;
    }
    pen.putImageData(picture, 0, 0);
    return canvas;
  }

  // Một ảnh thành các tin nhắn, từ trên xuống.
  async function readPicture(worker, url) {
    const parts = [];
    for (const page of ShieldPayChatImage.pages(ShieldPayChatImage.pieces(await pixels(url)))) {
      const { data } = await worker.recognize(toCanvas(page), {}, { blocks: true });
      const lines = (data.blocks || []).flatMap(block => block.paragraphs.flatMap(p => p.lines));
      for (const { part, y0, y1 } of page.spans) {
        const own = lines.filter(({ bbox }) => (bbox.y0 + bbox.y1) / 2 >= y0 - 6 && (bbox.y0 + bbox.y1) / 2 <= y1 + 6);
        if (!own.length) continue;
        parts.push({
          mine: part.mine, note: part.note, box: part.box,
          text: own.map(line => line.text).join(' '),
          sure: own.reduce((sum, line) => sum + line.confidence, 0) / own.length
        });
      }
    }
    const hasTimeInside = ShieldPayChatText.endsWithTime(parts.filter(p => !p.note).map(p => p.text));
    return ShieldPayChatText.fromPicture(parts, { hasTimeInside });
  }

  /* urls là các ảnh theo thứ tự người mua chọn. onProgress(số thứ tự, tổng) chạy trước mỗi ảnh.
   * Trả về { messages, empty }, empty là số ảnh không thấy tin nhắn nào. */
  async function read(urls, onProgress, signal) {
    const worker = await getEngine();
    const pictures = [];
    for (const [i, url] of urls.entries()) {
      signal.throwIfAborted();
      onProgress(i + 1, urls.length);
      pictures.push(await readPicture(worker, url));
    }
    signal.throwIfAborted();
    return { messages: ShieldPayChatText.joined(pictures), empty: pictures.filter(p => !p.some(m => m.who !== 'note')).length };
  }

  // Trả lại bộ nhớ khi người mua bắt đầu lượt mới.
  function close() {
    engine?.then(worker => worker.terminate(), () => {});
    engine = null;
  }

  return { read, close };
})();
