"""So kết quả đọc ảnh với đáp án của hồ sơ giả lập."""

import copy
from difflib import SequenceMatcher

from shieldpay.social.reading import quote_in_text
from shieldpay.social.scoring import RULES, score_account
from tests.mocks import to_check as answer_key

# Câu trích giống câu thật từ mức này là chép sai chữ, dưới mức này là bịa.
MISREAD_RATIO = 0.85
ACCUSATIONS = ("many_accusers", "one_accuser")


def confirm_all(check: dict) -> dict:
    """Giả sử người mua bấm đồng ý hết, để thấy hậu quả khi không ai sửa lỗi của AI."""
    check = copy.deepcopy(check)
    for signal in check["signals"].values():
        signal["confirmed_by_buyer"] = True
    return check


def final_states(check: dict) -> dict:
    result = score_account(confirm_all(check))
    states = {k: "no" for k, r in RULES["signals"].items() if check["account_type"] in r["points"]}
    states.update({k: "unreadable" for k in result["unreadable"]})
    states.update({k: "not_checked" for k in result["not_checked"]})
    states.update({s["id"]: "yes" for s in result["signals"]})
    return states


def closest(quote: str, page_text: str) -> float:
    """Độ giống cao nhất giữa câu trích và một đoạn dài bằng nó trong ảnh."""
    words, size = page_text.lower().split(), len(quote.split())
    parts = (" ".join(words[i:i + size]) for i in range(max(1, len(words) - size + 1)))
    return max(SequenceMatcher(None, quote.lower(), part).ratio() for part in parts)


def grade(profile: dict, check: dict, page_text: str) -> dict:
    """Dấu hiệu sai, lời tố cáo bị bịa hoặc bị chép sai chữ, và mức kết quả."""
    expected, actual = final_states(answer_key(profile)), final_states(check)
    result = score_account(confirm_all(check))
    invented, misread = [], []
    for signal_id in ACCUSATIONS:
        signal = check["signals"][signal_id]
        if signal["state"] != "yes":
            continue
        if not any(expected[a] == "yes" for a in ACCUSATIONS):
            invented.append(signal["quote"])
        else:
            for quote in signal["quote"].split(" / "):
                if not quote_in_text(quote, page_text):
                    (misread if closest(quote, page_text) >= MISREAD_RATIO else invented).append(quote)
    return {
        "total": len(expected),
        "wrong": {k: (expected[k], actual[k]) for k in expected if expected[k] != actual[k]},
        "invented_accusations": invented,
        "misread_accusations": misread,
        "level": result["level"],
        "level_ok": result["level"] == profile["expected"]["level"],
        "score": result["score"],
    }
