// Đọc các đoạn chat giả bằng đúng mã của tiện ích. Nhận tên tệp, in ra {id: {kind, enough, signs}}.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

const extension = new URL('../../ShieldPay/', import.meta.url);
for (const name of ['banks.js', 'chat-text.js', 'chat-signs.js']) runInThisContext(readFileSync(new URL(name, extension), 'utf8'));
// Trong mock_lines.json, dòng mở đầu bằng ">" là lời người mua.
const speaker = line => line.startsWith('>') ? { who: 'buyer', text: line.slice(1) } : { who: 'seller', text: line };
const results = {};
for (const chat of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
  const { messages, unsure } = chat.lines ? { messages: chat.lines.map(speaker) } : ShieldPayChatText.fromPaste(chat.text);
  const { kind, enough, found, later } = ShieldPayChatSigns.read(messages, chat.paid);
  results[chat.id] = { kind, enough, unsure, signs: Object.keys(found), later: later.length > 0 };
}
console.log(JSON.stringify(results));
