# ShieldPay QuickCheck — Chrome Extension Prototype v0.13

**Bản thử nghiệm.** Mục **Link Facebook** kiểm tra tài khoản Facebook bằng máy chủ ShieldPay trong thư mục `backend`. Mục **SĐT** tự tra số trên checkscam.vn và trên web rồi chấm điểm. Mục **STK ngân hàng** tự tìm bài tố số tài khoản và lấy tên chủ tài khoản để so. Mục **Tin nhắn** đọc đoạn chat ngay trên máy và tìm dấu hiệu. Mục **Giá** tìm giá của món hàng trên web để so. Mục **Ảnh/Video** tìm ảnh trùng trên mạng và dò ảnh do AI tạo. Mục **Nhập nhiều mục** chạy cùng lúc những mục người mua có, rồi gộp thành một kết quả. Không còn mục mô phỏng.

Từ v0.16, giao diện này cũng chạy thành **trang web**, mở link là dùng được, không cần cài. Cách xem trên máy và đưa lên mạng: phần **Trang web** trong `backend/README.md`.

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

## Kiểm tra tin nhắn (từ v0.10)

1. Chạy máy chủ theo `backend/README.md`. Chọn **Tin nhắn**, dán đoạn chat hoặc chọn ảnh chụp, rồi bấm **Kiểm tra**. Ảnh và chữ được đọc ngay trên máy, không gửi đi đâu, không cần AI.
2. Trong đoạn chat không có chữ **Bạn** thì máy hỏi **Bạn là ai trong đoạn chat?**. Tin nằm sai bên thì bấm vào tin đó để đổi.
3. Trả lời ngay dưới kết quả: đã chuyển tiền chưa, và người bán có làm điều nào trong danh sách không. Bấm **Không còn điều nào khác** khi đã xem hết. Chưa trả lời hai câu này thì đèn không xanh.
4. Máy thấy câu giống dấu hiệu nặng, ví dụ bảo chuyển tiền lần nữa, thì hỏi lại. Khi chưa bấm **Đúng**, tất cả các câu đó chỉ tính 25 điểm và không tự làm đèn đỏ.
5. Số tài khoản và số điện thoại người bán gửi có nút **Kiểm tra số này**.

**Vì sao phải hỏi lại.** Máy tìm bằng các khuôn câu cố định nên bỏ sót nhiều cách nói mới. Trên 40 đoạn lừa đảo tự viết mà khuôn câu chưa từng gặp, máy tìm ra dấu hiệu ở 25 đoạn. Trên 40 đoạn mua bán bình thường, 3 đoạn bị vàng nhầm. Đây là đoạn chat bịa, chưa đo trên đoạn chat thật.

**Nhờ AI đọc thêm.** Phần này đóng sẵn và không bắt buộc. Số, link, địa chỉ và một số tên được che trước, người mua xem lại rồi mới bấm gửi tới Gemini của Google. Máy che còn sót, nhất là tên chỉ có một chữ. Cách đọc của AI chưa được đo.

Máy chủ chỉ nhận trạng thái có hay không của từng dấu hiệu. Phần đọc chữ trong ảnh là Tesseract, nằm trong `vendor/tesseract` kèm giấy phép.

## Kiểm tra giá (từ v0.11)

1. Chạy máy chủ theo `backend/README.md`. Mục này không dùng AI.
2. Chọn **Giá**, rồi chọn món này là **Mới, pre-order**, **Cũ, pass lại** hay **Vé**. Nhập tên sản phẩm và giá người bán đưa ra. Gõ được cả “450k”, “1tr2”, “5-6 triệu” hay “25.000 won”, máy ghi lại nó hiểu là bao nhiêu.
3. Thấy giá ở nơi khác thì nhập thêm, một hoặc vài giá. Riêng vé thì cần giá gốc của đúng hạng vé, vì máy không tự tìm giá vé.
4. Bấm **Kiểm tra**. Hộp **So giá** hiện giá người bán cạnh giá thị trường và khoảng giá của các nơi khác. Mở từng trang rồi bấm **Đúng món** hoặc **Sai món**, hoặc thêm giá khác, điểm và đèn đổi theo.

**Cách chấm.** Giá bằng một nửa giá thị trường hoặc ít hơn thì cộng 25 điểm, đèn vàng. Thấp hơn từ 30% thì cộng 10 điểm, đèn xanh. Đã có nơi khác bán rẻ bằng hoặc rẻ hơn thì nhẹ đi một bậc, riêng giá máy tự tìm thì cần hai nơi như vậy. Đây là điểm trong bảng, tính ra thành 23 và 11. Riêng giá không bao giờ làm đèn đỏ, và giá bình thường không được trừ điểm, vì nhiều vụ lừa vẫn bán đúng giá. Đắt hơn thì chỉ báo cho biết.

