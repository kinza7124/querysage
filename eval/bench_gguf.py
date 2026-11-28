"""Benchmark the quantized QuerySage GGUFs on this machine's CPU (no GPU, no MySQL needed).

    app/backend/.venv/Scripts/python eval/bench_gguf.py                      # Q8_0 on test_real
    app/backend/.venv/Scripts/python eval/bench_gguf.py --gguf deploy/querysage-Q4_K_M.gguf
    app/backend/.venv/Scripts/python eval/bench_gguf.py --split test --limit 150

Reports error-type accuracy, exact-match of the fixed query (a strict proxy: the Colab notebook's
execution-based "fix accuracy" also accepts different-but-equivalent fixes), valid JSON, and speed.
"""
import argparse
import asyncio
import json
import platform
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app" / "backend"))
from engine import LlamaCppEngine  # noqa: E402

canon = lambda q: re.sub(r"\s+", " ", (q or "").strip().rstrip(";")).lower()


def parse(text):
    start = text.find("{")
    try:
        obj, _ = json.JSONDecoder(strict=False).raw_decode(text[start:]) if start >= 0 else (None, 0)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gguf", default=str(ROOT / "deploy" / "querysage-Q8_0.gguf"))
    ap.add_argument("--split", default="test_real", choices=["test_real", "test", "validation"])
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--threads", type=int, default=0)
    a = ap.parse_args()

    path = Path(a.gguf).resolve()
    recs = [json.loads(l) for l in open(ROOT / "dataset" / "querysage-mysql-debug" / "data" / f"{a.split}.jsonl", encoding="utf-8")]
    if a.limit:
        recs = recs[: a.limit]

    eng = LlamaCppEngine(path, threads=a.threads or None)
    t0 = time.perf_counter()
    eng.load()
    load_s = time.perf_counter() - t0

    n_json = n_type = n_exact = tok_total = 0
    gen_total = 0.0
    lat = []
    for i, r in enumerate(recs, 1):
        system, user = r["messages"][0]["content"], r["messages"][1]["content"]
        w0 = time.perf_counter()
        text, toks, secs = await eng.generate(system, user)
        lat.append(time.perf_counter() - w0)
        tok_total += toks
        gen_total += secs
        ans = parse(text)
        if ans and all(k in ans for k in ("error_type", "cause", "fixed_query", "explanation")):
            n_json += 1
            n_type += ans.get("error_type") == r["error_type"]
            n_exact += canon(ans.get("fixed_query")) == canon(r["fixed_query"])
        print(f"\r  {i}/{len(recs)}", end="", flush=True)
    print()

    lat.sort()
    res = {
        "gguf": path.name,
        "size_mb": round(path.stat().st_size / 1e6),
        "split": a.split,
        "n": len(recs),
        "error_type_accuracy_%": round(100 * n_type / len(recs), 1),
        "exact_fix_match_%": round(100 * n_exact / len(recs), 1),
        "valid_json_%": round(100 * n_json / len(recs), 1),
        "load_seconds": round(load_s, 2),
        "median_latency_s": round(lat[len(lat) // 2], 2),
        "p95_latency_s": round(lat[int(0.95 * (len(lat) - 1))], 2),
        "tokens_per_sec": round(tok_total / gen_total, 1) if gen_total else None,
        "cpu": platform.processor() or platform.machine(),
    }
    print(json.dumps(res, indent=2))
    out = ROOT / "results" / f"bench_{path.stem}_{a.split}.json"
    out.write_text(json.dumps(res, indent=2), encoding="utf-8")
    print("saved", out.relative_to(ROOT))


if __name__ == "__main__":
    asyncio.run(main())
