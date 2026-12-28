# ShieldPay QuickCheck — Chrome Extension Prototype v0.9

**Bản thử nghiệm.** Mục **Link Facebook** kiểm tra tài khoản Facebook bằng máy chủ ShieldPay trong thư mục `backend`. Mục **SĐT** tự tra số trên checkscam.vn và trên web rồi chấm điểm. Mục **STK ngân hàng** tự tìm bài tố số tài khoản và lấy tên chủ tài khoản để so. Bốn mục còn lại vẫn là mô phỏng chạy trên máy.

## Kiểm tra tài khoản Facebook (từ v0.4)

1. Chạy máy chủ theo `backend/README.md`. Địa chỉ máy chủ nằm trong `config.js`.
2. Mở trang người bán trên Facebook, rồi **bấm biểu tượng ShieldPay ngay trên thẻ đó**. Chrome chỉ cho chụp thẻ sau lần bấm này. Mở thẻ mới hoặc sang web khác thì bấm lại một lần.
3. Chọn **Link Facebook**, dán link, chọn hồ sơ cá nhân hay Trang, rồi mở từng phần và bấm **Chụp màn hình này**. Mỗi lần bấm chụp một màn hình, tối đa 12 ảnh. Bấm **Che** để giấu phần riêng tư. Link bài viết hay link chia sẻ thì tiện ích báo ngay, trước khi chụp.
4. Nhập mã mời rồi bấm **Kiểm tra**. Kết quả hiện ngay, kèm đèn xanh, vàng hoặc đỏ. Chưa đủ dữ liệu thì không sáng đèn.
5. Xem các dấu hiệu dưới kết quả. Bấm **Sai** nếu AI đọc nhầm, hoặc **Có** nếu AI bỏ sót, điểm và đèn sẽ đổi theo.

Trang chưa cho thấy bài nào cũ hơn 30 ngày, hoặc Trang mới lập dưới 90 ngày, thì đèn không sáng dù không có dấu hiệu nào khác.

Ảnh được gửi tới AI Gemini của Google sau khi người dùng đồng ý. Máy chủ không lưu ảnh, tên hay link. Phần chấm điểm chỉ được lưu khi người dùng bấm đồng ý sau kết quả, và xóa được trong tab **Đã lưu**. Mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra số điện thoại (từ v0.7)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **SĐT**, nhập số và mã mời, rồi bấm **Kiểm tra**. Lần đầu ShieldPay hỏi đồng ý gửi số đi tra.
3. Kết quả hiện ngay. Hộp **Đã tra ở đâu** liệt kê các bài tố tìm được. Mở link để xem, rồi bấm **Đúng**, **Chỉ là tranh chấp** hoặc **Sai**, điểm và đèn sẽ đổi theo.
4. Muốn chắc hơn thì mở **Tự kiểm tra thêm** ngay dưới kết quả: Google, checkaduytin.vn, nTrust, gọi thử.

Dán số kèm chữ, ví dụ “0900000001 (zalo)”, vẫn nhận.

**Ai đưa số.** Gặp số tổng đài hoặc đầu số hay bị cảnh báo, tiện ích hỏi ai đưa số này. Đầu số chỉ cộng điểm khi số đó tự gọi cho người mua, vì các cảnh báo nói về cuộc gọi lạ.

**Số chính thức.** Số tổng đài có trong `official-numbers.js` được 0 điểm và đèn xanh khi số đó gọi cho người mua, và đèn vàng khi người bán đưa làm số của mình. Không gửi số đi đâu. Mỗi số trong danh sách lấy từ trang của chính đơn vị đó. Kẻ gian có thể giả số này khi gọi đến, nên kết quả nhắc người dùng tự gọi lại.

**Nơi tra số.** Tiện ích hỏi thẳng checkscam.vn, còn tìm trên web thì qua máy chủ ShieldPay tới Brave Search. Máy chủ không lưu số. Không tra được một nơi thì ghi rõ, không coi là không ai tố. Không tra được checkscam.vn thì đèn không sáng, trừ khi nơi khác đã có dấu hiệu. Trang này có chặn truy cập tự động từ một số mạng, và cần xin phép họ trước khi cho người ngoài dùng.

Bài tìm trên web là máy tự lọc nên có thể nhầm. Khi người mua chưa bấm **Đúng**, các bài đó chỉ hiện là **chưa chắc là bài tố**: 25 điểm cho tất cả, và không tự làm đèn đỏ. Mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra tài khoản ngân hàng (từ v0.8)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **STK ngân hàng**, nhập số và chọn ngân hàng. Tên chủ tài khoản hiện ra ngay, lần đầu ShieldPay hỏi đồng ý trước.
3. Chọn đang mua của **Cá nhân** hay **Shop**. Cá nhân thì nhập tên người bán trên Facebook, Zalo. Shop thì nhập tên chủ shop nếu biết, và đánh dấu nếu shop nói là công ty hoặc hộ kinh doanh. Rồi bấm **Kiểm tra**.
4. Trả lời ngay dưới kết quả: app ngân hàng của bạn có cảnh báo tài khoản này không. Điểm và đèn đã hiện sẵn, bấm **Chỉ ghi chưa xác thực** hoặc **Nghi lừa đảo, bị chặn** thì máy chấm lại.
5. Xem bài tố tìm được rồi bấm **Đúng**, **Chỉ là tranh chấp** hoặc **Sai**. Điểm và đèn đổi theo.

