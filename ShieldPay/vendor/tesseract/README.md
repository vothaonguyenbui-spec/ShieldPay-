# Bộ đọc chữ trong ảnh, chạy trên máy người mua

Chép nguyên từ npm, chỉ bỏ dòng trỏ tới tệp gỡ lỗi (sourceMappingURL). Chrome không cho tiện ích tải mã từ ngoài nên phải để sẵn ở đây.

| Tệp | Gói npm | Giấy phép |
| --- | --- | --- |
| tesseract.min.js, worker.min.js | tesseract.js 7.0.0 | Apache-2.0 |
| tesseract-core-simd-lstm.wasm.js | tesseract.js-core 7.0.0 | Apache-2.0 |
| vie.traineddata.gz | @tesseract.js-data/vie 1.0.0, bản 4.0.0_best_int | MIT, dữ liệu gốc của Tesseract là Apache-2.0 |

SHA-256:

```
c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38  tesseract-core-simd-lstm.wasm.js
6795ee3bde03681e64fa4ddd747c4d9acb388bb9f5e35870fe71dd22feaa1ea1  tesseract.min.js
f113187fae220d9f895d7bd28d2b94d7640261ae91031b0d6005c2773fcb9861  worker.min.js
2284f610f262a1b19ec8df9f196b9ff6ce38ddb4a66329e998941df4b8961c8d  vie.traineddata.gz
```
