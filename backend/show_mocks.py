"""In kết quả của từng hồ sơ giả lập, để so bằng mắt với cách tính tay."""

from shieldpay.social.scoring import score_account
from tests.mocks import PROFILES, to_check

wrong = 0
for profile in PROFILES:
    result, expected = score_account(to_check(profile)), profile["expected"]
    ok = (result["score"], result["level"]) == (expected["score"], expected["level"])
    wrong += not ok
    print(f"{'ĐÚNG' if ok else 'SAI '} {profile['id']}  {result['score']:>3} điểm  {result['label']}")
    print(f"          {profile['situation']}")
    print(f"          Tính tay: {expected['by_hand']}")
print(f"\n{len(PROFILES) - wrong}/{len(PROFILES)} hồ sơ khớp với tính tay.")
