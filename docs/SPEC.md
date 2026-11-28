# QuerySage — Project Spec & Plan

> A fine-tuned, quantized **Qwen3-0.6B** that debugs **MySQL 8** queries locally: it detects the error, explains the cause, returns a corrected query, and explains the fix.
> Built for **Qwen Local Hackathon 2026** (Qwen Pakistan).

---

## 1. Goals and non-goals

**Goals**
- Debug a single broken MySQL query, given the schema and (optionally) the MySQL error message.
- Return structured output: error type, cause, corrected query, explanation.
- Run fully offline on a normal laptop (CPU, ~1 GB RAM) through Ollama / llama.cpp.
- Show **measured** before/after gains: base vs fine-tuned vs quantized.

**Non-goals (out of scope for one week)**
- Multi-statement scripts, stored procedures, triggers.
- Other SQL dialects (Postgres, SQL Server). Their common habits (`TOP`, `ILIKE`, `||`, `::cast`) are still covered *as MySQL errors*.
- Query performance tuning or index advice.
- Training from scratch.

---

## 2. Hackathon constraints

| Item | Detail |
|---|---|
| Registration closes | Fri 20 Nov, 11:59 PM PKT |
| Kickoff | Mon 23 Nov, 7:00 PM PKT (Google Meet) |
| Build week | Mon 23 – Sat 28 Nov |
| **Submission deadline** | **Sat 28 Nov, 11:59 PM PKT** |
| Rule | All project code, data and training must be done **during build week**. Before 23 Nov: setup and learning only. |
| Submit | (1) LoRA adapter + merged/GGUF model on Hugging Face or ModelScope, (2) public GitHub repo with README, (3) a 2–3 min demo video |
| Judged on | Usefulness · technical quality · **before/after numbers** · runs locally · reproducible write-up |

---

## 3. Datasets (where the data comes from)

QuerySage uses **synthetic, execution-verified** data. We take correct SQL with schemas from open datasets, inject realistic bugs, and run everything on a real MySQL 8 server to get the true error codes and messages. Every label is checked by MySQL itself, so no bug is labelled by hand or guessed.

### 3.1 Source datasets

| Dataset | Where | License* | What it gives us | Role |
|---|---|---|---|---|
| **gretelai/synthetic_text_to_sql** | Hugging Face | Apache-2.0 | ~105k rows: `sql_context` (CREATE TABLE **+ INSERT data**), gold `sql`, 100 domains, complexity labels, `sql_explanation` | **Primary.** Has data, so result-level checks are possible |
| **b-mc2/sql-create-context** | Hugging Face | CC-BY-4.0 | ~78k rows: question, CREATE TABLE, gold SQL (from WikiSQL + Spider) | Extra schema/query variety (syntax-level errors only, because it has no data) |
| **Spider** (`xlangai/spider`) | Hugging Face / yale-lily.github.io/spider | CC-BY-SA-4.0 | Complex multi-table queries (JOINs, nested, GROUP BY) | Optional: harder JOIN/GROUP BY cases (SQLite DBs, needs light conversion) |
| **Sakila sample DB** | dev.mysql.com/doc/index-other.html | New BSD | Realistic MySQL schema + data (films, rentals, payments) | **Hand-written real-world test set + demo database** |
| **MySQL 8.0 Error Reference** | dev.mysql.com/doc/mysql-errors/8.0/en/server-error-reference.html | docs (reference only) | Official error codes and meanings | Builds the taxonomy. Error *text* comes from running MySQL, not copied from the docs |

\*Re-check each license on the dataset card before use and cite every source in the README.

**Not used:** Stack Overflow dumps (messy, unclear terms for AI training, no time to clean) and anything containing personal data.

### 3.2 Pipeline

```
source row (schema + data + gold SQL)
   │
   ├─ 1. Load schema/data into fresh MySQL 8 database (sql_mode default, ONLY_FULL_GROUP_BY on)
   ├─ 2. Run gold SQL → must succeed, else DROP the example
   ├─ 3. Apply ONE corruption function (from taxonomy, §4) → broken SQL
   ├─ 4. Run broken SQL → capture (errno, message)
   │      keep only if errno == expected code for that corruption (label is verified)
   ├─ 5. fixed_query = gold SQL;  cause + explanation = per-type template filled with slots
   │      (table, column, keyword, alias…) → varied phrasings (3–5 templates per type)
   └─ 6. Emit chat-format JSONL example
```

