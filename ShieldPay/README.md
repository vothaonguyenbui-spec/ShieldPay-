# ShieldPay QuickCheck — Chrome Extension Prototype v0.8

**Bản thử nghiệm.** Mục **Link** kiểm tra tài khoản Facebook bằng máy chủ ShieldPay trong thư mục `backend`. Mục **SĐT** tự tra số trên checkscam.vn và trên web rồi chấm điểm. Mục **Tài khoản** tự tìm bài tố số tài khoản và lấy tên chủ tài khoản để so. Bốn mục còn lại vẫn là mô phỏng chạy trên máy.

## Kiểm tra tài khoản Facebook (từ v0.4)

1. Chạy máy chủ theo `backend/README.md`. Địa chỉ máy chủ nằm trong `config.js`.
2. Mở trang người bán trên Facebook, rồi **bấm biểu tượng ShieldPay ngay trên thẻ đó**. Chrome chỉ cho chụp thẻ sau lần bấm này. Mở thẻ mới hoặc sang web khác thì bấm lại một lần.
3. Chọn **Link**, chọn hồ sơ cá nhân hay Trang, rồi mở từng phần và bấm **Chụp màn hình này**. Mỗi lần bấm chụp một màn hình, tối đa 12 ảnh. Bấm **Che** để giấu phần riêng tư.
4. Nhập mã mời rồi bấm **Kiểm tra**. Kết quả hiện ngay, kèm đèn xanh, vàng hoặc đỏ. Chưa đủ dữ liệu thì không sáng đèn.
5. Xem các dấu hiệu dưới kết quả. Bấm **Sai** nếu AI đọc nhầm, hoặc **Có** nếu AI bỏ sót, điểm và đèn sẽ đổi theo.

Ảnh được gửi tới AI Gemini của Google sau khi người dùng đồng ý. Máy chủ không lưu ảnh, tên hay link. Phần chấm điểm chỉ được lưu khi người dùng bấm đồng ý sau kết quả, và xóa được trong tab **Đã lưu**. Mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra số điện thoại (từ v0.7)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **SĐT**, nhập số và mã mời, rồi bấm **Kiểm tra**. Lần đầu ShieldPay hỏi đồng ý gửi số đi tra.
3. Kết quả hiện ngay. Hộp **Đã tra ở đâu** liệt kê các bài tố tìm được. Mở link để xem, rồi bấm **Sai** nếu bài đó không tố số này, điểm và đèn sẽ đổi theo.
4. Muốn chắc hơn thì trả lời thêm ở mục **Tự kiểm tra thêm**: Google, checkaduytin.vn, nTrust, gọi thử.

**Số chính thức.** Số tổng đài có trong `official-numbers.js` được 0 điểm và đèn xanh, không gửi số đi đâu. Mỗi số trong danh sách lấy từ trang của chính đơn vị đó. Kẻ gian có thể giả số này khi gọi đến, nên kết quả nhắc người dùng tự gọi lại.

**Nơi tra số.** Tiện ích hỏi thẳng checkscam.vn, còn tìm trên web thì qua máy chủ ShieldPay tới Brave Search. Máy chủ không lưu số. Không tra được một nơi thì ghi rõ, không coi là không ai tố. Không tra được checkscam.vn thì đèn không sáng, trừ khi nơi khác đã có dấu hiệu. Trang này có chặn truy cập tự động từ một số mạng, và cần xin phép họ trước khi cho người ngoài dùng.

Bài tìm trên web là máy tự lọc nên có thể nhầm. Khi người mua chưa bấm **Đúng**, tất cả bài đó chỉ tính bằng một bài và không tự làm đèn đỏ. Mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra tài khoản ngân hàng (từ v0.8)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **Tài khoản**, nhập số và chọn ngân hàng. Tên chủ tài khoản hiện ra ngay, lần đầu ShieldPay hỏi đồng ý trước.
3. Chọn đang mua của **Cá nhân** hay **Shop**. Cá nhân thì nhập tên người bán trên Facebook, Zalo. Shop thì nhập tên chủ shop nếu biết, và đánh dấu nếu shop nói là công ty hoặc hộ kinh doanh. Rồi bấm **Kiểm tra**.
4. Trả lời ngay dưới kết quả: app ngân hàng của bạn có cảnh báo tài khoản này không. Điểm và đèn đã hiện sẵn, bấm **Có cảnh báo** thì máy chấm lại.
5. Xem bài tố tìm được rồi bấm **Đúng** hoặc **Sai**. Điểm và đèn đổi theo.