**Nơi tra.** Tiện ích hỏi thẳng checkscam.vn. Máy chủ ShieldPay tìm trên web bằng Brave Search và lấy tên chủ tài khoản bằng VietQR của Casso. Không nơi nào nhận tên người bán, tên này chỉ được so trên máy. Máy chủ không lưu số tài khoản hay tên.

**So tên.** Hai tên không có gì chung, hoặc chỉ chung họ hay chữ đệm, thì cộng 20 điểm, kể cả khi tên trên mạng là biệt danh. Trùng tên gọi nhưng phần còn lại khác thì cộng 10 điểm. Tên shop hay công ty nhận ra được, tên viết tắt và chỉ có tên gọi thì không cộng điểm. Không có tên chủ shop thì không cộng điểm, và máy nhắc hỏi shop chủ tài khoản là ai. Shop nói là công ty mà tài khoản đứng tên cá nhân thì cộng 10 điểm. Không lấy được tên chủ tài khoản thì gõ tên hiện trong app ngân hàng ngay dưới kết quả, tên này cũng chỉ được so trên máy. Gõ sai tên người bán thì sửa ở màn hình nhập. Tên khớp không được trừ điểm, vì kẻ gian có thể chọn tài khoản trùng tên.

**Lượt lấy tên.** ShieldPay chỉ lấy tên khi chọn ngân hàng, dán số hoặc rời ô số, không lấy khi đang gõ. Cùng một tài khoản thì không lấy lại cho đến khi đóng tiện ích.

**Cách đếm bài tố.** Bài cũ vẫn tính như bài mới. Bài trên web chưa được xác nhận, bài ghi ngân hàng khác, và cảnh báo trên checkscam.vn không ghi ngân hàng đều là **chưa chắc là bài tố**: 25 điểm cho tất cả, và không tự làm đèn đỏ. Người mua bấm **Đúng** thì thành bài tố, bấm **Chỉ là tranh chấp** hoặc **Sai** thì không tính. Mức điểm chưa được kiểm chứng trên người bán thật.

## 1. Cài vào Chrome

