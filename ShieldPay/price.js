'use strict';

/* Kiểm tra giá: máy chủ tìm giá của món này trên web, tiện ích so với giá người bán ngay trên máy, rồi máy chủ chấm điểm.
 * Người mua thêm được giá mình thấy ở nơi khác, và chọn trang nào đúng món.
 * Chỉ tên món được gửi đi để tìm. Lệnh chấm điểm và bản ghi không có tên món hay số tiền.
 */
globalThis.ShieldPayPrice = (() => {

  const { $, el, button } = ShieldPayTools;
  const { place, link, postRow, asker } = ShieldPaySources;
  const { readMoney, readList, money, reference, compare } = ShieldPayPriceCompare;

  const METHOD = {
    id: 'price',
    photos: { reference: ['giá ở nơi khác'] },
    manyPeople: [],
    hiddenBy: { below: 'far_below' },
    unclearChoices: {},
    extraCheck: () => ({}),
    editInForm: true,
    words: {
      reading: 'Đang tìm giá', readingNote: 'Thường mất vài giây.',
      found: 'Dấu hiệu tìm thấy', absent: 'Dấu hiệu không thấy', closed: '',
      privacy: 'Không lưu tên sản phẩm, giá hay link.', edit: 'Sửa thông tin đã nhập', sources: 'So giá',
      places: ['xem', 'nguồn giá']
    }
  };

  const PAGE_CHOICES = [['Đúng món', 'yes'], ['Sai món', 'no']];
  const EXAMPLES = 'Ví dụ: 450k, 1tr2 hoặc 1.250.000.';
  const WEB_PROBLEMS = {
    off: 'Chưa bật, vì máy chủ chưa có khóa Brave Search.',
    limit: 'Đã hết lượt tìm hôm nay.',
    error: 'Chưa tìm được, hãy thử lại sau.'
  };
  const NOTES = {
    used: 'Trang này có vẻ bán hàng cũ nên chưa tính. Nếu vẫn so được thì bấm Đúng món.',
    new: 'Trang này không ghi là hàng cũ nên chưa tính. Nếu vẫn so được thì bấm Đúng món.',
    old: 'Giá này đăng đã hơn một năm nên chưa tính. Nếu vẫn so được thì bấm Đúng món.'
  };

  let app = null;
  let last = null;             // lượt gần nhất, để không tốn lượt tìm cho cùng một món


  // Tên món mà máy đã tự điền giá nơi khác, để không dùng giá đó cho món khác.
  let filledFor = null;


  // ---------- Tra cứu và so giá ----------

  async function lookUp(view, signal) {
    if (!view.found) {
      view.found = await ShieldPayPhoneLookup.askServer('price/search', { product: view.product, kind: view.kind }, signal);
      signal.throwIfAborted();
    }
    last = view;
    return toCheck(view);
  }

  function compared(view) {
    const known = reference(view.answers.typed, view.found.posts, view.verdicts);
    return known && { ...known, ...compare(view.price, known) };
  }

  // Đúng tên trong rules.json của máy chủ.
  function toCheck(view) {
    const known = compared(view);
    const state = id => ({ state: !known ? 'unreadable' : known.level === id ? 'yes' : 'no' });
    return {
      photos: { reference: known ? 'ok' : 'missing' },
      signals: { far_below: state('far_below'), below: state('below') }
    };
  }


  // ---------- Màn hình nhập ----------

  const kindChosen = () => $('priceKind').querySelector('[aria-pressed="true"]')?.value;

  function chooseKind(kind) {
    for (const node of $('priceKind').children) node.setAttribute('aria-pressed', String(node.value === kind));
    const ticket = kind === 'ticket';
    $('marketLabel').textContent = ticket ? 'Giá gốc của hạng vé này, hoặc giá người khác đang pass' : 'Giá bạn thấy ở nơi khác (không bắt buộc)';
    $('marketHint').textContent = ticket
      ? 'Lấy giá trên trang bán vé chính thức, đừng dùng giá gốc do người bán nói.'
      : 'Cùng món, cùng số lượng, chưa tính ship. Đừng dùng giá gốc do người bán nói.';
    $('priceNote').textContent = ticket
      ? 'Vé có nhiều hạng nên máy không tự tìm giá.'
      : 'Bấm Kiểm tra, ShieldPay gửi tên sản phẩm tới Brave Search để tìm giá trên web.';
  }

  // Ghi lại máy hiểu số vừa gõ là bao nhiêu, vì "450" là 450 nghìn.
  function showRead(input, output, read) {
    const text = $(input).value.trim();
    const amounts = text && read(text);
    $(output).hidden = !text;
    $(output).textContent = amounts ? 'Hiểu là ' + [].concat(amounts).map(money).join(' và ') + '.' : 'Chưa hiểu số này. ' + EXAMPLES;
  }

  // Đổi sang món khác thì bỏ giá máy đã điền. Giá người mua tự gõ thì giữ.
  function changeItem() {
    if (filledFor === null || $('productInput').value.trim() === filledFor && kindChosen() === last?.kind) return;
    filledFor = null;
    $('marketInput').value = '';
    refresh();
  }

  function refresh() {
    showRead('priceInput', 'priceRead', readMoney);
    showRead('marketInput', 'marketRead', readList);
  }

  // Đọc màn hình nhập, xem run trong app.js.
  function prepare() {
    const kind = kindChosen();
    const product = $('productInput').value.trim();
    const price = readMoney($('priceInput').value);
    const typed = readList($('marketInput').value);
    if (!kind) return { error: 'Hãy chọn món này là hàng mới, hàng cũ hay vé.' };
    if (!/\p{L}{2}/u.test(product)) return { error: 'Hãy nhập tên sản phẩm.' };
    if (!price) return { error: 'Hãy nhập giá người bán đưa ra. ' + EXAMPLES };
    if (!typed) return { error: 'Chưa hiểu giá bạn thấy ở nơi khác. ' + EXAMPLES };
    const same = last?.product === product && last.kind === kind ? last : null;
    const view = {
      product, kind, price,
      found: kind === 'ticket' ? { status: 'ticket', posts: [] } : same?.found.status === 'ok' ? same.found : null,
      verdicts: { ...same?.verdicts }, more: false, answers: { typed }, marketText: $('marketInput').value
    };
    const ask = asker(view, toCheck);
    return {
      method: {
        ...METHOD,
        // Tên này nằm trong lời sao chép, nên không để lộ số điện thoại hay số tài khoản lỡ dán kèm.
        tag: product.replace(/\d(?:[\s._/(),:|+*–-]{0,4}\d){9,}/g, '...'),
        places: () => [...(kind === 'ticket' ? [] : [['web', view.found.status === 'ok']]), ...(view.answers.typed.length ? [['giá bạn nhập', true]] : [])],
        remark: () => compared(view)?.sure === false ? 'Giá trên web do máy tự chọn, hãy xem lại ở dưới.' : '',
        sources: () => sources(view, ask),
        saved: () => saved(view)
      },
      target: `${product} · ${money(price)}`,
      data: signal => lookUp(view, signal),
      shots: {},
      remind: kind === 'ticket' && !typed.length
        ? 'Chưa có giá để so. Hãy nhập giá gốc của hạng vé này, hoặc bấm Kiểm tra lần nữa để bỏ qua.' : ''
    };
  }

  // Giá đã dùng để so và trang của các giá đó, để giữ lại khi người mua bấm Lưu hồ sơ.
  function saved(view) {
    const known = compared(view);
    return {
      facts: known ? [['Giá tham khảo', money(known.middle)]] : [],
      links: (known?.pages || []).map(({ url, title, price }) => ({ url, title: `${title} · ${money(price)}` }))
    };
  }


  // ---------- Hộp so giá dưới kết quả ----------

  function sources(view, ask) {
    const known = compared(view);
    return [
      comparison(view, known),
      typedPlace(view, ask),
      ...question(view, known),
      ...(view.kind === 'ticket' ? [] : [webPlace(view, known, ask)]),
      more(view)
    ];
  }

  function comparison(view, known) {
    if (!known) return place('Chưa có giá để so', 'Thêm một giá bạn thấy ở nơi khác thì máy chấm ngay.');
    const { middle, percent, prices, sure } = known;
    const said = percent > 0 ? `Người bán này rẻ hơn ${percent}%.` : percent < 0 ? `Người bán này đắt hơn ${-percent}%.` : 'Hai giá gần như bằng nhau.';
    const doubts = [
      sure ? '' : 'Giá nơi khác do máy tự chọn nên có thể nhầm món, hãy xem lại ở dưới.',
      percent >= 90 ? 'Rẻ đến mức này thì xem lại có gõ thiếu số 0 không, hay đây chỉ là tiền cọc.' : ''
    ].filter(Boolean);
    const bars = el('div', 'pricebars');
    const top = Math.max(view.price, middle);
    for (const [label, amount] of [['Người bán', view.price], [prices.length > 1 ? `Giá giữa của ${prices.length} nơi khác` : 'Nơi khác', middle]]) {
      const bar = el('i');
      bar.style.width = Math.max(1, amount / top * 100) + '%';
      bars.append(el('span', '', label), el('b', '', money(amount)), bar);
    }
    return place(said, doubts.join(' '), '', [bars]);
  }

  // Thêm hay bỏ giá dưới kết quả thì ô ở màn hình nhập đổi theo, trừ khi người mua đã sửa màn hình đó cho lượt khác.
  async function changeTyped(view, ask, change) {
    await ask.answer('typed', change);
    if ($('marketInput').value !== view.marketText || $('productInput').value.trim() !== view.product || kindChosen() !== view.kind) return;
    filledFor = view.product;
    view.marketText = $('marketInput').value = view.answers.typed.map(money).join('; ');
    refresh();
  }

  function typedPlace(view, ask) {
    const rows = view.answers.typed.map(price => {
      const row = el('div', 'typedprice');
      const remove = button('textbtn', 'Bỏ', () => changeTyped(view, ask, typed => typed.filter((_, i) => i !== typed.indexOf(price))));
      remove.setAttribute('aria-label', 'Bỏ giá ' + money(price));
      row.append(el('span', '', money(price)), remove);
      return row;
    });
    const form = el('form', 'inputwrap');
    const input = el('input');
    input.type = 'text';
    input.placeholder = 'Ví dụ: 450k';
    input.autocomplete = 'off';
    input.dataset.answer = 'typed';
    input.setAttribute('aria-label', 'Giá bạn thấy ở nơi khác');
    form.append(input, el('button', 'pastebtn', 'Thêm'));
    form.addEventListener('submit', event => {
      event.preventDefault();
      const prices = readList(input.value);
      if (!prices?.length) return app.toast('Chưa hiểu giá này. ' + EXAMPLES);
      changeTyped(view, ask, typed => [...typed, ...prices]);
    });
    const hint = view.kind === 'ticket' ? 'Cùng hạng vé, trên trang bán vé hoặc người khác đang pass.' : 'Cùng món, cùng tình trạng, cùng số lượng, chưa tính ship.';
    return place('Giá bạn thấy ở nơi khác', hint, '', [...rows, form]);
  }

  function webPlace(view, known, ask) {
    const { status, posts } = view.found;
    const text = WEB_PROBLEMS[status]
      || (!posts.length ? 'Không thấy trang nào ghi giá của món này.'
        : known?.sure ? 'Đang so với giá bạn thêm hoặc đã bấm Đúng món. Trang chưa bấm thì không tính.'
        : known ? 'Máy chỉ đọc đoạn trích. Mở xem rồi bấm Đúng món hoặc Sai món.'
        : 'Mấy giá này còn ít hoặc chênh nhau quá nhiều nên máy chưa tự so. Hãy bấm Đúng món ở trang so được.');
    return place('Tìm trên web', text, '', posts.map(post => postRow({ ...post, text: `${money(post.price)} · ${post.site}` },
      view.verdicts[post.url], ask.judge, view.verdicts[post.url] ? '' : NOTES[post.note], '', PAGE_CHOICES)));
  }

  // Câu soạn sẵn: giá rẻ thì hỏi người bán, chưa có giá thì hỏi trong nhóm.
  function question(view, known) {
    const ticket = view.kind === 'ticket';
    const [title, text] = !known
      ? ['Hỏi giá trong nhóm', `Cho mình hỏi ${view.product} giờ pass tầm bao nhiêu là hợp lý ạ?`]
      : known.level
        ? ['Hỏi người bán', `Bạn ơi, mình thấy giá này rẻ hơn chỗ khác, bạn cho mình biết lý do với. ${ticket
          ? 'Bạn quay giúp mình video mở đơn mua vé, che mã vé lại, có tên mình và ngày hôm nay trên giấy nhé.'
          : 'Bạn quay giúp mình video món đồ cạnh tờ giấy ghi tên mình và ngày hôm nay nhé.'}`]
        : [];
    if (!title) return [];
    const copy = button('secondary', 'Chép câu này', async () => {
      try {
        await navigator.clipboard.writeText(text);
        app.toast('Đã chép.');
      } catch (e) {
        app.toast('Chưa chép được, hãy bôi đen rồi chép.');
      }
    });
    return [place(title, text, '', [copy])];
  }

  function more(view) {
    const said = encodeURIComponent(view.product);
    const google = q => ['Google', 'https://www.google.com/search?q=' + encodeURIComponent(q)];
    const shopee = ['Shopee', 'https://shopee.vn/search?keyword=' + said];
    const pages = {
      new: [shopee, google(`${view.product} giá`)],
      used: [['Chợ Tốt', 'https://www.chotot.com/mua-ban?q=' + said], shopee, google(`${view.product} cũ giá`)],
      ticket: [google(`giá vé ${view.product}`)]
    }[view.kind];
    const box = el('details', 'moreslots');
    box.open = view.more;
    box.addEventListener('toggle', () => { view.more = box.open; });
    const links = el('div', 'pricelinks');
    links.append(...pages.map(([name, url]) => link(url, name)));
    box.append(el('summary', '', 'Tự xem giá ở nơi khác (không bắt buộc)'), links);
    return box;
  }


  // ---------- Khởi động ----------

  // Các ô chữ đã được app.js xóa.
  const filled = () => ['productInput', 'priceInput', 'marketInput'].some(id => $(id).value.trim());

  function reset() {
    last = filledFor = null;
    chooseKind(undefined);
    refresh();
  }

  function init(functions) {
    app = functions;
    for (const node of $('priceKind').children) node.addEventListener('click', () => {
      chooseKind(node.value);
      changeItem();
    });
    for (const id of ['priceInput', 'marketInput']) $(id).addEventListener('input', refresh);
    $('marketInput').addEventListener('input', () => { filledFor = null; });
    $('productInput').addEventListener('input', changeItem);
    reset();
  }

  return {
    init, prepare, filled, reset,
    scoring: 'Riêng mục Giá không bao giờ ra đỏ. Xanh: dưới 20 điểm và có giá ở nơi khác để so. Chưa có giá để so thì đèn không sáng.'
  };
})();
