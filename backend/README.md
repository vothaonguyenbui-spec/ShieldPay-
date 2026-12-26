# ShieldPay: kiểm tra tài khoản Facebook của người bán

Hai bước đầu của back-end: AI đọc ảnh chụp, rồi quy tắc cố định cộng điểm rủi ro. Chưa có máy chủ và chưa nối với extension. Bước đọc ảnh đang được thử.

**Bản thử nghiệm.** Mức điểm chưa được kiểm chứng trên người bán thật. Hồ sơ giả lập chỉ cho biết mã làm đúng quy tắc, không cho biết quy tắc đúng.

## Chạy thử

Cần Python 3.9 trở lên. Mở Terminal trong thư mục `backend`:

```
python3 -m pip install -r requirements.txt
python3 show_mocks.py
python3 -m unittest
```

Lệnh thứ hai in kết quả từng hồ sơ cạnh cách tính tay. Lệnh cuối chạy toàn bộ kiểm tra tự động.

## Thử AI đọc ảnh

Cần Google Chrome để vẽ ảnh giả lập, và khóa API trong biến môi trường: `CLOUDFLARE_ACCOUNT_ID` cùng `CLOUDFLARE_API_TOKEN` cho Gemma, `GROQ_API_KEY` cho Qwen. Không ghi khóa vào mã.

```
python3 -m tests.render_mocks
python3 compare_ai.py gemma
python3 compare_ai.py qwen P01 G05
python3 -m tests.hard_comments gemma
```

Lệnh cuối thử riêng 12 trang bình luận khó, viết sau khi đã sửa câu hỏi cho AI.

Một AI đạt khi đọc đúng ít nhất 90% dấu hiệu của cả 35 hồ sơ và không bịa lời tố cáo nào. Ảnh giả lập rõ hơn ảnh thật, nên kết quả thật có thể thấp hơn.

## Các tệp

- `shieldpay/social/rules.json`: bảng điểm, mốc điểm và câu chữ. Đổi điểm thì sửa ở đây và đổi `version`.
- `shieldpay/social/scoring.py`: cách chấm.
- `shieldpay/social/reading.py`: câu hỏi cho AI, và cách đổi câu trả lời thành dấu hiệu.
- `shieldpay/social/providers.py`: gửi ảnh tới Gemma (Cloudflare) hoặc Qwen (Groq).
- `shieldpay/social/images.py`: xóa thông tin ẩn trong ảnh và cắt ảnh cao.
- `compare_ai.py`, `tests/evaluation.py`: so kết quả của AI với đáp án.
- `tests/render_mocks.py`, `tests/hard_comments.py`: vẽ ảnh chụp giả lập và bình luận khó.
- `tests/mock_profiles.json`: hồ sơ giả lập và kết quả tính tay. Mọi tên và link đều là bịa.
- `tests/test_scoring.py`, `tests/test_reading.py`: kiểm tra tự động.

## Cách chọn kết quả

Xét từ trên xuống, dừng ở điều kiện đầu tiên đúng:

1. **Nhiều dấu hiệu rủi ro:** có một dấu hiệu mạnh, hoặc từ 45 điểm và có ít nhất hai dấu hiệu vừa.
2. **Cần thận trọng:** từ 20 điểm.
3. **Chưa đủ dữ liệu:** thiếu hoặc không đọc được một ảnh bắt buộc, hoặc có dấu hiệu mạnh hay vừa không đọc được trong các ảnh đó.
4. **Ít dấu hiệu rủi ro:** từ 5 đến 15 điểm và đọc được đủ dữ liệu.
5. **Chưa thấy dấu hiệu rủi ro:** các trường hợp còn lại.

Mã từ chối chấm khi lời tố cáo, mạo danh hoặc dấu hiệu khác cần xác nhận chưa được người mua xác nhận, và khi một dấu hiệu ghi là "có" mà ảnh làm bằng chứng bị thiếu.
