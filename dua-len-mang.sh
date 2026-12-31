#!/bin/bash
# Đưa website ShieldPay lên Google Cloud, hoặc cập nhật bản đang chạy. Chạy trong Cloud Shell (https://shell.cloud.google.com):
#   rm -rf sp && git clone --depth 1 https://github.com/vothaonguyenbui-spec/ShieldPay-.git sp && bash sp/dua-len-mang.sh
# Khóa chỉ được cất trong Secret Manager của chính tài khoản Google này, không ghi ra tệp hay màn hình.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

NAME=shieldpay
SECRET=shieldpay-keys
REPO=cloud-run-source-deploy
# Vùng ở Mỹ vì mức miễn phí của Cloud Run cho dữ liệu gửi ra chỉ tính từ Bắc Mỹ.
REGION=us-central1

dung() {
  echo
  echo "CHƯA XONG: $1"
  echo "Hãy chụp lại phần cuối màn hình này và gửi cho Claude."
  exit 1
}
buoc() { echo; echo "== $1"; }

buoc "1/5 Chọn dự án Google Cloud"
# Dự án của khóa Gemini (gen-lang-client-...) phải để riêng: bật thanh toán ở đó thì Gemini hết miễn phí.
PROJECTS=()
while read -r id; do
  case "$id" in ""|gen-lang-client-*) continue ;; esac
  [ "$(gcloud billing projects describe "$id" --format='value(billingEnabled)' 2>/dev/null)" = "True" ] && PROJECTS+=("$id")
done < <(gcloud projects list --format='value(projectId)')
case ${#PROJECTS[@]} in
  0) dung "Không thấy dự án nào đã nối với tài khoản thanh toán (dự án bạn dùng để tạo khóa Google Vision)." ;;
  1) PROJECT=${PROJECTS[0]} ;;
  *) echo "Bạn có vài dự án. Chọn đúng dự án có khóa Google Vision, đừng chọn dự án của khóa Gemini."
     PS3="Gõ số rồi nhấn Enter: "
     select PROJECT in "${PROJECTS[@]}"; do [ -n "$PROJECT" ] && break; done
     [ -n "${PROJECT:-}" ] || dung "Chưa chọn dự án." ;;
esac
echo "Dùng dự án: $PROJECT"
g() { gcloud --project="$PROJECT" --quiet "$@"; }

buoc "2/5 Bật các dịch vụ cần dùng (khoảng một phút)"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com || dung "Không bật được dịch vụ."
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)') || dung "Không đọc được dự án."
BOT="$NAME-web@$PROJECT.iam.gserviceaccount.com"
g iam service-accounts describe "$BOT" >/dev/null 2>&1 || g iam service-accounts create "$NAME-web" --display-name="Website ShieldPay" || dung "Không tạo được tài khoản chạy máy chủ."
# Tài khoản vừa tạo cần vài giây mới dùng được, nên thử lại.
cho_phep() {
  for _ in 1 2 3 4 5 6; do "$@" >/dev/null 2>/tmp/loi && return 0; sleep 5; done
  cat /tmp/loi
  return 1
}
cho_phep g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BOT" --role=roles/datastore.user --condition=None || dung "Không cấp được quyền lưu số đếm."
cho_phep g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$NUMBER-compute@developer.gserviceaccount.com" --role=roles/run.builder --condition=None || dung "Không cấp được quyền đóng gói."

buoc "3/5 Chỗ lưu số lượt đã dùng"
g firestore databases describe --database="$NAME" >/dev/null 2>&1 || g firestore databases create --database="$NAME" --location="$REGION" --type=firestore-native >/dev/null || dung "Không tạo được chỗ lưu."
echo "Xong."

buoc "4/5 Khóa của các dịch vụ"
KEYS=$(g secrets versions access latest --secret="$SECRET" 2>/dev/null)
AGAIN=co
if [ -n "$KEYS" ]; then
  read -r -p "Đã có khóa từ lần trước. Nhấn Enter để dùng lại, hoặc gõ moi rồi Enter để nhập khóa mới: " AGAIN
