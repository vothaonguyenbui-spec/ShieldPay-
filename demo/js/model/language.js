'use strict';
/* Shieldy hiểu tiếng Việt thế nào.
   VietText     đưa mọi cách gõ về một dạng: không dấu, mở chữ tắt, sửa gõ sai, gõ Telex còn sót.
   IntentModel  học từ các câu mẫu trong SP.LESSONS, rồi cho biết câu mới giống bài nào nhất và chắc bao nhiêu phần.
                Điểm gộp hai cách: giống câu mẫu nào nhất (có ngay), và bộ phân loại softmax tự học từ mọi câu mẫu (vài trăm mili giây). */

class VietText {
  /** Từ có dấu mới phân biệt được: "ảnh" khác "anh", "giả" khác "giá", "bán" khác "bạn". */
  static MARKED = [[/(?<!\p{L})(màn hình|đánh giá|hình như|tình hình)(?!\p{L})/gu, (m) => Words.plain(m).replace(' ', '')], [/(?<!\p{L})(hoa hồng|màu hồng)(?!\p{L})/gu, 'hoahong'], [/(?<!\p{L})(ảnh|hình)(?!\p{L})/gu, 'hinhanh'], [/(?<!\p{L})giả(?!\p{L})/gu, 'giamao'], [/(?<!\p{L})bán(?!\p{L})/gu, 'banhang'], [/(?<!\p{L})giá(?!\p{L})/gu, 'giatien'], [/(?<!\p{L})(bạn|anh)(?!\p{L})/gu, 'ban'], [/(?<!\p{L})lạ(?!\p{L})/gu, 'lalung'], [/(?<!\p{L})cũ(?!\p{L})/gu, 'cuxua'], [/(?<!\p{L})(đúng|chính xác|chuẩn)(?!\p{L})/gu, 'chinhxac'], [/(?<!\p{L})đau(?!\p{L})/gu, 'daubenh'], [/%/g, ' phan tram '], [/\d+\s*(điểm|diem|đ\/100|\/100)/g, ' sodiem diem ']];

  /** Cụm từ không dấu đưa về một cách nói chung, làm sau khi mở chữ tắt. */
  static PHRASES = [
    [/ nguoi (ban hang|ban|banhang) /g, ' nguoiban '], [/ (chuyen khoan|chuyen tien|gui tien) /g, ' chuyentien '], [/ (dat coc|tien coc) /g, ' coc '],
    [/ (chup|gui|quet|xin|xem|doc|tim|san pham) (anh|hinh) /g, ' $1 hinhanh '], [/ (anh|hinh) (that|hang|mang|san pham|chup|chat) /g, ' hinhanh $2 '],
    [/ gia (re|thap|soc|bao nhieu|goc) /g, ' giatien $1 '], [/ gia (mao|cong an|danh) /g, ' giamao $1 '],
    [/ (so|link|tien|nguoi|ung dung|don|may|san|ma|trang) la(?= (roi|goi|gui|chuyen|vao|co|lien|trong|ten|xin|thi|cu|nhan) )/g, ' $1 lalung'],
    [/ man hinh(anh)? /g, ' manhinh '], [/ danh gia(tien)? /g, ' danhgia '], [/ hoa (hong|khong) /g, ' hoahong '],
    [/ (chinh xac) /g, ' chinhxac '], [/ to giac /g, ' to cao '], [/ (vo|vao) /g, ' vao '], [/ (oppo|samsung|iphone|android|ios|xiaomi|ipad) (co|dung) /g, ' dienthoai $2 '],
    [/ (doi lai|thu hoi|hoan lai) tien /g, ' lay lai tien '], [/ (lua dao|lua gat) /g, ' luadao '], [/ (su dung|xai) /g, ' dung '], [/ (tren mang|online|qua mang) /g, ' mang '], [/ the nao /g, ' sao '], [/ (lam sao|nhu sao|cach nao) /g, ' sao '], [/ (tai sao|vi sao) /g, ' taisao ']
  ];

