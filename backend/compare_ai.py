"""Cho một AI đọc bộ ảnh giả lập rồi so với đáp án.

    python3 -m tests.render_mocks          vẽ ảnh, chỉ cần một lần
    python3 compare_ai.py gemma            đọc cả 35 hồ sơ
    python3 compare_ai.py qwen P01 G05     chỉ đọc vài hồ sơ

Câu trả lời được giữ trong tests/ai_results/, chạy lại thì chỉ đọc phần còn thiếu.
"""

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from shieldpay.social.images import clean
from shieldpay.social.providers import PROVIDERS, AiError, ask
from shieldpay.social.reading import build_requests, to_check
from tests.evaluation import grade
from tests.mocks import PROFILES
from tests.render_mocks import OUT

RESULTS = Path("tests/ai_results")
MAX_WAIT_SECONDS = 70
# Gemma trên Cloudflare chỉ dùng khoảng 280 token cho mỗi ảnh, nên ảnh cao phải cắt ra.
# Groq nhận tối đa ba ảnh một lần, nên không cắt.
TILE_HEIGHT = {"gemma": 520, "qwen": None}


def patient_ask(provider: str, request: dict) -> tuple:
    """Chờ rồi hỏi lại khi AI báo quá tải hoặc hết lượt trong phút."""
    for attempt in range(5):
        try:
            return ask(provider, request)
        except AiError as error:
            wait = error.retry_after or 10
            if attempt == 4 or error.status not in (429, 500, 502, 503) or wait > MAX_WAIT_SECONDS:
                raise
            time.sleep(wait + 1)


def read(provider: str, profile: dict) -> dict:
    saved = RESULTS / f"{provider}_{profile['id']}.json"
    if saved.exists():
        return json.loads(saved.read_text(encoding="utf-8"))
    prefix = f"{profile['id']}_"
    photos = {p.stem[len(prefix):]: clean(p.read_bytes(), TILE_HEIGHT[provider]) for p in sorted(OUT.glob(prefix + "*.png"))}
    raw, tokens = {}, 0
    for request in build_requests(photos):
        part, usage = patient_ask(provider, request)
        raw.update(part)
        tokens += usage.get("total_tokens", 0)
    answer = {"raw": raw, "given": list(photos), "tokens": tokens}
    saved.write_text(json.dumps(answer, ensure_ascii=False, indent=1), encoding="utf-8")
    return answer


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in PROVIDERS:
        raise SystemExit(f"Cách dùng: python3 compare_ai.py {{{','.join(PROVIDERS)}}} [mã hồ sơ ...]")
    provider, ids = sys.argv[1], sys.argv[2:]
    mocks = json.loads((OUT / "texts.json").read_text(encoding="utf-8"))
    today, texts = date.fromisoformat(mocks["today"]), mocks["texts"]
    RESULTS.mkdir(exist_ok=True)
    chosen = [p for p in PROFILES if not ids or p["id"] in ids]

    def attempt(profile):
        try:
            return profile, read(provider, profile)
        except AiError as error:
            return profile, error

    total = wrong = levels = done = tokens = 0
    invented, misread = [], []
    with ThreadPoolExecutor(8 if provider == "gemma" else 1) as pool:
        for profile, answer in pool.map(attempt, chosen):
            pid = profile["id"]
            if isinstance(answer, AiError):
                print(f"{pid}  CHƯA ĐỌC: {str(answer)[:200]}")
                continue
            check = to_check(answer["raw"], profile["account_type"], profile["link"], answer["given"], today)
            result = grade(profile, check, " ".join(texts[pid].values()))
            done, total, wrong = done + 1, total + result["total"], wrong + len(result["wrong"])
            levels, tokens = levels + result["level_ok"], tokens + answer["tokens"]
            invented += [(pid, q) for q in result["invented_accusations"]]
            misread += [(pid, q) for q in result["misread_accusations"]]
            details = "; ".join(f"{k}: đúng {e}, đọc {a}" for k, (e, a) in result["wrong"].items())
            print(f"{pid}  {'đúng mức' if result['level_ok'] else 'SAI MỨC '}  {details or 'đọc đúng hết'}")
    if done:
        print(f"\n{provider}: {done}/{len(chosen)} hồ sơ, đọc đúng {total - wrong}/{total} dấu hiệu ({(total - wrong) / total:.1%}), "
              f"đúng mức {levels}/{done}, {tokens / done:.0f} token một hồ sơ")
        print(f"Lời tố cáo bị bịa: {len(invented)} {invented or ''}")
        print(f"Lời tố cáo có thật nhưng chép sai chữ: {len(misread)}")
        for pid, quote in misread:
            print(f"    {pid}  {quote}")
        passed = done == len(PROFILES) and (total - wrong) / total >= 0.9 and not invented
        print("ĐẠT mốc" if passed else "Chưa đạt mốc, hoặc chưa đọc đủ 35 hồ sơ")


if __name__ == "__main__":
    main()