**Giá thị trường (từ v0.15).** Máy đọc mọi giá ghi trong từng trang, chỉ giữ giá đứng cạnh đúng món và đúng dung lượng, rồi lấy giá thường gặp của trang đó. Mỗi nơi bán một giá, nên máy tìm nhóm đông nhất các nơi có giá không chênh nhau quá hai lần, lấy giá giữa của nhóm và bỏ riêng trang lệch hẳn. Nhóm phải có từ hai nơi và chiếm hơn nửa số nơi so được. Giá quá tản mát thì chỉ kết luận khi so với nơi rẻ nhất hay đắt nhất cũng ra một kết quả. Giá người mua nhập hoặc bấm **Đúng món** được tin hơn: khớp với nhóm có từ ba nơi thì tính chung, lệch thì chỉ dùng giá của người mua. Hàng cũ chỉ so với hàng cũ. Giá trên mạng xã hội và giá đăng hơn một năm thì không tự tính. Không đủ giá để so thì đèn không sáng.

**Gửi gì đi.** Chỉ tên sản phẩm được gửi qua máy chủ ShieldPay tới Brave Search. Link, email và dãy số dài lỡ dán kèm được bỏ ra trước khi tìm. Giá được so ngay trên máy. Chưa đo được máy tìm đúng giá cho bao nhiêu món thật, và mức điểm chưa được kiểm chứng trên người bán thật.

## Kiểm tra ảnh, video (từ v0.12)

1. Chạy máy chủ theo `backend/README.md`.
2. Chọn **Ảnh/Video**, chọn hàng có sẵn hay đặt trước, rồi đưa ảnh hoặc video người bán gửi, đăng: chọn tệp, chụp màn hình rồi cắt, hoặc dán. Tối đa 4 ảnh, một video tính bằng 2 đến 3 khung hình.
3. Có ảnh check (món hàng cạnh tờ giấy ghi mã và tên người bán) thì đưa vào ô thứ hai. Chưa có thì mở **Chưa có ảnh check?** để chép câu xin ảnh, có sẵn mã 4 số.
4. Bấm **Kiểm tra**. Kết quả trả lời ba câu: đã đăng ở nơi khác chưa, có phải do AI tạo không, người bán có đang giữ món hàng không.
5. Trang nào có ảnh trùng thì mở xem rồi chọn trang đó của ai. Điểm và đèn đổi theo.

**Tìm ảnh trùng.** Máy chủ hỏi Google Cloud Vision. Google hay đưa nhầm, nên trang chưa ai xem chỉ là **chưa chắc**: 25 điểm, và một mình nó không làm đèn đỏ. Google không thấy ảnh trong nhóm kín và tin nhắn riêng, và không tìm được cả đoạn video. Chưa có khóa hoặc hết lượt thì người mua tự tìm bằng Google Hình ảnh rồi chọn điều mình thấy, riêng cho ảnh rao bán và ảnh check.

**Dò ảnh AI.** Tiện ích đọc lời khai nằm trong tệp ngay trên máy, máy chủ hỏi thêm Sightengine. Máy dò nhầm được cả hai chiều, nên từ 80% chỉ gọi là **nghi**.

**Đèn xanh** chỉ sáng khi đã tìm ảnh trùng, đã dò AI, và có ảnh check đúng mã, đúng tên, không có dấu chỉnh sửa bằng AI. Không thấy trùng và không thấy dấu AI không có nghĩa là ảnh thật. Hàng đặt trước dùng ảnh của hãng thì không bị cộng điểm.

**Ảnh gửi đi đâu.** Sau khi người dùng đồng ý, ảnh tới Google Cloud và Sightengine (Pháp). Ảnh rao bán còn tới AI Gemini để biết là ảnh chụp thật hay ảnh quảng cáo. Ảnh check không gửi tới Gemini vì có tên người bán. Máy chủ không lưu ảnh, link hay tên. Mức điểm chưa được kiểm chứng trên người bán thật.

## Nhập nhiều mục (từ v0.13)

1. Chạy máy chủ theo `backend/README.md`.
2. Chọn **Nhập nhiều mục**, mở nhóm nào có thông tin rồi điền. Chữ đã gõ ở mục đơn vẫn còn.
3. Bấm **Kiểm tra** một lần cho tất cả. Chỉ hỏi đồng ý một lần, kể rõ mục nào gửi dữ liệu đi đâu.
4. Kết quả chung có đèn, lý do nặng nhất và kết quả từng mục. Bấm **Xem và sửa** để vào một mục, trả lời hay sửa, rồi bấm **Kết quả chung** thì điểm được tính lại.

