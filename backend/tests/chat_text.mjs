// Thử phần tách tin nhắn, ghép ảnh, tìm số và che tên của tiện ích. Mọi tên, số và link đều bịa.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

for (const name of ['banks.js', 'chat-text.js']) runInThisContext(readFileSync(new URL('../../ShieldPay/' + name, import.meta.url), 'utf8'));
const { fromPaste, fromPicture, endsWithTime, joined, contacts, masked } = ShieldPayChatText;
const seller = text => ({ who: 'seller', text }), buyer = text => ({ who: 'buyer', text });
const whos = messages => messages.map(m => m.who);
const plainCopy = value => JSON.parse(JSON.stringify(value));

const tests = {
  'tên đứng đầu dòng'() {
    const { messages, unsure } = fromPaste('Mây Store: còn hàng nha\nBạn: cọc bao nhiêu\nMây Store: 200k\nPhí ship: 30k');
    assert.equal(unsure, false);
    assert.deepEqual(whos(messages), ['seller', 'buyer', 'seller', 'seller']);
    assert.equal(messages[3].text, 'Phí ship: 30k');
  },
  'không biết tin của ai'() {
    const { messages, unsure } = fromPaste('còn hàng không ạ\ncòn nha\nLưu ý: không đổi trả');
    assert.equal(unsure, true);
    assert.deepEqual(whos(messages), ['seller', 'seller', 'seller']);
  },
  'khuôn Messenger trên web'() {
    const { messages, unsure } = fromPaste('Mây Store\ncòn nha\nBạn đã gửi\ncho mình xem hàng\nMây Store\ntối mình quay\nEnter');
    assert.equal(unsure, false);
    assert.deepEqual(messages.map(m => m.who + ': ' + m.text), ['seller: còn nha', 'buyer: cho mình xem hàng', 'seller: tối mình quay']);
  },
  'giờ trong bong bóng Zalo'() {
    assert.equal(endsWithTime(['còn hàng nha bạn 09:12', 'gửi mình địa chỉ 09:15']), true);
    const part = (text, y, extra) => ({ mine: false, note: false, sure: 90, box: { y0: y, y1: y + 20 }, text, ...extra });
    const messages = fromPicture([part('còn hàng nha bạn 09:12', 0), part('stk của mình là 1234', 40), part('ừ', 80, { sure: 50 })], { hasTimeInside: true });
    assert.deepEqual(messages.map(m => m.text), ['còn hàng nha bạn', 'stk của mình là 1234']);
  },
  'bỏ câu được nhắc lại'() {
    const part = (text, y, note) => ({ mine: true, note, sure: 90, box: { y0: y, y1: y + 20 }, text });
    const messages = fromPicture([part('Bạn đã trả lời Mây Store', 0, true), part('chuyển thêm 500k nha', 22, false), part('sao lại phải thêm', 46, false)]);
    assert.deepEqual(messages.map(m => m.text), ['sao lại phải thêm']);
  },
  'ghép ảnh chụp trùng'() {
    const a = [seller('còn hàng nha bạn ơi'), buyer('cho mình đặt một cái'), seller('ok bạn chuyển khoản trước nha')];
    const b = [seller('ok bạn chuyền khoản trước nha'), buyer('mình chuyển rồi đó bạn')];
    for (const pictures of [[a, b], [b, a]]) {
      const all = joined(pictures);
      assert.equal(all.length, 4);
      assert.equal(all.at(-1).text, 'mình chuyển rồi đó bạn');
    }
  },
  'hai ảnh không nối nhau'() {
    const all = joined([[seller('còn hàng nha bạn ơi')], [], [seller('đơn của bạn đã lên xe')]]);
    assert.deepEqual(all.map(m => m.kind || ''), ['', 'gap', '']);
    assert.deepEqual(joined([[], []]), []);
  },
  'số tài khoản, số điện thoại, tiền, link'() {
    const all = contacts([
      seller('stk 0011 0000 0123 vietcombank'), seller('sđt mình 0900 000 001'), seller('tổng 1.250.000 nha'),
      seller('vào https://vi-du.example.com/hoan-tien. để nhận'), buyer('mình ở 0900000002'), seller('mã vận đơn SPX 123456789012')
    ]);
    assert.deepEqual(plainCopy(all.accounts.map(a => [a.digits, a.bank])), [['001100000123', 'VCB']]);
    assert.deepEqual(plainCopy(all.phones.map(p => p.digits)), ['0900000001']);
    assert.deepEqual(plainCopy(all.links.map(l => l.link)), ['https://vi-du.example.com/hoan-tien']);
  },
  'mỗi số tài khoản đi với đúng ngân hàng'() {
    const accounts = text => contacts([seller(text)]).accounts.map(a => a.digits + ' ' + a.bank);
    assert.deepEqual(accounts('MB 0011223344, VCB 5566778899'), ['0011223344 MB', '5566778899 VCB']);
    assert.deepEqual(accounts('stk 0912345678 MB, ck xong gọi mình'), ['0912345678 MB']);
    assert.deepEqual(accounts('STK 190.123.456.789'), ['190123456789 ']);
    assert.deepEqual(accounts('stk 0011002233 350000 vcb'), ['0011002233 VCB']);
    assert.deepEqual(accounts('giá 1.350.000 ck vcb nha'), []);
    assert.equal(fromPaste('Bạn: cho stk\nMây: đây\nTechcombank: 19001234567').messages[2].text, 'Techcombank: 19001234567');
  },
  'tên chỉ hiện một lần vẫn là tên'() {
    assert.deepEqual([...fromPaste('Lan Thử: mình ck rồi nha\nMây Giả: ok\nMây Giả: mai gửi').names], ['Lan Thử', 'Mây Giả']);
  },
  'che địa chỉ không có từ "địa chỉ"'() {
    for (const text of ['số 12 đường hoa bịa p5 q3', 'so 12 duong hoa bia phuong 5', 'ở 45/6 hoa bịa quận 1 tphcm']) {
      assert.doesNotMatch(masked([seller(text)])[0].text, /hoa|\d/, text);
    }
    assert.equal(masked([seller('2 món phí ship 30k')])[0].text, '2 món phí ship 30k');
  },
  'che trước khi gửi'() {
    const lines = masked([
      seller('ck cho NGUYEN VAN GIA stk 0011 0000 0123 nha'), buyer('mình là Lan, địa chỉ 12 đường Bịa, quận 1'),
      seller('Lan ơi gửi mail a.b@vidu.com hoặc vào vidu.com/x'), { who: 'note', kind: 'deleted', text: 'Tên Giả đã xóa một tin nhắn' },
      { who: 'note', kind: 'time', text: '09:12' }, seller('tổng 350.000 nha'), seller('gọi 0900 000 001')
    ], ['Lan']);
    const all = lines.map(l => l.text).join('\n');
    assert.doesNotMatch(all, /NGUYEN|0011|Lan|Bịa|vidu|Tên Giả|0900/);
    assert.match(all, /350\.000/);
    assert.match(all, /người bán đã xóa một tin nhắn/);
  }
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); } catch (e) { failed++; console.error(`HỎNG: ${name}\n${e.message}`); }
}
process.exit(failed ? 1 : 0);
