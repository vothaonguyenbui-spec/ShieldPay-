'use strict';
/* Khung chat của Shieldy: tra số, đọc tin nhắn, quét ảnh và hiện câu trả lời.
   Câu hỏi và đáp án ở lessons.js, cách hiểu câu ở language.js và shieldy-brain.js, hình dáng ở shieldy-character.js. */

class Shieldy {
  static DEFAULT_CHIPS = [
    { label: 'Tôi bị lừa', say: 'Tôi bị lừa rồi' },
    { label: 'Đang bị giục cọc', say: 'Người bán giục chuyển cọc gấp' },
    { label: 'Kiểm tra số tài khoản', say: 'Kiểm tra số tài khoản' },
    { label: 'Cách dùng', say: 'Cách dùng ShieldPay' }
  ];
  /** Nơi Shieldy đưa bạn tới: [cụm không dấu, trang, tên hiện ra]. */
  static PLACES = [
    ['kiem tra', 'kiem-tra', 'Kiểm tra'], ['giao dich', 'giao-dich', 'Giao dịch'], ['canh bao', 'canh-bao', 'Cảnh báo'], ['tin tuc', 'canh-bao', 'Cảnh báo'],
    ['huong dan', 'huong-dan', 'Hướng dẫn'], ['da luu', 'da-luu', 'Hồ sơ đã lưu'], ['sos', 'scam-sos', 'Scam SOS'], ['don trinh bao', 'scam-sos', 'Scam SOS'],
    ['tien ich', 'huong-dan-tien-ich', 'Tiện ích'], ['dang ky', 'dang-ky', 'Đăng ký'], ['dang nhap', 'dang-nhap', 'Đăng nhập']
  ];

  seenImages = [];     /* dấu vân tay các ảnh đã gửi trong phiên */
  botOpened = false;
  asked = '';          /* câu khách vừa hỏi, để ghi lại nếu trả lời chưa đúng */

  /** Shieldy chỉ học khi khách mở chat lần đầu, để trang mở nhanh. */
  get brain() { return this.mind ||= new ShieldyBrain(SP.LESSONS, SP.questions); }

  constructor() {
    document.addEventListener('click', (e) => {
      /* Mọi phần tử có data-go sẽ chuyển trang */
      var target = e.target.closest('[data-go]');
      if (target) {
        e.preventDefault();
        Ui.go(target.dataset.go);
      }

      /* Nút Hiện / Ẩn mật khẩu */
      var toggle = e.target.closest('[data-toggle]');
      if (toggle) {
        var input = Ui.$(toggle.dataset.toggle);
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.textContent = show ? 'Ẩn' : 'Hiện';
      }
    });

    SP.dealFlow.initDeal();

    this.initBot();

    SP.account.updateAuthUI();
  }

  botAdd(kind, html) {
    var box = Ui.$('botMsgs');
    var el = document.createElement('div');

    el.className = 'msg is-' + kind;
    el.innerHTML = html;
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
    return el;
  }

  botTyping(on) {
    if (on) { SP.cast.react('think', null, 60000); }

    var old = Ui.$('botTyping');
    if (old) { old.remove(); }

    if (on) {
      var el = this.botAdd('bot', '<span class="dots"><span></span><span></span><span></span></span>');
      el.id = 'botTyping';
    }
  }

  /* Nút gợi ý: mỗi nút hoặc gửi một câu hỏi, hoặc chạy một hành động */
  botChips(list) {
    var box = Ui.$('botChips');
    box.innerHTML = '';

    (list || Shieldy.DEFAULT_CHIPS).forEach((chip) => {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = chip.label;

      btn.addEventListener('click', () => {
        if (chip.run) { chip.run(); } else { this.botAsk(chip.say); }
      });

      box.appendChild(btn);
    });
  }

  botReply(html, chips, delay, mood) {
    this.botTyping(true);
    this.setAway(true);

    this.replyTimer = setTimeout(() => {
      this.botTyping(false);
      const msg = this.botAdd('bot', html);
      this.botChips(chips);
      msg.scrollIntoView({ block: 'nearest' });
      SP.cast.react(mood || 'happy');
    }, delay || 650);
  }