1. Tải kho mã này về máy.
2. Mở Chrome trên máy tính → `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** → chọn thư mục `ShieldPay` (thư mục có `manifest.json`).
5. Ghim ShieldPay lên thanh công cụ, nhấn biểu tượng để mở **Side Panel**.

Nếu đang có v0.1 / v0.2: Chrome coi đây là Extension khác, hãy tắt hoặc xóa bản cũ để tránh nhầm. Yêu cầu Chrome 116 trở lên. Mục Link Facebook, SĐT và STK ngân hàng cần máy chủ.

## 2. Bố trí màn hình (từ v0.9)

Bảng màu và font giữ từ v0.2.

**Màn hình nhập**
- Chọn loại thông tin bằng lưới biểu tượng. Mục nào chưa tra thật thì có nhãn **Mô phỏng**.
- Mỗi mục có khung nhập riêng, nên đổi mục không mất chữ đã gõ. Chỉ **Kiểm tra mới** mới xóa.
- Nút **Kiểm tra** luôn nằm trong tầm nhìn. Mã mời nhập một lần, sau đó thu lại thành **Đã nhập mã mời. Đổi**.
- Mẫu A, B, C chỉ có ở mục mô phỏng.

**Màn hình kết quả**, từ trên xuống
1. **Đèn và điểm**, kèm hai mốc trên dải điểm: vàng từ 20, đỏ từ 45. Mục mô phỏng còn dùng mốc 30 và 65. Ngay dưới là **Đã tra** và **Chưa tra được** những nơi nào.
2. **Nên làm gì?**
3. **Nơi đã tra**, các bài tố, và những câu chỉ người mua trả lời được. Trả lời xong thì điểm và đèn đổi tại chỗ.
4. **Dấu hiệu** đã tìm thấy và không thấy.

**Đọc bài tố.** Mỗi bài có ba nút: **Đúng**, **Chỉ là tranh chấp**, **Sai**. Tranh chấp, ví dụ cãi nhau vì giao chậm, thì không tính điểm nhưng vẫn giữ link.

**Màn hình Đã lưu.** Hồ sơ giữ cả dấu hiệu, link bài tố, tên chủ tài khoản và những nơi đã tra lúc đó. Bấm **Nghi bị lừa** thì hiện ngay ba bước cần làm.

## 3. Demo nhanh

1. Mở **Kiểm tra**, chọn **Nhập nhiều mục**.
2. Bấm **A**, **B** hoặc **C**, rồi bấm **Kiểm tra**. Đủ các nhóm thì điểm mẫu là 12, 46 và 82.
3. Bấm **Lưu hồ sơ**, mở tab **Đã lưu**, chọn hồ sơ rồi cập nhật kết quả giao dịch.

Chọn một mục mô phỏng riêng lẻ, ví dụ Giá, rồi bấm A, B, C vẫn chạy được. Khi đó chỉ tính các yếu tố của mục đó.

## 4. Quyền riêng tư và giới hạn

- **Không tự động lưu.** Dữ liệu đang nhập chỉ nằm trong phiên; bấm **Lưu hồ sơ** mới ghi vào IndexedDB của Extension **trên máy này**. Chỉ các mục Link Facebook, SĐT và STK ngân hàng gửi dữ liệu lên máy chủ, như mô tả ở trên. Bốn số cuối dùng để hỏi lại sau 14 ngày chỉ nhớ trên máy này.
- **Bốn mục mô phỏng không chấm điểm thông tin thật.** Chỉ dữ liệu khớp hoàn toàn bộ mẫu mới có điểm; thông tin tự nhập hiện **Chưa đủ dữ liệu**. Điểm là phép cộng/trừ trọng số demo trên dữ liệu hư cấu, không dùng để quyết định chuyển tiền.
- Chỉ khi bấm **Dùng link trang đang mở** hoặc **Chụp màn hình này**, extension mới xem link hoặc chụp thẻ hiện tại. Extension không đọc tin nhắn, không quét trang nền. Số chỉ được gửi đi tra khi bấm **Kiểm tra**. Riêng tên chủ tài khoản được lấy ngay khi nhập đủ số và ngân hàng, sau khi người dùng đồng ý.
- Ảnh/video chỉ xem trước trên máy (tối đa 8 MB); chỉ được lưu nếu bạn bấm Lưu hồ sơ. Nên che thông tin cá nhân trước khi đính kèm minh chứng thật.
- “Đã nhận đúng hàng” và “Nghi bị lừa” là **tự khai**, chưa được kiểm duyệt. ShieldPay không nộp báo cáo thay người dùng. Nút mở trang Scam SOS nằm dưới ba bước cần làm; ở trang đó tự chọn **Giao dịch → Bước 5 Scam SOS**.
- Xóa hồ sơ trong tab **Đã lưu** sẽ xóa cả dữ liệu đính kèm. Hồ sơ lưu từ v0.2 (cùng thư mục) vẫn đọc được.

## 5. Cấu trúc file

- `manifest.json` — Manifest V3
- `background.js` — mở Side Panel khi nhấn biểu tượng
- `config.js` — địa chỉ máy chủ, và bản máy chủ cần có để tiện ích nhắc chạy lại khi máy chủ còn là bản cũ
- `shared/tools.js` — đồ dùng chung: mã mời, gọi máy chủ, nhớ trên máy, xem ảnh lớn, hỏi đồng ý
- `shared/photos.js` — chụp, chọn, che và xóa ảnh
- `shared/review.js` — hiện dấu hiệu, sửa, xin lưu, hỏi kết cục
- `shared/sources.js` — hộp nơi đã tra, từng bài tố, và các câu hỏi ngay dưới kết quả
- `social.js` — phần riêng của kiểm tra tài khoản Facebook
- `phone.js` — phần riêng của kiểm tra số điện thoại
- `phone-lookup.js` — tự tra checkscam.vn và tìm trên web, dùng cho cả SĐT và STK ngân hàng
- `bank.js` — phần riêng của kiểm tra tài khoản ngân hàng
- `banks.js` — danh sách ngân hàng, mã BIN và các cách viết tên
- `bank-names.js` — so tên chủ tài khoản với tên người bán trên mạng xã hội, chạy trên máy
- `official-numbers.js` — số chính thức của các đơn vị, kèm trang nguồn
- `phone-number.js` — nhận dạng loại số và đầu số, chạy trên máy
- `sidepanel.html` — giao diện (3 tab)
- `styles.css` — bảng màu thương hiệu + màu đèn giao thông
- `app.js` — điều hướng, dữ liệu mẫu, chấm điểm minh họa, lưu/xóa hồ sơ, đánh giá
- `assets/` — logo, icon, ảnh/video mẫu hư cấu
- `preview.html` — bản xem độc lập (không có chức năng lưu đầy đủ; hãy cài Extension để thử lưu hồ sơ)

## 6. Hướng phát triển lên dữ liệu thật

Cần Backend và cơ sở dữ liệu có phân quyền, xin phép người dùng khi đồng bộ, kiểm duyệt và chống báo cáo giả, đo độ chính xác và cảnh báo nhầm trên bộ dữ liệu gán nhãn trước khi dùng Risk Engine thực tế. Điểm và phản hồi tự khai không được mặc định coi là dữ liệu đã xác minh.
