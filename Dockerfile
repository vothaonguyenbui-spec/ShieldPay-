# Máy chủ và trang web ShieldPay trên Google Cloud Run. dua-len-mang.sh dùng tệp này, không cần chạy tay.
FROM python:3.12-slim
# Tesseract đọc lại chữ trong ảnh, để bắt những câu AI tự bịa.
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-vie && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt backend/requirements-cloud.txt backend/
RUN pip install --no-cache-dir -r backend/requirements-cloud.txt
COPY backend/shieldpay backend/shieldpay
COPY ShieldPay ShieldPay
RUN useradd --no-create-home shieldpay
USER shieldpay
WORKDIR /app/backend
CMD ["python", "-m", "shieldpay.cloud_start"]