**Cách gộp.** Cùng một việc thấy ở hai mục chỉ tính một lần, lấy số lớn hơn. Dấu hiệu nhẹ chỉ tính đủ ở một mục, mỗi mục khác thêm nhiều nhất 5 điểm. Kết quả chung không bao giờ nhẹ hơn một mục. Hai bài tố khác nhau ở hai mục thì đỏ; máy không so được hai lời tố thì hỏi người mua. Điểm trong bảng của mọi mục được gom lại rồi tính một lần theo công thức chung.

**Đèn xanh** chỉ sáng khi mọi mục đã nhập đều đủ dữ liệu. Vì vậy nếu có nhập ảnh thì vẫn cần ảnh check. Mục chưa nhập không chặn đèn, chỉ được ghi tên ở **Chưa nhập**.

**So các mục với nhau.** Tên trên Facebook được so với tên chủ tài khoản ngay trên máy. Số tài khoản hay số điện thoại trong đoạn chat khác số đã nhập thì ShieldPay chỉ ra để người mua kiểm tra, không cộng điểm.

Lệnh chấm chung chỉ gửi trạng thái từng dấu hiệu, không có số, tên, link hay chữ trong chat. Mức điểm chưa được kiểm chứng trên người bán thật.

## 1. Cài vào Chrome

