# ShieldPay: phần chấm điểm tài khoản Facebook

Đây là bước 1 của back-end: cộng điểm rủi ro theo bảng điểm đã duyệt. Phần này chưa đọc ảnh, chưa gọi AI, chưa có máy chủ và chưa nối với extension.

**Bản thử nghiệm.** Mức điểm chưa được kiểm chứng trên người bán thật. Hồ sơ giả lập chỉ cho biết mã làm đúng quy tắc, không cho biết quy tắc đúng.

## Chạy thử

Cần Python 3.9 trở lên, không cần cài thêm gì. Mở Terminal trong thư mục `backend`:

```
python3 show_mocks.py
python3 -m unittest
```

Lệnh đầu in kết quả từng hồ sơ cạnh cách tính tay. Lệnh sau chạy toàn bộ kiểm tra tự động.

## Các tệp

- `shieldpay/social/rules.json`: bảng điểm, mốc điểm và câu chữ. Đổi điểm thì sửa ở đây và đổi `version`.
- `shieldpay/social/scoring.py`: cách chấm.
- `tests/mock_profiles.json`: hồ sơ giả lập và kết quả tính tay. Mọi tên và link đều là bịa.
- `tests/test_scoring.py`: kiểm tra tự động.

## Cách chọn kết quả

Xét từ trên xuống, dừng ở điều kiện đầu tiên đúng:

1. **Nhiều dấu hiệu rủi ro:** có một dấu hiệu mạnh, hoặc từ 45 điểm và có ít nhất hai dấu hiệu vừa.
2. **Cần thận trọng:** từ 20 điểm.
3. **Chưa đủ dữ liệu:** thiếu hoặc không đọc được một ảnh bắt buộc, hoặc có dấu hiệu mạnh hay vừa không đọc được trong các ảnh đó.
4. **Ít dấu hiệu rủi ro:** từ 5 đến 15 điểm và đọc được đủ dữ liệu.
5. **Chưa thấy dấu hiệu rủi ro:** các trường hợp còn lại.

Mã từ chối chấm khi lời tố cáo, mạo danh hoặc dấu hiệu khác cần xác nhận chưa được người mua xác nhận, và khi một dấu hiệu ghi là "có" mà ảnh làm bằng chứng bị thiếu.
