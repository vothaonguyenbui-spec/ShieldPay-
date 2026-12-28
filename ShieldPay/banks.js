'use strict';

/* Các ngân hàng và ví mà VietQR tra được tên, theo danh sách của VietQR (https://api.vietqr.io/v2/banks, đọc 2026-12-28).
 * Mỗi dòng: [mã, số BIN, tên hiển thị, các cách viết khác hay gặp trong bài tố].
 * Tên đủ chữ của ngân hàng như "An Bình", "Nam Á" dễ trùng tên người và địa danh, nên không đưa vào.
 */
globalThis.ShieldPayBanks = (() => {

  const COMMON = [
    ['MB', '970422', 'MB Bank', 'mb', 'mbbank', 'ngan hang quan doi'],
    ['VCB', '970436', 'Vietcombank', 'vcb', 'viet com bank', 'vietcom'],
    ['TCB', '970407', 'Techcombank', 'tcb', 'tech com bank', 'techcom'],
    ['BIDV', '970418', 'BIDV'],
    ['ICB', '970415', 'VietinBank', 'vietin', 'viettinbank', 'ctg'],
    ['VBA', '970405', 'Agribank', 'agri bank', 'vbard', 'agri'],
    ['ACB', '970416', 'ACB'],
    ['VPB', '970432', 'VPBank', 'vpb', 'vp bank'],
    ['TPB', '970423', 'TPBank', 'tpb', 'tp bank'],
    ['STB', '970403', 'Sacombank', 'stb', 'sacom']
  ];

  const MORE = [
    ['ABB', '970425', 'ABBANK', 'ab bank'],
    ['BAB', '970409', 'Bac A Bank', 'bacabank'],
    ['BVB', '970438', 'BaoViet Bank'],
    ['CAKE', '546034', 'CAKE by VPBank', 'cake bank', 'ngan hang so cake'],
    ['CBB', '970444', 'CBBank'],
    ['CIMB', '422589', 'CIMB'],
    ['COOPBANK', '970446', 'Co-op Bank', 'coopbank'],
    ['EIB', '970431', 'Eximbank', 'exim bank'],
    ['GPB', '970408', 'GPBank'],
    ['HDB', '970437', 'HDBank', 'hdb', 'hd bank'],
    ['HLBVN', '970442', 'Hong Leong Bank'],
    ['HSBC', '458761', 'HSBC'],
    ['IVB', '970434', 'Indovina Bank'],
    ['KBANK', '668888', 'KBank', 'kasikornbank'],
    ['KLB', '970452', 'KienlongBank', 'kien long bank'],
    ['LPB', '970449', 'LPBank', 'lpb', 'lienvietpostbank', 'lien viet post bank', 'ngan hang lien viet'],
    ['MBV', '970414', 'MBV', 'oceanbank'],
    ['MOMO', '971025', 'MoMo'],
    ['MSB', '970426', 'MSB', 'maritime bank'],
    ['NAB', '970428', 'Nam A Bank', 'namabank'],
    ['NCB', '970419', 'NCB'],
    ['OCB', '970448', 'OCB'],
    ['PBVN', '970439', 'Public Bank'],
    ['PGB', '970430', 'PGBank', 'pg bank'],
    ['PVCB', '970412', 'PVcomBank', 'pvcom bank'],
    ['PVDB', '971133', 'PVcomBank Pay'],
    ['SCB', '970429', 'SCB'],
    ['SCVN', '970410', 'Standard Chartered'],
    ['SEAB', '970440', 'SeABank', 'sea bank'],
    ['SGICB', '970400', 'Saigonbank'],
    ['SHB', '970443', 'SHB'],
    ['SHBVN', '970424', 'Shinhan Bank', 'shinhan'],
    ['UBANK', '546035', 'Ubank by VPBank', 'ubank'],
    ['UOB', '970458', 'UOB'],
    ['VAB', '970427', 'VietABank', 'viet a bank'],
    ['VCCB', '970454', 'BVBank', 'bv bank', 'vccb', 'viet capital', 'vietcapitalbank', 'ngan hang ban viet'],
    ['VIB', '970441', 'VIB'],
    ['VIETBANK', '970433', 'VietBank'],
    ['VIKKI', '970406', 'Vikki Bank', 'vikki', 'dongabank'],
    ['VNPTMONEY', '971011', 'VNPT Money'],
    ['VRB', '970421', 'VRB'],
    ['VTLMONEY', '971005', 'Viettel Money', 'viettelpay'],
    ['WVN', '970457', 'Woori Bank', 'woori']
  ];

  const OTHER = { code: 'OTHER', bin: '', name: 'Ngân hàng khác', words: [] };

  const toBank = ([code, bin, name, ...words]) => ({ code, bin, name, words: [plain(name), ...words] });
  const common = COMMON.map(toBank);
  const more = MORE.map(toBank);
  const all = [...common, ...more];

  // Bỏ dấu, viết thường, mọi ký tự khác thành khoảng trắng.
  function plain(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function find(code) { return all.find(bank => bank.code === code) || (code === 'OTHER' ? OTHER : null); }

  // Mã các ngân hàng được nhắc tới trong một đoạn chữ.
  function named(text) {
    const words = ` ${plain(text)} `;
    return all.filter(bank => bank.words.some(word => words.includes(` ${word} `))).map(bank => bank.code);
  }

  return { common, more, find, named, plain };
})();
