'use strict';
/* Ngân hàng tại Việt Nam và cách tìm. Thêm ngân hàng mới ở BANK_ROWS hoặc FOREIGN_ROWS. */

// [mã, tên, màu chữ, tên đầy đủ, tên gọi khác để tìm]. Ngân hàng phổ biến đứng trước.
// Nguồn: danh sách 49 ngân hàng (bankervn.com, 03/07/2026), thêm hai ngân hàng số Cake và Timo.
const BANK_ROWS = [
  ['ICB', 'VietinBank', '#00548f', 'Công thương Việt Nam (CTG)'],
  ['VCB', 'Vietcombank', '#006b3f', 'Ngoại thương Việt Nam (VCB)'],
  ['BIDV', 'BIDV', '#006b68', 'Đầu tư và Phát triển Việt Nam'],
  ['VBA', 'Agribank', '#97203c', 'Nông nghiệp và Phát triển Nông thôn Việt Nam'],
  ['MB', 'MB Bank', '#1420b4', 'Quân đội'],
  ['TCB', 'Techcombank', '#c8102e', 'Kỹ thương Việt Nam (TCB)'],
  ['ACB', 'ACB', '#1a4fa0', 'Á Châu'],
  ['STB', 'Sacombank', '#0a5ba8', 'Sài Gòn Tài Lộc', 'sài gòn thương tín'],
  ['VPB', 'VPBank', '#00753f', 'Việt Nam Thịnh Vượng'],
  ['TPB', 'TPBank', '#5e2a84', 'Tiên Phong'],
  ['HDB', 'HDBank', '#b5121b', 'Phát triển TP.HCM', 'hồ chí minh'],
  ['VIB', 'VIB', '#0b5fae', 'Quốc tế Việt Nam'],
  ['SHB', 'SHB', '#a84a00', 'Sài Gòn - Hà Nội'],
  ['OCB', 'OCB', '#00703c', 'Phương Đông'],
  ['MSB', 'MSB', '#b23a0e', 'Hàng Hải Việt Nam', 'maritime'],
  ['EIB', 'Eximbank', '#0063a6', 'Xuất Nhập khẩu Việt Nam'],
  ['SEAB', 'SeABank', '#b8161c', 'Đông Nam Á'],
  ['LPB', 'LPBank', '#a35400', 'Lộc Phát Việt Nam', 'liên việt lienvietpostbank bưu điện'],
  ['NAB', 'Nam A Bank', '#1f5fa8', 'Nam Á'],
  ['ABB', 'ABBANK', '#00767a', 'An Bình'],
  ['BAB', 'Bac A Bank', '#a8500a', 'Bắc Á'],
  ['NCB', 'NCB', '#14478f', 'Quốc Dân'],
  ['PVCB', 'PVcomBank', '#0a5a9c', 'Đại Chúng Việt Nam'],
  ['VAB', 'VietABank', '#1c5aa6', 'Việt Á'],
  ['KLB', 'KienlongBank', '#1b5fa6', 'Kiên Long'],
  ['BVB', 'BAOVIET Bank', '#0065a4', 'Bảo Việt'],
  ['VCCB', 'BVBank', '#0b4f9e', 'Bản Việt', 'viet capital'],
  ['VIETBANK', 'Vietbank', '#0a4f94', 'Việt Nam Thương Tín'],
  ['SGICB', 'SAIGONBANK', '#1d559f', 'Sài Gòn Công Thương'],
  ['PGB', 'PGBank', '#0f5a9e', 'Thịnh vượng và Phát triển', 'xăng dầu petrolimex'],
  ['SCB', 'SCB', '#1f4fa3', 'Sài Gòn'],
  ['VIKKI', 'Vikki Bank', '#a8321a', 'Số Vikki', 'đông á dongabank'],
  ['MBV', 'MBV', '#1d4fa8', 'Việt Nam Hiện Đại', 'oceanbank đại dương'],
  ['VCBNEO', 'VCBNeo', '#00703c', 'Ngoại thương Công nghệ số', 'cbbank cb xây dựng'],
  ['GPB', 'GPBank', '#00753f', 'Kỷ Nguyên Thịnh Vượng', 'dầu khí toàn cầu'],
  ['CAKE', 'Cake', '#b3126b', 'Ngân hàng số của VPBank'],
  ['TIMO', 'Timo', '#5b2d8f', 'Ngân hàng số của BVBank'],
  ['VBSP', 'VBSP', '#97203c', 'Chính sách xã hội Việt Nam', 'nhcsxh'],
  ['VDB', 'VDB', '#14478f', 'Phát triển Việt Nam'],
  ['COOPBANK', 'Co-opBank', '#0a5ba8', 'Hợp tác xã Việt Nam', 'quỹ tín dụng nhân dân'],
  ['IVB', 'IVB', '#0a5a9c', 'Indovina'],
  ['VRB', 'VRB', '#1f4fa3', 'Liên doanh Việt - Nga'],
  ['HSBC', 'HSBC', '#b5121b', 'HSBC Việt Nam'],
  ['SHBVN', 'Shinhan Bank', '#0b4aa8', 'Shinhan Việt Nam'],
  ['WOORI', 'Woori Bank', '#0067ac', 'Woori Việt Nam'],
  ['UOB', 'UOB', '#0a3a82', 'United Overseas Bank Việt Nam'],
  ['SCVN', 'Standard Chartered', '#0a6b3d', 'Standard Chartered Việt Nam'],
  ['CIMB', 'CIMB', '#a3121b', 'CIMB Việt Nam'],
  ['PBVN', 'Public Bank', '#b5121b', 'Public Bank Việt Nam'],
  ['HLBVN', 'Hong Leong Bank', '#0a3a82', 'Hong Leong Việt Nam'],
  ['ANZ', 'ANZ', '#005c8f', 'ANZ Việt Nam']
];