- Extra **~10% "no_error" examples**: correct queries, labelled as having no error. This teaches the model not to invent fixes.
- **~30% of examples hide the error message** (user pastes only the query). The model must still find the bug.
- **Split by domain/schema** so no test schema appears in training (no leakage).

### 3.3 Target sizes

| Split | Size | Source |
|---|---|---|
| train | 6,000 – 8,000 | gretel + sql-create-context (balanced across error types) |
| val | 300 | held-out domains |
| test-synthetic | 400 | held-out domains, ~25–30 per error type |
| **test-real** | **40–50** | hand-written realistic bugs on **Sakila**, written during build week |

---

> **Status:** the dataset is built. See `dataset/querysage-mysql-debug/README.md` for the final numbers (7,940 train / 447 val / 736 test / 55 test_real, 23 error types + no_error). The final taxonomy there supersedes the table below.

## 4. Error taxonomy (MySQL 8)

| # | `error_type` | MySQL code | Example corruption |
|---|---|---|---|
| 1 | `syntax_keyword_typo` | 1064 | `SELCT`, `FORM`, `WHER`, `GROUPBY` |
| 2 | `syntax_missing_comma` | 1064 | `SELECT name age city FROM`. Note: dropping only ONE comma silently makes an alias (no error), so the generator must keep only cases MySQL actually rejects |
| 3 | `syntax_trailing_comma` | 1064 | `SELECT a, b, FROM t` |
| 4 | `syntax_unbalanced_parens_quotes` | 1064 | `COUNT(id`, `'abc` |
| 5 | `syntax_clause_order` | 1064 | `WHERE` after `GROUP BY`, `ORDER BY` before `WHERE` |
| 6 | `reserved_word_identifier` | 1064 | column named `order`/`rank` without backticks |
| 7 | `dialect_mismatch` | 1064 / 1305 | `TOP 5`, `ILIKE`, `LEN()`, `ISNULL(a,b)`, `x::int` |
| 8 | `unknown_column` | 1054 | misspelled or nonexistent column |
| 9 | `unknown_table` | 1146 | misspelled table |
| 10 | `ambiguous_column` | 1052 | unqualified column in a JOIN |
| 11 | `group_by_nonaggregated` | 1055 | selected column missing from `GROUP BY` |
| 12 | `aggregate_in_where` | 1111 | `WHERE COUNT(*) > 5` → `HAVING` |
| 13 | `subquery_multiple_rows` | 1242 | `= (SELECT …)` that returns many rows → `IN` |
| 14 | `subquery_multiple_columns` | 1241 | `IN (SELECT a, b …)` |
| 15 | `derived_table_alias` | 1248 | `FROM (SELECT …)` with no alias |
| 16 | `insert_value_count` | 1136 | INSERT columns ≠ values |
| 17 | `union_column_count` | 1222 | UNION branches with different column counts |
| 18 | `duplicate_alias` | 1066 | same alias used twice |
| 19 | `no_error` | — | correct query; model says so |

Stretch types (only if there is time): 1093 update-target-in-FROM, 1366 strict-mode type errors.

---

## 5. Model I/O format

**System prompt** (identical for base, fine-tuned and quantized models):
```
You are QuerySage, a MySQL 8 debugging assistant. Given a schema, a query, and optionally
a MySQL error, respond ONLY with JSON:
{"error_type": str, "cause": str, "fixed_query": str, "explanation": str}
```

**User message**
```
### Schema
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(50), city VARCHAR(30));
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT, total DECIMAL(10,2));
### Query
SELECT name, COUNT(*) FROM customers c JOIN orders o ON c.id = o.customer_id WHERE COUNT(*) > 3 GROUP BY name;
### Error
ERROR 1111 (HY000): Invalid use of group function
```

**Assistant**
```json
{
  "error_type": "aggregate_in_where",
  "cause": "COUNT(*) is an aggregate function and cannot be used in the WHERE clause, which filters rows before grouping.",
  "fixed_query": "SELECT name, COUNT(*) FROM customers c JOIN orders o ON c.id = o.customer_id GROUP BY name HAVING COUNT(*) > 3;",
  "explanation": "Moved the condition from WHERE to HAVING so it filters groups after aggregation."
}
```