**Nơi tra.** Tiện ích hỏi thẳng checkscam.vn. Máy chủ ShieldPay tìm trên web bằng Brave Search và lấy tên chủ tài khoản bằng VietQR của Casso. Không nơi nào nhận tên người bán, tên này chỉ được so trên máy. Máy chủ không lưu số tài khoản hay tên.

**So tên.** Hai tên không có gì chung, hoặc chỉ chung họ hay chữ đệm, thì cộng 20 điểm, kể cả khi tên trên mạng là biệt danh. Trùng tên gọi nhưng phần còn lại khác thì cộng 10 điểm. Tên shop hay công ty nhận ra được, tên viết tắt và chỉ có tên gọi thì không cộng điểm. Không có tên chủ shop thì không cộng điểm, và máy nhắc hỏi shop chủ tài khoản là ai. Shop nói là công ty mà tài khoản đứng tên cá nhân thì cộng 10 điểm. Gõ sai tên thì sửa ở màn hình nhập. Tên khớp không được trừ điểm, vì kẻ gian có thể chọn tài khoản trùng tên.

**Lượt lấy tên.** ShieldPay chỉ lấy tên khi chọn ngân hàng, dán số hoặc rời ô số, không lấy khi đang gõ. Cùng một tài khoản thì không lấy lại cho đến khi đóng tiện ích.

**Cách đếm bài tố.** Bài cũ vẫn tính như bài mới. Bài chỉ ghi một ngân hàng khác thì không tính, trừ khi người mua bấm **Đúng**. Bài trên web chưa được xác nhận, và cảnh báo trên checkscam.vn không ghi ngân hàng, gộp lại chỉ bằng một bài nên không tự làm đèn đỏ. Mức điểm chưa được kiểm chứng trên người bán thật.

## 1. Cài vào Chrome

