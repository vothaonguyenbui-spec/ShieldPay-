# ShieldPay Web, demo_ver10

Web tĩnh (HTML, CSS, JavaScript thuần như extension). Không cần cài đặt, build hay API key.

## Chạy và đưa lên mạng

- Xem trên máy: mở `index.html` bằng trình duyệt.
- Đưa lên mạng: tải toàn bộ thư mục lên GitHub Pages, Netlify hoặc máy chủ tĩnh bất kỳ.

## Cấu trúc

| Tệp | Nội dung |
| --- | --- |
| `index.html` | Tất cả trang, chuyển trang bằng `#gioi-thieu` (trang đầu), `#kiem-tra`, `#giao-dich`, `#canh-bao`, `#huong-dan`, `#scam-sos`... |
| `js/content.js` | Cảnh báo, các bước hướng dẫn, hình vẽ. Sửa nội dung ở đây |
| `js/core/` | `Words` (chữ, tiền, ngày), `Ui` (báo lỗi, gắn form) |
| `js/model/article.js` | `PressArticle` (bài báo), `Article` (mẹo), `ArticleLibrary` (tìm, lọc, bài liên quan) |
| `js/model/bank.js` | `Bank`, `BankDirectory`: danh sách và tìm ngân hàng. Thêm ngân hàng ở đây |
| `js/model/report-book.js` | `ReportBook`: báo cáo và lịch sử người bán. Nối máy chủ thật thì thay lớp này |
| `js/model/risk.js` | `RiskEngine` và 9 lớp con của `RiskRule`, mỗi lớp chấm một yếu tố |
| `js/model/calendar.js` | `LunarDate` (âm lịch Việt Nam), `DayPhase` (buổi), `Holiday` (dịp lễ, cảnh nền, câu chúc) |
| `js/model/lessons.js` | Bài học của Shieldy: câu mẫu và đáp án. **Dạy thêm thì sửa tệp này** |
| `js/model/language.js` | `VietText` (chữ tắt, không dấu, gõ sai, Telex), `IntentModel` (học từ câu mẫu, tìm bài hợp nhất) |
| `js/model/shieldy-brain.js` | `ShieldyBrain`: nhớ câu trước, quyết định trả lời, hỏi lại hay nhận chưa biết |
| `js/model/question-box.js` | `QuestionBox`: ghi câu chưa trả lời được, gửi máy chủ khi có |
| `js/model/scam-advisor.js` | `ScamAdvisor`: tìm cụm thúc ép trong tin nhắn dán vào |
| `js/view/` | Mỗi phần giao diện một lớp: `IntroPage`, `QuickCheck`, `BankPicker`, `DealFlow`, `AccountPage`, `Shieldy` (chat), `ShieldyModel`, `ShieldyStudio` (khối 3D), `ShieldyCharacter`, `ShieldySky`, `ShieldyLoop`, `ShieldyCast` (nhân vật), `MiniWindow`, `Site` |
| `css/` | `quickcheck.css` từ extension, `shieldy.css` từ version 1, `site.css` cho phần còn lại |
| `assets/guide/` | Hình hướng dẫn. Chụp lại khi giao diện đổi, giữ tên tệp và tỷ lệ 16:10 |

## Tiện ích mở ngay

- Trang web không thể tự cài tiện ích vào Chrome: Google đã bỏ cách cài thẳng từ trang web.
- Chrome, Edge từ 116 và Firefox từ 151 trên máy tính: mở cửa sổ nhỏ luôn nổi trên mọi ứng dụng (Document Picture-in-Picture). Đóng tab ShieldPay thì cửa sổ cũng đóng.
- Safari, điện thoại, hoặc khi web bị nhúng trong trang khác: hiện tấm ghim kéo được ngay trên web.

## Hai cách chấm điểm

- Kiểm tra nhanh giữ như extension: đèn đổi màu ở 30 và 65 điểm; thông tin tự nhập không có điểm.
- Giao dịch giữ như version 1: đèn đổi màu ở 30 và 60 điểm; chấm cả thông tin tự nhập, đối chiếu dữ liệu mô phỏng.
- Web không còn nút mẫu thử, nên Kiểm tra nhanh trên web luôn báo chưa đủ dữ liệu. Phần chấm theo mẫu của extension vẫn nằm trong `js/view/quick-check.js`, chờ nối dữ liệu thật.
- Nút "Chấm điểm đầy đủ" chuyển thông tin tự nhập từ Kiểm tra nhanh sang Giao dịch.

## Khác extension

- Bỏ nút "Dùng link trang đang mở" vì trang web không đọc được tab khác.
- "Nghi bị lừa" mở trang Scam SOS trong web, điền sẵn thông tin từ hồ sơ.
- Thông tin tự nhập vẫn không có điểm, nhưng có thêm gợi ý tự đối chiếu.
- Hồ sơ lưu trên web và trong extension nằm riêng, chưa đồng bộ.

## Chưa có

- Backend: tài khoản thật, tra cứu cộng đồng, nhận báo cáo.
- Đọc chữ trong ảnh của Shieldy cần mạng (tải Tesseract từ cdnjs), chưa thử được.

## Đã kiểm tra (27/12/2026, Chromium 159)

