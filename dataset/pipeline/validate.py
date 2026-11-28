"""Sanity-check the processed dataset and measure token lengths with the Qwen3 tokenizer.

    python dataset/pipeline/validate.py
"""
import json
import re
import os
import statistics
import sys

PIPE = os.path.dirname(os.path.abspath(__file__))   # dataset/pipeline
sys.path.insert(0, PIPE)
from prompt import OUTPUT_KEYS, SYSTEM_PROMPT  # noqa: E402


def missing_tables(r):
    """Tables the fixed query reads/writes that are not in the schema shown (should be empty)."""
    if r["setup_sql"] == ["USE sakila"]:
        return set()
    schema_tables = {t.lower() for t in re.findall(r"CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)\s+(?:IF NOT EXISTS\s+)?`?(\w+)`?", r["schema"], re.I)}
    q = re.sub(r"\b(EXTRACT|TRIM|SUBSTRING|POSITION)\s*\([^()]*\)", "", r["fixed_query"], flags=re.I)
    q = re.sub(r"'[^']*'|\"[^\"]*\"", "''", q)
    used = {t.lower() for t in re.findall(r"\b(?:FROM|JOIN|INTO|UPDATE)\s+`?(\w+)\b", q, re.I)}
    cte = {t.lower() for t in re.findall(r"\b(\w+)\s+AS\s*\(", r["fixed_query"], re.I)}
    return used - cte - {"select", "dual", "lateral", "information_schema"} - schema_tables


def main():
    from transformers import AutoTokenizer
    tok = AutoTokenizer.from_pretrained("Qwen/Qwen3-0.6B")
    report = {}
    for split in ("train", "val", "test", "test_real"):
        path = os.path.join(PIPE, "work", "processed", f"{split}.jsonl")
        if not os.path.exists(path):
            continue
        recs = [json.loads(l) for l in open(path, encoding="utf-8")]
        errors, mismatched, lens, ans_lens = [], [], [], []
        for r in recs:
            m = r["messages"]
            try:
                assert [x["role"] for x in m] == ["system", "user", "assistant"]
                assert m[0]["content"] == SYSTEM_PROMPT
                a = json.loads(m[2]["content"])
                assert tuple(a.keys()) == OUTPUT_KEYS
                assert a["error_type"] == r["error_type"]
                assert a["fixed_query"] == r["fixed_query"]
                assert r["broken_query"] in m[1]["content"]
                if r["error_type"] == "no_error":
                    assert r["broken_query"] == r["fixed_query"]
                else:
                    assert r["broken_query"] != r["fixed_query"]
                    assert r["error_code"]
                assert "{DB}" not in m[1]["content"]
            except AssertionError:
                errors.append(r["id"])
            if missing_tables(r):
                mismatched.append(r["id"])
            text = tok.apply_chat_template(m, tokenize=False, enable_thinking=False)
            lens.append(len(tok(text)["input_ids"]))
            ans_lens.append(len(tok(m[2]["content"])["input_ids"]))
        lens_sorted = sorted(lens)
        report[split] = {
            "records": len(recs), "invalid": len(errors), "invalid_ids": errors[:10],
            "fixed_query_uses_table_not_in_schema": len(mismatched), "mismatch_ids": mismatched[:10],
            "tokens_mean": round(statistics.mean(lens)), "tokens_p95": lens_sorted[int(0.95 * len(lens)) - 1],
            "tokens_max": max(lens), "answer_tokens_mean": round(statistics.mean(ans_lens)),
            "total_tokens": sum(lens),
        }
        print(split, json.dumps(report[split]))
    json.dump(report, open(os.path.join(PIPE, "work", "processed", "token_stats.json"), "w"), indent=2)


if __name__ == "__main__":
    main()