1. Tải kho mã này về máy.
2. Mở Chrome trên máy tính → `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** → chọn thư mục `ShieldPay` (thư mục có `manifest.json`).
5. Ghim ShieldPay lên thanh công cụ, nhấn biểu tượng để mở **Side Panel**.

Nếu đang có v0.1 / v0.2: Chrome coi đây là Extension khác, hãy tắt hoặc xóa bản cũ để tránh nhầm. Yêu cầu Chrome 116 trở lên. Mục Link, SĐT và Tài khoản với dữ liệu thật cần máy chủ.

## 2. Thay đổi ở v0.3 (theo góp ý: “nhiều chữ, không biết bắt đầu từ đâu”)

Giữ nguyên bảng màu và font. Giảm chữ, làm rõ điểm bắt đầu.

**Màn hình nhập**
- Bỏ phần giới thiệu dài, bỏ chữ phụ và cảnh báo trên trang nhập.
- Chọn loại thông tin bằng **lưới biểu tượng** ngay đầu trang: Tài khoản, SĐT, Link, Tin nhắn, Ảnh/Video, Giá, Nhập nhiều mục.
- Mỗi lần chỉ hiện **đúng các ô của loại đã chọn**, một nút **Kiểm tra** lớn.
- **Dữ liệu mẫu A / B / C**: một chạm điền sẵn toàn bộ ô của loại đang chọn (thay cho hàng chục nút “Dữ liệu mẫu” từng ô). Chọn mẫu → bấm Kiểm tra.
- “Nhập nhiều mục”: các nhóm thu gọn, nhóm nào đã có dữ liệu hiện dấu ✓.
- Gộp 4 tab thành **3 tab ở dưới**: Kiểm tra · Kết quả · Đã lưu. Bỏ trang “Phương thức” riêng.

**Màn hình kết quả — các hộp thông tin**
1. **Hộp điểm**: điểm 0–100 + **đèn giao thông** (xanh / vàng cam / đỏ), thanh điểm, một câu kết luận ngắn, các nhóm đã kiểm tra.
2. **Đáng chú ý nhất**: yếu tố cộng điểm nhiều nhất, làm nổi bật.
3. **Các yếu tố khác**: gạch đầu dòng ngắn, chấm màu theo mức độ, điểm cộng/trừ.
4. **Nên làm gì?**: 2 gạch đầu dòng ngắn.
- Cách tính điểm, đánh giá 1–5 sao và góp ý được **thu gọn**, chỉ mở khi cần.
- Điểm mẫu giữ nguyên: **A = 12, B = 46, C = 82** khi nhập đủ các nhóm.

**Màn hình Đã lưu**: rút gọn chữ; trạng thái giao dịch chọn bằng 3 nút.

## 3. Demo nhanh

1. Mở **Kiểm tra** → chọn **Nhập nhiều mục**.
2. Bấm **A**, **B** hoặc **C** → bấm **Kiểm tra**.
3. Xem đèn giao thông, hộp trọng điểm và hộp “Nên làm gì?”.
4. Bấm **Lưu hồ sơ** → tab **Đã lưu** → chọn hồ sơ → cập nhật kết quả giao dịch.

Chọn một loại riêng lẻ (ví dụ Giá) rồi bấm A/B/C vẫn chạy được; khi đó chỉ tính các yếu tố của nhóm đó nên điểm khác điểm đầy đủ.

## 4. Quyền riêng tư và giới hạn

- **Không tự động lưu.** Dữ liệu đang nhập chỉ nằm trong phiên; bấm **Lưu hồ sơ** mới ghi vào IndexedDB của Extension **trên máy này**. Chỉ các mục Link, SĐT và Tài khoản gửi dữ liệu lên máy chủ, như mô tả ở trên.
- **Bốn mục mô phỏng không chấm điểm thông tin thật.** Chỉ dữ liệu khớp hoàn toàn bộ mẫu mới có điểm; thông tin tự nhập hiện **Chưa đủ dữ liệu**. Điểm là phép cộng/trừ trọng số demo trên dữ liệu hư cấu, không dùng để quyết định chuyển tiền.
- Chỉ khi bấm **Dùng link trang đang mở** hoặc **Chụp màn hình này**, extension mới xem link hoặc chụp thẻ hiện tại. Extension không đọc tin nhắn, không quét trang nền. Chỉ khi bấm **Kiểm tra** ở mục SĐT hoặc Tài khoản, extension mới gửi số đi tra.
- Ảnh/video chỉ xem trước trên máy (tối đa 8 MB); chỉ được lưu nếu bạn bấm Lưu hồ sơ. Nên che thông tin cá nhân trước khi đính kèm minh chứng thật.
- “Giao dịch thành công” và “Nghi bị lừa” là **tự khai**, chưa được kiểm duyệt. “Nghi bị lừa” mở website ShieldPay trong tab mới; cần tự chọn **Giao dịch → Bước 5 Scam SOS**. Chưa nộp báo cáo.
- Xóa hồ sơ trong tab **Đã lưu** sẽ xóa cả dữ liệu đính kèm. Hồ sơ lưu từ v0.2 (cùng thư mục) vẫn đọc được.

## 5. Cấu trúc file

- `manifest.json` — Manifest V3
- `background.js` — mở Side Panel khi nhấn biểu tượng
- `config.js` — địa chỉ máy chủ, và bản máy chủ cần có để tiện ích nhắc chạy lại khi máy chủ còn là bản cũ
- `shared/tools.js` — đồ dùng chung: gọi máy chủ, nhớ trên máy, xem ảnh lớn, hỏi đồng ý
- `shared/photos.js` — chụp, chọn, che và xóa ảnh
- `shared/review.js` — hiện dấu hiệu, sửa, xin lưu, hỏi kết cục
- `shared/sources.js` — hộp nơi đã tra và từng bài tố
- `social.js` — phần riêng của kiểm tra tài khoản Facebook
- `phone.js` — phần riêng của kiểm tra số điện thoại
- `phone-lookup.js` — tự tra checkscam.vn và tìm trên web, dùng cho cả SĐT và Tài khoản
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