- Cửa sổ nổi thật: mở, chọn ngân hàng, kiểm tra, chuyển sang Giao dịch, đóng.
- Tấm ghim: mở, kéo, thu nhỏ, lưu hồ sơ, đóng, ở 1280, 720 và 375 px.
- Giao dịch: 1.000 khách mô phỏng cho điểm giống hệt version 1.
- Chưa thử trên Safari, Firefox và điện thoại thật.

Đầu số và đường dẫn VNeID cần rà lại định kỳ. Font Be Vietnam Pro dùng giấy phép OFL (`fonts/OFL.txt`).

## Cảnh báo từ báo chí

- Tên bài, ngày, tên báo, link gốc nằm trong `SP.ARTICLES` ở `js/content.js`. Phần "Dấu hiệu" và "Nên làm" do ShieldPay tóm tắt từ bài gốc.
- Thêm bài: chép một mục `type: 'news'`, điền `date`, `title`, `src`, `photo`. Trang đầu tự lấy 6 bài mới nhất có ảnh. Ảnh để ở `assets/news/`.
- Ảnh thuộc bản quyền tòa soạn. Bản demo có ghi nguồn; trước khi vận hành thật cần xin phép từng tòa soạn.
- Ảnh không tải được thì web tự thay bằng hình vẽ `scene`.

## Shieldy

- Mắt nhìn theo con trỏ hoặc ô đang gõ, nhắm lại ở ô mật khẩu, đổi nét mặt khi chạm, khi chấm điểm và khi chat. Đứng yên 45 giây thì ngủ.
- Cảnh nền đổi theo giờ Việt Nam: ngày, hoàng hôn (17 giờ), đêm (19 giờ).
- Shieldy là mô hình 3D thật (three.js, `js/vendor/three.min.js`), dựng trong `js/view/shieldy-model.js`: `SvgSolid` đắp nét vẽ thành khối, `ShieldyModel` là thân, mặt, tay chân, `ShieldyStudio` là ánh sáng và máy quay. Đổi màu, mắt, miệng trong `ShieldyArt`.
- Một sân khấu 3D dùng chung cho mọi Shieldy; `ShieldyLoop` chỉ vẽ những hình đang thấy. Máy chậm thì tự giảm độ nét, rồi số khung hình; không chạy được 3D thì dùng ảnh trong `assets/shieldy/`.
- Kéo ngang trên Shieldy lớn để xoay, chạm để chào.
- Trạng thái đọc được ngay trên người Shieldy: huy hiệu trước ngực (✓ ! ? trái tim), vòng khóa bật mở khi có chuyện, thân chuyển đỏ khi báo động, cầm kính lúp khi đang kiểm tra.
- Hình minh họa ở các trang là ảnh dựng từ cùng mô hình (`assets/shieldy/canh-*.webp`). Muốn sửa hoặc thêm: sửa `ShieldyScene.ALL` trong `tools/shieldy-scenes.js`, mở `tools/index.html` qua máy chủ tĩnh rồi tải ảnh về. Đổi hình dáng Shieldy thì dựng lại ảnh.
- Tay chân đi theo biểu cảm: mỗi mục trong `ShieldyArt.MOODS` chọn một dáng trong `ShieldyArt.POSES`. Tay ghi bằng điểm đặt bàn tay (x, y), khuỷu tay do `ShieldyModel.elbow()` tự tính.
- Ngày lễ: đổi câu chúc và cảnh nền rơi (hoa mai, tuyết, giấy màu...). Shieldy không thay đồ, theo yêu cầu 28/12/2026. Thêm dịp mới: thêm một `Holiday` trong `calendar.js`.
- Xem trước một dịp: mở bảng điều khiển trình duyệt, gõ `SP.calendar.preview({ holiday: Holiday.find('tet') }); SP.cast.refresh()`.
- Chưa phải AI tạo sinh: Shieldy chọn đáp án có sẵn trong `lessons.js`. Muốn nối AI thật cần máy chủ giữ khóa API; điểm nối là nhánh `lost` trong `Shieldy.speak()`.

### Dạy Shieldy

1. Mở `#hop-cau-hoi` để xem câu Shieldy chưa trả lời được, bấm Sao chép.
2. Câu thuộc bài đã có: thêm vào `say` của bài đó trong `lessons.js`. Chuyện mới: thêm một bài mới.
3. Chạy `node tests/shieldy.test.js`. Sai nhiều hơn trước thì xem lại câu vừa thêm.

- Chắc thì trả lời luôn, chưa chắc thì hỏi "Ý bạn là việc nào?", không biết thì nhận là chưa biết và ghi lại. Ba ngưỡng `SURE`, `CLEAR`, `MAYBE` nằm trong `IntentModel`.
- Khách chọn đúng ý thì Shieldy nhớ câu đó trên máy của khách.
- Số, email, link, tên tài khoản được che trước khi ghi. Câu có dấu hiệu khủng hoảng tâm lý không bị ghi.
- Hộp câu hỏi hiện chỉ nằm trên từng trình duyệt. Muốn gom về một chỗ: điền địa chỉ máy chủ vào `QuestionBox.SERVER`, nơi đó cần cho phép CORS và nhận POST JSON. Khi bật, sửa bài `bao-mat` cho đúng sự thật.
- Đường dây Ngày Mai (096 306 1414, 13:00 đến 20:30, thứ Tư tới Chủ nhật) và các số 113, 115, 156, 5656 cần rà lại định kỳ. Đối chiếu 27/12/2026 theo findahelpline.com và vietnamnews.vn.