1. Tải kho mã này về máy.
2. Mở Chrome trên máy tính → `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Nhấn **Load unpacked** → chọn thư mục `ShieldPay` (thư mục có `manifest.json`).
5. Ghim ShieldPay lên thanh công cụ, nhấn biểu tượng để mở **Side Panel**.

Nếu đang có v0.1 / v0.2: Chrome coi đây là Extension khác, hãy tắt hoặc xóa bản cũ để tránh nhầm. Yêu cầu Chrome 116 trở lên. Mọi mục đều cần máy chủ.

## 2. Bố trí màn hình (từ v0.9)

Bảng màu và font giữ từ v0.2.

**Màn hình nhập**
- Chọn loại thông tin bằng lưới biểu tượng.
- Mỗi mục có khung nhập riêng, nên đổi mục không mất chữ đã gõ. Chỉ **Kiểm tra mới** mới xóa.
- Nút **Kiểm tra** luôn nằm trong tầm nhìn. Mã mời nhập một lần, sau đó thu lại thành **Đã nhập mã mời. Đổi**.

**Màn hình kết quả**, từ trên xuống
1. **Đèn và điểm**, kèm hai mốc trên dải điểm: vàng từ 20, đỏ từ 45. Màu chỉ dựa vào điểm, xem **Công thức điểm** ở dưới. Ngay dưới là **Đã tra** và **Chưa tra được** những nơi nào.
2. **Dấu hiệu tìm thấy** (ở Nhập nhiều mục là **Vì sao**).
3. **Nên làm gì?**
4. **Nơi đã tra**, các bài tố, và những câu chỉ người mua trả lời được. Trả lời xong thì điểm và đèn đổi tại chỗ.
5. **Dấu hiệu** chưa đọc rõ và không thấy.

**Công thức điểm.** Điểm = T + 45 × (1 − (5/9)^(N/20)), làm tròn xuống. T là tổng điểm bằng chứng trực tiếp, N là tổng điểm nghi ngờ, theo `direct` và `points` trong `rules.json`. Nghi ngờ tăng chậm dần và không bao giờ tới 45, nên đèn đỏ luôn cần bằng chứng trực tiếp. Ví dụ hai nghi ngờ 25 điểm ra 34. Các dấu hiệu không ghi điểm riêng; mục **Cách tính điểm** ở cuối kết quả ghi công thức và phép tính.

**Đọc bài tố.** Mỗi bài có ba nút: **Đúng**, **Chỉ là tranh chấp**, **Sai**. Tranh chấp, ví dụ cãi nhau vì giao chậm, thì không tính điểm nhưng vẫn giữ link.

**Màn hình Đã lưu.** Hồ sơ giữ cả dấu hiệu, link bài tố, tên chủ tài khoản và những nơi đã tra lúc đó. Bấm **Nghi bị lừa** thì hiện ngay ba bước cần làm.

## 3. Quyền riêng tư và giới hạn

- **Không tự động lưu.** Dữ liệu đang nhập chỉ nằm trong phiên; bấm **Lưu hồ sơ** mới ghi vào IndexedDB của Extension **trên máy này**. Mỗi mục gửi gì lên máy chủ thì xem ở trên. Bốn số cuối dùng để hỏi lại sau 14 ngày chỉ nhớ trên máy này.
- Chỉ khi bấm **Dùng link trang đang mở** hoặc **Chụp màn hình này**, extension mới xem link hoặc chụp thẻ hiện tại. Extension chỉ đọc đoạn chat mà người dùng tự dán hoặc chọn ảnh, không tự mở hộp thư, không quét trang nền. Số và tên sản phẩm chỉ được gửi đi tra khi bấm **Kiểm tra**. Riêng tên chủ tài khoản được lấy ngay khi nhập đủ số và ngân hàng, sau khi người dùng đồng ý.
- Nên che thông tin cá nhân trước khi đính kèm minh chứng đã nhận hàng (tối đa 8 MB), vì minh chứng nằm trong hồ sơ đã lưu.
- “Đã nhận đúng hàng” và “Nghi bị lừa” là **tự khai**, chưa được kiểm duyệt. ShieldPay không nộp báo cáo thay người dùng. Nút mở trang Scam SOS nằm dưới ba bước cần làm; ở trang đó tự chọn **Giao dịch → Bước 5 Scam SOS**.
- Xóa hồ sơ trong tab **Đã lưu** sẽ xóa cả dữ liệu đính kèm. Hồ sơ lưu từ v0.2 (cùng thư mục) vẫn đọc được.

## 4. Cấu trúc file

- `manifest.json` — Manifest V3
- `background.js` — mở Side Panel khi nhấn biểu tượng
- `config.js` — địa chỉ máy chủ, và bản máy chủ cần có để tiện ích nhắc chạy lại khi máy chủ còn là bản cũ
- `shared/tools.js` — đồ dùng chung: mã mời, gọi máy chủ, nhớ trên máy, xem ảnh lớn, hỏi đồng ý
- `shared/photos.js` — chụp, chọn, cắt, che và xóa ảnh
- `shared/review.js` — hiện dấu hiệu, sửa, xin lưu, hỏi kết cục
- `shared/sources.js` — hộp nơi đã tra, từng bài tố, và các câu hỏi ngay dưới kết quả
- `social.js` — phần riêng của kiểm tra tài khoản Facebook
- `phone.js` — phần riêng của kiểm tra số điện thoại
- `phone-lookup.js` — tự tra checkscam.vn và tìm trên web, dùng cho cả SĐT và STK ngân hàng
- `bank.js` — phần riêng của kiểm tra tài khoản ngân hàng
- `full.js` — Nhập nhiều mục: chạy các mục, gộp và vẽ kết quả chung
- `full-links.js` — so bài tố ở hai mục, và lấy tên trong link Facebook
- `banks.js` — danh sách ngân hàng, mã BIN và các cách viết tên
- `bank-names.js` — so tên chủ tài khoản với tên người bán trên mạng xã hội, chạy trên máy
- `chat.js` — phần riêng của kiểm tra tin nhắn
- `chat-text.js` — tách tin nhắn, ghép ảnh, tìm số tài khoản và che thông tin riêng
- `chat-signs.js` — các khuôn câu tìm dấu hiệu
- `chat-image.js`, `chat-ocr.js` — tìm bong bóng chat trong ảnh rồi đọc chữ bằng Tesseract
- `price.js` — phần riêng của kiểm tra giá
- `price-compare.js` — đọc số tiền, ước giá thị trường và so giá, chạy trên máy
- `vendor/tesseract/` — bộ đọc chữ tiếng Việt chạy trên máy
- `image.js` — phần riêng của kiểm tra ảnh, video
- `image-signals.js` — đổi những gì đã tra và đã trả lời thành dấu hiệu
- `file-marks.js` — đọc lời khai "do AI tạo" trong tệp, chạy trên máy
- `same-photo.js` — so ảnh check với ảnh rao bán, chạy trên máy
- `video-frames.js` — tách khung hình rõ nhất của video, chạy trên máy
- `official-numbers.js` — số chính thức của các đơn vị, kèm trang nguồn
- `phone-number.js` — nhận dạng loại số và đầu số, chạy trên máy
- `sidepanel.html` — giao diện (3 tab)
- `styles.css` — bảng màu thương hiệu + màu đèn giao thông
- `app.js` — điều hướng, dữ liệu mẫu, chấm điểm minh họa, lưu/xóa hồ sơ, đánh giá
- `assets/` — logo, icon, ảnh/video mẫu hư cấu
- `preview.html` — bản xem độc lập (không có chức năng lưu đầy đủ; hãy cài Extension để thử lưu hồ sơ)

## 6. Hướng phát triển lên dữ liệu thật

Cần Backend và cơ sở dữ liệu có phân quyền, xin phép người dùng khi đồng bộ, kiểm duyệt và chống báo cáo giả, đo độ chính xác và cảnh báo nhầm trên bộ dữ liệu gán nhãn trước khi dùng Risk Engine thực tế. Điểm và phản hồi tự khai không được mặc định coi là dữ liệu đã xác minh.
