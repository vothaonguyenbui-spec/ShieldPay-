# ShieldPay: kiểm tra tài khoản Facebook, số điện thoại, tài khoản ngân hàng, tin nhắn, giá và ảnh của người bán

Với tài khoản Facebook, AI đọc ảnh chụp, các phần phụ kiểm tra lại AI, rồi quy tắc cố định cộng điểm rủi ro. Với số điện thoại, tiện ích tra checkscam.vn, máy chủ tìm bài tố trên web bằng Brave Search, không dùng AI. Với tài khoản ngân hàng, có thêm bước lấy tên chủ tài khoản bằng VietQR của Casso. Với tin nhắn, tiện ích đọc đoạn chat trên máy người mua, máy chủ chỉ nhận trạng thái từng dấu hiệu rồi chấm điểm. Với giá, máy chủ tìm giá của món hàng bằng Brave Search, tiện ích so giá trên máy người mua. Với ảnh và video, máy chủ tìm ảnh trùng bằng Google Cloud Vision và dò ảnh AI bằng Sightengine. Máy chủ nối phần này với extension trong thư mục `ShieldPay`, hiện chỉ chạy trên máy của bạn.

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

Trên Mac:

```
bash run_server.sh
```

Trên Windows: bấm đúp `chay_tren_windows.bat`. Tệp này gọi `run_server_windows.py`, làm cùng việc với `run_server.sh`. Thêm hay bỏ khóa thì sửa cả hai.

Cả hai cách đều tự cài thư viện vào thư mục `.venv`, hỏi khóa Google AI Studio, khóa Brave Search, app_id và app_secret của Casso, khóa Google Vision, API user và API secret của Sightengine, thử khóa, rồi chạy máy chủ ở cổng 8000. Khóa không hiện trên màn hình và không ghi ra tệp nào. Chưa có khóa Brave thì nhấn Enter để bỏ qua, mục SĐT và STK ngân hàng vẫn tra checkscam.vn, mục Giá cần người mua tự nhập giá để so. Chưa có Casso cũng nhấn Enter, người mua tự gõ tên hiện trong app ngân hàng. Hai khóa của mục Ảnh/Video cũng bỏ qua được, và không được gọi thử vì mỗi lần thử mất một lượt. Mã mời là `thu-nghiem`, đổi bằng biến `SHIELDPAY_INVITE_CODES`, nhiều mã thì cách nhau bằng dấu phẩy.

Nếu tự gõ lệnh `uvicorn`, hãy giữ `--no-access-log`, vì nhật ký mặc định ghi cả địa chỉ mạng của người dùng và mã bản ghi.

Các giới hạn đổi được bằng biến môi trường: `SHIELDPAY_CHECKS_PER_CODE` (20 lượt một mã mỗi ngày) và `SHIELDPAY_CHECKS_PER_DAY` (120 lượt mỗi ngày cho tất cả). `SHIELDPAY_SEARCHES_PER_DAY` là số lần tìm trên web mỗi ngày (30), vì Brave tặng khoảng 1.000 lượt mỗi tháng. SĐT, STK ngân hàng và Giá dùng chung số này. `SHIELDPAY_NAMES_PER_DAY` là số lần lấy tên chủ tài khoản mỗi ngày (20), vì Casso cho cá nhân 500 lượt và chỉ cấp một lần. Khi hết lượt hoặc AI lỗi, người mua tự chọn dấu hiệu.

**Lượt của mục Ảnh/Video.** Google Vision tặng 1.000 ảnh mỗi tháng, quá mức đó thì tính tiền vào thẻ. Máy chủ tự dừng trước: `SHIELDPAY_PICTURES_PER_DAY` (30 ảnh mỗi ngày) và `SHIELDPAY_PICTURES_PER_MONTH` (350 ảnh trong 31 ngày, website thì 600). Sightengine miễn phí khoảng 400 ảnh mỗi tháng, giới hạn là `SHIELDPAY_AI_PICTURES_PER_DAY` (60) và `SHIELDPAY_AI_PICTURES_PER_MONTH` (380). Mỗi khung hình video tính là một ảnh. Lượt được trừ trước khi gọi.

