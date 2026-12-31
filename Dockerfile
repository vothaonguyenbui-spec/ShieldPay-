# Máy chủ và trang web ShieldPay trên Render, theo render.yaml.
# Không cài Tesseract: máy miễn phí chỉ có 512 MB và một phần mười nhân, đọc lại chữ của nhiều ảnh cùng lúc sẽ làm sập máy.
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/requirements-cloud.txt backend/
RUN pip install --no-cache-dir -r backend/requirements-cloud.txt
COPY backend/shieldpay backend/shieldpay
COPY ShieldPay ShieldPay
RUN python -m compileall -q backend/shieldpay && useradd --no-create-home shieldpay
USER shieldpay
WORKDIR /app/backend
CMD ["python", "-m", "shieldpay.cloud_start"]