fi
if [ -z "$KEYS" ] || [ "$AGAIN" = "moi" ]; then
  CODE=$(sed -n 's/^SHIELDPAY_INVITE_CODES=//p' <<<"$KEYS")
  KEYS="SHIELDPAY_INVITE_CODES=${CODE:-$(openssl rand -hex 8)}"
  echo "Dán từng khóa rồi nhấn Enter. Khóa không hiện ra, vậy là đúng. Khóa nào chưa có thì chỉ nhấn Enter."
  hoi() {
    local value
    read -r -s -p "$2: " value
    echo
    value=${value//[[:space:]]/}
    [ -n "$value" ] && KEYS+=$'\n'"$1=$value"
    LAST=$value
  }
  while :; do
    hoi GEMINI_API_KEY "Khóa Google Gemini"
    [ -n "$LAST" ] || { echo "  Không có khóa này thì mục Link Facebook không đọc được ảnh."; break; }
    # Chỉ hỏi danh sách mô hình nên không trừ lượt.
    [ "$(curl -s -o /dev/null -w '%{http_code}' -H @- https://generativelanguage.googleapis.com/v1beta/models <<<"x-goog-api-key: $LAST")" = "200" ] && { echo "  Khóa dùng được."; break; }
    echo "  Google không nhận khóa này. Hãy dán lại, hoặc chỉ nhấn Enter để bỏ qua."
    KEYS=$(grep -v '^GEMINI_API_KEY=' <<<"$KEYS")
  done
  hoi BRAVE_API_KEY "Khóa Brave Search"
  hoi CASSO_APP_ID "app_id của Casso"
  [ -n "$LAST" ] && hoi CASSO_APP_SECRET "app_secret của Casso"
  hoi GOOGLE_VISION_KEY "Khóa Google Vision"
  hoi SIGHTENGINE_USER "API user của Sightengine"
  [ -n "$LAST" ] && hoi SIGHTENGINE_SECRET "API secret của Sightengine"
  g secrets describe "$SECRET" >/dev/null 2>&1 || g secrets create "$SECRET" --replication-policy=automatic >/dev/null || dung "Không tạo được chỗ cất khóa."
  OLD=$(g secrets versions list "$SECRET" --filter='state=ENABLED' --format='value(name)')
  g secrets versions add "$SECRET" --data-file=- >/dev/null <<<"$KEYS" || dung "Không cất được khóa."
fi
cho_phep g secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:$BOT" --role=roles/secretmanager.secretAccessor || dung "Không cho máy chủ đọc khóa được."
CODE=$(sed -n 's/^SHIELDPAY_INVITE_CODES=//p' <<<"$KEYS")
echo "Xong."

buoc "5/5 Đưa lên mạng (5 đến 10 phút, cứ để yên)"
HAD_REPO=$(g artifacts repositories describe "$REPO" --location="$REGION" --format='value(name)' 2>/dev/null)
# Một máy là đủ cho nhóm thử nhỏ, và chặn trường hợp bị gọi dồn dập làm tốn tiền. Mọi người dùng chung một mã mời nên hai giới hạn bằng nhau.
g run deploy "$NAME" --source . --region "$REGION" --allow-unauthenticated --service-account="$BOT" \
  --min-instances=0 --max-instances=1 --cpu=1 --memory=1Gi --concurrency=20 --timeout=300 \
  --set-secrets="/secrets/keys=$SECRET:latest" \
  --set-env-vars="SHIELDPAY_KEYS_FILE=/secrets/keys,SHIELDPAY_STORE=firestore,SHIELDPAY_FIRESTORE=$NAME,SHIELDPAY_CHECKS_PER_CODE=120,SHIELDPAY_CHECKS_PER_DAY=120,SHIELDPAY_PICTURES_PER_MONTH=600" \
  || dung "Google Cloud chưa nhận bản này. Bản đang chạy trước đó (nếu có) vẫn giữ nguyên."

# Khóa cũ đã được thay thì hủy, chỉ sau khi bản mới chạy được.
for version in ${OLD:-}; do g secrets versions destroy "${version##*/}" --secret="$SECRET" >/dev/null 2>&1; done
# Kho này do lệnh trên tự tạo thì chỉ giữ hai bản đóng gói gần nhất, để không vượt chỗ miễn phí.
if [ -z "$HAD_REPO" ]; then
  cat > /tmp/don-dep.json <<'J'
[{"name": "xoa-ban-cu", "action": {"type": "Delete"}, "condition": {"tagState": "any", "olderThan": "1d"}},
 {"name": "giu-hai-ban", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 2}}]
J
  g artifacts repositories set-cleanup-policies "$REPO" --location="$REGION" --policy=/tmp/don-dep.json --no-dry-run >/dev/null 2>&1
fi

URL=$(g run services describe "$NAME" --region "$REGION" --format='value(status.url)')
curl -sf -X POST -m 60 "$URL/v1/version" >/dev/null || dung "Đã đưa lên nhưng website chưa trả lời."
echo
echo "XONG. Gửi nguyên link này cho người test, mã mời đã nằm sẵn trong link:"
echo
echo "  $URL/#ma=$CODE"
echo