  /** Chữ tắt và từ đồng nghĩa. Khóa và giá trị đều không dấu. */
  static SHORT = Object.fromEntries(Object.entries({
    'khong': 'ko k kh kg khg hok hong hk hem hông', 'khong phai': 'kp', 'khong biet': 'kbt', 'duoc': 'dc dk dx', 'roi': 'r rui', 'gi': 'j', 'vay': 'z v', 'voi': 'vs', 'moi': 'ms', 'cung': 'cx cg', 'truoc': 'trc trk',
    'chuyen khoan': 'ck ckhoan bank banking', 'so tai khoan': 'stk', 'tai khoan': 'tk acc nick account', 'so dien thoai': 'sdt', 'dien thoai': 'dt dth phone',
    'nguoi ban': 'nb shop seller', 'nguoi mua': 'nm', 'nguoi': 'ng', 'nguoi ta': 'ngta', 'ngan hang': 'nh nhang', 'nhan tin': 'ib inbox nt', 'tra loi': 'rep reply', 'tin nhan': 'mess msg', 'messenger': 'mes',
    'facebook': 'fb face', 'instagram': 'ig ins', 'zalo': 'zl', 'telegram': 'tele', 'nhu the nao': 'ntn', 'sao': 's', 'bao nhieu': 'bn bnhieu nhiu', 'bao gio': 'bh', 'lam': 'lm', 'biet': 'bt bik bit', 'huong dan': 'hd', 'huong dan su dung': 'hdsd',
    'lua dao': 'scam scammer ld phot', 'gia mao': 'fake', 'that': 'real auth', 'ung dung': 'app', 'web': 'website', 'trang': 'page fanpage', 'tich': 'tick', 'mat khau': 'pass password mk mkhau', 'chan': 'block', 'danh sach': 'list',
    'cam on': 'tks thanks thank camon', 'ok': 'oki okie oke', 'kiem tra': 'check ktra kt', 'san pham': 'sp', 'thoi gian': 'tgian', 'yeu': 'iu', 'qua': 'wa qa', 'tien': 'xien', 'cong ty': 'cty', 'giao dich': 'gd gdich',
    'mang xa hoi': 'mxh', 'can cuoc': 'cccd cmnd', 'bien lai': 'bill', 'phan hoi': 'feedback fback', 'giup': 'dum gium', 'noi': 'keu', 'xem': 'coi', 'giuc': 'thuc', 'xoa': 'xoá'
  }).flatMap(([full, keys]) => keys.split(' ').map((k) => [k, full])));

  /** Từ đệm, xưng hô: có hay không cũng không đổi nghĩa câu hỏi. */
  static FILLER = new Set('a ah oi nha nhe nhi ha da vang dạ thi la ma minh toi em anh chi ban toi tui tao may to cau ad admin shieldy oi voi cho nay kia do u um uhm hic huhu hihi hehe haha vay the dang cai con va hay cung rat qua lam luon nua di'.split(' '));

  static clean(text) {
    const t = text.normalize('NFC').toLowerCase().replace(/https?:\/\/\S+/g, ' link ').replace(/(\p{L})\1{2,}/gu, '$1');
    return VietText.MARKED.reduce((x, [from, to]) => x.replace(from, to), t);
  }

  /** Âm tiết tiếng Việt đúng chính tả, không dấu. Từ khớp mẫu này là từ thật, không phải gõ sai. */
  static SYLLABLE = /^(ngh?|gh?|gi|qu|nh|ph|th|tr|ch|kh|[bcdhklmnprstvx])?(a(ch|nh|ng|[cimnoptuy])?|e(ch|nh|ng|[cmnopt])?|i(ch|nh|[acmnptu]|e(ng|[cmnptu]))?|o(ng|[aeicmnpt]|a(ch|nh|ng|[cimnpty])|e[nt]|o(ng|c))?|u(ng|[acimnptuy]|o(ng|[cimnptu])|a(ng|[nty])|e(ch|nh|[n])?|y(ch|nh|[ptu]|e[nt])?)?|y(e(ng|[mntu]))?)$/;

  /** Chữ gõ Telex mà quên bật bộ gõ: "chuyeern" thành "chuyen". */
  static untelex(w) {
    const t = w.replace(/dd/g, 'd').replace(/aa/g, 'a').replace(/ee/g, 'e').replace(/oo/g, 'o').replace(/w/g, '');
    return t.replace(/([aeiouy][a-z]*?)[sfrxj]([a-z]*)$/, '$1$2');
  }

  /** Lệch một chữ, thừa, thiếu hoặc đảo hai chữ cạnh nhau. */
  static near(a, b) {
    if (Math.abs(a.length - b.length) > 1) { return false; }
    let i = 0;
    while (i < a.length && a[i] === b[i]) { i++; }
    const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }

