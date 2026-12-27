'use strict';

/* Chụp, chọn, che và xóa ảnh trước khi gửi. Ảnh chỉ nằm trong bộ nhớ của thanh bên.
 * Mỗi lần bấm chụp đúng một màn hình đang thấy.
 */
globalThis.ShieldPayPhotos = (() => {

  const { $, el, button, thumbnail } = ShieldPayTools;
  const MAX_IMAGES = 12;
  const MAX_WIDTH = 1400;
  const MAX_HEIGHT = 12000;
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


  // ---------- Che bớt ảnh ----------

  const cover = { list: null, index: 0, done: null, image: null, boxes: [], start: null };

  async function openCover(list, index, done) {
    Object.assign(cover, { list, index, done, image: await loadImage(list[index]), boxes: [], start: null });
    const canvas = $('coverCanvas');
    canvas.width = cover.image.naturalWidth;
    canvas.height = cover.image.naturalHeight;
    drawCover();
    $('coverDialog').showModal();
  }

  function drawCover(extra) {
    const pen = $('coverCanvas').getContext('2d');
    pen.drawImage(cover.image, 0, 0);
    pen.fillStyle = '#000';
    for (const box of extra ? [...cover.boxes, extra] : cover.boxes) pen.fillRect(...box);
  }

  function coverPoint(event) {
    const canvas = $('coverCanvas');
    const area = canvas.getBoundingClientRect();
    return [(event.clientX - area.left) * canvas.width / area.width, (event.clientY - area.top) * canvas.height / area.height];
  }

  function coverBox(event) {
    const [x, y] = coverPoint(event);
    const [a, b] = cover.start;
    return [Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)];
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
      cover.boxes.push(coverBox(e));
      cover.start = null;
      drawCover();
    });
    canvas.addEventListener('pointercancel', () => { cover.start = null; drawCover(); });
    $('coverUndo').addEventListener('click', () => { cover.boxes.pop(); drawCover(); });
    $('coverCancel').addEventListener('click', () => $('coverDialog').close());
    $('coverDone').addEventListener('click', () => {
      cover.list[cover.index] = toUrl(canvas);
      $('coverDialog').close();
      cover.done();
    });
  }


  // ---------- Các ô ảnh của một cách kiểm tra ----------

  /* titles    {tên ảnh: [tên hiển thị, hướng dẫn]}
   * optional  [ảnh không bắt buộc]
   * boxes     id của các phần tử: { required, optional, count }
   * site      mẫu địa chỉ trang được chụp, bỏ trống thì trang nào cũng được; wrongSite là câu báo khi sai trang
   * onAdd     chạy mỗi khi có thêm ảnh
   */
  function create({ titles, optional, boxes, site, wrongSite, onAdd }) {
    let required = [];
    let photos = {};              // {tên ảnh: [data URL]}

    function given() { return [...required, ...optional].filter(n => photos[n]?.length); }

    function count() { return given().reduce((sum, n) => sum + photos[n].length, 0); }

    function missing() { return required.filter(n => !photos[n]?.length); }

    function addPhoto(name, url) {
      (photos[name] ||= []).push(url);
      onAdd();
      render();
    }

    function hasRoom() {
      if (count() < MAX_IMAGES) return true;
      app.toast(`Mỗi lượt tối đa ${MAX_IMAGES} ảnh. Hãy xóa bớt.`);
      return false;
    }

    async function capture(name) {
      if (!hasRoom()) return;
      if (!globalThis.chrome?.tabs?.captureVisibleTab) {
        app.toast('Nút chụp chỉ chạy khi cài thành Chrome Extension.');
        return;
      }
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.url) {
          app.showError('Chrome chưa cho chụp thẻ này. Hãy bấm biểu tượng ShieldPay trên thanh công cụ một lần, rồi chụp lại.');
          return;
        }
        if (site && !site.test(tab.url)) {
          app.showError(wrongSite);
          return;
        }
        const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        addPhoto(name, await redraw(shot, tab.width));
        $('formError').hidden = true;
      } catch (e) {
        app.toast(/quota/i.test(e.message) ? 'Bấm hơi nhanh. Chờ một giây rồi chụp lại.' : 'Không chụp được. Hãy tải lại trang rồi thử lại.');
      }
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
      const box = el('div', 'slot' + (list.length ? ' done' : ''));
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
      const pick = el('label', 'pick', 'Chọn tệp');
      pick.append(input);
      actions.append(button('secondary capture', list.length ? 'Chụp thêm' : 'Chụp màn hình này', () => capture(name)), pick);
      box.append(actions);
      return box;
    }

    function render() {
      $(boxes.required).replaceChildren(...required.map(slot));
      $(boxes.optional).replaceChildren(...optional.map(slot));
      $(boxes.count).textContent = `${count()}/${MAX_IMAGES} ảnh`;
    }

    function setRequired(names) {
      required = names;
      render();
    }

    function clear() { photos = {}; }

    // Bản sao, để ảnh dùng khi đối chiếu vẫn là ảnh đã gửi dù người mua sửa ảnh sau đó.
    function copy() { return Object.fromEntries(given().map(n => [n, [...photos[n]]])); }

    return { count, missing, setRequired, clear, copy };
  }

  // Phần base64 của từng ảnh, đúng khuôn máy chủ nhận.
  function toSend(shots) {
    return Object.fromEntries(Object.entries(shots).map(([n, urls]) => [n, urls.map(url => url.slice(url.indexOf(',') + 1))]));
  }

  function init(functions) {
    app = functions;
    bindCover();
  }

  return { create, toSend, init };
})();
