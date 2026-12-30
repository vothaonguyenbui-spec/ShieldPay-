'use strict';
/* Giao dịch 6 bước: nhập, rủi ro, hồ sơ, kết quả, SOS, vụ liên quan. */

class DealFlow {
  deal = null;          /* giao dịch đang làm */
  reached = [];         /* reached[i] = true nếu bước i đã được mở khóa */
  curStep = 1;
  buyerSeen = {};       /* người bán nào bạn đã có giao dịch trong phiên này */
  /* ----- Bước 1 chia ba phần nhỏ, mỗi lần chỉ hiện vài ô ----- */
  part = 1;

  constructor() {
    Ui.bindForm('s1', 'dBtn', () => {
      if (this.part < 3) { this.nextPart(); return; }
      Ui.$('dError').hidden = true;

      var v = this.validateDeal();
      if (!v) { this.showPart(this.firstBadPart()); return; }

      Ui.setLoading(Ui.$('dBtn'), true, 'Đang phân tích...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('dBtn'), false, 'Kiểm tra');

        var now = new Date();
        var fileNames = [];
        Array.prototype.forEach.call(Ui.$('dFiles').files, (f) => { fileNames.push(f.name); });

        this.deal = {
          seller: v.seller, platform: Ui.$('dPlatform').value, holder: v.holder, acc: v.acc, phone: v.phone,
          age: v.age, item: v.item, price: v.price, ref: v.ref, pay: v.pay, days: v.days,
          chat: Ui.$('dChat').value.trim(), fileNames: fileNames,
          sellerKey: Words.sellerKey(v.seller),
          createdAt: now,
          deadline: new Date(now.getTime() + v.days * 86400000),
          paid: false, paidAmount: 0, paidAt: null, post: '', extraFiles: 0, fingerprint: '',
          outcome: '', reported: false, sosDone: false, sosType: ''
        };

        this.deal.id = 'SP-' + String(now.getFullYear()).slice(2) + Words.pad(now.getMonth() + 1) + Words.pad(now.getDate()) +
          '-' + Words.hash(this.deal.seller + this.deal.acc + this.deal.price + now.getTime()).slice(0, 4);
        this.deal.risk = SP.risk.assess(this.deal);

        this.reached = [false, true];   /* sửa bước 1 thì các bước sau phải tính lại */
        this.renderRisk();
        this.showStep(2);
      }, 900);
    });

    Ui.$('backTo1').addEventListener('click', () => { this.showStep(1); });

    Ui.$('toVault').addEventListener('click', () => {
      this.renderVault();
      this.showStep(3);
    });

    document.querySelectorAll('input[name="vPaid"]').forEach((radio) => {
      radio.addEventListener('change', () => { Ui.$('vPayBox').hidden = Ui.radioValue('vPaid') !== 'yes'; });
    });

    Ui.$('vAmount').addEventListener('input', () => this.updateDiff());

    Ui.$('vNow').addEventListener('click', () => { Ui.$('vTime').value = Words.localInputValue(new Date()); });