  /** @param {Map<string, number>} [vocab] các từ đã học và số lần gặp, dùng để sửa chữ gõ sai */
  static words(text, vocab) {
    const out = [];
    Words.plain(VietText.clean(text)).split(/[^a-z0-9]+/).filter(Boolean).forEach((raw) => {
      const full = VietText.SHORT[raw];
      if (full) { out.push(...full.split(' ')); return; }
      out.push(vocab && !vocab.has(raw) && raw.length > 3 && !/\d/.test(raw) && !VietText.SYLLABLE.test(raw) ? VietText.repair(raw, vocab) : raw);
    });
    return VietText.PHRASES.reduce((x, [from, to]) => x.replace(from, to), ' ' + out.join(' ') + ' ').replace(/ +/g, ' ').trim().split(' ');
  }

  static repair(w, vocab) {
    const plain = VietText.untelex(w);
    if (vocab.has(plain)) { return plain; }
    let best = w, count = 0;
    vocab.forEach((n, known) => { if (n > count && known.length > 2 && VietText.near(w, known)) { best = known; count = n; } });
    return best;
  }

  /** Khách nói đã chuyển tiền hay chưa: true, false, hoặc null nếu không nhắc tới. */
  static paid(words) {
    const p = ' ' + words.join(' ') + ' ';
    const act = '(chuyentien|chuyen|coc|tra|thanh toan|nap)';
    if (new RegExp(' (chua|khong|dung) (he )?' + act + ' ').test(p) || / (co nen|nham) /.test(p)) { return false; }
    if (new RegExp(' (da|lo|vua|moi|trot) ' + act + ' ').test(p) || new RegExp(' ' + act + '( \\S+){0,5} (roi|xong) ').test(p)) { return true; }
    return null;
  }
}

class IntentModel {
  static SURE = .5;      // từ mức này trả lời luôn
  static MAYBE = .18;    // từ mức này hỏi lại "Ý bạn là..."
  static GAP = .05;      // hai bài sát nhau hơn mức này cũng hỏi lại
  static CLEAR = .38;    // chưa tới SURE nhưng bỏ xa bài thứ hai thì vẫn trả lời
  static FAR = 1.6;      // bỏ xa nghĩa là gấp ngần này lần

  static KEY = .22;      // cộng thêm khi câu có đủ nhóm từ khóa của bài (trường `key`)

  /** `key: 'chan tien, om tien'`: khớp khi câu có đủ các từ của một nhóm, thứ tự nào cũng được. */
  static hasKey(lesson, words) {
    return Boolean(lesson.key) && lesson.key.split(', ').some((group) => group.split(' ').every((w) => words.includes(w)));
  }

  static isSure([a, b]) {
    return (a.score >= IntentModel.SURE && a.score - b.score >= IntentModel.GAP) || (a.score >= IntentModel.CLEAR && a.score >= b.score * IntentModel.FAR);
  }

  constructor(lessons) {
    this.lessons = lessons;
    this.examples = [];
    this.vocab = new Map();
    lessons.forEach((lesson) => [lesson.name, ...lesson.say.split('|')].forEach((text) => {
      this.note(text, lesson);
      // Học luôn cách gõ không dấu của câu đó.
      this.note(Words.plain(text), lesson);
    }));
    this.train();
  }

  note(text, lesson) {
    const words = VietText.words(text);
    if (this.examples.some((e) => e.lesson === lesson && e.words.join(' ') === words.join(' '))) { return; }
    words.forEach((w) => this.vocab.set(w, (this.vocab.get(w) || 0) + 1));
    this.examples.push({ lesson, words });
  }

  /** Dạy thêm một câu, dùng khi khách chọn đúng ý mình trong danh sách Shieldy hỏi lại. */
  teach(text, id) {
    const lesson = this.lessons.find((l) => l.id === id);
    if (!lesson) { return; }
    this.note(text, lesson);
    this.train();
  }

  /** Đặc điểm của một câu: từ, cặp từ đi liền, và cụm ba chữ cái để chịu được gõ sai. */
  static features(words) {
    const f = new Map();
    const add = (k, w) => f.set(k, (f.get(k) || 0) + w);
    const core = words.filter((w) => !VietText.FILLER.has(w));
    const used = core.length ? core : words;
    used.forEach((w) => {
      add('w:' + w, 1);
      const s = '_' + w + '_';
      for (let i = 0; i + 3 <= s.length; i++) { add('c:' + s.slice(i, i + 3), .35); }
    });
    for (let i = 1; i < used.length; i++) { add('b:' + used[i - 1] + ' ' + used[i], .8); }
    return f;
  }

