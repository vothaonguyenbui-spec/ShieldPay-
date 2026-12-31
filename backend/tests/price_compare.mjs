// Thử phần đọc số tiền và so giá của tiện ích. Mọi món và giá đều bịa, đáp án trong mock_prices.json tính tay.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

runInThisContext(readFileSync(new URL('../../ShieldPay/price-compare.js', import.meta.url), 'utf8'));
const { readMoney, readList, money, reference, compare } = ShieldPayPriceCompare;
const same = (got, want, about) => assert.deepEqual(got, want, about);

const AMOUNTS = {
  '450k': 450000, '450 K': 450000, '450': 450000, '450000': 450000, '450.000': 450000, '450,000đ': 450000, '450 000 đồng': 450000, '450.000 ₫': 450000,
  '1tr2': 1200000, '1tr25': 1250000, '1tr250': 1250000, '1 triệu 2': 1200000, '1,2 triệu': 1200000, '1.25tr': 1250000, '1m2': 1200000, '2 củ': 2000000,
  '1.290k': 1290000, '1.250.000 VNĐ': 1250000, '12000000': 12000000, '1200': 1200000, '5.000': 5000000, '5.000đ': 5000, '1.250': 1250000, '9999': 9999000, '10000': 10000, '5000đ': 5000,
  '1 triệu 290k': 1290000, '350 ngàn': 350000, '1tr2 vnd': 1200000,
  '1tr50k': 1050000, '1 triệu 50 nghìn': 1050000, '1tr5k': 1005000, '2tr rưỡi': 2500000, '2 triệu rưỡi': 2500000, '~500k': 500000, 'khoảng 500k': 500000, '100k/bộ': 100000, '300k.': 300000,
  ['1' + ' '.repeat(60000) + 'x']: null, '100k/tháng': null,
  '25.000 won': 500000, '25k won': 500000, '₩25,000': 500000, '15500 KRW': 310000, '2500 yên': 412500, '2,500円': 412500, '99 tệ': 386100, '$30': 783000, '29.99 usd': 782739, '30 đô': 783000, '590 baht': 460200, '25€': 710000,
  '': null, 'ib': null, '0': null, '-5': null, '12abc': null, '1.2.3': null, '99999999999': null, 'free': null, '1tr2345': null, '¥2500': null, 'won': null, '500đ': null
};
for (const [text, want] of Object.entries(AMOUNTS)) same(readMoney(text), want, text);

const LISTS = {
  '1.840.000': [1840000], '150k, 200k': [150000, 200000], '150k,200k': [150000, 200000], '1,2 triệu': [1200000], '400k - 450k': [400000, 450000], '400-450k': [400000, 450000],
  '5-6 triệu': [5000000, 6000000], '1-1tr2': [1000000, 1200000], '5 đến 6 triệu': [5000000, 6000000], '450.000 – 500.000đ': [450000, 500000],
  '140k; 200k; 350k': [140000, 200000, 350000], '450,000, 500,000': [450000, 500000], '1tr và 1tr2': [1000000, 1200000], '150k, ib': null, '100k-200k-300k': null, '25.000 won': [500000], '': [], ' ': [],
  '5 và 6 triệu': [5000000, 6000000], '5, 6 triệu': [5000000, 6000000], '5 hoặc 6 triệu': [5000000, 6000000], '10, 8 triệu': [10000000, 8000000], '900-1tr1': [900000, 1100000], '900 - 1tr': [900000, 1000000], '450, 1tr': [450000, 1000000],
  '20-25k won': [400000, 500000], '$20-25': [522000, 652500], '20-25$': [522000, 652500], '400,450,500': [400000, 450000, 500000], '400,450k': [400000, 450000], '1,250,000': [1250000], '1tr2,1tr5': [1200000, 1500000],
  '450.000,500.000': [450000, 500000], '450.000, 1tr': [450000, 1000000], '1.200 - 1.500k': [1200000, 1500000], '400 và 450.000đ': [400000, 450000], '1.000.000 đ; 95.000 đ': [1000000, 95000], '1.000.000 đ; 5.000 đ': null, ['1' + ' '.repeat(60000) + 'x']: null,
  '150-200': [150000, 200000],
  '2-300k': [200000, 300000], '8-900k': [800000, 900000], '5tr-6': [5000000, 6000000], '1tr2-5': null, '1tr2, 450': [1200000, 450000], '15.000, 20k won': null, '15.000-20k won': [300000, 400000], '500, 99 tệ': [500000, 386100],
  '450, 25.000 won': [450000, 500000], '349,500': [349500], '500k-ship': [500000], 'từ 5 đến 6 triệu': [5000000, 6000000], '5tr, 6': [5000000, 6000000], '1,2-1,5tr': [1200000, 1500000], '100k, 1tr1, 2 củ': [100000, 1100000, 2000000]
};
for (const [text, want] of Object.entries(LISTS)) same(readList(text), want, text);
same(money(1250000), '1.250.000 đ');

for (const mock of JSON.parse(readFileSync(new URL('mock_prices.json', import.meta.url), 'utf8'))) {
  const found = (mock.found || []).map(([url, price, note]) => ({ url, price, note }));
  const known = reference(mock.price, mock.typed || [], found, mock.verdicts || {});
  same(Boolean(known), mock.level !== 'insufficient', `${mock.id}: có giá để so không`);
  if (!known) continue;
  const { middle, percent, level } = compare(mock.price, known);
  same({ middle, percent, yes: level ? [level] : [] }, { middle: mock.middle, percent: mock.percent, yes: mock.yes }, mock.id);
}

// Một trang rẻ do máy tự tìm chưa đủ để nhẹ đi một bậc, còn giá người mua xác nhận thì đủ.
const level = (prices, verdicts = {}) => compare(2000000, reference(2000000, [], prices.map(price => ({ url: String(price), price })), verdicts)).level;
same(level([1900000, 4900000, 5000000, 5100000]), 'far_below', 'một trang rẻ');
same(level([1900000, 2000000, 5000000, 5100000, 5200000]), 'below', 'hai trang rẻ');
same(level([1900000, 4900000, 5000000, 5100000], { 1900000: 'yes', 4900000: 'yes', 5000000: 'yes', 5100000: 'yes' }), 'below', 'giá đã xác nhận');

// Trang lệch hẳn không nằm trong các trang được dùng, dù rẻ hay đắt.
const pages = [900000, 4500000, 4600000, 4700000, 20000000].map(price => ({ url: String(price), price }));
same(reference(4500000, [], pages, {}).pages.map(page => page.price), [4500000, 4600000, 4700000], 'bỏ trang lệch');
same(reference(4500000, [], [], {}), null, 'không có trang nào');
same(reference(4500000, [], pages.slice(0, 1), {}), null, 'một trang');