Qwen3 **thinking mode is disabled** (`enable_thinking=False`), which gives short, fast, parseable output.

---

## 6. Fine-tuning

| Setting | Value |
|---|---|
| Base | `Qwen/Qwen3-0.6B` (via `unsloth/Qwen3-0.6B`) |
| Framework | Unsloth + TRL `SFTTrainer` |
| Hardware | Google Colab free **T4 16 GB** (Kaggle T4/P100 as backup) |
| Method | LoRA (16-bit base; the model is small enough that QLoRA is not needed) |
| LoRA | r=16, alpha=32, dropout=0, all linear projections (q,k,v,o,gate,up,down) |
| Seq length | 1024 (2048 if schemas are long) |
| Batch | 8 per device × grad-accum 2 = 16 effective |
| LR / sched | 2e-4, cosine, warmup 3% |
| Epochs | 2 (~800–1,000 steps), eval on val every 200 steps |
| Loss | **responses only** (mask system/user tokens) |
| Precision | fp16 (T4 has no bf16) |
| Est. time | ~30–60 min per run |
| Safety | checkpoints saved to Google Drive every 200 steps |

Plan for **2 runs**: v1, then error analysis, then v2 with more data for the weakest error types.

---

## 7. Evaluation (the "measured results" score)

**Models compared on the same test sets, with the same prompt:**
1. Qwen3-0.6B base (zero-shot)
2. Qwen3-0.6B base + 2-shot examples (a fair baseline)
3. QuerySage fp16 (merged LoRA)
4. QuerySage GGUF **Q8_0**
5. QuerySage GGUF **Q4_K_M**
6. *(optional reference)* Qwen3-4B base, to show how close a model 7× smaller gets

**Metrics**

| Metric | How |
|---|---|
| **Fix rate (execution)** ★ | `fixed_query` runs on MySQL **and** its result set equals the gold result (order-insensitive unless `ORDER BY`). DML is compared by table state inside a rolled-back transaction |
| Runs-without-error rate | `fixed_query` executes at all |
| Error-type accuracy | exact match on `error_type` |
| No-error precision | the model does not "fix" queries that are already correct |
| Valid JSON rate | output parses and has all 4 keys |
| Speed | tokens/sec and time-to-first-token on the dev laptop (CPU) |
| Footprint | model file size, peak RAM |

**Deliverable:** one results table and one per-error-type bar chart in the README, each run on test-synthetic **and** test-real.

---

## 8. Quantization and local runtime

- Unsloth `save_pretrained_gguf` → `querysage-0.6b-Q8_0.gguf` (~650 MB) and `querysage-0.6b-Q4_K_M.gguf` (~400 MB).
- `Modelfile` for Ollama (temperature 0, Qwen3 chat template, system prompt baked in) → `ollama create querysage -f Modelfile`.
- Also works with `llama-server` (llama.cpp) through its OpenAI-compatible API.
- Hugging Face uploads: `<user>/QuerySage-Qwen3-0.6B-LoRA` (adapter) and `<user>/QuerySage-Qwen3-0.6B-GGUF` (both quants + Modelfile + model card).

---

## 9. App architecture

```
┌──────────────── React (Vite + TS + Tailwind) ────────────────┐
│ Schema picker (Sakila / paste own) │ SQL editor (CodeMirror) │
│ [Run] → shows MySQL error          │ [Debug with QuerySage]  │
│ Result card: error type · cause · diff(original→fixed) · why │
│ [Verify fix] → runs fixed query, shows rows ✅               │
└───────────────┬──────────────────────────────────────────────┘
                │ HTTP (localhost)
┌───────────────▼────────── FastAPI backend ───────────────────┐
│ POST /api/run       run query on sandbox DB → rows | error   │
│ POST /api/diagnose  build prompt → Ollama → parse/validate   │
│ POST /api/verify    run fixed query → rows | error           │
│ GET  /api/schemas   list sandbox DBs + DDL                   │
└───────┬──────────────────────────────────┬───────────────────┘
        │                                  │
   Ollama (querysage, Q4_K_M)        MySQL 8 sandbox
                                     (read-only user for SELECT,
                                      DML inside txn + ROLLBACK,
                                      2s statement timeout)
```