  botAsk(text) {
    this.botAdd('me', Words.esc(text));
    this.previous = this.asked;
    this.previousLesson = this.brain.last;
    const reply = this.answer(text);
    this.botReply(reply.html, reply.chips, 700, reply.mood);
  }

  has(p, words) {
    return words.some((w) => { return p.indexOf(w) > -1; });
  }

  listHtml(items) {
    return '<ul><li>' + items.join('</li><li>') + '</li></ul>';
  }

  /* ----- Tra cứu số tài khoản, số điện thoại, tài khoản người bán ----- */
  lookupNumber(num) {
    var rs = SP.book.reports.filter((r) => { return r.account === num || r.phone === num; });

    if (!rs.length) {
      return 'Số <b>' + Words.esc(num) + '</b>: chưa thấy trong báo cáo. Điều này không có nghĩa là an toàn.';
    }

    var loss = rs.reduce((sum, r) => { return sum + r.loss; }, 0);
    return 'Số <b>' + Words.esc(num) + '</b> xuất hiện trong <b>' + rs.length + ' vụ việc</b> (' +
      rs.slice(0, 3).map((r) => { return r.id; }).join(', ') + (rs.length > 3 ? '...' : '') +
      '), thiệt hại ước tính ' + Words.vnd(loss) + '. Bạn nên tránh chuyển tiền cho số này.';
  }

  lookupSeller(handle) {
    var key = Words.sellerKey(handle);
    var s = SP.book.sellers[key];
    var rs = SP.book.reports.filter((r) => { return r.seller === key; });

    if (!s && !rs.length) {
      return '<b>@' + Words.esc(key) + '</b>: chưa có dữ liệu trên ShieldPay. Người bán mới nên được kiểm tra kỹ hơn.';
    }

    s = s || { completed: 0, buyers: 0, unresolved: 0 };
    var rate = ReportBook.rateOf(s);
    return '<b>@' + Words.esc(key) + '</b>: ' + s.completed + ' giao dịch hoàn thành, ' + s.buyers + ' người mua khác nhau, ' +
      s.unresolved + ' vụ chưa giải quyết' + (rate === null ? '' : ', tỷ lệ hoàn thành ' + rate + '%') +
      (rs.length ? '. Có ' + rs.length + ' vụ bị báo cáo liên quan.' : '.');
  }

  /* ----- Bộ trả lời theo luật ----- */
  stepHelp(step) {
    var text = {
      1: 'Bước 1 là nhập thông tin người bán và sản phẩm. Các ô có dấu * là bắt buộc.',
      2: 'Bước 2 chấm điểm rủi ro. Mỗi dòng là một phép tính cộng hoặc trừ điểm, tổng điểm càng cao càng đáng ngại. Bấm <b>Lưu hồ sơ</b> để đi tiếp.',
      3: 'Bước 3 lưu hồ sơ. Nếu bạn đã chuyển khoản, hãy nhập số tiền và thời điểm chuyển để các bước sau tính đúng hạn giao hàng.',
      4: 'Bước 4 là xác nhận kết quả: nhận đúng hàng thì ghi vào lịch sử người bán, có sự cố thì chuyển sang Scam SOS.',
      5: 'Bước 5 tạo hồ sơ sự việc, tính độ khẩn cấp theo số giờ từ lúc chuyển tiền và cho bạn bản tóm tắt để gửi ngân hàng hoặc cơ quan chức năng.',
      6: 'Bước 6 tìm các vụ việc trùng số tài khoản, số điện thoại hoặc tài khoản người bán để xem có nhiều nạn nhân cùng gặp một đối tượng không.'
    };
    return text[step];
  }

  isReported(nums, handles) {
    return SP.book.reports.some((r) => nums.includes(r.account) || nums.includes(r.phone) || handles.some((h) => Words.sellerKey(h) === r.seller));
  }