    Ui.bindForm('s3', 'vBtn', () => {
      Ui.$('vError').hidden = true;

      var paid = Ui.radioValue('vPaid');
      var ok = Ui.setError('vPaid', paid ? '' : 'Vui lòng chọn.');
      var amount = 0;
      var paidAt = null;

      if (paid === 'yes') {
        amount = Words.parseMoney(Ui.$('vAmount').value);
        paidAt = Ui.$('vTime').value ? new Date(Ui.$('vTime').value) : null;

        ok = Ui.setError('vAmount', amount >= 1000 ? '' : 'Số tiền chưa hợp lệ.') && ok;
        ok = Ui.setError('vTime', !paidAt ? 'Vui lòng chọn thời điểm chuyển khoản.' : (paidAt > new Date() ? 'Thời điểm không được ở tương lai.' : '')) && ok;
      }
      if (!ok) { return; }

      Ui.setLoading(Ui.$('vBtn'), true, 'Đang lưu hồ sơ...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('vBtn'), false, 'Lưu hồ sơ');

        this.deal.post = Ui.$('vPost').value.trim();
        this.deal.extraFiles = Ui.$('vFiles').files.length;
        this.deal.paid = paid === 'yes';
        this.deal.paidAmount = this.deal.paid ? amount : 0;
        this.deal.paidAt = this.deal.paid ? paidAt : null;

        /* Mã kiểm tra toàn vẹn: đổi bất kỳ thông tin nào thì mã này đổi theo */
        this.deal.fingerprint = Words.hash(JSON.stringify([this.deal.id, this.deal.seller, this.deal.acc, this.deal.holder, this.deal.item, this.deal.price, this.deal.days, this.deal.chat, this.deal.post, this.deal.paidAmount]));

        this.renderVault();
        this.renderHistory();
        this.showStep(4);
      }, 800);
    });

    Ui.$('backTo3').addEventListener('click', () => { this.goStep(3); });

    Ui.bindForm('outForm', 'outBtn', () => {

      var out = Ui.radioValue('outcome');
      if (!Ui.setError('outcome', out ? '' : 'Vui lòng chọn kết quả giao dịch.')) { return; }

      Ui.setLoading(Ui.$('outBtn'), true, 'Đang xác nhận...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('outBtn'), false, 'Xác nhận');

        var s = SP.book.ensureSeller(this.deal.sellerKey);
        var before = { completed: s.completed, buyers: s.buyers, unresolved: s.unresolved };
        this.deal.outcome = out;

        if (out === 'ok') {
          /* Ghi nhận vào lịch sử người bán: +1 giao dịch, +1 người mua nếu là lần đầu */
          s.completed += 1;
          if (!this.buyerSeen[this.deal.sellerKey]) { s.buyers += 1; this.buyerSeen[this.deal.sellerKey] = true; }

          var rateBefore = ReportBook.rateOf(before);
          var rateAfter = ReportBook.rateOf(s);

          Ui.$('doneText').textContent = 'Đã ghi nhận. Tỷ lệ hoàn thành: ' + (rateBefore === null ? '—' : rateBefore + '%') + ' → ' + rateAfter + '%.';

          this.renderHistory();
        } else {
          /* Có sự cố: tính vào số vụ chưa giải quyết và mở bước Scam SOS */
          s.unresolved += 1;
          this.renderSos();
          this.showStep(5);
        }
      }, 800);
    });

    Ui.$('newDeal4').addEventListener('click', () => this.resetDeal());

    Ui.$('tryProblem').addEventListener('click', () => {
      this.renderSos();
      this.showStep(5);
    });

    Ui.$('sosChecklist').addEventListener('change', () => this.updateSosProgress());

    Ui.bindForm('dealSosForm', 'sosBtn', () => {

      var type = Ui.$('sosType').value;
      if (!Ui.setError('sosType', type ? '' : 'Vui lòng chọn sự việc bạn gặp phải.')) { return; }

      Ui.setLoading(Ui.$('sosBtn'), true, 'Đang tạo hồ sơ...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('sosBtn'), false, 'Tạo hồ sơ sự việc');
        this.buildSos(type);
      }, 800);
    });

    Ui.$('dealSosCopy').addEventListener('click', () => {
      var box = Ui.$('sosSummary');
      var copied = false;

      box.select();
      try { copied = document.execCommand('copy'); } catch (err) { copied = false; }

      Ui.showStatus('dealSosCopyStatus', copied ? 'Đã sao chép.' : 'Hãy bấm Ctrl+C để sao chép.', !copied);
    });

    Ui.$('sosSend').addEventListener('click', () => {
      /* Thêm vụ việc của bạn vào dữ liệu mô phỏng để cảnh báo người mua sau */
      if (!this.deal.reported) {
        var existed = SP.book.reports.some((r) => { return r.id === this.deal.id; });

        if (!existed) {
          SP.book.reports.push({ id: this.deal.id, account: this.deal.acc, phone: this.deal.phone, seller: this.deal.sellerKey, victims: 1, loss: this.deal.paidAmount });
        }
        this.deal.reported = true;
      }

      this.renderRelated();
      this.showStep(6);
    });

    Ui.$('newDeal6').addEventListener('click', () => this.resetDeal());

    document.querySelectorAll('.picks').forEach((box) => {
      var select = Ui.$(box.dataset.for);
      Array.prototype.forEach.call(select.options, (o) => {
        if (o.value === '') { return; }
        var b = document.createElement('button');
        b.type = 'button';
        b.value = o.value;
        b.textContent = o.textContent;
        b.addEventListener('click', () => { select.value = b.value; Ui.setError(select.id, ''); this.syncPicks(); });
        box.appendChild(b);
      });
    });

    Ui.$('partNext').addEventListener('click', () => this.nextPart());

    Ui.$('partBack').addEventListener('click', () => { this.showPart(this.part - 1); });

    /* Mang thông tin từ bộ kiểm tra nhanh sang giao dịch */
    SP.toDeal = (values) => {
      this.resetDeal();
      var set = (id, val) => { if (val) { Ui.$(id).value = val; } };
      set('dSeller', values.social);
      if (/^\d+$/.test(values.bankAccount || '')) { set('dAcc', values.bankAccount); }
      if (/^[\d\s.+-]+$/.test(values.phone || '')) { set('dPhone', values.phone.replace(/[.\-]/g, '')); }
      set('dItem', values.product);
      set('dPrice', values.price);
      set('dRef', values.market);
      set('dChat', values.chat);
      Ui.go('deal');
    };
  }

  /* ----- Điều hướng giữa các bước ----- */
  renderSteps() {
    document.querySelectorAll('#steps button').forEach((btn) => {
      var i = Number(btn.dataset.s);
      btn.disabled = !this.reached[i];
      btn.classList.toggle('on', i === this.curStep);
      btn.classList.toggle('done', !!this.reached[i] && i !== this.curStep);
    });
  }

  showStep(n) {
    this.curStep = n;
    this.reached[n] = true;

    document.querySelectorAll('#page-giao-dich .step').forEach((panel) => {
      panel.classList.toggle('on', panel.id === 's' + n);
    });

    this.renderSteps();
    window.scrollTo(0, 0);
  }

  /* Mở lại một bước đã mở khóa (vẽ lại nội dung theo dữ liệu hiện có) */
  goStep(n) {
    if (n === 2) { this.renderRisk(); }
    if (n === 3) { this.renderVault(); }
    if (n === 4) { this.renderHistory(); }
    if (n === 5) { this.renderSos(); }
    if (n === 6) { this.renderRelated(); }
    this.showStep(n);
  }

  resetDeal() {
    this.deal = null;
    this.reached = [false, true];

    ['s1', 's3', 'dealSosForm', 'outForm'].forEach((id) => { Ui.$(id).reset(); });
    document.querySelectorAll('#page-giao-dich .err').forEach((el) => { el.textContent = ''; });
    document.querySelectorAll('#page-giao-dich .invalid').forEach((el) => { el.classList.remove('invalid'); });

    Ui.$('dError').hidden = true;
    Ui.$('vError').hidden = true;
    Ui.$('vPayBox').hidden = true;
    Ui.$('dealSosForm').hidden = false;
    Ui.$('sosResult').hidden = true;
    Ui.$('doneBox').hidden = true;

    this.syncPicks();
    this.showPart(1);
    this.showStep(1);
  }

  /* ----- Bước 1: Create Deal ----- */
  validateDeal() {
    var v = {
      seller: Ui.$('dSeller').value.trim(),
      holder: Ui.$('dHolder').value.trim(),
      acc: Ui.$('dAcc').value.replace(/\s/g, ''),
      phone: Words.normPhone(Ui.$('dPhone').value),
      age: Ui.$('dAge').value,
      item: Ui.$('dItem').value.trim(),
      price: Words.parseMoney(Ui.$('dPrice').value),
      refText: Ui.$('dRef').value.trim(),
      pay: Ui.$('dPay').value,
      days: Number(Ui.$('dDays').value.trim()),
      daysText: Ui.$('dDays').value.trim()
    };
    v.ref = v.refText ? Words.parseMoney(v.refText) : 0;

    var ok = Ui.setError('dSeller', v.seller.length >= 3 ? '' : 'Vui lòng nhập tài khoản mạng xã hội của người bán.');
    ok = Ui.setError('dHolder', v.holder.length >= 2 ? '' : 'Vui lòng nhập tên chủ tài khoản ngân hàng.') && ok;
    ok = Ui.setError('dAcc', /^\d{6,19}$/.test(v.acc) ? '' : 'Số tài khoản gồm 6 đến 19 chữ số.') && ok;
    ok = Ui.setError('dPhone', (!v.phone || /^0\d{9,10}$/.test(v.phone)) ? '' : 'Số điện thoại chưa hợp lệ.') && ok;
    ok = Ui.setError('dAge', v.age ? '' : 'Vui lòng chọn.') && ok;
    ok = Ui.setError('dItem', v.item.length >= 2 ? '' : 'Vui lòng nhập tên sản phẩm.') && ok;
    ok = Ui.setError('dPrice', v.price >= 1000 ? '' : 'Giá chưa hợp lệ (nhập số, tối thiểu 1.000).') && ok;
    ok = Ui.setError('dRef', (!v.refText || v.ref > 0) ? '' : 'Giá tham khảo chưa hợp lệ.') && ok;
    ok = Ui.setError('dPay', v.pay ? '' : 'Vui lòng chọn.') && ok;
    ok = Ui.setError('dDays', (/^\d+$/.test(v.daysText) && v.days >= 1 && v.days <= 60) ? '' : 'Nhập số ngày từ 1 đến 60.') && ok;

    return ok ? v : null;
  }

  /* ----- Bước 2: Risk Check ----- */
  renderRisk() {
    var d = this.deal;
    var r = d.risk;
    var lvl = { high: 'high', mid: 'medium', low: 'low' }[r.level];
    var name = { high: 'Rủi ro cao', mid: 'Cần xem kỹ', low: 'Rủi ro thấp' }[r.level];
    var say = { high: 'Dừng lại, chưa chuyển tiền.', mid: 'Làm rõ rồi hãy chuyển.', low: 'Vẫn nên lưu hồ sơ trước.' }[r.level];
    var mood = { high: 'alert', mid: 'think', low: 'happy' }[r.level];
    SP.shieldy.notice(mood, say);

    Ui.$('riskCard').className = 'scorecard lvl-' + lvl;
    Ui.$('riskSummary').textContent = d.seller + ' · ' + Words.vnd(d.price);
    Ui.$('riskScore').textContent = r.score;
    Ui.$('riskBar').style.width = r.score + '%';
    Ui.$('riskLevel').textContent = name;
    Ui.$('riskSay').textContent = say;

    var row = (it) => {
      var cls = it.pts >= 10 ? 'bad' : (it.pts > 0 ? 'warn' : 'good');
      var sign = it.pts > 0 ? '+' + it.pts : (it.pts < 0 ? '−' + Math.abs(it.pts) : '0');
      return '<li><span class="dot ' + cls + '"></span><span class="txt">' + Words.esc(it.label) + '<small>' + Words.esc(it.calc) + '</small></span>' +
        '<span class="p ' + (it.pts > 0 ? 'plus' : 'minus') + '">' + sign + '</span></li>';
    };
    var top = r.items.filter((it) => { return it.pts > 0; }).sort((a, b) => { return b.pts - a.pts; }).slice(0, 3);
    Ui.$('riskTop').innerHTML = top.length ? top.map(row).join('') : '<li>Chưa thấy dấu hiệu cộng điểm.</li>';
    Ui.$('riskRows').innerHTML = r.items.map(row).join('');
    Ui.$('riskFormula').textContent = 'Tổng ' + r.raw + (r.raw !== r.score ? ', giới hạn trong 0–100 còn ' + r.score : '') +
      '. Giá trị rủi ro ước tính: ' + Words.vnd(d.price) + ' × ' + r.score + '% = ' + Words.vnd(r.exposure) + '.';

    var tips = top.filter((it) => { return it.pts >= 8 && it.tip; });
    Ui.$('riskTipsBox').hidden = !tips.length;
    Ui.$('riskTips').innerHTML = tips.map((it) => { return '<li>' + Words.esc(it.tip) + '</li>'; }).join('');
  }

  /* ----- Bước 3: DealVault ----- */
  renderVault() {
    var d = this.deal;
    var after = new Date(d.deadline.getTime() + 86400000);

    Ui.$('vaultId').textContent = d.id;
    Ui.$('vTime').max = Words.localInputValue(new Date());

    var lines = [
      ['Tạo hồ sơ giao dịch', Words.fmtTime(d.createdAt)],
      [d.chat ? 'Đã lưu tin nhắn' : 'Chưa có tin nhắn', ''],
      ['Ảnh bằng chứng: ' + (d.fileNames.length + d.extraFiles) + ' tệp', d.fileNames.length ? d.fileNames.join(', ') : ''],
      ['Hạn giao hàng', Words.fmtDate(d.deadline)],
      ['Nhắc kiểm tra', Words.fmtDate(after)]
    ];

    if (d.post) { lines.splice(2, 0, ['Link bài đăng gốc đã lưu', d.post]); }
    if (d.paid) { lines.splice(lines.length - 2, 0, ['Chuyển khoản ' + Words.vnd(d.paidAmount), Words.fmtTime(d.paidAt)]); }

    var html = '';
    lines.forEach((l) => {
      html += '<div>' + Words.esc(l[0]) + (l[1] ? '<small>' + Words.esc(l[1]) + '</small>' : '') + '</div>';
    });
    Ui.$('vaultTimeline').innerHTML = html;
  }

  updateDiff() {
    var amount = Words.parseMoney(Ui.$('vAmount').value);
    var out = Ui.$('vDiff');

    if (!this.deal || isNaN(amount)) { out.textContent = ''; return; }

    var diff = amount - this.deal.price;
    out.textContent = diff === 0
      ? 'Số tiền khớp với giá đã nhập ở bước 1 (' + Words.vnd(this.deal.price) + ').'
      : 'Chênh lệch ' + (diff > 0 ? '+' : '−') + Words.vnd(Math.abs(diff)) + ' so với giá ở bước 1 (' + Words.vnd(this.deal.price) + '). Hãy kiểm tra lại.';
  }

  /* ----- Bước 4: Verified Deal History ----- */
  statsHtml(s) {
    var rate = ReportBook.rateOf(s);
    return this.statBox(s.completed, 'Hoàn thành') + this.statBox(s.buyers, 'Người mua') + this.statBox(s.unresolved, 'Chưa giải quyết') +
      this.statBox(rate === null ? '—' : rate + '%', 'Tỷ lệ');
  }

  statBox(value, label) { return '<div><b>' + value + '</b><span>' + label + '</span></div>'; }

  renderHistory() {
    var d = this.deal;
    var s = SP.book.ensureSeller(d.sellerKey);
    var finished = d.outcome === 'ok';

    Ui.$('histSeller').textContent = d.seller;
    Ui.$('vaultNote').textContent = 'Hồ sơ ' + d.id + ' · mã ' + d.fingerprint;
    Ui.$('histStats').innerHTML = this.statsHtml(s);

    var daysLeft = Math.ceil((d.deadline - new Date()) / 86400000);
    Ui.$('deadlineInfo').textContent = daysLeft >= 0
      ? 'Còn ' + daysLeft + ' ngày (hạn ' + Words.fmtDate(d.deadline) + ')'
      : 'Quá hạn ' + Math.abs(daysLeft) + ' ngày';

    Ui.$('outForm').hidden = finished || !d.paid;
    Ui.$('noPayBox').hidden = d.paid;
    Ui.$('doneBox').hidden = !finished;
  }

  /* ----- Bước 5: Scam SOS ----- */
  renderSos() {
    if (this.deal.sosDone) { return; }
    Ui.$('dealSosForm').hidden = false;
    Ui.$('sosResult').hidden = true;
  }

  buildSos(type) {
    var d = this.deal;
    var now = new Date();

    var hours = Math.max(0, Math.floor((now - d.paidAt) / 3600000));
    var days = Math.floor(hours / 24);
    var overdue = now > d.deadline ? Math.ceil((now - d.deadline) / 86400000) : 0;

    /* Mức khẩn cấp tính từ số giờ kể từ lúc chuyển khoản */
    if (hours <= 24) {
      Ui.$('sosUrgency').textContent = 'Mới ' + hours + ' giờ. Gọi ngân hàng ngay!';
      Ui.$('sosFirst').textContent = 'Gọi ngân hàng ngay';
    } else if (hours <= 72) {
      Ui.$('sosUrgency').textContent = 'Đã ' + hours + ' giờ. Gọi ngân hàng trong hôm nay.';
      Ui.$('sosFirst').textContent = 'Gọi ngân hàng hôm nay';
    } else {
      Ui.$('sosUrgency').textContent = 'Đã ' + days + ' ngày. Vẫn nên gọi ngân hàng và trình báo.';
      Ui.$('sosFirst').textContent = 'Gọi ngân hàng';
    }

    var timeline = [
      ['Chuyển khoản ' + Words.vnd(d.paidAmount), Words.fmtTime(d.paidAt)],
      ['Hạn giao hàng cam kết', Words.fmtDate(d.deadline) + (overdue ? ' (quá hạn ' + overdue + ' ngày)' : '')],
      ['Phát hiện sự cố: ' + type, Words.fmtTime(now) + ' · cách lúc chuyển tiền ' + hours + ' giờ']
    ];
    var html = '';
    timeline.forEach((l) => { html += '<div>' + Words.esc(l[0]) + '<small>' + Words.esc(l[1]) + '</small></div>'; });
    Ui.$('sosTimeline').innerHTML = html;

    Ui.$('sosSummary').value = [
      'HỒ SƠ SỰ VIỆC SHIELDPAY ' + d.id,
      'Thời điểm lập: ' + Words.fmtTime(now),
      'Sự việc: ' + type,
      '',
      'Người bán: ' + d.seller + ' (' + d.platform + ')',
      'Tài khoản nhận tiền: ' + d.acc + ' - ' + d.holder,
      'Số điện thoại người bán: ' + (d.phone || 'không có'),
      'Sản phẩm: ' + d.item + ', giá ' + Words.vnd(d.price),
      '',
      'Đã chuyển: ' + Words.vnd(d.paidAmount) + ' lúc ' + Words.fmtTime(d.paidAt),
      'Cam kết giao hàng: trong ' + d.days + ' ngày, hạn ' + Words.fmtDate(d.deadline) + (overdue ? ', quá hạn ' + overdue + ' ngày' : ''),
      'Bằng chứng đã lưu: ' + (d.fileNames.length + d.extraFiles) + ' ảnh' + (d.post ? ', link bài đăng ' + d.post : ''),
      'Điểm rủi ro khi kiểm tra: ' + d.risk.score + '/100',
      'Mã kiểm tra hồ sơ: ' + d.fingerprint
    ].join('\n');

    document.querySelectorAll('#sosChecklist input').forEach((box) => { box.checked = false; });
    this.updateSosProgress();

    d.sosDone = true;
    d.sosType = type;
    Ui.$('dealSosForm').hidden = true;
    Ui.$('sosResult').hidden = false;
  }

  updateSosProgress() {
    var done = document.querySelectorAll('#sosChecklist input:checked').length;
    Ui.$('sosCount').textContent = done + '/5';
    Ui.$('sosBar').style.width = (done * 20) + '%';
  }

  /* ----- Bước 6: Related Incidents ----- */
  renderRelated() {
    var d = this.deal;
    var matches = SP.book.match(d);

    var victims = 1;           /* tính cả bạn */
    var loss = d.paidAmount;

    if (matches.length) {
      var rows = '<table><tr><th>Vụ</th><th>Trùng</th><th>Thiệt hại</th></tr>';

      matches.forEach((m) => {
        victims += m.report.victims;
        loss += m.report.loss;
        rows += '<tr><td>' + Words.esc(m.report.id) + '</td><td>' + Words.esc(m.keys.join(', ')) + '</td><td>' + Words.vnd(m.report.loss) + '</td></tr>';
      });

      Ui.$('relTable').innerHTML = rows + '</table>';
    } else {
      Ui.$('relTable').innerHTML = '<p>Chưa có vụ nào trùng.</p>';
    }

    Ui.$('relStats').innerHTML = this.statBox(matches.length, 'Vụ trùng') + this.statBox(victims, 'Nạn nhân, gồm bạn') + this.statBox(Words.vnd(loss), 'Tổng thiệt hại');
  }

  /* ----- Khởi tạo trang Giao dịch ----- */
  initDeal() {
    Ui.$('steps').addEventListener('click', (e) => {
      var btn = e.target.closest('button');
      if (btn && !btn.disabled) { this.goStep(Number(btn.dataset.s)); }
    });

    /* Tự định dạng số tiền khi rời ô nhập: 3500000 → 3.500.000 */
    ['dPrice', 'dRef', 'vAmount'].forEach((id) => {
      Ui.$(id).addEventListener('blur', function () {
        var n = Words.parseMoney(this.value);
        if (!isNaN(n)) { this.value = n.toLocaleString('vi-VN'); }
      });
    });

    this.resetDeal();
  }

  showPart(n) {
    this.part = n;
    [1, 2, 3].forEach((i) => { Ui.$('part' + i).hidden = i !== n; });
    document.querySelectorAll('#partDots i').forEach((dot, i) => { dot.className = i < n ? 'on' : ''; });
    Ui.$('partBack').hidden = n === 1;
    Ui.$('partNext').hidden = n === 3;
    Ui.$('dBtn').hidden = n !== 3;
  }

  firstBadPart() {
    return [1, 2, 3].filter((i) => { return Ui.$('part' + i).querySelector('.invalid'); })[0] || 3;
  }

  /* Bấm Tiếp: chỉ báo lỗi của phần đang xem */
  nextPart() {
    this.validateDeal();
    [1, 2, 3].forEach((i) => {
      if (i <= this.part) { return; }
      Ui.$('part' + i).querySelectorAll('.invalid').forEach((el) => { el.classList.remove('invalid'); });
      Ui.$('part' + i).querySelectorAll('.err').forEach((el) => { el.textContent = ''; });
    });
    var bad = Ui.$('part' + this.part).querySelector('.invalid');
    if (bad) { (bad.tagName === 'SELECT' ? bad.nextElementSibling.querySelector('button') : bad).focus(); return; }
    this.showPart(this.part + 1);
    (Ui.$('part' + this.part).querySelector('input, .picks button')).focus();
  }

  /* Danh sách chọn hiện thành nút bấm; thẻ select gốc vẫn giữ giá trị */
  syncPicks() {
    document.querySelectorAll('.picks').forEach((box) => {
      var select = Ui.$(box.dataset.for);
      box.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String(b.value === select.value)); });
    });
  }
}

SP.dealFlow = new DealFlow();
