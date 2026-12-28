# ShieldPay: kiểm tra tài khoản Facebook, số điện thoại và tài khoản ngân hàng của người bán

Với tài khoản Facebook, AI đọc ảnh chụp, các phần phụ kiểm tra lại AI, rồi quy tắc cố định cộng điểm rủi ro. Với số điện thoại, tiện ích tra checkscam.vn, máy chủ tìm bài tố trên web bằng Brave Search, không dùng AI. Với tài khoản ngân hàng, có thêm bước lấy tên chủ tài khoản bằng VietQR của Casso. Máy chủ nối phần này với extension trong thư mục `ShieldPay`, hiện chỉ chạy trên máy của bạn.

**Bản thử nghiệm.** Mức điểm chưa được kiểm chứng trên người bán thật. Hồ sơ giả lập chỉ cho biết mã làm đúng quy tắc, không cho biết quy tắc đúng.

## Chạy thử

Cần Python 3.9 trở lên. Mở Terminal trong thư mục `backend`:

```
python3 -m pip install -r requirements.txt
python3 show_mocks.py
python3 -m unittest
```

Lệnh thứ hai in kết quả từng hồ sơ cạnh cách tính tay. Lệnh cuối chạy toàn bộ kiểm tra tự động.

Phần đọc lại chữ cần thêm Tesseract, cài bằng `brew install tesseract tesseract-lang`. Không cài thì phần này tự tắt, các phần khác vẫn chạy.

## Chạy máy chủ trên máy

```
bash run_server.sh
```

Lệnh này tự cài thư viện vào thư mục `.venv`, hỏi khóa Google AI Studio, khóa Brave Search, app_id và app_secret của Casso, thử khóa, rồi chạy máy chủ ở cổng 8000. Khóa không hiện trên màn hình và không ghi ra tệp nào. Chưa có khóa Brave thì nhấn Enter để bỏ qua, mục SĐT và STK ngân hàng vẫn tra checkscam.vn. Chưa có Casso cũng nhấn Enter, người mua tự gõ tên hiện trong app ngân hàng. Mã mời là `thu-nghiem`, đổi bằng biến `SHIELDPAY_INVITE_CODES`, nhiều mã thì cách nhau bằng dấu phẩy.

Nếu tự gõ lệnh `uvicorn`, hãy giữ `--no-access-log`, vì nhật ký mặc định ghi cả địa chỉ mạng của người dùng và mã bản ghi.

Các giới hạn đổi được bằng biến môi trường: `SHIELDPAY_CHECKS_PER_CODE` (20 lượt một mã mỗi ngày) và `SHIELDPAY_CHECKS_PER_DAY` (120 lượt mỗi ngày cho tất cả). `SHIELDPAY_SEARCHES_PER_DAY` là số lần tìm trên web mỗi ngày (30), vì Brave tặng khoảng 1.000 lượt mỗi tháng. SĐT và STK ngân hàng dùng chung số này. `SHIELDPAY_NAMES_PER_DAY` là số lần lấy tên chủ tài khoản mỗi ngày (20), vì Casso cho cá nhân 500 lượt và chỉ cấp một lần. Khi hết lượt hoặc AI lỗi, người mua tự chọn dấu hiệu.

Phần chấm điểm được đồng ý lưu nằm trong tệp `shieldpay.db`, không đưa lên GitHub. Khi lên Cloud Run, phần này phải đổi sang Firestore vì tệp trên Cloud Run mất khi máy khởi động lại.

Nếu tự gõ lệnh `uvicorn`, đặt khóa trong biến `GEMINI_API_KEY`, `BRAVE_API_KEY`, `CASSO_APP_ID` và `CASSO_APP_SECRET`. AI đang dùng là Gemini 3.5 Flash-Lite, chưa được đo trên bộ ảnh giả lập.

