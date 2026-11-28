# QuerySage results

## Before vs after fine-tuning (Colab, full precision)

Fix accuracy = the fixed query **runs on MySQL 8 and returns the same rows as the correct query** (execution-checked).

| Test set | Model | Fix accuracy | Error-type accuracy | Valid JSON | Fixed query runs |
|---|---|---|---|---|---|
| Synthetic test (735, unseen domains) | Qwen3-0.6B base | 34.1% | 13.6% | 97.4% | 39.6% |
| | **QuerySage (fine-tuned)** | **90.3%** | **91.6%** | **100%** | **94.0%** |
| Real-world Sakila (55, hand-written) | Qwen3-0.6B base | 36.4% | 16.4% | 100% | 52.7% |
| | **QuerySage (fine-tuned)** | **87.3%** | **92.7%** | **100%** | **89.1%** |

- With the MySQL error message in the prompt, fix accuracy is 94.8%; with the query only, it's 79.3% (base: 47.3% / 5.0%).
- Weakest error types: `insert_value_count` (43%) and `group_by_missing_column` (67%). The rest are 80–100%. See `per_type.png`.
- Known trade-off: on queries that are already correct, the fine-tuned model flags a non-existent error 13.6% of the time (base: 1.7%). This is 0% on the real-world set.

**Training:** LoRA r=16 on Qwen3-0.6B, 2 epochs over 7,940 examples. It took **36 minutes on a free Colab T4** (3.2 GB peak VRAM, final train loss 0.082).

## Running locally on a laptop CPU (GGUF + llama.cpp, no GPU)

Measured with `eval/bench_gguf.py` on the real-world set (55) on an Intel Core 11th-gen laptop CPU (4 cores).
"Exact fix" is stricter than fix accuracy: the fix must match the reference text exactly.

| Model file | Size | Error-type accuracy | Exact fix | Valid JSON | Median time per diagnosis | Speed |
|---|---|---|---|---|---|---|
| Full precision (Colab, for reference) | 1.2 GB | 92.7% | 80.0% | 100% | – | – |
| **querysage-Q8_0.gguf** (default) | 639 MB | **90.9%** | **78.2%** | 100% | 4.4 s | 11.6 tok/s |
| querysage-Q4_K_M.gguf | 397 MB | 85.5% | 78.2% | 100% | **3.1 s** | **26.8 tok/s** |

- **Q8_0 is essentially lossless** compared with full precision.
- **Q4_K_M** is twice as fast with the same exact-fix rate, at a 5-point cost in error-type labels.
- Load time is under 3.5 s. The 7 built-in app examples take 3–4.4 s each on Q8_0 and are all diagnosed correctly.

## Files

| File | Contents |
|---|---|
| `metrics.json`, `results.md` | Before/after numbers from the Colab notebook |
| `per_type.png` | Fix accuracy per error type, base vs fine-tuned |
| `preds_{base,finetuned}_{test,test_real}.jsonl` | Every prediction with its score |
| `bench_querysage-*_test_real.json` | Local CPU benchmarks above |