Số lượt đã dùng nằm trong `shieldpay.db`. Xóa tệp này hoặc tải thư mục về máy khác thì đếm lại từ 0 trong khi Google vẫn đếm tiếp. Vì vậy một khóa Vision chỉ dùng cho một máy và một website, và nên hạ thêm hạn mức trong trang Quotas của Google Cloud.

Tạo khóa Vision trong **một dự án Google Cloud riêng**. Bật thanh toán trên dự án đang giữ khóa Gemini thì Gemini cũng chuyển sang tính tiền.

Phần chấm điểm được đồng ý lưu nằm trong tệp `shieldpay.db`, không đưa lên GitHub.

Nếu tự gõ lệnh `uvicorn`, đặt khóa trong biến `GEMINI_API_KEY`, `BRAVE_API_KEY`, `CASSO_APP_ID`, `CASSO_APP_SECRET`, `GOOGLE_VISION_KEY`, `SIGHTENGINE_USER` và `SIGHTENGINE_SECRET`. AI đang dùng là Gemini 3.5 Flash-Lite, chưa được đo trên bộ ảnh giả lập.

Bản miễn phí của Google cấm gửi thông tin cá nhân, và Google có thể dùng ảnh để cải thiện sản phẩm. Trước khi cho người khác dùng thử cần xem lại điều này ([điều khoản](https://ai.google.dev/gemini-api/terms)).

## Trang web

Máy chủ này phát luôn trang web, dùng chính các tệp giao diện trong `ShieldPay/`. Chạy trên máy thì xem ở `http://localhost:8000/#ma=thu-nghiem`. Phần sau `#ma=` là mã mời, trang tự điền rồi xóa khỏi thanh địa chỉ. Sửa giao diện một lần là đổi cả tiện ích và trang web. Phần chỉ dành cho một nơi thì ghi `data-only="web"` hoặc `data-only="extension"` trong `sidepanel.html`, hoặc xem `isWeb` trong `shared/tools.js`.

Trang web khác tiện ích ở ba điểm: ảnh do người dùng tự chọn hoặc dán vào, không lấy được link của trang đang mở, và người dùng tự mở checkscam.vn rồi chọn kết quả, vì trang đó không cho website khác đọc. Riêng mục SĐT, website tìm được trên web là có điểm ngay, không cần chờ checkscam.vn; tiện ích vẫn cần.

**Đưa lên mạng.** Website chạy trên [Render](https://render.com) bằng gói miễn phí, theo `render.yaml`. Làm một lần:

1. Push mã lên GitHub.
2. Mở [link tạo website](https://render.com/deploy?repo=https://github.com/vothaonguyenbui-spec/ShieldPay-) và đăng nhập Render.
3. Điền mã mời tự đặt và các khóa. Khóa nào chưa có thì gõ `khong`. Rồi bấm nút tạo.
4. Tạo xong thì mở `shieldpay` trong Render để lấy địa chỉ. Link gửi người test là địa chỉ đó thêm `/#ma=` và mã mời.

**Cập nhật.** Push mã mới, mở `shieldpay` trong Render, bấm Manual Deploy rồi Deploy latest commit. Link không đổi. Đổi khóa hay mã mời ở mục Environment.

**Giới hạn của gói miễn phí.** Không ai dùng 15 phút thì website ngủ, lần mở sau chờ khoảng một phút. Đĩa của máy bị xóa mỗi lần ngủ, nên số lượt đã dùng và phần chấm điểm được đồng ý lưu nằm trong cơ sở dữ liệu `shieldpay-db` (`shared/cloud_records.py`). Render cho cơ sở dữ liệu này hết hạn sau 30 ngày, lúc đó website ngừng. Muốn chạy tiếp thì xóa `shieldpay-db` rồi bấm Manual Sync trong Blueprints để tạo cái mới; số lượt đếm lại từ 0 và phần đã lưu mất.

**Khác với máy chủ trên máy mình.** Máy của Render rất yếu nên website bỏ hai phần phụ: đọc lại chữ bằng Tesseract, và so ảnh đại diện bằng mã ảnh. Khi AI nói hai ảnh đại diện giống nhau thì người mua tự so lại.

Tắt website: mở `shieldpay` rồi `shieldpay-db` trong Render, vào Settings, bấm Delete.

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

- `../render.yaml`, `../Dockerfile`, `requirements-cloud.txt`, `shieldpay/cloud_start.py`, `shieldpay/shared/cloud_records.py`: đưa website lên Render.
- `shieldpay/web.py`: phát trang web.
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

Riêng kiểm tra ảnh, video, trong `shieldpay/image/`:

- `rules.json`, `scoring.py`: như phần số điện thoại.
- `matches.py`: tìm trang có ảnh trùng bằng Google Cloud Vision.
- `ai_marks.py`: dò ảnh AI bằng Sightengine.
- `look.py`: nhờ Gemini xem ảnh rao bán là ảnh chụp thật hay ảnh quảng cáo.
- `pictures.py`: thu nhỏ và xóa thông tin ẩn trước khi gửi ảnh đi.

Phần tìm trên web dùng chung `phone/websearch.py`. Tên chủ tài khoản được so với tên người bán trên mạng xã hội trong `ShieldPay/bank-names.js`, vì lệnh chấm điểm không nhận tên.

Đầu số hay bị cảnh báo nằm trong `ShieldPay/phone-number.js`, vì lệnh chấm điểm không nhận số. Danh sách này lấy từ các cảnh báo, không phải bằng chứng số đó lừa đảo.

Riêng kiểm tra tin nhắn, trong `shieldpay/chat/`:

- `rules.json`, `scoring.py`: như phần số điện thoại. Các điều kiện như đã trả tiền chưa nằm trong `photos`.
- `reading.py`: nhờ Gemini đọc đoạn chat đã che, chỉ khi người mua bấm gửi. Còn số dài, email hay link thì từ chối, và câu trích không có trong lời người bán thì bỏ.

Khuôn câu tìm dấu hiệu nằm trong `ShieldPay/chat-signs.js`, vì lệnh chấm điểm không nhận chữ nào của đoạn chat. Thêm khuôn câu thì chạy lại `tests/test_chat.py`, cần có Node.

Riêng kiểm tra giá, trong `shieldpay/price/`:

- `rules.json`, `scoring.py`: như phần số điện thoại. Điều kiện `reference` là đã có giá ở nơi khác để so.
- `lookup.py`: tìm bằng lệnh `llm/context` của Brave Search, vì lệnh này trả về cả đoạn dài trong từng trang (cùng khóa, cùng giá một lượt, không có AI nào đọc). Ra dưới ba nơi so được thì tìm thêm một lượt bằng lệnh tìm thường, nên một lần kiểm tra tốn một hoặc hai lượt. Máy đọc mọi giá trong trang và chỉ giữ giá đứng ngay sau đúng món. Tên món và giá chỉ nằm trong bộ nhớ khi đang tìm.

Phần so giá nằm trong `ShieldPay/price-compare.js`, vì lệnh chấm điểm không nhận tên món hay số tiền. Tỷ giá đổi tiền có ở cả tệp đó và `lookup.py`, làm tròn theo Vietcombank tháng 12/2026.

Riêng nhập nhiều mục, trong `shieldpay/full/`:

- `scoring.py`: chấm từng mục bằng bảng điểm của mục đó rồi gộp. Cũng đổi check của nhiều mục về khuôn của một mục để lưu bản ghi.
- `rules.json`: `same_fact` là những dấu hiệu nói cùng một việc, `alone` là những dấu hiệu còn lại. Thêm dấu hiệu mới ở mục nào cũng phải xếp nó vào đây, `tests/test_full.py` sẽ báo nếu quên.

Công cụ và kiểm tra:

- `compare_ai.py`, `tests/evaluation.py`: so kết quả của AI với đáp án.
- `tests/render_mocks.py`, `tests/hard_comments.py`, `tests/hard_posts.py`, `tests/impersonation_pairs.py`: vẽ ảnh chụp giả lập, bình luận khó, câu bán hàng khó và cặp trang mạo danh.
- `tests/mock_profiles.json`: hồ sơ giả lập và kết quả tính tay. Mọi tên và link đều là bịa.
- `tests/mock_phones.json`: câu trả lời giả về số điện thoại và kết quả tính tay.
- `tests/mock_banks.json`: câu trả lời giả về tài khoản ngân hàng và kết quả tính tay.
- `tests/mock_chats.json`, `mock_lines.json`, `mock_chats_honest.json`: đoạn chat và câu bịa, kể cả đoạn mua bán bình thường.
- `tests/mock_chats_unseen.json`, `mock_chats_fresh.json`: hai bộ viết sau khi có khuôn câu để xem máy bỏ sót bao nhiêu. Khuôn câu đã được sửa thêm sau đó, nên muốn đo lại thì phải viết bộ mới.
- `tests/mock_prices.json`: món và giá bịa, kèm kết quả tính tay. `price_compare.mjs` thử phần so giá của tiện ích trên các ca này, cần có Node.
- `tests/mock_images.json`: tình huống giả về ảnh, video và kết quả tính tay.
- `tests/mock_full.json`: tình huống bịa có nhiều mục, kèm kết quả tính tay.
- `tests/test_full.py`, `tests/test_image.py`, `tests/test_price.py`, `tests/test_price_lookup.py`, `tests/test_chat.py`, `tests/test_phone.py`, `tests/test_bank.py`, `tests/test_websearch.py`, `tests/test_scoring.py`, `tests/test_reading.py`, `tests/test_providers.py`, `tests/test_server.py`, `tests/test_web.py`, `tests/test_cloud_records.py`: kiểm tra tự động. Tệp cuối cần một Postgres để thử, xem đầu tệp.

## Cách chọn kết quả

Điểm = T + 45 × (1 − (5/9)^(N/20)), làm tròn xuống. T là tổng điểm của dấu hiệu có `direct` trong `rules.json`, N là tổng điểm của các dấu hiệu còn lại. N lớn đến đâu cũng không tới 45, nên mức 1 luôn có bằng chứng trực tiếp. Trong kết quả, `table_points` là điểm trong bảng, `points` là phần góp vào điểm.

Xét từ trên xuống, dừng ở điều kiện đầu tiên đúng:

1. **Nhiều dấu hiệu rủi ro:** từ 45 điểm.
2. **Cần thận trọng:** từ 20 điểm.
3. **Chưa đủ dữ liệu:** thiếu hoặc không đọc được một ảnh bắt buộc, hoặc có dấu hiệu mạnh hay vừa không đọc được trong các ảnh đó.
4. **Chưa đủ dữ liệu vì còn quá mới (`too_new`):** trang chưa cho thấy bài nào cũ hơn 30 ngày, hoặc Trang mới lập dưới 90 ngày (`green_needs_no` trong `rules.json`).
5. **Ít dấu hiệu rủi ro:** dưới 20 điểm, có ít nhất một dấu hiệu, và đọc được đủ dữ liệu.
6. **Chưa thấy dấu hiệu rủi ro:** các trường hợp còn lại.

Mức 1 hiện đèn đỏ, mức 2 đèn vàng, mức 5 và 6 đèn xanh, mức 3 và 4 không sáng đèn.

Kết quả hiện ngay sau khi AI đọc xong. Dấu hiệu nặng mà người mua chưa xác nhận vẫn được tính điểm, nhưng ghi rõ là chưa xác nhận. Khi người mua sửa một dấu hiệu, máy chủ chấm lại.

Dấu hiệu "chỉ có bài gần đây" cần thấy hết trang thì mới tính là có. Ngược lại, chỉ một bài cũ hơn 30 ngày là đủ để tính là không.

Mã từ chối chấm khi một dấu hiệu ghi là "có" mà ảnh làm bằng chứng bị thiếu.