Bản miễn phí của Google cấm gửi thông tin cá nhân, và Google có thể dùng ảnh để cải thiện sản phẩm. Trước khi cho người khác dùng thử cần xem lại điều này ([điều khoản](https://ai.google.dev/gemini-api/terms)).

## Thử AI đọc ảnh

Cần Google Chrome để vẽ ảnh giả lập, và khóa Google trong biến môi trường `GEMINI_API_KEY`. Không ghi khóa vào mã.

```
python3 -m tests.render_mocks
python3 compare_ai.py
python3 compare_ai.py P01 G05
python3 compare_ai.py --xau
python3 -m tests.hard_comments
python3 -m tests.hard_posts
python3 -m tests.impersonation_pairs
```

`--xau` làm ảnh mờ đi trước khi đọc. `hard_comments` thử 12 trang bình luận khó. `hard_posts` thử 12 câu bán hàng dễ nhầm với từ chối COD hoặc thúc giục trả tiền. `impersonation_pairs` thử 20 cặp trang mạo danh và 20 cặp chỉ giống tên.

Một AI đạt khi đọc đúng ít nhất 90% dấu hiệu của cả 35 hồ sơ và không bịa lời tố cáo nào. Ảnh giả lập rõ hơn ảnh thật, nên kết quả thật có thể thấp hơn.

## Các phần phụ

Hai công tắc `USE_SECOND_READING` và `USE_AVATAR_HASH` nằm ở đầu `shieldpay/social/check.py`. Ngưỡng của phần so lời khen là `SAME_PRAISE_RATIO` trong `reading.py`.

- **Đọc lại chữ:** Tesseract đọc cùng ảnh. Ảnh nào không có câu trích nào của AI khớp với chữ trong ảnh thì bị coi là không đọc được.
- **So lời khen:** đếm các lời khen gần giống nhau, bỏ qua câu quá ngắn. Mới thử trên lời khen tự viết, chưa thử trên bình luận thật.
- **So mạo danh:** so tên, kể cả chữ thay bằng ký tự trông giống, và so ảnh đại diện bằng mã ảnh. Khi AI và mã ảnh trái ý nhau, người mua tự so.

## Các tệp

- `shieldpay/server.py`: nhận yêu cầu, kiểm tra mã mời, giới hạn lượt và ảnh. Lệnh chấm lại và lưu bản ghi dùng chung cho mọi cách kiểm tra có trong `SCORERS`.

Dùng chung cho mọi cách kiểm tra, trong `shieldpay/shared/`:

- `scoring.py`: cách chấm theo một bảng quy tắc.
- `providers.py`: gửi yêu cầu tới Gemini của Google.
- `images.py`: xóa thông tin ẩn trong ảnh và cắt ảnh cao.
- `second_reading.py`: đọc lại chữ bằng Tesseract.
- `text.py`: so câu trích với chữ có thật.
- `records.py`: lưu phần chấm điểm được đồng ý, và đếm lượt.

Riêng kiểm tra tài khoản Facebook, trong `shieldpay/social/`:

- `shieldpay/social/check.py`: một lượt đọc ảnh từ đầu đến cuối.
- `shieldpay/social/avatars.py`: tìm và so ảnh đại diện.
- `shieldpay/social/rules.json`: bảng điểm, mốc điểm và câu chữ. Đổi điểm thì sửa ở đây và đổi `version`.
- `shieldpay/social/scoring.py`: đưa bảng điểm đó vào cách chấm chung.
- `shieldpay/social/reading.py`: câu hỏi cho AI, và cách đổi câu trả lời thành dấu hiệu.

Riêng kiểm tra số điện thoại, trong `shieldpay/phone/`:

- `rules.json`: bảng điểm, mốc điểm và câu chữ. Đổi điểm thì sửa ở đây và đổi `version`.
- `scoring.py`: đưa bảng điểm vào cách chấm chung, và chỉ giữ lại các câu trả lời hợp lệ.
- `websearch.py`: tìm bằng Brave Search, chỉ giữ trang ghi đúng số đó và đánh dấu trang nào có lời tố. Trang chỉ nhắc số vẫn được hiện ra nhưng không cộng điểm. Số chỉ nằm trong bộ nhớ khi đang tìm. Điều khoản của Brave cấm lưu kết quả tìm.

Riêng kiểm tra tài khoản ngân hàng, trong `shieldpay/bank/`:

- `rules.json`, `scoring.py`: như phần số điện thoại.
- `names.py`: lấy tên chủ tài khoản. Mỗi lần gọi trừ một lượt, kể cả khi không thấy tài khoản. Tên mẫu của khóa công khai luôn bị từ chối.

Phần tìm trên web dùng chung `phone/websearch.py`. Tên chủ tài khoản được so với tên người bán trên mạng xã hội trong `ShieldPay/bank-names.js`, vì lệnh chấm điểm không nhận tên.

Đầu số hay bị cảnh báo nằm trong `ShieldPay/phone-number.js`, vì lệnh chấm điểm không nhận số. Danh sách này lấy từ các cảnh báo, không phải bằng chứng số đó lừa đảo.

Công cụ và kiểm tra:

- `compare_ai.py`, `tests/evaluation.py`: so kết quả của AI với đáp án.
- `tests/render_mocks.py`, `tests/hard_comments.py`, `tests/hard_posts.py`, `tests/impersonation_pairs.py`: vẽ ảnh chụp giả lập, bình luận khó, câu bán hàng khó và cặp trang mạo danh.
- `tests/mock_profiles.json`: hồ sơ giả lập và kết quả tính tay. Mọi tên và link đều là bịa.
- `tests/mock_phones.json`: câu trả lời giả về số điện thoại và kết quả tính tay.
- `tests/mock_banks.json`: câu trả lời giả về tài khoản ngân hàng và kết quả tính tay.
- `tests/test_phone.py`, `tests/test_bank.py`, `tests/test_websearch.py`, `tests/test_scoring.py`, `tests/test_reading.py`, `tests/test_providers.py`, `tests/test_server.py`: kiểm tra tự động.

## Cách chọn kết quả

Xét từ trên xuống, dừng ở điều kiện đầu tiên đúng:

1. **Nhiều dấu hiệu rủi ro:** có một dấu hiệu mạnh, hoặc từ 45 điểm và có ít nhất hai dấu hiệu vừa, trong đó có người tố hoặc cảnh báo (`direct` trong `rules.json`).
2. **Cần thận trọng:** từ 20 điểm.
3. **Chưa đủ dữ liệu:** thiếu hoặc không đọc được một ảnh bắt buộc, hoặc có dấu hiệu mạnh hay vừa không đọc được trong các ảnh đó.
4. **Chưa đủ dữ liệu vì còn quá mới (`too_new`):** trang chưa cho thấy bài nào cũ hơn 30 ngày, hoặc Trang mới lập dưới 90 ngày (`green_needs_no` trong `rules.json`).
5. **Ít dấu hiệu rủi ro:** từ 5 đến 15 điểm và đọc được đủ dữ liệu.
6. **Chưa thấy dấu hiệu rủi ro:** các trường hợp còn lại.

Mức 1 hiện đèn đỏ, mức 2 đèn vàng, mức 5 và 6 đèn xanh, mức 3 và 4 không sáng đèn.

Kết quả hiện ngay sau khi AI đọc xong. Dấu hiệu nặng mà người mua chưa xác nhận vẫn được tính điểm, nhưng ghi rõ là chưa xác nhận. Khi người mua sửa một dấu hiệu, máy chủ chấm lại.

Dấu hiệu "chỉ có bài gần đây" cần thấy hết trang thì mới tính là có. Ngược lại, chỉ một bài cũ hơn 30 ngày là đủ để tính là không.

Mã từ chối chấm khi một dấu hiệu ghi là "có" mà ảnh làm bằng chứng bị thiếu.
