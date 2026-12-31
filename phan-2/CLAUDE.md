# Quy ước dự án ShieldPay web

- Mã hướng đối tượng: dữ liệu và luật ở `js/model`, giao diện ở `js/view`, mỗi phần một lớp.
- Mở web là trang giới thiệu có cảnh báo báo chí: bài thật, đủ tên báo, ngày, link gốc, nguồn ảnh.
- Web tĩnh, không build, không framework. Mở `index.html` là chạy. Script thường, dùng chung `window.SP`.
- Mỗi bản web hoàn chỉnh có tên `demo_verN` trong README, tên thư mục, tên tệp zip và tag Git. Không hiện tên này trên giao diện. Bản này là `demo_ver10`.
- Ít chữ nhất có thể. Hướng dẫn bằng hình trong `assets/guide/`. Không có trắc nghiệm, không có nút mẫu thử.
- Có hai thang điểm, không trộn: Kiểm tra nhanh đổi màu ở 30 và 65 (theo tiện ích), Giao dịch ở 30 và 60 (theo version 1).
- Dữ liệu báo cáo và tài khoản là mô phỏng. Giao diện không ghi chú điều này theo yêu cầu chủ dự án (27/12/2026), nên phải nối dữ liệu thật trước khi cho khách dùng.
- Không có bảng giá, không có mục cài tiện ích bằng tệp ZIP.
- Chữ người dùng nhập: dùng `textContent`, hoặc lọc qua `Words.esc()` trước khi chèn HTML.
- Không đưa khóa bí mật hay luật chấm điểm thật vào mã giao diện. Khi có backend, chấm điểm và phân quyền nằm ở máy chủ.
- Thử ở 375, 720, 1000 và 1280 px. Lưu một mốc Git sau mỗi tính năng chạy được.
- Đáp án của Shieldy chỉ nói điều web làm được thật. Hỏi về dữ liệu thì nói thẳng là dữ liệu thử. Sửa bài học xong thì chạy `node tests/shieldy.test.js`.
