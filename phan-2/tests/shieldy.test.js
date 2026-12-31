'use strict';
/* Chạy: node tests/shieldy.test.js
   Kiểm tra Shieldy hiểu các câu trong questions.txt. Mỗi dòng: id bài|câu hỏi, dấu ? là chuyện ngoài ShieldPay.
   Đừng chép các câu này vào lessons.js, nếu không điểm sẽ cao giả. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const box = { SP: {}, console, setTimeout, clearTimeout };
box.window = box;
vm.createContext(box);
const files = ['js/core/words.js', 'js/model/language.js', 'js/model/lessons.js'];
vm.runInContext(files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n') + '\nthis.IntentModel = IntentModel;', box);

const model = new box.IntentModel(box.SP.LESSONS);
model.learnNow();

const count = { right: 0, asked: 0, wrong: 0 };
fs.readFileSync(path.join(__dirname, 'questions.txt'), 'utf8').trim().split('\n').forEach((line) => {
  const [id, text] = line.split('|');
  const { list } = model.rank(text);
  const sure = box.IntentModel.isSure(list);
  const top = list[0].lesson.id;
  const outside = id === '?';
  const kind = outside ? (sure && top !== 'ngoai-le' ? 'wrong' : 'right')
    : sure ? (top === id ? 'right' : 'wrong')
      : list[0].score >= box.IntentModel.MAYBE && list.slice(0, 3).some((x) => x.lesson.id === id) ? 'asked' : 'wrong';
  count[kind]++;
  if (kind === 'wrong') { console.log('SAI  ', text, '-> đoán', top, 'thay vì', id); }
});
console.log(`Trả lời đúng ngay: ${count.right}. Hỏi lại và có đáp án đúng: ${count.asked}. Sai: ${count.wrong}.`);
process.exitCode = count.wrong > 3 ? 1 : 0;