  /** Tin nhắn dài dán vào: tìm cụm thúc ép và số đã bị báo cáo. */
  readMessage(raw) {
    if (raw.length < 60) { return null; }
    const words = SP.advisor.pressure(raw);
    if (words.length < 2 && !/\d{8}/.test(raw.replace(/[\s.\-]/g, ''))) { return null; }
    const f = this.analyzeText(raw);
    const nums = [...f.accounts, ...f.phones];
    if (!words.length && !nums.length) { return null; }
    const out = [];
    if (words.length) { out.push('Mình thấy <b>' + words.length + ' cụm đáng chú ý</b>: ' + Words.esc(words.join(', ')) + '.'); }
    nums.slice(0, 2).forEach((n) => { out.push(this.lookupNumber(n)); });
    out.push(words.length > 1 ? '<b>Khoan chuyển tiền.</b> Xin ảnh hàng chụp hôm nay hoặc đề nghị COD.' : 'Hỏi thêm rồi hãy chuyển nhé.');
    return { html: out.join('<br><br>'), chips: [this.fillDealChip(f, raw), { label: 'Tôi lỡ chuyển rồi', say: 'Tôi nghi bị lừa tiền' }], mood: words.length > 1 || this.isReported(nums, []) ? 'alert' : 'think' };
  }

  fillDealChip(found, text) {
    return {
      label: 'Chấm điểm giao dịch',
      run: () => {
        SP.go('giao-dich');
        SP.dealFlow.showStep(1);
        if (found.accounts[0]) { Ui.$('dAcc').value = found.accounts[0]; }
        if (found.phones[0]) { Ui.$('dPhone').value = found.phones[0].replace(/^84/, '0'); }
        Ui.$('dChat').value = text.trim().slice(0, 600);
        this.botReply('Đã điền giúp bạn. Bạn nhập nốt các ô còn thiếu nhé.', null, 400);
      }
    };
  }

  guideTo(p) {
    if (p.split(' ').length > 6 || !/^(mo|vao|den|toi|xem|dua toi|di toi|chuyen toi|cho toi xem)\b/.test(p)) { return null; }
    const place = Shieldy.PLACES.find(([words]) => p.includes(words));
    if (!place) { return null; }
    SP.go(place[1]);
    return { html: 'Mình đưa bạn tới trang <b>' + place[2] + '</b> rồi đó.', chips: null };
  }

