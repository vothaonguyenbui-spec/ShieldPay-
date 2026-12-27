# ShieldPay QuickCheck — Chrome Extension Prototype v0.6

**Bản thử nghiệm.** Mục **Link** kiểm tra tài khoản Facebook bằng máy chủ ShieldPay trong thư mục `backend`. Mục **SĐT** hướng dẫn người mua tra số rồi chấm điểm câu trả lời. Năm mục còn lại vẫn là mô phỏng chạy trên máy: chưa có API ngân hàng hay đối chiếu nguồn ảnh/video.

## Kiểm tra tài khoản Facebook (từ v0.4)

1. Chạy máy chủ theo `backend/README.md`. Địa chỉ máy chủ nằm trong `config.js`.
2. Mở trang người bán trên Facebook, rồi **bấm biểu tượng ShieldPay ngay trên thẻ đó**. Chrome chỉ cho chụp thẻ sau lần bấm này. Mở thẻ mới hoặc sang web khác thì bấm lại một lần.
3. Chọn **Link**, chọn hồ sơ cá nhân hay Trang, rồi mở từng phần và bấm **Chụp màn hình này**. Mỗi lần bấm chụp một màn hình, tối đa 12 ảnh. Bấm **Che** để giấu phần riêng tư.
4. Nhập mã mời rồi bấm **Kiểm tra**. Kết quả hiện ngay, kèm đèn xanh, vàng hoặc đỏ. Chưa đủ dữ liệu thì không sáng đèn.
5. Xem các dấu hiệu dưới kết quả. Bấm **Sai** nếu AI đọc nhầm, hoặc **Có** nếu AI bỏ sót, điểm và đèn sẽ đổi theo.

Ảnh được gửi tới AI Gemini của Google sau khi người dùng đồng ý. Máy chủ không lưu ảnh, tên hay link. Phần chấm điểm chỉ được lưu khi người dùng bấm đồng ý sau kết quả, và xóa được trong tab **Đã lưu**. Mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra số điện thoại (từ v0.6)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **SĐT** và nhập số. Tiện ích cho biết đó là loại số gì, và đầu số có hay bị cảnh báo không.
3. Bấm **Mở checkscam.vn** và **Mở Google**. Số được điền sẵn. Xem có ai tố đúng số này không rồi chọn câu trả lời. checkaduytin.vn, nTrust và gọi thử là không bắt buộc.
4. Nhập mã mời rồi bấm **Kiểm tra**. Muốn đổi câu trả lời thì bấm **Sửa câu trả lời**.

Máy chủ ShieldPay không nhận số điện thoại, chỉ nhận các câu trả lời có hoặc không. Trang tra cứu mà người mua bấm mở thì có thấy số đó. Chưa ai tố một số không có nghĩa là số đó an toàn. Mức điểm chưa được kiểm chứng trên người bán thật.

## 1. Cài vào Chrome

1. Tải kho mã này về máy.
2. Mở Chrome trên máy tính → `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** → chọn thư mục `ShieldPay` (thư mục có `manifest.json`).
5. Ghim ShieldPay lên thanh công cụ, nhấn biểu tượng để mở **Side Panel**.

Nếu đang có v0.1 / v0.2: Chrome coi đây là Extension khác, hãy tắt hoặc xóa bản cũ để tránh nhầm. Yêu cầu Chrome 116 trở lên. Mục Link và mục SĐT với dữ liệu thật cần máy chủ.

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

Chọn một loại riêng lẻ (ví dụ Tài khoản) rồi bấm A/B/C vẫn chạy được; khi đó chỉ tính các yếu tố của nhóm đó nên điểm khác điểm đầy đủ.

## 4. Quyền riêng tư và giới hạn

- **Không tự động lưu.** Dữ liệu đang nhập chỉ nằm trong phiên; bấm **Lưu hồ sơ** mới ghi vào IndexedDB của Extension **trên máy này**. Chỉ mục Link và mục SĐT gửi dữ liệu lên máy chủ, như mô tả ở trên.
- **Năm mục mô phỏng không chấm điểm thông tin thật.** Chỉ dữ liệu khớp hoàn toàn bộ mẫu mới có điểm; thông tin tự nhập hiện **Chưa đủ dữ liệu**. Điểm là phép cộng/trừ trọng số demo trên dữ liệu hư cấu, không dùng để quyết định chuyển tiền.
- Chỉ khi bấm **Dùng link trang đang mở** hoặc **Chụp màn hình này**, extension mới xem link hoặc chụp thẻ hiện tại. Extension không đọc tin nhắn, không quét trang nền, không gửi request tự động.
- Ảnh/video chỉ xem trước trên máy (tối đa 8 MB); chỉ được lưu nếu bạn bấm Lưu hồ sơ. Nên che thông tin cá nhân trước khi đính kèm minh chứng thật.
- “Giao dịch thành công” và “Nghi bị lừa” là **tự khai**, chưa được kiểm duyệt. “Nghi bị lừa” mở website ShieldPay trong tab mới; cần tự chọn **Giao dịch → Bước 5 Scam SOS**. Chưa nộp báo cáo.
- Xóa hồ sơ trong tab **Đã lưu** sẽ xóa cả dữ liệu đính kèm. Hồ sơ lưu từ v0.2 (cùng thư mục) vẫn đọc được.

## 5. Cấu trúc file

- `manifest.json` — Manifest V3
- `background.js` — mở Side Panel khi nhấn biểu tượng
- `config.js` — địa chỉ máy chủ
- `shared/tools.js` — đồ dùng chung: gọi máy chủ, nhớ trên máy, xem ảnh lớn, hỏi đồng ý
- `shared/photos.js` — chụp, chọn, che và xóa ảnh
- `shared/review.js` — hiện dấu hiệu, sửa, xin lưu, hỏi kết cục
- `social.js` — phần riêng của kiểm tra tài khoản Facebook
- `phone.js` — phần riêng của kiểm tra số điện thoại
- `phone-number.js` — nhận dạng loại số và đầu số, chạy trên máy
- `sidepanel.html` — giao diện (3 tab)
- `styles.css` — bảng màu thương hiệu + màu đèn giao thông
- `app.js` — điều hướng, dữ liệu mẫu, chấm điểm minh họa, lưu/xóa hồ sơ, đánh giá
- `assets/` — logo, icon, ảnh/video mẫu hư cấu
- `preview.html` — bản xem độc lập (không có chức năng lưu đầy đủ; hãy cài Extension để thử lưu hồ sơ)

## 6. Hướng phát triển lên dữ liệu thật

Cần Backend và cơ sở dữ liệu có phân quyền, xin phép người dùng khi đồng bộ, kiểm duyệt và chống báo cáo giả, đo độ chính xác và cảnh báo nhầm trên bộ dữ liệu gán nhãn trước khi dùng Risk Engine thực tế. Điểm và phản hồi tự khai không được mặc định coi là dữ liệu đã xác minh.