// Chi nhánh ngân hàng nước ngoài. Nguồn: Ngân hàng Nhà nước, đến 30/03/2025.
const FOREIGN_ROWS = [
  ['Agricultural Bank of China', 'abc nông nghiệp trung quốc'],
  ['Bangkok Bank', 'thái lan'],
  ['Bank of China', 'boc trung quốc'],
  ['Bank of Communications', 'bocom giao thông trung quốc'],
  ['Bank of India', 'ấn độ'],
  ['BIDC', 'campuchia đầu tư và phát triển cambodia'],
  ['BNP Paribas', 'pháp'],
  ['BPCE IOM', 'pháp'],
  ['Busan Bank', 'hàn quốc'],
  ['Cathay United Bank', 'đài loan quốc thái'],
  ['China Construction Bank', 'ccb xây dựng trung quốc'],
  ['Citibank', 'citi mỹ'],
  ['CTBC Bank', 'đài loan chinatrust'],
  ['DBS Bank', 'singapore'],
  ['Deutsche Bank', 'đức'],
  ['E.SUN Bank', 'esun đài loan ngọc sơn'],
  ['First Commercial Bank', 'fcb đài loan'],
  ['Hua Nan Commercial Bank', 'đài loan'],
  ['ICBC', 'công thương trung quốc'],
  ['iM Bank', 'daegu dgb hàn quốc'],
  ['Industrial Bank of Korea', 'ibk hàn quốc'],
  ['JPMorgan Chase', 'jp morgan mỹ'],
  ['Kasikornbank', 'kbank thái lan'],
  ['KEB Hana Bank', 'hàn quốc'],
  ['Kookmin Bank', 'kb hàn quốc'],
  ['Maybank', 'malaysia malayan'],
  ['Mega ICBC', 'đài loan mega international'],
  ['Mizuho Bank', 'nhật bản'],
  ['MUFG Bank', 'nhật bản tokyo mitsubishi'],
  ['NongHyup Bank', 'nh hàn quốc'],
  ['OCBC', 'singapore oversea chinese'],
  ['Shanghai Commercial & Savings Bank', 'scsb đài loan thượng hải'],
  ['Siam Commercial Bank', 'scb thái lan'],
  ['SinoPac Bank', 'đài loan vĩnh phong'],
  ['SMBC', 'sumitomo mitsui nhật bản'],
  ['Taipei Fubon Bank', 'đài loan phú bang']
];