  /** Số tài khoản, số điện thoại trong câu; bỏ qua số tiền như 10.000.000. */
  static numbersIn(raw) {
    const text = raw.replace(/\d{1,3}([.,]\d{3})+(?!\d)/g, ' ').replace(/\d+\s*(đ|vnđ|vnd|k|tr|triệu|nghìn|ngàn)(?!\p{L})/giu, ' ');
    return (text.match(/\d[\d\s.\-]{6,20}\d/g) || []).map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 8 && n.length <= 19);
  }

  answer(raw) {
    const p = Words.plain(raw);
    this.asked = raw;
    const special = this.guideTo(p);
    if (special) { return special; }

    const idea = this.brain.think(raw);
    const urgent = idea.do === 'answer' && ['khung-hoang', 'bi-lua', 'lo-otp', 'bi-de-doa'].includes(idea.lesson.id);
    if (urgent || idea.do === 'note') { return this.speak(idea, raw); }

    const pasted = this.readMessage(raw);
    if (pasted) { return pasted; }

    const nums = Shieldy.numbersIn(raw).slice(0, 2);
    const handles = (raw.match(/@[\w.]+/g) || []).slice(0, 2);
    if (nums.length || handles.length) {
      const found = [...nums.map((n) => this.lookupNumber(n)), ...handles.map((h) => this.lookupSeller(h))];
      return {
        html: found.join('<br><br>'),
        chips: [this.fillDealChip(this.analyzeText(raw), raw), this.askChip(this.isReported(nums, handles) ? 'bao-o-dau' : 'khong-co-bao-cao')],
        mood: this.isReported(nums, handles) ? 'alert' : 'think'
      };
    }
    return this.speak(idea, raw);
  }

  /* ----- Biến quyết định của bộ não thành câu trả lời ----- */
  speak(idea, raw) {
    switch (idea.do) {
      case 'answer': return idea.paid ? this.paidFirst(idea.lesson) : this.tell(idea.lesson, raw);
      case 'paid': return this.emergency();
      case 'safe': return { html: 'Vậy là còn kịp. Khoan chuyển, mình kiểm tra trước nhé.', chips: [{ label: 'Kiểm tra người bán', run: () => { SP.go('kiem-tra'); } }, this.askChip('mua-an-toan')], mood: 'happy' };
      case 'more': return this.tellMore(idea.lesson);
      case 'note': SP.questions.add('gop-y', raw); return { html: 'Cảm ơn bạn. ' + this.notedText(), chips: null, mood: 'love' };
      case 'ask': return this.askBack('Ý bạn là việc nào?', idea.options, raw);
      default: return this.lost(idea, raw);
    }
  }

  askChip(id) { const l = this.brain.find(id); return { label: l.name, run: () => { this.botAdd('me', Words.esc(l.name)); this.say(this.speak(this.brain.answer(id, l.name), l.name)); } }; }
  goChip([label, route]) { return { label, run: () => { SP.go(route); } }; }
  wrongChip(raw, lesson) { return { label: 'Chưa đúng ý', run: () => { this.botAdd('me', 'Chưa đúng ý'); this.say(this.wrong(raw, lesson)); } }; }
  say(r) { this.botReply(r.html, r.chips, 500, r.mood); }

  notedText() { return SP.questions.online ? 'Mình đã gửi cho đội ngũ.' : 'Mình đã ghi lại.'; }

  tell(lesson, raw) {
    const own = lesson.run && lesson.run !== 'logAndReply' ? this[lesson.run](raw) : null;
    if (own) { return own; }
    if (lesson.run === 'logAndReply') { SP.questions.add('gop-y', raw, lesson.id); }
    const chips = [...(lesson.go || []).map((g) => this.goChip(g)), ...(lesson.next || []).map((id) => this.askChip(id))];
    const asks = this.brain.waiting === 'paid';
    if (asks) { chips.unshift({ label: 'Tôi chuyển rồi', say: 'Tôi chuyển tiền rồi' }, { label: 'Chưa chuyển', say: 'Chưa chuyển' }); }
    if (!ShieldyBrain.CHAT.includes(lesson.id)) { chips.push(this.wrongChip(raw, lesson)); }
    return {
      html: lesson.reply.replace('{ghi}', this.notedText()) + (lesson.list ? this.listHtml(lesson.list) : '') + (asks ? '<p>Bạn đã chuyển tiền chưa?</p>' : ''),
      chips: ShieldyBrain.CHAT.includes(lesson.id) && !chips.length ? null : chips, mood: lesson.mood
    };
  }

  tellMore(lesson) {
    const chips = [...(lesson.go || []).map((g) => this.goChip(g)), ...(lesson.next || []).map((id) => this.askChip(id))];
    return { html: lesson.more || 'Phần này mình biết tới đó thôi. Bạn hỏi cụ thể hơn, hoặc bấm nút bên dưới nhé.', chips: chips.length ? chips : null, mood: 'think' };
  }

  /** Đang hỏi về một chiêu lừa nhưng tiền đã đi rồi: việc gấp trước, tìm hiểu sau. */
  paidFirst(lesson) {
    const r = this.emergency();
    return { ...r, html: 'Bạn đã chuyển tiền rồi, nên làm việc này trước.<br>' + r.html, chips: [...r.chips, { ...this.askChip(lesson.id) }] };
  }

  /** Hỏi lại khi chưa chắc. Khách chọn thì Shieldy nhớ luôn câu đó thuộc bài nào. */
  askBack(html, options, raw) {
    const pick = (l) => ({
      label: l.name,
      run: () => {
        SP.questions.add('chon-y', raw, l.id);
        this.brain.model.teach(QuestionBox.mask(raw), l.id);
        this.botAdd('me', Words.esc(l.name));
        this.say(this.speak(this.brain.answer(l.id, raw), raw));
      }
    });
    return {
      html, mood: 'think',
      chips: [...options.map(pick), { label: 'Không phải', run: () => { this.botAdd('me', 'Không phải'); this.brain.misses++; this.say(this.lost({ again: this.brain.misses > 1 }, raw)); } }]
    };
  }

  /** Câu chưa học: nhận là chưa biết, ghi lại, và vẫn đưa một việc an toàn để làm. */
  lost(idea, raw) {
    SP.questions.add('chua-biet', raw);
    const safe = idea.money ? '<br><br>Nếu liên quan tới tiền: chưa chuyển thì <b>khoan chuyển</b>, lỡ chuyển rồi thì <b>gọi ngân hàng ngay</b>.' : '';
    return idea.again
      ? { html: 'Mình vẫn chưa hiểu, xin lỗi bạn. ' + this.notedText() + safe + '<br><br>Việc gấp thì bạn gọi ngân hàng, hoặc 113 nếu đang bị đe dọa.', chips: [this.goChip(['Mở Scam SOS', 'scam-sos']), this.goChip(['Xem hướng dẫn', 'huong-dan']), this.askChip('gop-y')], mood: 'worry' }
      : { html: 'Câu này mình chưa được học. ' + this.notedText() + ' Bạn nói cách khác giúp mình nhé.' + safe, chips: null, mood: 'dizzy' };
  }

  wrong(raw, lesson) {
    SP.questions.add('chua-dung', raw, lesson ? lesson.id : '');
    return this.askBack('Xin lỗi, mình hiểu nhầm. Ý bạn là việc nào?', this.brain.others(raw, lesson), raw);
  }

  /* ----- Câu trả lời cần tính toán: tên hàm nằm ở trường `run` của bài học ----- */
  emergency() {
    const deal = SP.dealFlow.deal;
    return {
      html: 'Bình tĩnh nhé, làm lần lượt:' + this.listHtml(['<b>Gọi ngân hàng ngay</b>, số ở mặt sau thẻ', 'Không chuyển thêm, không đưa OTP cho ai', 'Giữ biên lai, tin nhắn, số tài khoản', '<b>Trình báo công an</b> gần nhất']) +
        (deal && deal.paid ? 'Giao dịch bạn đang lưu đã chuyển <b>' + Words.vnd(deal.paidAmount) + '</b>.' : ''),
      chips: [this.goChip(['Mở Scam SOS', 'scam-sos']), this.askChip('ngan-hang-lam-gi'), this.askChip('lay-lai-tien'), this.askChip('bao-o-dau')], mood: 'worry'
    };
  }

  comfort() {
    return {
      html: 'Mình rất tiếc vì bạn đang phải chịu chuyện này. Dù chuyện gì đã xảy ra, <b>bạn quan trọng hơn mọi khoản tiền</b>. Bạn đừng ở một mình lúc này nhé.' + this.listHtml([
        'Gọi ngay cho một người bạn tin', 'Đang nguy hiểm: gọi <b>115</b> hoặc tới bệnh viện gần nhất', 'Đường dây Ngày Mai: <a href="tel:0963061414"><b>096 306 1414</b></a>, 13:00 đến 20:30, thứ Tư tới Chủ nhật'
      ]) + 'Mọi chuyện có thể xử lý từng bước, và bạn không phải làm một mình.',
      chips: [this.askChip('bi-lua')], mood: 'worry'
    };
  }

  hello() { return { html: 'Chào bạn! Bạn đang định mua gì, hay cần mình kiểm tra số tài khoản nào?', chips: null, mood: 'happy' }; }

  notHelpful() { return this.wrong(this.previous || this.asked, this.previousLesson); }

  currentStep() {
    return { html: SP.current() === 'giao-dich' ? this.stepHelp(SP.dealFlow.curStep) : 'Bạn đang xem trang nào, bấm vào ô nào? Nếu là trang Giao dịch thì mở trang đó rồi hỏi lại, mình chỉ từng bước.', chips: [this.askChip('cach-dung'), this.askChip('sau-buoc')], mood: 'think' };
  }

  lateDelivery() {
    const deal = SP.dealFlow.deal;
    const late = deal && deal.paid && deal.deadline < new Date();
    return {
      html: (deal && deal.paid ? (late ? 'Giao dịch của bạn <b>đã quá hẹn</b> từ ' : 'Theo giao dịch bạn lưu, hạn giao là ') + Words.fmtDate(deal.deadline) + '.' : 'Trễ hẹn chưa chắc là lừa, nhưng đừng chờ mãi.') +
        this.listHtml(['Xin mã vận đơn, tự tra trên web hãng vận chuyển', 'Hẹn một ngày cuối, ghi bằng tin nhắn', 'Họ im lặng hoặc chặn bạn thì trình báo']),
      chips: [this.askChip('bi-lua'), this.askChip('bang-chung')], mood: 'worry'
    };
  }

  explainScore() {
    const risk = SP.dealFlow.deal && SP.dealFlow.deal.risk;
    if (risk) {
      const top = risk.items.filter((it) => it.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
      return {
        html: 'Giao dịch của bạn đang có <b>' + risk.score + '/100</b>' + (top.length ? '. Cộng nhiều nhất:' + this.listHtml(top.map((it) => Words.esc(it.label) + ' (+' + it.pts + '): ' + Words.esc(it.calc))) : '. Chưa có yếu tố nào cộng điểm.'),
        chips: [this.askChip('muc-diem')], mood: 'think'
      };
    }
    return {
      html: 'Điểm từ 0 đến 100, cộng từ những dấu hiệu như:' + this.listHtml(['Tài khoản bán mới lập: tới +20', 'Trả trước toàn bộ: +15', 'Rẻ hơn thị trường: tới +25', 'Tên tài khoản khác tên người bán: +10', 'Lời thúc ép: tới +15', 'Đã bị báo cáo: tới +36']) + 'Người bán có lịch sử tốt thì được trừ điểm.',
      chips: [this.goChip(['Chấm điểm giao dịch', 'giao-dich']), this.askChip('muc-diem')], mood: 'think'
    };
  }

  /* ----- Quét ảnh ----- */
  loadImage(url) {
    return new Promise((resolve, reject) => {
      var img = new Image();
      img.onload = () => { resolve(img); };
      img.onerror = reject;
      img.src = url;
    });
  }

  /* Dấu vân tay ảnh (dHash 64 bit): hai ảnh giống nhau cho dãy bit gần giống nhau */
  imageHash(img) {
    var canvas = document.createElement('canvas');
    canvas.width = 9;
    canvas.height = 8;

    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 9, 8);
    var d = ctx.getImageData(0, 0, 9, 8).data;
    var bits = '';

    for (var y = 0; y < 8; y++) {
      for (var x = 0; x < 8; x++) {
        var i = (y * 9 + x) * 4;
        var j = i + 4;
        var g1 = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        var g2 = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114;
        bits += g1 > g2 ? '1' : '0';
      }
    }
    return bits;
  }

  bitsToHex(bits) {
    var hex = '';
    for (var i = 0; i < 64; i += 4) { hex += parseInt(bits.substr(i, 4), 2).toString(16); }
    return hex.toUpperCase();
  }

  hamming(a, b) {
    var n = 0;
    for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) { n++; } }
    return n;
  }

  /* Đọc chữ trong ảnh bằng Tesseract.js (tải từ cdnjs, cần internet) */
  runOcr(file) {
    return new Promise((resolve, reject) => {
      var timer = setTimeout(() => { reject(new Error('timeout')); }, 60000);

      const recognize = () => {
        window.Tesseract.recognize(file, 'eng').then((res) => {
          clearTimeout(timer);
          resolve(res.data.text || '');
        }, (err) => {
          clearTimeout(timer);
          reject(err);
        });
      };

      if (window.Tesseract) { recognize(); return; }

      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.1/tesseract.min.js';
      s.onload = recognize;
      s.onerror = () => { clearTimeout(timer); reject(new Error('load')); };
      document.head.appendChild(s);
    });
  }

  analyzeText(text) {
    var found = { accounts: [], phones: [], amounts: [], words: [] };
    var seen = {};

    (text.match(/\d(?: ?\d){7,18}/g) || []).forEach((m) => {
      var n = m.replace(/\s/g, '');
      if (seen[n]) { return; }
      seen[n] = true;
      (/^(0|84)\d{9,10}$/.test(n) ? found.phones : found.accounts).push(n);
    });

    (text.match(/\d{1,3}(?:[.,]\d{3})+/g) || []).forEach((m) => {
      var v = Number(m.replace(/[.,]/g, ''));
      if (v >= 10000) { found.amounts.push(v); }
    });

    var pt = Words.plain(text);
    ChatRule.PHRASES.forEach((k) => { if (pt.indexOf(k[0]) > -1) { found.words.push(k[1]); } });
    return found;
  }

  describeScan(info, text) {
    var parts = ['Mình đã nhận ảnh (' + info.w + '×' + info.h + ', dấu vân tay <b>' + this.bitsToHex(info.bits) + '</b>).'];
    var chips = [];

    var dup = this.seenImages.filter((s) => { return this.hamming(s, info.bits) <= 6; }).length;
    if (dup) { parts.push('Ảnh này <b>rất giống ảnh bạn đã gửi trước đó</b>. Nếu một người bán dùng cùng một ảnh cho nhiều người, đây là dấu hiệu cần lưu ý.'); }
    this.seenImages.push(info.bits);

    if (!text.trim()) {
      parts.push('Mình chưa đọc được chữ trong ảnh (cần kết nối internet để tải bộ đọc chữ, hoặc ảnh chưa đủ rõ). ' +
        'Bạn gõ lại số tài khoản, số điện thoại hoặc nội dung chat, mình sẽ kiểm tra giúp.');
      this.botAdd('bot', parts.join('<br><br>'));
      this.botChips(null);
      return;
    }

    var f = this.analyzeText(text);
    var lines = [];

    f.accounts.slice(0, 3).forEach((n) => { lines.push(this.lookupNumber(n)); });
    f.phones.slice(0, 2).forEach((n) => { lines.push(this.lookupNumber(n.replace(/^84/, '0'))); });
    if (f.amounts.length) { lines.push('Số tiền thấy trong ảnh: ' + Words.vnd(f.amounts[0]) + '.'); }
    if (f.words.length) { lines.push('Cụm từ đáng chú ý trong chat: <b>' + Words.esc(f.words.join(', ')) + '</b>. Đây thường là dấu hiệu thúc ép hoặc chuyển kênh trò chuyện.'); }

    if (!lines.length) {
      lines.push('Mình đọc được chữ nhưng chưa thấy số tài khoản, số điện thoại hay cụm từ đáng chú ý nào.');
    } else {
      parts.push('Mình đọc được:' + this.listHtml(lines));
    }
    if (lines.length === 1 && !f.accounts.length && !f.phones.length && !f.words.length && !f.amounts.length) { parts.push(lines[0]); }

    if (f.accounts.length || f.phones.length) {
      chips.push({
        label: 'Điền vào Bước 1',
        run: () => {
          if (f.accounts[0]) { Ui.$('dAcc').value = f.accounts[0]; }
          if (f.phones[0]) { Ui.$('dPhone').value = f.phones[0].replace(/^84/, '0'); }
          Ui.$('dChat').value = text.trim().slice(0, 600);
          Ui.go('deal');
          SP.dealFlow.showStep(1);
          this.botReply('Đã điền vào Bước 1. Bạn bổ sung các ô còn thiếu rồi bấm <b>Kiểm tra rủi ro</b>.', null, 400);
        }
      });
    }
    chips.push({ label: 'Tôi nghi bị lừa', say: 'Tôi nghi bị lừa tiền' });

    this.botAdd('bot', parts.join('<br><br>'));
    this.botChips(chips);
  }

  scanImage(file) {
    if (!file) { return; }

    if (file.type.indexOf('image/') !== 0) {
      this.botAdd('bot', 'Mình chỉ quét được tệp ảnh thôi.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      this.botAdd('bot', 'Ảnh lớn quá (tối đa 6 MB). Bạn thử ảnh nhỏ hơn nhé.');
      return;
    }

    var url = URL.createObjectURL(file);
    this.setAway(true);
    this.botAdd('me', '<img src="' + url + '" alt="Ảnh đã gửi">');
    this.botTyping(true);

    this.loadImage(url).then((img) => {
      var info = { w: img.naturalWidth, h: img.naturalHeight, bits: this.imageHash(img) };

      this.botAdd('bot', 'Đang đọc chữ trong ảnh, lần đầu có thể mất vài chục giây...');

      return this.runOcr(file).then(
        (text) => { return { info: info, text: text }; },
        () => { return { info: info, text: '' }; }
      );
    }).then((r) => {
      this.botTyping(false);
      this.describeScan(r.info, r.text);
    }).catch(() => {
      this.botTyping(false);
      this.botAdd('bot', 'Mình không mở được ảnh này. Bạn thử ảnh khác nhé.');
    });
  }

  /** Nút Quay lại chỉ hiện khi khách đã rời màn hình chính của chat. */
  setAway(on) { Ui.$('botBack').hidden = !on; }

  /** Màn hình chính của chat: lời chào và các nút gợi ý, cuộc trò chuyện cũ được dọn đi. */
  goHome() {
    clearTimeout(this.replyTimer);
    Ui.$('botMsgs').textContent = '';
    this.asked = '';
    this.brain.reset();
    this.setAway(false);
    this.botAdd('bot', 'Chào bạn! Dán số tài khoản, gửi ảnh chat, hoặc hỏi mình bất cứ điều gì về mua hàng an toàn.');
    this.botChips(null);
    SP.cast.react('happy');
  }

  /* ----- Khởi tạo trợ lý ----- */
  initBot() {
    const toggle = (open) => {
      Ui.$('botPanel').hidden = !open;
      Ui.$('bot').classList.toggle('isOpen', open);
      Ui.$('botBubble').hidden = true;

      if (open && !this.botOpened) {
        this.botOpened = true;
        this.goHome();
      }
    };

    /* Màn hình cảm ứng: không tự mở bàn phím, để khung chat còn chỗ */
    SP.openBot = () => { toggle(true); if (!matchMedia('(pointer: coarse)').matches) { Ui.$('botText').focus(); } };

    Ui.$('botLaunch').addEventListener('click', () => { toggle(Ui.$('botPanel').hidden); });
    Ui.$('botClose').addEventListener('click', () => { toggle(false); });
    Ui.$('botBack').addEventListener('click', () => { this.goHome(); });
    Ui.$('botPanel').addEventListener('keydown', (e) => { if (e.key === 'Escape') { toggle(false); } });

    /* Khung chat phủ gần hết màn hình nhỏ, nên chuyển trang thì tự đóng */
    addEventListener('hashchange', () => { if (matchMedia('(max-width: 760px), (max-height: 680px)').matches) { toggle(false); } });

    /* Bàn phím điện thoại làm vùng nhìn thấy thấp lại: khung chat co theo để nút Đóng không bị đẩy đi */
    const view = window.visualViewport;
    if (view) {
      const fit = () => {
        Ui.$('bot').style.setProperty('--view-h', view.height + 'px');
        Ui.$('bot').style.setProperty('--view-top', view.offsetTop + 'px');
      };
      ['resize', 'scroll'].forEach((name) => view.addEventListener(name, fit));
      fit();
    }

    const send = () => {
      var box = Ui.$('botText');
      var text = box.value.trim();
      if (!text) { return; }
      box.value = '';
      this.botAsk(text);
    };

    Ui.$('botSend').addEventListener('click', send);
    Ui.$('botText').addEventListener('keydown', (e) => { if (e.key === 'Enter') { send(); } });

    Ui.$('botFile').addEventListener('change', (e) => {
      this.scanImage(e.target.files[0]);
      e.target.value = '';
    });

    document.querySelectorAll('[data-chat]').forEach((b) => b.addEventListener('click', () => SP.openBot()));

    /* Lời chào nhỏ hiện sau vài giây, tự ẩn */
    setTimeout(() => { if (!this.noticeTimer) { this.showBubble(SP.cast.lines[0], 8000); } }, 2500);
  }

  showBubble(text, ms) {
    if (!Ui.$('botPanel').hidden) { return; }
    clearTimeout(this.noticeTimer);
    Ui.$('botBubble').textContent = text;
    Ui.$('botBubble').hidden = false;
    this.noticeTimer = setTimeout(() => { Ui.$('botBubble').hidden = true; }, ms);
  }

  /** Các trang gọi để Shieldy phản ứng với việc vừa xảy ra. */
  notice(mood, text) {
    SP.cast.react(mood, text, 6000);
    this.showBubble(text, 6000);
  }
}

SP.shieldy = new Shieldy();
