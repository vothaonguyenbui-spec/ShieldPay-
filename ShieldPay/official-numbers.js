'use strict';

/* Số chính thức của các đơn vị uy tín. Tra ngay trên máy, không gửi số đi đâu.
 *
 * Chỉ thêm số đọc được trên trang của chính đơn vị đó, kèm link trang. Không lấy từ báo hay trang tổng hợp.
 * Đơn vị có thể đổi số, nên mở lại các link vài tháng một lần rồi sửa CHECKED.
 */
globalThis.ShieldPayOfficial = (() => {

  const CHECKED = '28/12/2026';

  // [đơn vị, trang của đơn vị có ghi số, các số viết liền]
  const UNITS = [
    ['Vietcombank', 'https://www.vietcombank.com.vn/en/Personal/SPDV/Ngan-hang-so/Phone-banking',
      '1900545413'],
    ['BIDV', 'https://bidv.com.vn/vn/ca-nhan/lien-he',
      '19009247 19009248 02422200588 02422200520 0385190066 0385290066 0981910333 0866200333 0981915333 0981951333 0981358335 0862136388 0862159399'],
    ['MB', 'https://www.mbbank.com.vn/chi-tiet/tin-mb/tong-dai-chinh-thuc-va-duy-nhat-cua-mb/4297',
      '1900545426 02437674050 02422048899 19009045 02462976868'],
    ['VPBank', 'https://prime.vpbank.com.vn/info-hub/thong-bao-cac-so-dien-thoai-chinh-thuc-cua-tong-dai-vpbank',
      '1900545415 1800545415 1900234568 02473000000 02873000000 02367300000 02473056600 02873036688 02471017888 02473045415 02439288880 02473006699 02471023468'],
    ['TPBank', 'https://tpb.vn/tin-tuc/tin-tpbank/tpbank-trien-khai-tong-dai-cham-soc-khach-moi-19006036',
      '19006036 1900585885 02437683683 02473008668'],
    ['VIB', 'https://www.vib.com.vn/vn/lien-he',
      '18008180 18008192 18008195'],
    ['HDBank', 'https://hdbank.com.vn/vi/contact',
      '19006060 02839365555'],
    ['Eximbank', 'https://eximbank.com.vn/lien-he',
      '19006655'],
    ['Techcombank', 'https://techcombank.com/en/contact-us',
      '1800588822 02439446699 18006556 02473036556 02439446368 02473086789'],
    ['OCB', 'https://www.ocb.com.vn/en/customer-services',
      '19001846 02873056678'],
    ['ACB', 'https://acb.com.vn/en/contact-us',
      '1900545486 02838247247'],
    ['Agribank', 'https://www.agribank.com.vn/vn/lien-he',
      '1900558818 02432053205 02422332345 0373532345 0373482345 0373462345'],
    ['Sacombank', 'https://www.sacombank.com.vn/en/home/contact-us.html',
      '1800585888 1800585823 02835266060 02838469516'],
    ['VietinBank', 'https://www.vietinbank.vn/vietinbank-trien-khai-hotline-du-phong-cho-tong-dai-cham-soc-khach-hang-20250702011922-00-html',
      '1900558868 1800558866 1900558886 19006658 18006356 02439418868'],
    ['LPBank', 'https://lpbank.com.vn/cham-soc-khach-hang/bai-viet/1938-tong-dai-cskh-24-7-cham-trong-tung-ket-noi',
      '02462668668'],
    ['MSB', 'https://www.msb.com.vn/documents/20121/193926/',
      '19006083 02439445566'],
    ['SHB', 'https://www.shb.com.vn/1800-588-856-hotline-cua-shb/',
      '1800588856'],
    ['MoMo', 'https://www.momo.vn/hoi-dap/cach-lien-he-voi-momo',
      '1900545441 1900636652 1900636805 02854147667 02873065555 02899995555 02855555555 02888885555'],
    ['Zalopay', 'https://zalopay.vn/',
      '1900545436 02873077068 02873075068'],
    ['VNPT VinaPhone', 'https://vnpt.vn/doanh-nghiep/tu-van/cac-so-dien-thoai-cham-soc-khach-hang-chinh-thuc-cua-vnpt.html',
      '18001091 18001166 18001260 0888001091 0888000666 0918001260 0911001091'],
    ['Viettel', 'https://international.viettel.vn/customer/news/detail/viettel-mien-phi-cuoc-goi-toi-tong-dai-cham-soc-khach-hang',
      '18008098 18008119 18008000'],
    ['Điện lực miền Bắc', 'https://www.evn.com.vn/vi-VN/trung-tam-cskh/Trung-tam-cham-soc-khach-hang-60-144',
      '19006769'],
    ['Điện lực miền Trung', 'https://www.evn.com.vn/vi-VN/trung-tam-cskh/Trung-tam-cham-soc-khach-hang-60-144',
      '19001909'],
    ['Điện lực miền Nam', 'https://www.evn.com.vn/vi-VN/trung-tam-cskh/Trung-tam-cham-soc-khach-hang-60-144',
      '19001006 19009000'],
    ['Điện lực Hà Nội', 'https://www.evn.com.vn/vi-VN/trung-tam-cskh/Trung-tam-cham-soc-khach-hang-60-144',
      '19001288'],
    ['Điện lực TP.HCM', 'https://www.evn.com.vn/vi-VN/trung-tam-cskh/Trung-tam-cham-soc-khach-hang-60-144',
      '1900545454'],
    ['Giao Hàng Nhanh', 'https://ghn.vn/blogs/tin-tuc-ghn/thong-bao-ghn-doi-so-hotline-moi-tu-ngay-07-09-2021',
      '1900636677'],
    ['Giao Hàng Tiết Kiệm', 'https://ghtk.vn/blog/tong-dai-ghtk/',
      '19006092'],
    ['J&T Express', 'https://jtexpress.vn/vi/news-detail/thu-ngo',
      '19001088'],
    ['Viettel Post', 'https://en.viettelpost.com.vn/contact-us',
      '19008095 0983653311'],
    ['Vietnam Post', 'https://vnpost.vn/vi/hoat-dong-nganh/thong-bao-ve-tinh-trang-gia-mao-doanh-nghiep-buu-chinh-yeu-cau-nhan-buu-pham',
      '1900545481']
  ];

  const byNumber = new Map(UNITS.flatMap(([name, source, numbers]) => numbers.split(' ').map(n => [n, { name, source }])));

  // Trả về {name, source}, hoặc null khi số không có trong danh sách. Số nước ngoài thì không có.
  function find(current) { return current.foreign ? null : byNumber.get(current.digits) || null; }

  // Người bán đưa số tổng đài làm số của mình thì đèn vàng: số thật, nhưng không nói gì về người bán.
  function result(unit, fromSeller) {
    const formula = `Số chính thức không được chấm điểm, không tra thêm ở nơi khác. Nguồn: ${unit.source}`;
    if (fromSeller) {
      return {
        level: 'caution', score: null, signals: [], formula,
        label: 'Không phải số của người bán',
        verdict: `Đây là số tổng đài của ${unit.name}.`,
        advice: [{ title: 'Trước hết', text: 'Hãy xin số riêng của người bán rồi kiểm tra lại. Người bán né tránh thì chưa chuyển tiền.' }]
      };
    }
    return {
      level: 'official', score: 0, signals: [], formula,
      label: 'Số chính thức của ' + unit.name,
      verdict: `Số này có trên trang chính thức của ${unit.name}, đối chiếu ngày ${CHECKED}.`,
      advice: [
        { title: 'Khi có người gọi đến', text: `Kẻ gian có thể giả số này trên màn hình. Hãy tự bấm gọi lại số này để hỏi ${unit.name}.` },
        { title: 'Mã OTP và mật khẩu', text: 'Không đọc cho bất kỳ ai, kể cả người xưng là nhân viên.' }
      ]
    };
  }

  return { find, result };
})();