// Biểu tượng cắt từ logo trong gói npm vietqr-zero 1.0.0; nhãn hiệu thuộc về từng ngân hàng.
// Đặt tệp .webp vuông vào assets/banks/ rồi khai mã: 'tên tệp'. Chưa có thì hiện chữ viết tắt.
const BANK_LOGOS = {
  ABB: 'abb', ACB: 'acb', BAB: 'bab', BIDV: 'bidv', BVB: 'bvb', CAKE: 'cake',
  CIMB: 'cimb', COOPBANK: 'coopbank', Citibank: 'citibank', 'DBS Bank': 'dbs-bank', EIB: 'eib', GPB: 'gpb',
  HDB: 'hdb', HLBVN: 'hlbvn', HSBC: 'hsbc', ICB: 'icb', IVB: 'ivb', 'Industrial Bank of Korea': 'industrial-bank-of-korea',
  'KEB Hana Bank': 'keb-hana-bank', KLB: 'klb', Kasikornbank: 'kasikornbank', 'Kookmin Bank': 'kookmin-bank', LPB: 'lpb', MB: 'mb',
  MBV: 'mbv', MSB: 'msb', NAB: 'nab', NCB: 'ncb', 'NongHyup Bank': 'nonghyup-bank', OCB: 'ocb',
  PBVN: 'pbvn', PGB: 'pgb', PVCB: 'pvcb', SCB: 'scb', SCVN: 'scvn', SEAB: 'seab',
  SGICB: 'sgicb', SHB: 'shb', SHBVN: 'shbvn', STB: 'stb', TCB: 'tcb', TIMO: 'timo',
  TPB: 'tpb', UOB: 'uob', VAB: 'vab', VBA: 'vba', VBSP: 'vbsp', VCB: 'vcb',
  VIB: 'vib', VIETBANK: 'vietbank', VIKKI: 'vikki', VPB: 'vpb', VRB: 'vrb', WOORI: 'woori'
};
// Logo dạng chữ ngang: phóng rộng hơn để còn đọc được.
const WIDE_LOGOS = ['ABB', 'ACB', 'CAKE', 'Citibank', 'IVB', 'MBV', 'NAB', 'STB', 'TIMO', 'VIKKI', 'VRB'];
const BANK_SHORT = { VCCB: 'BV', ICB: 'CTG', VBA: 'AGRI', VIETBANK: 'VBB', VIKKI: 'VIKI', VCBNEO: 'NEO', COOPBANK: 'COOP', WOORI: 'WR', SHBVN: 'SHIN' };


class Bank {
  constructor(code, name, color, full, alias = '') {
    Object.assign(this, { code, name, color, alias });
    this.fullName = /^(Chi nhánh|Ngân hàng)/.test(full) ? full : 'Ngân hàng ' + full;
    this.logo = BANK_LOGOS[code] ? 'assets/banks/' + BANK_LOGOS[code] + '.webp' : null;
    this.wide = WIDE_LOGOS.includes(code);
    this.key = Words.plain(name).replace(/[^a-z0-9]/g, '');
    this.words = Words.plain([code, name, full, alias].join(' ')).split(/[^a-z0-9]+/);
  }

  get short() {
    if (BANK_SHORT[this.code]) return BANK_SHORT[this.code];
    if (this.code.length <= 4) return this.code;
    const parts = this.name.split(/[^A-Za-z]+/).filter(w => w && w !== 'of');
    return (parts.length > 1 ? parts.map(w => w[0]).join('') : this.name.slice(0, 3)).slice(0, 4).toUpperCase();
  }
}


class BankDirectory {
  constructor() {
    this.banks = [
      ...BANK_ROWS.map(r => new Bank(...r)),
      ...FOREIGN_ROWS.map(([name, alias]) => new Bank(name, name, '#3b5578', 'Chi nhánh tại Việt Nam', alias))
    ];
  }

  find(code) { return this.banks.find(b => b.code === code) || null; }

  /** Tên để hiện: mã có trong danh sách, hoặc tên người dùng tự gõ. */
  nameOf(code) { return this.find(code)?.name || code || ''; }

  search(typed) {
    // Bỏ các chữ chung để "ngân hàng TMCP Ngoại thương" cũng tìm ra Vietcombank.
    const q = Words.plain(typed).replace(/\b(ngan hang|nh|tmcp|tnhh|mtv)\b/g, ' ').split(/[^a-z0-9]+/).filter(Boolean);
    if (!q.length) return this.banks;
    const joined = q.join('');
    const rank = b => b.key === joined || Words.plain(b.code) === joined ? 0 : b.key.startsWith(joined) ? 1 : b.key.includes(joined) ? 2 : 3;
    return this.banks
      .filter(b => rank(b) < 3 || q.every(w => b.words.some(t => t.startsWith(w))))
      .sort((a, b) => rank(a) - rank(b));
  }
}
