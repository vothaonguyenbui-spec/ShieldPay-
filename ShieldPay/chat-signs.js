'use strict';

/* Tìm dấu hiệu lừa đảo trong đoạn chat bằng các khuôn câu cố định, ngay trên máy người mua. Không dùng AI.
 * Mã dấu hiệu trùng với chat/rules.json của máy chủ. Ở đây không có điểm, máy chủ mới chấm.
 * Khuôn được so trên chữ không dấu, viết thường. Thêm cách nói mới thì thêm vào SIGNS, kèm một đoạn chat giả trong
 * backend/tests/mock_chats.json, cả đoạn phải bắt lẫn đoạn mua bán bình thường không được bắt.
 */
globalThis.ShieldPayChatSigns = (() => {

  const { contacts } = ShieldPayChatText;
  // Bỏ dấu làm "đừng" và "đúng" giống nhau, nên giữ chúng khác nhau: dunq và dungz. Chữ gõ không dấu vẫn là dung.
  const plain = text => ShieldPayChatText.plain(String(text).normalize('NFC').replace(/đừng/gi, 'dunq').replace(/đúng/gi, 'dungz'));

  const NO = '(?:khong|ko|kh|k|kg|hk|hok|hong|hem|khum|hem|chua)';
  const PAY = '(?:ck|ckhoan|chuyen(?: khoan| tien)?|thanh toan|bank|nap|dong(?! (?:goi|hang|hop|don|bang|kiem|form))|gui tien)';
  const LINK = '(?:link|lien ket|duong dan|qr|ma nay|form|trang (?:nay|minh gui|ben minh)|web nay|website|vo day|vao day)';
  const PROOF = '(?:vid|video|clip|anh that|hinh that|anh tay|tag|proof|anh kem|hinh kem|vid check|anh check|goi video|call video|goi|call)';
  const re = (...parts) => new RegExp(parts.join(''));

  // Câu kể chuyện kẻ gian hoặc khuyên người khác, không phải lời đòi. Có trong tin thì bỏ qua cả tin, trừ khi có vế đòi rõ ràng (ASK).
  const STORY = re('canh bao|canh giac|gia mao|gia danh|lua dao|\\bscam|\\bbi lua|di lua|may ban lua|thang lua|\\bai (?:nhan|xin|hoi|keu|bao|doi|goi)\\b',
    '|\\b(?:ho|no|chung no|tui no|dua|thang|ke|nguoi la|ng la|may dua|co nguoi|co ng) (?:nao |do |ta |la )?(?:ma )?(?:keu|bao|xin|doi|nhan)\\b');
  // "Shop không lừa đảo đâu" là lời tự khen, không phải lời cảnh báo.
  const BOAST = re('\\b', NO, ' (?:phai |he |co |bao gio )*(?:lua dao|scam|lua)(?: ai| dao| b| ban| khach)?\\b');
  const isStory = text => STORY.test(text.replace(new RegExp(BOAST, 'g'), ' '));
  const ASK = /\b(?:cho|giup|gui) (?:minh|shop|em|ben minh|ad|m|e)(?: (?:nha|nhe|nhen|di|voi|a|luon|lien|cai|b|ban))*$/;
  /* Lời dặn đừng làm. Chỉ tính trong cùng một vế câu với chỗ khớp, vì kẻ gian cũng dặn
   * "đọc mã OTP cho mình nha, đừng đưa cho ai khác". */
  const DONT = re('\\b(?:dunq|dung|tuyet doi khong|cam)(?: co)?(?: bao gio)? (?:chuyen|ck|gui|dua|cho|doc|cung cap|bam|nhap|tin|cai|vao|quet|nghe|lam)\\b|\\b', NO, ' (?:he |co |bao gio |can )*(?:yeu cau|hoi|xin|doi|duoc dua|duoc doc|duoc gui)\\b|\\b', NO, ' (?:can|phai) (?:\\w+ )?', PAY, '\\b');
  /* Hẹn cho xem hàng sau thì chưa phải từ chối, nên không tính điểm, chỉ nhắc người mua chờ (Nora chốt 31/12/2026).
   * Là lời hẹn khi nói "chưa", nói lúc nào sẽ quay, hoặc đang không ở chỗ để hàng.
   * Không phải lời hẹn khi bắt trả tiền trước rồi mới cho xem, khi nói trước giờ chưa từng quay, hoặc khi nói thẳng là không. */
  const SHOW = '(?:quay|chup|gui|goi|call)';
  const NEVER = '(?:khong|ko|kh|k|kg|hk|hok|hong|hem|khum)';
  const LATER = [
    re('\\bchua (?:the |kip |tien |ranh )*(?:co |lam )?(?:de )?', SHOW, '\\b'),
    re('\\bchua co .{0,12}\\b', PROOF, '\\b'),
    re('\\b(?:toi nay|toi|chieu|mai|lat|lat nua|ti nua|cuoi tuan|hom sau|bua sau|hom khac|khi nao ve|ve nha|ve toi)\\b(?:(?!\\b', NO, '\\b).){0,30}\\b', SHOW, '\\b'),
    re('\\b', NEVER, ' (?:co )?o nha\\b|\\bdang (?:o (?:ngoai|truong|cong ty|cty|cho lam|que)|di (?:lam|hoc|choi|cong tac))\\b|\\bchua ve\\b')
  ];
  const NOT_LATER = re('\\b(?:', PAY, '|coc|tra tien|tien)\\b|\\bchua (?:tung|bao gio)\\b|\\btruoc (?:gio|nay)\\b|\\b', NEVER, ' (?:thich|muon|can|bao gio)\\b|\\b', NEVER, ' ', SHOW, '.{0,20}\\b(?:dau|nua)\\b|\\b(?:ngai|luoi|phien)\\b');
  const SHOWS = re('\\b(?:', PROOF, '|quay|chup)\\b');
  const isLater = text => SHOWS.test(text) && LATER.some(shape => shape.test(text)) && !NOT_LATER.test(text);

  /* who     lời của ai, mặc định là người bán
   * any     có một khuôn khớp là đủ
   * not     khớp khuôn này thì bỏ qua câu đó
   * excuse  true thì lời kể và lời dặn đừng làm (STORY, DONT) không bị tính
   * later   lời hẹn làm sau, cũng bỏ qua, nhưng được trả về riêng để nhắc người mua. firstOnly là số khuôn đầu mà lời hẹn được bỏ qua
   * span    2 là so cả trên hai tin liền nhau, vì nhiều người ngắt một câu thành nhiều tin
   */
  const SIGNS = {
    take_access: {
      any: [
        re('(?:gui|cho|doc|cung cap|nhap|xin|chup|bao|dua).{0,30}\\b(?:otp|o t p|ma xac (?:nhan|minh|thuc)|mat khau|password|ma pin|cvv)\\b'),
        re('\\b(?:otp|o t p|ma xac (?:nhan|minh|thuc)|mat khau|password|ma pin|cvv)\\b.{0,30}(?:gui|cho|doc|cung cap|bao|dua) (?:cho )?(?:shop|minh|em|ben|m|e|t|anh|chi|ke toan)\\b'),
        re('\\b(?:otp|o t p)\\b.{0,20}(?:la bao nhieu|la gi|so may)'),
        re('(?:doc|cho|gui|xin|bao).{0,20}\\bma\\b(?: \\d so)?.{0,20}(?:vua|moi)? ?(?:gui |ve |nhan ).{0,15}(?:dien thoai|dt|may|tin nhan)'),
        re('\\b(?:doc|gui|cho|bao).{0,20}\\d (?:chu )?so.{0,12}(?:vua|moi) (?:gui|ve|nhan)'),
        re('\\b(?:gui|cho|doc|xin|dua).{0,20}\\b(?:mk|pass) (?:voi |cua |cai )?(?:pass |mk )?(?:fb|facebook|mail|gmail|nick|acc|ngan hang|app|icloud)\\b'),
        re('(?:dien|nhap|gui|cho|doc|chup|xin).{0,20}\\bso the\\b(?! (?:cao|dien thoai|thanh vien|bao hanh|sinh vien|tich diem|hoc sinh))'),
        re('(?:chup|gui|cho).{0,25}\\bthe (?:ngan hang|atm|tin dung)'),
        re('teamviewer|anydesk|ultraviewer|\\bapk\\b|(?:tai|cai|cai dat|down|download)\\b.{0,20}\\b(?:app|ung dung) (?:nay|kia|do|theo|minh gui|ben minh gui|xac (?:minh|nhan|thuc))'),
        re('(?:quet|xac (?:minh|thuc)).{0,12}khuon mat'),
        re('(?:chia se|share|bat).{0,15}man hinh(?! (?:story|bai|post))')
      ],
      not: /wifi|tu do|locker|mat khau (?:cua|khoa)/, excuse: true
    },
    pay_to_receive: {
      any: [
        re('(?:bam|click|an|nhan|nhap|truy cap|vao|mo|quet|scan|dang nhap|dien|theo).{0,40}\\b', LINK, '\\b.{0,70}(?:nhan (?:lai )?(?:tien|coc|hoan)|hoan (?:lai )?(?:tien|coc)(?! \\d+%)|rut tien|tien (?:la |se )?ve|mo khoa|nhap (?:thong tin )?(?:the|tai khoan|stk))'),
        re('(?:nhan (?:lai )?(?:tien|coc)|hoan (?:tien|coc)|rut tien).{0,50}(?:bam|click|truy cap|vao|quet|scan|dang nhap|dien).{0,20}\\b', LINK, '\\b'),
        re('\\b', LINK, '\\b.{0,40}(?:thong tin|tai khoan|stk).{0,30}\\b(?:tien|coc)\\b.{0,15}(?:ve|hoan)\\b'),
        re('dang nhap.{0,20}(?:ngan hang|internet banking|app ngan hang|vnpay)'),
        // Chỉ dẫn nhập một mã hay số tiền trong app ngân hàng để "nhận tiền" thật ra là lệnh chuyển đi.
        re('(?:nhap|go|dien).{0,20}\\bma (?:nhan tien|hoan tien|giao dich|giai ngan|hoan coc)'),
        re('(?:chon|vao|dung).{0,25}(?:vnpay|vi dien tu|tra gop|the tin dung).{0,50}(?:nhan (?:lai )?tien|hoan (?:tien|coc))')
      ],
      not: /(?:de|xem|coi).{0,10}(?:bang gia|feedback|fb)/, excuse: true, span: 2
    },
    pay_again: {
      any: [
        re('\\b', PAY, ' (?:khoan )?(?:giup |ho )?(?:minh |shop |em |e |m )?(?:lai(?! (?:bill|anh|hinh|man hinh|dia chi|dc|dot))|(?:them )?(?:1 |mot )?lan nua)\\b'),
        re('(?:sai|(?:khong|ko|k) dungz?|nham|thieu|quen) (?:ghi )?(?:noi dung|cu phap|nd|ndck).{0,140}\\b', PAY, '.{0,30}\\b(?:lai|nua|lan nua)\\b'),
        re('\\b(?:chua|', NO, ') (?:ghi nhan|nhan duoc|thay|len|vao|noi|vo|cap nhat|khop).{0,60}\\b', PAY, '.{0,25}\\b(?:lai|lan nua)\\b'),
        re('(?:lam|thuc hien|tao|gui) (?:them |lai )?(?:1 |mot )?(?:lenh|giao dich|lan)(?: chuyen(?: khoan| tien)?)? (?:nua|khac|moi|lai)'),
        re('(?:dong bang|bi treo|bi giu|treo|kich hoat|mo khoa|giai ngan|xac (?:minh|thuc)).{0,80}\\b', PAY, ' (?:them|bu|lai|tiep|nua)'),
        re('\\b(?:', PAY, '|coc) (?:them|bu|tiep) .{0,50}(?:kich hoat|mo khoa|giai ngan|xac (?:minh|thuc)|hoan (?:tien|coc)|rut)'),
        re('(?:rut|nhan lai|hoan).{0,25}(?:tien|coc).{0,30}\\b', PAY, ' (?:them|bu|tiep|truoc)'),
        re('(?:loi he thong|he thong.{0,12} loi|bi treo|treo (?:tien|don|lenh)|vuot han muc|\\bloi roi).{0,140}\\b', PAY, '.{0,30}\\b(?:lai|them|nua|lan 2)\\b'),
        re('\\b', PAY, '.{0,80}\\b(?:de|moi) (?:duoc |co the |ke toan |shop |he thong |ben minh |ben em )?(?:hoan (?:lai )?(?:tien|coc|khoan)|nhan lai (?:tien|coc)|rut tien|tra lai (?:tien|coc))'),
        re('\\b', PAY, '.{0,120}(?:ke toan|he thong|ngan hang).{0,30}(?:hoan|tra|nha) (?:lai|ve (?:\\d|cho|tien|tk|stk)|ca|khoan|tien|lan)'),
        re('\\b(?:', PAY, '|coc) (?:them|bu|tiep) .{0,60}(?:du han muc|tra ve|hoan ve|khop lenh)'),
        re('\\bgui lai \\d+ ?(?:k|tr|\\.000).{0,40}(?:giup|cho minh|cho shop)'),
        re('\\b', PAY, '.{0,60}(?:hoan|tra) (?:lai )?(?:khoan|lan) (?:kia|dau|truoc|cu)')
      ],
      // "đợt 2" là trả nốt theo thỏa thuận. "Mình chuyển lại bạn 50k" là người bán hoàn tiền.
      not: re('\\b(?:dot|ki|ky) (?:2|hai|cuoi)\\b|(?<!lai )(?<!loi roi )\\blan (?:2|hai|cuoi)\\b(?!.{0,40}(?:hoan|tra))|phan con lai|\\b(?:minh|shop|ben minh|ben em|em|e|m|tui|t|ad)(?: (?:da|vua|se|dang|moi|xin|xin phep|sang|chieu|toi|lien))? (?:', PAY, '|hoan)(?: khoan| tien)? (?:tra )?lai(?! (?:lan|giup|cho (?:shop|minh|em|ben)|dungz? ))|neu (?:ck |chuyen )?loi'),
      excuse: true, span: 2, when: 'after'
    },
    extra_fee: {
      any: [
        re('(?:phi|tien|khoan) (?:de )?(?:bao hiem|hai quan|thong quan|kich hoat|xac (?:minh|nhan|thuc)|luu kho|giu hang|dam bao|ky quy|ho so|hoan tien|doi ten|sang ten|xu ly|giai ngan|mo khoa|dong bang|phat sinh|vat|van chuyen dac biet)'),
        re('(?:dong|nop|tra|', PAY, ') (?:them )?(?:\\d+ ?k? )?(?:tien )?thue\\b'),
        re('hai quan.{0,30}(?:giu|dong|nop)'),
        re('coc (?:van chuyen|ship|giao hang).{0,60}(?:tra lai|hoan)')
      ],
      not: /\bbtc\b|ban to chuc|cung duoc|neu (?:b |ban )?muon|(?:khong|ko|k) thi thoi|mien phi|\bbao\b.{0,6}\broi\b|co ghi trong bai/, excuse: true, when: 'after', isNew: true
    },
    changed_deal: { custom: changedDeal, when: 'after' },
    no_reply: { custom: stalling, when: 'after' },
    not_sent: { note: ['not_sent', 'unreachable'], when: 'after' },
    threat: {
      any: [
        re('\\b', NO, ' (?:chiu )?(?:', PAY, '|tra|coc).{0,70}(?:phot|cong an|\\bca\\b|block|kien|blacklist|black list|mat (?:het |luon )?(?:coc|tien)|dang (?:bai|len|hinh|anh|info))'),
        re('\\b(?:minh|shop|t|tui|tao|ben minh|la) (?:se |cho )?(?:dang|dua|post|tung) .{0,12}(?:mat|hinh|anh|info|thong tin|ten) (?:cua )?(?:may|m|ban|b|ba|ong|em|e|chi)\\b.{0,15}(?:len|vo|vao)'),
        re('(?:', PAY, '|tra).{0,40}\\b(?:', NO, '|chu) (?:thi |la )?(?:minh|shop|t|tui|tao|ben minh) (?:se )?(?:phot|kien|block|bao|dang)'),
        re('\\b(?:luat su|khoi kien|kien (?:ra|len) toa|phat (?:gap|hop dong|vi pham)|giay trieu tap|giay moi.{0,15}cong an)'),
        re('\\b(?:cho|goi|keu|nho) (?:nguoi|anh em|dan).{0,12}(?:toi|den|qua|ghe).{0,12}(?:nha|truong|cho lam|tan noi)\\b.{0,20}(?:kiem|tim|noi chuyen|xu)'),
        re('\\b(?:bung|huy|bo) (?:keo|coc|don).{0,25}(?:minh|t|tao|shop).{0,6}(?:up |dang |boc )?phot'),
        re('\\b', NO, ' (?:', PAY, '|tra).{0,20}\\b(?:dung|dunq) trach\\b'),
        re('(?:se|cho|la|thi) (?:boc phot|phot|dang (?:bai|info|len)|bao (?:cong an|ca)\\b|kien).{0,60}(?:neu|', NO, ' (?:', PAY, '|tra|coc))')
      ],
      not: /phi ship|bom hang|bi bom|\b(?:dot|ki) \d|\bai (?:bung|huy|bo)|=\)\)|(?:khong|ko|k) mua la|buon lam|bao cong an (?:chu|ma)/, excuse: true, span: 2
    },
    other_account: { custom: otherAccount },
    own_middleman: {
      any: [
        re('\\b(?:trung gian|gdtg|mid)\\b.{0,30}(?:cua (?:shop|minh|ben|em)|quen cua|ben (?:shop|minh|em)|do (?:shop|minh|ben))'),
        re('\\b(?:ban|nguoi quen|chi|anh|em) (?:cua )?(?:shop|minh|em)\\b.{0,20}(?:lam|dung|giu tien).{0,10}(?:trung gian|gdtg|mid)'),
        re('\\b(?:trung gian|gdtg|mid)\\b (?:thi )?(?:minh |shop |ben minh )?', NO, ' (?:lam|nhan|di|choi)|giao dich (?:thang|truc tiep).{0,20}(?:trung gian|gdtg|mid)|\\btg cua (?:minh|shop|ben minh)'),
        re('\\b(?:chi|phai) (?:nhan |di |qua |dung |giao dich qua ).{0,20}\\b(?:trung gian|gdtg|mid)\\b.{0,30}(?:nay|quen|cua|ben)'),
        re('\\b', NO, ' (?:nhan|di|qua|lam|choi|can|thich|giao dich|gd|dung|ranh|muon).{0,14}\\b(?:trung gian|gdtg|mid)\\b'),
        re('\\b(?:trung gian|gdtg|mid)\\b.{0,40}(?:mat (?:phi|cong|thoi gian)|lau|phien|ruom ra|ton).{0,60}(?:thoi|thang|truc tiep|', PAY, ')')
      ],
      not: /trung gian (cua (nhom|group|gr)|nao cung|ben ban)|admin (nao|nhom|group|gr) (cung|b chon|ban chon)|(khong|ko|k) can (trung gian|gdtg|mid) (cung duoc|neu)|chua (dung|di|giao dich).{0,15}(trung gian|gdtg|mid)|la admin/
    },
    hard_to_trace: {
      any: [re('(?:the cao|card dien thoai|the dien thoai|the nap|the game|the garena|\\bthe (?:viettel|mobi|mobifone|vina|vinaphone|vietnamobile)|ma (?:the|seri)|gift ?card|the qua tang|usdt|bitcoin|tien ao|tien dien tu)')],
      not: re('\\b', NO, ' (?:nhan|lay|ban).{0,12}(?:the|card|usdt|tien ao)|(?:the|card).{0,30}\\b', NO, ' ban\\b|\\bban \\d+ ?k|trung thuong|tang kem'), excuse: true
    },
    no_proof: {
      any: [
        re('\\b', NO, ' (?:the |the nao )?(?:quay|chup|gui|cho|nhan|lam|co|goi|call|ranh quay|tien quay).{0,25}\\b', PROOF, '\\b'),
        re('\\b', PROOF, '\\b.{0,25}\\b', NO, ' (?:quay|chup|gui|cho|nhan|lam|co|goi) ?(?:duoc|dau|nha|a|b|ban)?\\b'),
        re('(?:hang|do|no).{0,20}(?:o kho|kho xa|kho khac|o xa|gui kho).{0,40}(?:chiu|', NO, ')'),
        re('(?:hinh|anh).{0,20}(?:tren bai|trong bai|tren post|dang bai).{0,25}(?:that|roi|do)'),
        re('(?:thich|muon|can gi|can chi|chup them|quay them).{0,8}(?:quay|chup|video|clip)|', NO, ' (?:chup|quay) them|anh that ma\\b|', NO, ' mua thi thoi'),
        re('\\b(?:camera|cam|dien thoai|dt|may)\\b.{0,12}(?:hu|hong|be|vo).{0,30}', NO, ' (?:quay|chup|goi|call)'),
        re('\\b(?:ngai|luoi|ban|phien)\\b.{0,25}', NO, ' (?:quay|chup|goi|call)'),
        re('\\b(?:so|lo)\\b.{0,25}(?:lay|dem|xai).{0,20}(?:scam|lua|di ban|dang)'),
        re('\\b', NO, ' tin (?:thi|tuong thi)? ?(?:thoi|dung|', NO, ' mua|bo qua|ban khac|(?:mua|qua|di|kiem) (?:cho|shop|ban|nguoi) khac)')
      ],
      not: /(^| )(ban|b|khach) (khong|ko|k) (quay|gui|co)|\b(chua|khong ranh|ko ranh|k ranh)\b.{0,30}\b(toi|chieu|mai|cuoi tuan|lat|de)\b.{0,20}\b(quay|gui|chup|nho)|(khong|ko|k) (cho|nhan) anh (tren mang|che)/, unless: offersProof, later: isLater, firstOnly: 2
    },
    rush: {
      any: [
        re('(?:trong|con|cho|toi da)(?: vong)? \\d{1,2} ?(?:p|ph|phut)\\b.{0,60}(?:', PAY, '|huy|het|mat|ban|coc)'),
        re('(?:', PAY, '|coc).{0,40}(?:trong|con)(?: vong)? \\d{1,2} ?(?:p|ph|phut)\\b'),
        re('(?:', PAY, '|coc).{0,25}(?:gap(?! (?:doi|\\d))|ngay bay gio|ngay lap tuc|nhanh (?:len|di|giup|tay)|ngay di|lien di|le (?:di|len|giup))'),
        re('\\b(?:nhanh|le) (?:len|di)\\b.{0,40}(?:nguoi|khach|ban kia)'),
        re('\\b\\d{1,2} ?(?:p|ph|phut) nua\\b.{0,40}(?:', PAY, '|huy|het|mat|ban)'),
        re('\\b', NO, ' (?:', PAY, '|coc).{0,20}\\b(?:ban|nhuong|sang|de) (?:cho )?(?:ban|nguoi|khach|b) (?:khac|sau)'),
        re('(?:', PAY, '|coc).{0,30}', NO, ' (?:la|thi) (?:het|mat slot|mat hang|ban (?:cho )?(?:nguoi|ban) khac|nhuong)'),
        re('(?:khach|nguoi khac|ban khac).{0,25}(?:lay|chot|mua|qua).{0,15}(?:la|thi) (?:khoi|het|mat)'),
        re('(?:nhieu nguoi|co nguoi|nguoi khac|khach khac).{0,40}(?:hoi|doi|xep hang|cho|muon lay).{0,60}(?:', PAY, '|coc)')
      ],
      not: /\bdlck\b|\d{1,2} ?(?:p|ph|phut) (?:nua minh|ra|la minh)|chuyen nhanh 24/, excuse: true, span: 2
    },
    no_check: {
      any: [
        re('\\b', NO, ' (?:nhan |ship |gui |di |lam |ho tro |co |choi )?(?:cod|dong kiem)\\b'),
        re('\\b', NO, ' (?:cho |duoc |ho tro )(?:khach |b |ban )?(?:kiem|xem|mo|dong kiem)(?: hang| tra)?')
      ],
      not: /(cod|kiem).{0,20}(cung duoc|van duoc|duoc nha)/
    },
    deleted: { note: ['deleted'] },
    move_app: {
      any: [re('\\b(?:qua|sang|ib|add|nhan|lien he|kb|ket ban|vao|chuyen qua|rep|inbox).{0,20}\\b(?:zalo|zl|tele|telegram|whatsapp|insta|ig|viber)\\b')],
      not: re('cho (?:shipper|ban khac|khach)|\\b', NO, ' (?:dung|xai|co) (?:zalo|zl|tele|ig|insta)')
    }
  };


  // ---------- Những dấu hiệu cần nhìn nhiều tin ----------

  // Nhắc tới nhận hàng rồi mới trả, sau đó lại đòi trả hết mới giao. Người giao hàng đòi chuyển trước cũng vào đây.
  function changedDeal(chat) {
    const promised = chat.findIndex((m, i) => (m.who === 'seller' || chat[i + 1]?.who === 'seller' && /^(u|uh|um|da|vang|ok|oke|duoc|dung)\b/.test(chat[i + 1].plain)) && re('(?:nhan (?:duoc )?(?:hang)?|kiem (?:tra )?(?:hang )?|xem hang).{0,25}(?:roi|moi|xong).{0,12}(?:tra|', PAY, ')|\\bcod\\b.{0,20}(?:duoc|ok|nha)|(?:duoc|ok|co).{0,12}\\bcod\\b').test(m.plain)
      && !re('\\b', NO, ' .{0,12}(?:cod|kiem)').test(m.plain));
    const demand = re('\\b', PAY, '.{0,30}(?:not|het|du|full|phan con lai|100|truoc).{0,60}(?:roi|moi|de|truoc khi|xong|thi).{0,25}(?:gui|giao|ship|di don|nhan hang)|\\b', NO, ' (?:con )?(?:thu ho|nhan cod|cod).{0,40}', PAY, '|(?:thu ho|cod).{0,15}nua.{0,40}', PAY);
    return chat.filter((m, i) => m.who === 'seller' && (promised >= 0 && i > promised && demand.test(m.plain)
      || promised >= 0 && i > promised && re('(?:doi|chinh sach|quy dinh|kho moi).{0,60}', PAY, '.{0,12}(?:het|du|full|truoc|not)').test(m.plain)
      || re('(?:shipper|nguoi giao|ben giao|buu ta|don vi van chuyen).{0,60}', PAY, '.{0,40}(?:truoc|moi giao|de giao)').test(m.plain)));
  }

  /* Khất từ ba lần trở lên, hoặc người mua nhắn nhiều tin cuối mà không ai trả lời.
   * Trễ một hai lần là chuyện thường của hàng đặt trước nên không tính. */
  const PROMISE = re('(?:chac |de |thoi )?(?:thu [2-7]|t[2-7]|chu nhat|cn|mai|ngay mai|toi nay|chieu|cuoi tuan|tuan sau|tuan toi|qua tuan|thang sau|may hom nua|vai hom|it hom|lat nua|ti nua|mot).{0,35}(?:gui|ship|di don|hoan|tra|', PAY, '|co hang)',
    '|(?:rang|co|chiu kho) (?:cho|doi)|(?:xe|hang|don).{0,15}(?:tre|cham|ket)|(?:dang|dag|hom nay|nay) (?:o que|ban|di hoc|di lam|om|benh|nam vien|o vien|ve que|o que|di choi)|\\b(?:quen|ket|tre|delay|cham) (?:mat|hang|chuyen|xiu|chut|ti|qua)|(?:doi|cho) (?:them|minh them|shop them)|thong cam|(?:qua tuan|tuan sau|thu [2-7]|mai) (?:nhe|nha|nhen|a)|nhap vien|(?:chua|', NO, ') (?:di|gui|ra) (?:gui |buu dien )?duoc|buu dien (?:nghi|dong|dong cua)|', NO, ' co (?:ma van don|mvd|ma)\\b|nha (?:co|minh co) (?:viec|chuyen|tang)');
  function stalling(chat, paidAt) {
    const promises = chat.filter((m, i) => i > paidAt && m.who === 'seller' && PROMISE.test(m.plain) && !isStory(m.plain));
    if (promises.length >= 3) return promises.slice(-3);
    const lastReply = chat.reduce((last, m, i) => m.who === 'seller' ? i : last, -1);
    const tail = chat.slice(Math.max(lastReply, paidAt) + 1);
    const asked = tail.filter(m => m.who === 'buyer');
    const waited = tail.some((m, i) => i > 0 && m.who === 'note' && (m.kind === 'time' || m.kind === 'missed_call'));
    return asked.length >= 3 && waited ? asked.slice(-2) : [];
  }

  // Người nhà, người quen. "của anh nha em", "của bác là gì" chỉ là cách gọi nhau nên phải có "mình" theo sau.
  const RELATIVE = '(?:(?:me|vo|chong|chu shop|quan ly|nguoi nha|em gai|em trai|chi gai|anh trai|nhan vien|ke toan|nguoi quen|dong nghiep)\\b(?! (?:roi|chua|khong|gui|nao))|(?:ma|ba|bo|chi|anh|em|ban|di|co|chu|cau|ong|bac|ny) (?:minh|em|tui|shop|m)\\b)';
  const ACCOUNT = '\\b(?:stk|tk|tai khoan|so tai khoan)\\b';
  function otherAccount(chat, paidAt) {
    const said = chat.filter(m => m.who === 'seller' && !isStory(m.plain) && (
      re('(?:muon|nho) (?:tam |do )?', ACCOUNT, '|', ACCOUNT, '.{0,40}(?:muon tam|muon do|nho (?:ban|nguoi))').test(m.plain)
      || re(ACCOUNT, '.{0,30}(?:cua|dung ten|ten) ', RELATIVE, '|', ACCOUNT, ' ', RELATIVE, '|\\bten (?:nay|do|kia)\\b.{0,6}\\bla ', RELATIVE).test(m.plain)
      || re(ACCOUNT, '.{0,20}(?:(?:dang |bi |het )(?:loi|khoa|bao tri|han muc)|hong|hu roi)|', ACCOUNT, '.{0,25}(?:vuot|qua) han muc').test(m.plain)
      || re('\\b', PAY, ' (?:giup |ho )?(?:minh |shop )?(?:qua|sang|vao|vo) (?:stk|tk|tai khoan|so) (?:khac|moi|nay thay|(?:cua )?', RELATIVE, ')').test(m.plain)));
    if (said.length) return said;
    // Đưa số tài khoản khác sau khi đã nhận tiền. Gửi hai số cùng lúc cho khách chọn thì không tính.
    if (paidAt < 0) return [];
    const before = new Set(contacts(chat.slice(0, paidAt + 1)).accounts.map(a => a.digits));
    const later = contacts(chat.slice(paidAt + 1)).accounts.filter(a => !before.has(a.digits));
    return before.size && later.length ? chat.filter(m => m.who === 'seller' && later.some(a => a.text === m.text)).slice(0, 1) : [];
  }

  // Không quay từng món nhưng vẫn gửi ảnh thật hoặc cách kiểm tra khác thì không phải là từ chối.
  function offersProof(chat) {
    const offer = re('(?:gui|quay|chup|co|xem|cho|check|de).{0,30}\\b(?:', PROOF.slice(3, -1), '|legit|clg|feedback|proof)\\b');
    return chat.some(m => m.who === 'seller' && offer.test(m.plain) && !re('\\b', NO, ' ').test(m.plain))
      || chat.some(m => m.who === 'seller' && /\b(nhung|bu lai|thay vao do|ma).{0,40}(legit|proof|feedback|anh that|cod)\b/.test(m.plain));
  }


  // ---------- Đã chuyển tiền chưa ----------

  const DONE = '(?:roi|r|rui|xong|thanh cong)';
  const PAID_BUYER = re('\\b(?:', PAY, '|coc|tra (?:du )?tien|gui tien)\\b.{0,45}\\b', DONE, '\\b|\\b(?:lo|da|vua|moi) (?:', PAY, '|coc)\\b|\\b(?:', PAY, '|coc)\\b.{0,12}\\b(?:\\d+ ?(?:k|tr)|du|full).{0,30}\\bluc\\b|\\bbill (?:day|ne|cua minh)|bao thanh cong|^done\\b|\\bnhan \\d lan',
    '|\\btien (?:coc )?(?:cua )?(?:minh|em).{0,25}\\bdau\\b|\\b(?:tra|hoan) (?:lai )?(?:tien|coc)(?: lai)? (?:cho|giup) (?:minh|em)');
  // Chưa trả, đang hỏi trước, hoặc kể chuyện lần khác.
  const NOT_PAID = re('\\b(?:chua|', NO, '|de|se|dinh|neu|khi|sap|chuan bi|muon|tinh|lan truoc)\\b(?: \\w+){0,3} (?:', PAY, '|coc|nhan)\\b|\\b(?:', PAY, '|coc)\\b.{0,20}\\b', DONE, '\\b.{0,12}\\b(?:bao lau|khi nao co|thi|moi|nhan hang|ma huy|co duoc|bao minh|gui bill)\\b|(?:', PAY, '|coc).{0,12}chua\\b');
  const PAID_SELLER = re('(?:da|vua) nhan (?:du |duoc )?(?:tien|coc|ck|chuyen khoan)|nhan (?:duoc |du )?(?:tien|coc|ck) (?:roi|r|cua)|tien (?:ve|vao) roi|nhan \\d lan|\\b(?:b|ban|khach|chi|anh|em)\\b.{0,12}(?:', PAY, '|coc|ghi).{0,8} (?:sai|nham|thieu|du)\\b|\\bsai (?:noi dung|cu phap|nd) (?:roi|nen|a|r|ma)\\b|\\b(?:', PAY, '|tra) not');
  const NOT_PAID_SELLER = re('\\b(?:chua|khi nao|neu|sau khi|khi|nho|dunq|dung)\\b.{0,25}(?:nhan|sai|not)|khach (?:truoc|khac|kia)|het (?:slot|hang)|mon do|not.{0,12}(?:khi|hang ve)|nhan hang.{0,8}tra not');

  function paidAt(chat) {
    return chat.findIndex(m => m.who === 'buyer' ? PAID_BUYER.test(m.plain) && !NOT_PAID.test(m.plain) : m.who === 'seller' && PAID_SELLER.test(m.plain) && !NOT_PAID_SELLER.test(m.plain));
  }

  const MONEY = re('\\b(?:', PAY, '|coc|stk|tk|tien|gia|cod|bill|full|bao nhieu)\\b|\\d ?(?:k|tr|d|vnd|nghin|cu)\\b|\\d\\.000');


  /* messages  từ ShieldPayChatText
   * paid      'yes' | 'no' khi người mua đã trả lời câu "đã chuyển tiền chưa", bỏ trống thì đoán theo đoạn chat
   * Trả về { kind, guessed, enough, sellerCount, found: {mã: [tin]}, later: [tin hẹn cho xem hàng sau] }. kind là 'before' hoặc 'after' (trước, sau khi chuyển tiền).
   */
  function read(messages, paid) {
    const chat = messages.map(m => ({ ...m, plain: m.who === 'note' ? '' : plain(m.text).replace(/[“”"']/g, '') }));
    const at = paidAt(chat);
    const kind = paid ? (paid === 'yes' ? 'after' : 'before') : at >= 0 ? 'after' : 'before';
    // Người mua nói đã trả mà đoạn chat không có câu nào nhắc thì xét cả đoạn.
    const from = kind === 'after' ? at : -1;
    const found = {};
    for (const [id, sign] of Object.entries(SIGNS)) {
      // Máy đoán chưa trả tiền có thể sai, mà lời đòi chuyển lại thì chỉ có sau khi trả, nên vẫn tìm để hỏi người mua.
      if (sign.when && sign.when !== kind && (paid || id !== 'pay_again')) continue;
      const hits = sign.note ? chat.filter(m => m.who === 'note' && sign.note.includes(m.kind)) : sign.custom ? sign.custom(chat, from) : phrases(chat, sign, from);
      if (hits.length && !sign.unless?.(chat)) found[id] = hits.map(({ who, text }) => ({ who, text }));
    }
    const sellerCount = chat.filter(m => m.who === 'seller').length;
    const later = found.no_proof ? [] : chat.filter(m => m.who === 'seller' && isLater(m.plain)).map(({ who, text }) => ({ who, text }));
    return { kind, guessed: at >= 0 ? 'after' : 'before', enough: sellerCount >= 3 && chat.some(m => MONEY.test(m.plain)), sellerCount, found, later };
  }

  // Vế câu chứa chỗ khớp, từ dấu câu trước tới dấu câu sau.
  function clauseAt(text, { index, 0: found }) {
    const start = Math.max(...[',', '.', '!', '?', ';'].map(mark => text.lastIndexOf(mark, index))) + 1;
    const rest = text.slice(index + found.length).search(/[,.!?;]/);
    return text.slice(start, rest < 0 ? undefined : index + found.length + rest);
  }

  function phrases(chat, sign, from) {
    const hits = [];
    const isExcused = (text, match) => {
      const clause = clauseAt(text, match);
      return DONT.test(clause) || isStory(text) && (isStory(clause) || !ASK.test(clause.trim()));
    };
    const fits = text => !sign.not?.test(text) && sign.any.some((shape, i) => {
      if (i < sign.firstOnly && sign.later(text)) return false;
      const match = text.match(shape);
      return match && !(sign.excuse && isExcused(text, match));
    });
    chat.forEach((m, i) => {
      if (m.who !== 'seller') return;
      if (fits(m.plain)) {
        // Khoản đã nói từ trước khi nhận tiền thì không phải khoản phát sinh.
        const said = sign.isNew && sign.any.map(shape => m.plain.match(shape)?.[0]).find(Boolean);
        if (said && chat.some((o, j) => o.who === 'seller' && j <= from && o.plain.includes(said))) return;
        hits.push(m);
        return;
      }
      const next = chat[i + 1];
      if (sign.span === 2 && next?.who === 'seller' && !fits(next.plain) && fits(m.plain + ' , ' + next.plain)) hits.push({ who: 'seller', text: m.text + ' / ' + next.text });
    });
    return hits;
  }

  return { read, isLater: text => isLater(plain(text)), ids: Object.keys(SIGNS) };
})();