  train() {
    const df = new Map();
    const lessonsOf = new Map();
    this.examples.forEach((e) => {
      e.f = IntentModel.features(e.words);
      e.f.forEach((_, k) => {
        if (!lessonsOf.has(k)) { lessonsOf.set(k, new Set()); }
        lessonsOf.get(k).add(e.lesson.id);
      });
    });
    // Từ xuất hiện ở ít bài thì càng nói rõ ý khách.
    lessonsOf.forEach((set, k) => df.set(k, Math.log(1 + this.lessons.length / set.size)));
    this.weight = df;
    this.unknown = Math.log(1 + this.lessons.length);
    this.examples.forEach((e) => { e.v = this.vector(e.f); });
    this.net = null;
    this.learnSoon();
  }

  static ROUNDS = 25;
  static NET = .5;       // phần của bộ phân loại trong điểm gộp

  /** Học từng vòng ngắn để trang không bị khựng. Học xong mới dùng. */
  learnSoon() {
    const net = new Map();
    let round = 0;
    clearTimeout(this.timer);
    const step = () => {
      this.learnRound(net, 4 / (1 + round * .1));
      if (++round < IntentModel.ROUNDS) { this.timer = setTimeout(step, 0); } else { this.net = net; }
    };
    this.timer = setTimeout(step, 0);
  }

  /** Học một mạch, dùng khi chạy kiểm tra. */
  learnNow() {
    clearTimeout(this.timer);
    const net = new Map();
    for (let i = 0; i < IntentModel.ROUNDS; i++) { this.learnRound(net, 4 / (1 + i * .1)); }
    this.net = net;
  }

  learnRound(net, rate) {
    const n = this.examples.length;
    for (let i = 0; i < n; i++) {
      const e = this.examples[(i * 7919) % n];
      const miss = this.guess(net, e.v);
      miss[this.lessons.indexOf(e.lesson)] -= 1;
      e.v.forEach((w, k) => {
        let row = net.get(k);
        if (!row) { net.set(k, row = new Float32Array(this.lessons.length)); }
        for (let j = 0; j < row.length; j++) { row[j] -= rate * w * miss[j]; }
      });
    }
  }

  /** Xác suất câu thuộc từng bài. */
  guess(net, v) {
    const z = new Float64Array(this.lessons.length);
    v.forEach((w, k) => { const row = net.get(k); if (row) { for (let j = 0; j < z.length; j++) { z[j] += w * row[j]; } } });
    const top = Math.max(...z);
    let sum = 0;
    for (let j = 0; j < z.length; j++) { sum += z[j] = Math.exp(z[j] - top); }
    return z.map((x) => x / sum);
  }

  vector(f) {
    const v = new Map();
    let sum = 0;
    f.forEach((n, k) => {
      const known = this.weight.get(k);
      // Cặp từ lạ là chuyện thường, chỉ từ đơn lạ mới làm Shieldy bớt chắc.
      if (known === undefined && k[0] !== 'w') { return; }
      const w = n * (known === undefined ? this.unknown * .6 : known);
      v.set(k, w);
      sum += w * w;
    });
    const len = Math.sqrt(sum) || 1;
    v.forEach((w, k) => v.set(k, w / len));
    return v;
  }

  static dot(a, b) {
    let s = 0;
    (a.size < b.size ? a : b).forEach((w, k) => { s += w * ((a.size < b.size ? b : a).get(k) || 0); });
    return s;
  }

  /** Các bài hợp nhất, xếp từ chắc nhất. */
  rank(text) {
    const words = VietText.words(text, this.vocab);
    const v = this.vector(IntentModel.features(words));
    const p = this.net && this.guess(this.net, v);
    const by = new Map();
    this.examples.forEach((e) => {
      const s = IntentModel.dot(v, e.v);
      if (!by.has(e.lesson)) { by.set(e.lesson, []); }
      by.get(e.lesson).push(s);
    });
    const list = [...by].map(([lesson, s]) => {
      s.sort((a, b) => b - a);
      const near = s[0] * .75 + ((s[0] + (s[1] || 0) + (s[2] || 0)) / 3) * .45;
      const score = p ? near * (1 - IntentModel.NET) + p[this.lessons.indexOf(lesson)] * IntentModel.NET : near;
      return { lesson, score: score + (IntentModel.hasKey(lesson, words) ? IntentModel.KEY : 0) };
    }).sort((a, b) => b.score - a.score);
    return { words, list };
  }
}
