'use strict';

/* Chụp, chọn, che và xóa ảnh trước khi gửi. Ảnh chỉ nằm trong bộ nhớ của thanh bên.
 * Mỗi lần bấm chụp đúng một màn hình đang thấy.
 */
globalThis.ShieldPayPhotos = (() => {

  const { $, isWeb, el, button, thumbnail } = ShieldPayTools;
  const MAX_IMAGES = 12;
  const MAX_WIDTH = 1400;
  const MAX_HEIGHT = 12000;
  const MIN_CROP = 30;
  const LARGE_PNG = 4 * 1024 * 1024;       // độ dài chuỗi, quá mức này thì đổi sang JPEG

  let app = null;               // các hàm của app.js: toast, showError


  // ---------- Xử lý ảnh ----------

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Không mở được ảnh này.'));
      image.src = url;
    });
  }

  function toUrl(canvas) {
    const png = canvas.toDataURL('image/png');
    return png.length > LARGE_PNG ? canvas.toDataURL('image/jpeg', 0.92) : png;
  }

  // Vẽ lại để ảnh về cỡ vừa đủ đọc và không còn thông tin ẩn như vị trí chụp.
  async function redraw(url, width) {
    const image = await loadImage(url);
    const scale = Math.min(1, (width || MAX_WIDTH) / image.naturalWidth, MAX_WIDTH / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    if (canvas.height > MAX_HEIGHT) throw new Error('Ảnh quá dài. Hãy cắt thành vài ảnh.');
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return toUrl(canvas);
  }


  // ---------- Che bớt hoặc cắt ảnh, dùng chung một hộp thoại ----------

  const cover = { list: null, index: 0, done: null, image: null, boxes: [], start: null, crop: false };
  const EDITORS = {
    cover: ['Che bớt ảnh', 'Kéo trên ảnh để che phần không muốn gửi.', 'Bỏ ô vừa che'],
    crop: ['Cắt lấy tấm ảnh cần xem', 'Kéo một khung quanh tấm ảnh người bán gửi, bỏ phần còn lại của màn hình.', 'Bỏ khung vừa vẽ']
  };

  const openCover = (list, index, done) => openEditor(false, list, index, done);
  const openCrop = (list, index, done) => openEditor(true, list, index, done);

  async function openEditor(crop, list, index, done) {
    Object.assign(cover, { list, index, done, image: await loadImage(list[index]), boxes: [], start: null, crop });
    const [title, hint, undo] = EDITORS[crop ? 'crop' : 'cover'];
    $('coverTitle').textContent = title;
    $('coverHint').textContent = hint;
    $('coverUndo').textContent = undo;
    const canvas = $('coverCanvas');
    canvas.width = cover.image.naturalWidth;
    canvas.height = cover.image.naturalHeight;
    drawCover();
    $('coverDialog').showModal();
  }

  function drawCover(extra) {
    const pen = $('coverCanvas').getContext('2d');
    pen.drawImage(cover.image, 0, 0);
    if (cover.crop) {
      const box = extra || cover.boxes.at(-1);
      if (!box) return;
      pen.fillStyle = '#000a';
      pen.fillRect(0, 0, cover.image.naturalWidth, cover.image.naturalHeight);
      if (box[2] && box[3]) pen.drawImage(cover.image, ...box, ...box);
      return;
    }
    pen.fillStyle = '#000';
    for (const box of extra ? [...cover.boxes, extra] : cover.boxes) pen.fillRect(...box);
  }

  function coverPoint(event) {
    const canvas = $('coverCanvas');
    const area = canvas.getBoundingClientRect();
    const inside = (value, most) => Math.min(most, Math.max(0, value));
    return [inside((event.clientX - area.left) * canvas.width / area.width, canvas.width), inside((event.clientY - area.top) * canvas.height / area.height, canvas.height)];
  }

  function coverBox(event) {
    const [x, y] = coverPoint(event);
    const [a, b] = cover.start;
    return [Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)];
  }

  // Phần trong khung, hoặc null khi chưa vẽ khung nào đáng kể: khi đó giữ nguyên ảnh.
  function cropped() {
    const box = cover.boxes.at(-1)?.map(Math.round);
    if (!box || box[2] < MIN_CROP || box[3] < MIN_CROP) return null;
    const canvas = document.createElement('canvas');
    [, , canvas.width, canvas.height] = box;
    canvas.getContext('2d').drawImage(cover.image, ...box, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function bindCover() {
    const canvas = $('coverCanvas');
    canvas.addEventListener('pointerdown', e => {
      cover.start = coverPoint(e);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => { if (cover.start) drawCover(coverBox(e)); });
    canvas.addEventListener('pointerup', e => {
      if (!cover.start) return;
      const box = coverBox(e);
      // Lỡ bấm một cái thì không mất khung vừa vẽ.
      if (!cover.crop || box[2] >= MIN_CROP && box[3] >= MIN_CROP) cover.boxes.push(box);
      cover.start = null;
      drawCover();
    });
    canvas.addEventListener('pointercancel', () => { cover.start = null; drawCover(); });
    $('coverUndo').addEventListener('click', () => { cover.boxes.pop(); drawCover(); });
    $('coverCancel').addEventListener('click', () => $('coverDialog').close());
    $('coverDone').addEventListener('click', () => {
      const done = cover.crop ? cropped() : canvas;
      if (done) cover.list[cover.index] = toUrl(done);
      $('coverDialog').close();
      cover.done();
    });
  }


  // ---------- Chụp màn hình đang thấy ----------

  // site, wrongSite như ở create. Trả về địa chỉ ảnh, hoặc null khi không chụp được và đã báo cho người mua.
  async function shoot(site, wrongSite) {
    if (!globalThis.chrome?.tabs?.captureVisibleTab) {
      app.toast('Nút chụp chỉ chạy khi cài thành Chrome Extension.');
      return null;
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) {
        app.showError('Chrome chưa cho chụp thẻ này. Hãy bấm biểu tượng ShieldPay trên thanh công cụ một lần, rồi chụp lại.');
        return null;
      }
      if (site && !site.test(tab.url)) {
        app.showError(wrongSite);
        return null;
      }
      const shot = await redraw(await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }), tab.width);
      $('formError').hidden = true;
      return shot;
    } catch (e) {
      app.toast(/quota/i.test(e.message) ? 'Bấm hơi nhanh. Chờ một giây rồi chụp lại.' : 'Không chụp được. Hãy tải lại trang rồi thử lại.');
      return null;
    }
  }


  // ---------- Các ô ảnh của một cách kiểm tra ----------

  /* Nhập nhiều mục có thể mở cùng lúc ba khung nhận ảnh dán. Chỉ khung người mua vừa bấm vào được nhận, chưa bấm khung nào thì khung đầu.
   * id là khung chứa các ô ảnh. */
  const PASTE_SLOTS = ['requiredSlots', 'chatSlots', 'imageSlots'];
  let touched = '';

  function takesPaste(id) {
    if (!isWeb) return id === 'imageSlots' && $(id).checkVisibility();
    if (document.querySelector('dialog[open]')) return false;
    const open = PASTE_SLOTS.filter(name => $(name).checkVisibility());
    return id === (open.includes(touched) ? touched : open[0]);
  }

  // Nút chọn tệp. Trên trang web không có nút chụp nên đây là nút chính của ô.
  function pickLabel(hasPhotos, input) {
    const label = el('label', isWeb ? 'pick secondary' : 'pick', isWeb ? (hasPhotos ? 'Thêm ảnh' : 'Chọn ảnh') : 'Chọn tệp');
    label.append(input);
    return label;
  }

  /* titles    {tên ảnh: [tên hiển thị, hướng dẫn]}
   * optional  [ảnh không bắt buộc]
   * boxes     id của các phần tử: { required, optional, count }, bỏ count khi không cần đếm
   * site      mẫu địa chỉ trang được chụp, bỏ trống thì trang nào cũng được; wrongSite là câu báo khi sai trang
   */
  function create({ titles, optional, boxes, site, wrongSite }) {
    let required = [];
    let photos = {};              // {tên ảnh: [data URL]}
    let chosen = null;            // ô người mua vừa bấm, để biết dán ảnh vào đâu

    function given() { return [...required, ...optional].filter(n => photos[n]?.length); }

    function count() { return given().reduce((sum, n) => sum + photos[n].length, 0); }

    function missing() { return required.filter(n => !photos[n]?.length); }

    function addPhoto(name, url) {
      (photos[name] ||= []).push(url);
      render();
    }

    function hasRoom() {
      if (count() < MAX_IMAGES) return true;
      app.toast(`Mỗi lượt tối đa ${MAX_IMAGES} ảnh. Hãy xóa bớt.`);
      return false;
    }

    async function capture(name) {
      if (!hasRoom()) return;
      const url = await shoot(site, wrongSite);
      if (url) addPhoto(name, url);
    }

    async function pickFiles(name, files) {
      for (const file of files) {
        if (!hasRoom()) return;
        const url = URL.createObjectURL(file);
        try {
          addPhoto(name, await redraw(url));
        } catch (e) {
          app.toast(e.message);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    }

    function slot(name) {
      const [title, hint] = titles[name];
      const list = photos[name] || [];
      const box = el('div', 'slot' + (list.length ? ' done' : '') + (isWeb && name === pasteTo() ? ' pasting' : ''));
      box.dataset.photo = name;
      box.append(el('b', '', title), el('p', '', hint));

      if (list.length) {
        const row = el('div', 'thumbs');
        list.forEach((url, i) => {
          const label = `${title}, ảnh ${i + 1}`;
          const item = el('div', 'thumbitem');
          const cover = button('', 'Che', () => openCover(list, i, render));
          const remove = button('', 'Xóa', () => { list.splice(i, 1); render(); });
          cover.setAttribute('aria-label', 'Che bớt: ' + label);
          remove.setAttribute('aria-label', 'Xóa: ' + label);
          const tools = el('div', 'thumbtools');
          tools.append(cover, remove);
          item.append(thumbnail(url, label), tools);
          row.append(item);
        });
        box.append(row);
      }

      const actions = el('div', 'slotactions');
      const input = el('input', 'sronly');
      input.type = 'file';
      input.multiple = true;
      input.accept = 'image/png,image/jpeg,image/webp';
      input.addEventListener('change', () => pickFiles(name, [...input.files]));
      const pick = pickLabel(list.length > 0, input);
      actions.append(...(isWeb ? [] : [button('secondary capture', list.length ? 'Chụp thêm' : 'Chụp màn hình này', () => capture(name))]), pick);
      box.append(actions);
      return box;
    }

    // Trên trang web, ảnh vừa chụp dán được bằng ⌘V hoặc Ctrl+V: vào ô người mua vừa bấm, không thì vào ô còn trống đầu tiên.
    function pasteTo() { return chosen || required.find(n => !photos[n]?.length) || required.at(-1); }

    function bindPaste() {
      const holders = [boxes.required, boxes.optional].map($);
      for (const holder of holders) {
        holder.addEventListener('pointerdown', event => {
          const box = event.target.closest('[data-photo]');
          if (!box) return;
          chosen = box.dataset.photo;
          // Chỉ đổi viền, không vẽ lại, để cú bấm vào nút trong ô vẫn tới nơi.
          for (const node of holders.flatMap(h => [...h.children])) node.classList.toggle('pasting', node === box);
        });
      }
      document.addEventListener('paste', async event => {
        if (!takesPaste(boxes.required)) return;
        const files = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
        if (!files.length) return;
        event.preventDefault();
        const name = pasteTo();
        app.toast(`Đang dán vào ô “${titles[name][0]}”.`);
        await pickFiles(name, files);
      });
    }

    function render() {
      $(boxes.required).replaceChildren(...required.map(slot));
      $(boxes.optional).replaceChildren(...optional.map(slot));
      if (boxes.count) $(boxes.count).textContent = `Đã có ${required.length - missing().length} trên ${required.length} phần`;
    }

    function setRequired(names) {
      required = names;
      render();
    }

    function clear() { photos = {}; chosen = null; }

    // Bản sao, để ảnh dùng khi đối chiếu vẫn là ảnh đã gửi dù người mua sửa ảnh sau đó.
    function copy() { return Object.fromEntries(given().map(n => [n, [...photos[n]]])); }

    if (isWeb) bindPaste();
    return { count, missing, setRequired, clear, copy };
  }

  // Phần base64 của từng ảnh, đúng khuôn máy chủ nhận.
  function toSend(shots) {
    return Object.fromEntries(Object.entries(shots).map(([n, urls]) => [n, urls.map(url => url.slice(url.indexOf(',') + 1))]));
  }

  function init(functions) {
    app = functions;
    document.addEventListener('pointerdown', event => {
      const panel = event.target.closest('#socialPanel, #chatPanel, #imagePanel');
      if (panel) touched = PASTE_SLOTS.find(name => panel.contains($(name)));
    });
    bindCover();
  }

  return { create, pickLabel, takesPaste, toSend, init, loadImage, redraw, shoot, openCover, openCrop };
})();