Demo flow: run a broken query → see the real MySQL error → **Debug** → see the diagnosis and diff → **Verify fix** → see the rows. Also show a token/sec badge to prove the model is running locally.

---

## 10. Repo structure

```
querysage/
├── README.md                 # base model, data, method, hardware, results, how to run
├── SPEC.md
├── data/
│   ├── generate.py           # pipeline §3.2
│   ├── corruptions.py        # one function per error type §4
│   ├── templates.py          # cause/explanation templates
│   └── test_real_sakila.jsonl
├── train/
│   └── querysage_finetune.ipynb   # Colab notebook (Unsloth)
├── eval/
│   ├── evaluate.py           # runs any model (HF or Ollama) on test sets
│   └── results/              # JSON + charts
├── deploy/
│   └── Modelfile
├── backend/                  # FastAPI
├── frontend/                 # React + Vite
└── docker-compose.yml        # MySQL 8 + Sakila for the demo (optional)
```

---

## 11. Timeline (build week)

| Day | Tasks | Done when |
|---|---|---|
| **Mon 23** (evening) | Kickoff · create repo · finalize taxonomy + prompt format · MySQL running · start `corruptions.py` | 5 corruption types produce verified errors |
| **Tue 24** | Finish all corruptions + templates · generate train/val/test · write `evaluate.py` · **run base-model baseline** | dataset on Drive, baseline numbers recorded |
| **Wed 25** | Fine-tune v1 on Colab · evaluate · error analysis · generate extra data · fine-tune v2 | v2 beats base on fix rate |
| **Thu 26** | Merge + export GGUF Q8_0/Q4_K_M · Ollama setup · eval quantized · laptop speed/RAM benchmark · write test-real (Sakila) · upload to HF | all 5 models in results table |
| **Fri 27** | FastAPI backend + React UI · end-to-end demo working | demo flow works offline |
| **Sat 28** | README (results, charts, reproduce steps) · record + edit video · final check · **submit by evening** (deadline 11:59 PM) | submitted ✅ |

**Team split (if 2–3 people):** A = data + eval, B = training + quantization, C = app + video.

---

## 12. Submission checklist

- [ ] HF: LoRA adapter repo with model card (base model, data, license, metrics)
- [ ] HF: GGUF repo (Q8_0, Q4_K_M, Modelfile)
- [ ] GitHub public repo: README covers base model, data sources and licenses, method, hyperparameters, hardware, **before/after table**, how to reproduce, how to run locally
- [ ] Colab notebook link that runs end to end
- [ ] Demo video 2–3 min (OBS): problem 10s → live demo 90s → results 30s → how it's built + hardware 20s
- [ ] No private or personal data in any dataset
- [ ] Submitted before Sat 28 Nov, 11:59 PM PKT

---

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Colab disconnects or quota runs out | Checkpoints on Drive every 200 steps; Kaggle as backup; short runs |
| Gretel SQL not MySQL-compatible | Filter in step 2 (gold must run on MySQL 8). Plenty of rows remain |
| 0.6B invents fixes for correct queries | Add `no_error` examples; track no-error precision |
| Model copies the query back unchanged | Execution-based metric catches it; add more examples of that error type |
| Invalid JSON from small model | Temperature 0; Ollama `format: json`; backend retries once |
| Q4 loses too much accuracy | Ship Q8_0 as the default and report both |
| Synthetic test set is too easy | Hand-written **test-real** on Sakila is reported separately |
| Running out of time | App and video are scoped to one flow. Results table matters more than UI polish |

---

## 14. Prep before kickoff (allowed: setup only)

- [ ] Register for the hackathon (by Fri 20 Nov)
- [ ] Accounts: GitHub, Hugging Face (+ write token), ModelScope
- [ ] Laptop: install Ollama, MySQL 8 (or Docker), Node 20+, Python 3.11
- [ ] Run Unsloth's official Qwen3 Colab notebook once on its sample data, just to learn the flow
- [ ] Download the Sakila sample DB and load it into local MySQL
- [ ] Install OBS Studio and do a 30s test recording
