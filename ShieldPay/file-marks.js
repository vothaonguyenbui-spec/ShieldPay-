'use strict';

/* Đọc lời tự khai "do AI tạo" nằm trong tệp ảnh hoặc video, ngay trên máy người mua. Không gửi gì đi.
 * Chỉ nhìn phần thông tin đi kèm, không nhìn hình. Đây là lời tệp tự khai: không kiểm chữ ký, và phần
 * lớn ảnh gửi qua ứng dụng nhắn tin đã mất phần này, nên không thấy dấu thì không kết luận được gì.
 */
globalThis.ShieldPayFileMarks = (() => {

  const MAX_PART = 4 * 1024 * 1024;       // phần thông tin dài hơn mức này thì chỉ đọc đoạn đầu
  const MAX_PARTS = 400;
  // Mức chung cho cả tệp, để một tệp hỏng hoặc cố tình phình to không làm treo thanh bên.
  const MAX_READS = 5000;
  const MAX_BYTES = 32 * 1024 * 1024;
  const MAX_UNPACKED = 8 * 1024 * 1024;

  // Thu các phần thông tin của tệp thành từng đoạn { name, bytes }.
  const readers = [jpegParts, pngParts, webpParts, boxParts];

  function text(bytes, from = 0, to = bytes.length) {
    let out = '';
    for (let i = from; i < to; i += 8192) out += String.fromCharCode(...bytes.subarray(i, Math.min(to, i + 8192)));
    return out;
  }

  async function slice(file, from, length) {
    const end = Math.min(file.size, from + Math.max(0, length));
    file.reads++;
    file.bytes += Math.max(0, end - from);
    if (from >= end || file.reads > MAX_READS || file.bytes > MAX_BYTES) return new Uint8Array(0);
    return new Uint8Array(await file.blob.slice(from, end).arrayBuffer());
  }

  const number = (b, at, little) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at, little);

  async function jpegParts(file, head) {
    if (head[0] !== 0xff || head[1] !== 0xd8) return null;
    const parts = [];
    let at = 2;
    while (parts.length < MAX_PARTS) {
      const mark = await slice(file, at, 4);
      if (mark.length < 4 || mark[0] !== 0xff) break;
      if (mark[1] === 0xff) { at++; continue; }                  // byte đệm
      if (mark[1] === 0xda || mark[1] === 0xd9) break;           // từ đây là hình
      const length = mark[2] * 256 + mark[3];
      if (length < 2) break;
      if (mark[1] >= 0xe0 && mark[1] <= 0xef || mark[1] === 0xfe) parts.push({ name: 'jpeg', bytes: await slice(file, at + 4, length - 2) });
      at += 2 + length;
    }
    // Khai báo C2PA dài được chia vào nhiều đoạn liền nhau, nối lại để chữ không bị đứt giữa chừng.
    // Mỗi đoạn mở đầu bằng 8 byte (JP, số hộp, thứ tự); từ đoạn thứ hai lặp lại thêm 8 byte đầu của hộp.
    const c2pa = parts.filter(p => p.bytes[0] === 0x4a && p.bytes[1] === 0x50 && p.bytes.length > 16);
    if (c2pa.length > 1) parts.push({ name: 'c2pa', bytes: joined(c2pa.map((p, i) => p.bytes.subarray(i ? 16 : 8))) });
    return parts;
  }

  function joined(list) {
    const all = new Uint8Array(list.reduce((sum, b) => sum + b.length, 0));
    let at = 0;
    for (const b of list) { all.set(b, at); at += b.length; }
    return all;
  }

  async function pngParts(file, head) {
    if (text(head, 0, 8) !== '\x89PNG\r\n\x1a\n') return null;
    const parts = [];
    for (let at = 8, n = 0; n < 20000 && parts.length < MAX_PARTS; n++) {
      const start = await slice(file, at, 8);
      if (start.length < 8) break;
      const length = number(start, 0), type = text(start, 4, 8);
      if (type === 'IEND') break;
      if (['tEXt', 'iTXt', 'zTXt', 'eXIf', 'caBX'].includes(type)) {
        let bytes = await slice(file, at + 8, Math.min(length, MAX_PART));
        const name = type === 'eXIf' || type === 'caBX' ? type : text(bytes, 0, Math.min(80, Math.max(0, bytes.indexOf(0))));
        const packed = type === 'zTXt' ? name.length + 2 : type === 'iTXt' && bytes[name.length + 1] === 1 ? afterITxt(bytes, name.length) : 0;
        if (packed) bytes = await unpack(file, bytes.subarray(packed));
        parts.push({ name, bytes });
      }
      at += 12 + length;
    }
    return parts;
  }

  // Sau từ khóa của iTXt: 0, cờ nén, kiểu nén, ngôn ngữ, 0, từ khóa dịch, 0, rồi mới tới nội dung.
  function afterITxt(bytes, keyLength) {
    const language = bytes.indexOf(0, keyLength + 3);
    return language < 0 ? 0 : bytes.indexOf(0, language + 1) + 1;
  }

  async function unpack(file, bytes) {
    const chunks = [];
    try {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      while (file.unpacked < MAX_UNPACKED) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        file.unpacked += value.length;
      }
      reader.cancel().catch(() => {});
    } catch { /* đoạn nén hỏng: dùng phần đã mở được */ }
    return joined(chunks);
  }

  async function webpParts(file, head) {
    if (text(head, 0, 4) !== 'RIFF' || text(head, 8, 12) !== 'WEBP') return null;
    const parts = [];
    for (let at = 12, n = 0; n < 20000 && parts.length < MAX_PARTS; n++) {
      const start = await slice(file, at, 8);
      if (start.length < 8) break;
      const type = text(start, 0, 4), length = number(start, 4, true);
      if (['EXIF', 'XMP ', 'C2PA'].includes(type)) parts.push({ name: type.trim(), bytes: await slice(file, at + 8, Math.min(length, MAX_PART)) });
      at += 8 + length + length % 2;
    }
    return parts;
  }

  // MP4, MOV, HEIC, AVIF: đọc mọi hộp ngoài cùng trừ hộp chứa hình và tiếng.
  async function boxParts(file, head) {
    if (!['ftyp', 'moov', 'wide', 'mdat'].includes(text(head, 4, 8))) return null;
    const parts = [];
    for (let at = 0, n = 0; at < file.size && n < 5000 && parts.length < MAX_PARTS; n++) {
      const start = await slice(file, at, 16);
      if (start.length < 8) break;
      let length = number(start, 0);
      if (length === 1 && start.length === 16) length = number(start, 8) * 2 ** 32 + number(start, 12);
      if (length === 0) length = file.size - at;
      if (length < 8) break;
      const type = text(start, 4, 8);
      if (type !== 'mdat' && type !== 'moof') {
        parts.push({ name: type, bytes: await slice(file, at, Math.min(length, MAX_PART)) });
        // Hộp moov của video dài có thể rất lớn, và phần thông tin thường nằm ở cuối hộp.
        if (length > MAX_PART) parts.push({ name: type, bytes: await slice(file, at + Math.max(MAX_PART, length - MAX_PART), MAX_PART) });
      }
      at += length;
    }
    return parts;
  }


  // ---------- Hiểu lời khai ----------

  const plain = bytes => text(bytes).replaceAll('\0', '').replaceAll('&quot;', '"').replaceAll('&#34;', '"').replaceAll('\\"', '"');

  function declared({ name, bytes }) {
    const s = plain(bytes);
    const found = new Set();
    if (/(?<!compositeWith)trainedAlgorithmicMedia/.test(s)) {
      // Ảnh chụp, hoặc ảnh có sẵn được mở ra rồi mới dùng AI, là chỉnh sửa. Nơi đăng lại cũng ghi "opened",
      // nên chỉ tính là chỉnh sửa khi không có bước tạo mới.
      const reworked = /composite(WithTrainedAlgorithmicMedia|Synthetic)|digitalCapture|c2pa\.placed/.test(s)
        || s.includes('c2pa.opened') && !s.includes('c2pa.created');
      found.add(reworked ? 'edited' : 'created');
    } else if (s.includes('compositeWithTrainedAlgorithmicMedia')) {
      found.add('edited');
    }
    // Nhãn bắt buộc của Trung Quốc (GB 45438-2025): "1" là do AI tạo; "2", "3" chỉ là có thể hoặc nghi.
    if ((s.includes('AIGC') || name === 'AIGC') && /"Label"\s*:\s*"?1"?\s*[,}]/.test(s)) found.add('created');
    if (name === 'parameters' && /Steps: \d+/.test(s) && /Sampler: /.test(s)) found.add('generator');
    if ((name === 'prompt' || name === 'workflow') && s.includes('"class_type"')) found.add('generator');
    if (s.includes('Ideogram AI')) found.add('created');
    if (/"genAIType"\s*:\s*[1-9]/.test(s)) found.add('edited');
    return found;
  }

  // blob là File hoặc Blob gốc. Trả 'created' | 'edited' | null.
  async function read(blob) {
    const file = { blob, size: blob.size, reads: 0, bytes: 0, unpacked: 0 };
    const head = await slice(file, 0, 16);
    if (head.length < 16) return null;
    for (const reader of readers) {
      const parts = await reader(file, head);
      if (!parts) continue;
      const found = new Set(parts.flatMap(part => [...declared(part)]));
      // Thông số của phần mềm vẽ ảnh AI là lời khai chắc nhất, dù ảnh sau đó còn được chỉnh sửa.
      return found.has('generator') ? 'created' : found.has('edited') ? 'edited' : found.has('created') ? 'created' : null;
    }
    return null;
  }

  return { read };
})();
