"""Cho một AI đọc bộ ảnh giả lập rồi so với đáp án.

    python3 -m tests.render_mocks          vẽ ảnh, chỉ cần một lần
    python3 compare_ai.py gemma            đọc cả 35 hồ sơ
    python3 compare_ai.py qwen P01 G05     chỉ đọc vài hồ sơ
    python3 compare_ai.py gemma --xau      làm ảnh xấu đi trước khi đọc, cho giống ảnh gửi qua tin nhắn

Câu trả lời được giữ trong tests/ai_results/, chạy lại thì chỉ đọc phần còn thiếu.
"""

import io
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from PIL import Image

from shieldpay.social import second_reading
from shieldpay.social.check import TILE_HEIGHT
from shieldpay.social.images import clean
from shieldpay.social.providers import PROVIDERS, AiError, ask
from shieldpay.social.reading import build_requests, to_check
from tests.evaluation import grade
from tests.mocks import PROFILES
from tests.render_mocks import OUT

RESULTS = Path("tests/ai_results")
MAX_WAIT_SECONDS = 70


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


def worsen(data: bytes) -> bytes:
    """Thu nhỏ còn 45% rồi nén JPEG mạnh, như ảnh bị gửi qua lại nhiều lần."""
    image = Image.open(io.BytesIO(data)).convert("RGB")
    out = io.BytesIO()
    image.resize((image.width * 45 // 100, image.height * 45 // 100)).resize(image.size).save(out, "JPEG", quality=35)
    return out.getvalue()


def read(provider: str, profile: dict, poor: bool) -> dict:
    saved = RESULTS / f"{provider}{'_xau' if poor else ''}_{profile['id']}.json"
    if saved.exists():
        return json.loads(saved.read_text(encoding="utf-8"))
    prefix = f"{profile['id']}_"
    files = {p.stem[len(prefix):]: p.read_bytes() for p in sorted(OUT.glob(prefix + "*.png"))}
    if poor:
        files = {n: worsen(data) for n, data in files.items()}
    photos = {n: clean(data, TILE_HEIGHT[provider]) for n, data in files.items()}
    raw, tokens = {}, 0
    for request in build_requests(photos):
        part, usage = patient_ask(provider, request)
        raw.update(part)
        tokens += usage.get("total_tokens", 0)
    answer = {"raw": raw, "given": list(photos), "tokens": tokens}
    if second_reading.available():
        answer["ocr"] = {n: second_reading.read_text(clean(data)[0]) for n, data in files.items()}
    saved.write_text(json.dumps(answer, ensure_ascii=False, indent=1), encoding="utf-8")
    return answer


def report(label: str, chosen: list, answers: dict, mocks: dict, second: bool) -> None:
    today = date.fromisoformat(mocks["today"])
    total = wrong = slipped = levels = 0
    invented, misread = [], []
    print(f"\n== {label}")
    for profile in chosen:
        pid = profile["id"]
        if pid not in answers:
            continue
        answer = answers[pid]
        raw = second_reading.cross_check(answer["raw"], answer["ocr"]) if second else answer["raw"]
        check = to_check(raw, profile["account_type"], profile["link"], answer["given"], today)
        result = grade(profile, check, " ".join(mocks["texts"][pid].values()))
        total, wrong = total + result["total"], wrong + len(result["wrong"])
        slipped += sum(actual in ("yes", "no") for _, actual in result["wrong"].values())
        levels += result["level_ok"]
        invented += [(pid, q) for q in result["invented_accusations"]]
        misread += [(pid, q) for q in result["misread_accusations"]]
        if result["wrong"] or not result["level_ok"]:
            details = "; ".join(f"{k}: đúng {e}, đọc {a}" for k, (e, a) in result["wrong"].items())
            print(f"{pid}  {'đúng mức' if result['level_ok'] else 'SAI MỨC '}  {details}")
    done = len(answers)
    print(f"{done}/{len(chosen)} hồ sơ, đọc đúng {total - wrong}/{total} dấu hiệu ({(total - wrong) / total:.1%}), đúng mức {levels}/{done}")
    print(f"Lỗi lọt qua, tức là đọc sai mà không báo không đọc được: {slipped}")
    print(f"Lời tố cáo bị bịa: {len(invented)} {invented or ''}")
    print(f"Lời tố cáo có thật nhưng chép sai chữ: {len(misread)} {misread or ''}")
    passed = done == len(PROFILES) and (total - wrong) / total >= 0.9 and not invented
    print("ĐẠT mốc" if passed else "Chưa đạt mốc, hoặc chưa đọc đủ 35 hồ sơ")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in PROVIDERS:
        raise SystemExit(f"Cách dùng: python3 compare_ai.py {{{','.join(PROVIDERS)}}} [--xau] [mã hồ sơ ...]")
    provider, ids = sys.argv[1], [a for a in sys.argv[2:] if a != "--xau"]
    poor = "--xau" in sys.argv
    mocks = json.loads((OUT / "texts.json").read_text(encoding="utf-8"))
    RESULTS.mkdir(exist_ok=True)
    chosen = [p for p in PROFILES if not ids or p["id"] in ids]

    def attempt(profile):
        try:
            return profile["id"], read(provider, profile, poor)
        except AiError as error:
            print(f"{profile['id']}  CHƯA ĐỌC: {str(error)[:200]}")
            return profile["id"], None

    with ThreadPoolExecutor(8 if provider == "gemma" else 1) as pool:
        answers = {pid: answer for pid, answer in pool.map(attempt, chosen) if answer}
    if not answers:
        raise SystemExit("Chưa đọc được hồ sơ nào.")
    tokens = sum(a["tokens"] for a in answers.values()) / len(answers)
    print(f"{provider}: {tokens:.0f} token một hồ sơ")
    report("Chỉ dùng AI", chosen, answers, mocks, second=False)
    if all("ocr" in a for a in answers.values()):
        report("AI và Tesseract đọc lại", chosen, answers, mocks, second=True)


if __name__ == "__main__":
    main()
