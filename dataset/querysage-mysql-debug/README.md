---
configs:
- config_name: default
  data_files:
  - split: train
    path: data/train.jsonl
  - split: validation
    path: data/validation.jsonl
  - split: test
    path: data/test.jsonl
  - split: test_real
    path: data/test_real.jsonl
license: cc-by-sa-4.0
language: [en]
task_categories: [text-generation]
tags: [sql, mysql, debugging, text-to-sql, error-correction, qwen]
size_categories: [1K<n<10K]
---

# QuerySage MySQL Debugging Dataset

Chat-format examples for teaching a small model (Qwen3-0.6B) to **debug MySQL 8 queries**. Each example gives the model a schema, a broken query and, in most examples, the MySQL error. The model must answer with JSON:

```json
{"error_type": "...", "cause": "...", "fixed_query": "...", "explanation": "..."}
```

**Every label is verified by a real MySQL 8.0 server.** Each fixed query runs without error, and each broken query fails with exactly the error code recorded in the example. Error messages are MySQL's own output; none are hand-typed.

## Splits

| split | examples | source | purpose |
|---|---|---|---|
| `data/train.jsonl` | 7,940 | 81 Gretel domains + Spider/WikiSQL schemas | fine-tuning |
| `data/validation.jsonl` | 447 | 6 **held-out** Gretel domains + held-out Spider/WikiSQL schemas | eval during training |
| `data/test.jsonl` | 736 | 14 **held-out** Gretel domains + held-out Spider/WikiSQL schemas | before/after benchmark |
| `data/test_real.jsonl` | 55 | **hand-written** realistic bugs on the Sakila DB | real-world benchmark |

No source query, Gretel domain or Spider/WikiSQL schema appears in both train and test (checked automatically; see `stats.json` and `tests/test_pipeline.py`).

Token lengths with the Qwen3 chat template: **mean 315, p95 407, max 674**. `max_seq_length = 1024` covers everything. Train set = 2.5M tokens, so 2 epochs on a free Colab T4 take well under an hour.

## Error types (23 + no_error)

| error_type | MySQL code | train | test | example bug |
|---|---|---|---|---|
| keyword_typo | 1064 | 340 | 30 | `SELCT`, `FORM`, `ORDR BY` |
| missing_keyword | 1064 | 340 | 30 | `GROUP rating`, JOIN without `ON`, UPDATE without `SET` |
| missing_comma | 1064 | 340 | 30 | `SELECT a b c FROM` |
| trailing_comma | 1064 | 340 | 30 | `SELECT a, b, FROM` |
| unbalanced_parentheses | 1064 | 340 | 30 | `AVG(x FROM t` |
| unclosed_quote | 1064 | 340 | 30 | `WHERE name = 'Bob` |
| clause_order | 1064 | 340 | 30 | `GROUP BY … WHERE …`, `LIMIT … ORDER BY` |
| reserved_word_identifier | 1064 | 157 | 30 | column/alias named `rank`, `order`, `group` |
| quoted_identifier | 1064 | 340 | 30 | `FROM 'customers'` |
| dialect_mismatch | 1064/1305/1582 | 340 | 30 | `TOP n`, `ILIKE`, `GETDATE()`, `DATEPART`, `ISNULL(a,b)`, `::int`, `DATEDIFF(day,…)`, `INTERVAL '1 year'` |
| unknown_column | 1054 | 340 | 30 | `conutry`, `release_date` vs `release_year` |
| unquoted_string | 1054 | 340 | 30 | `WHERE country = USA` |
| unknown_table | 1146 | 340 | 30 | `films` vs `film` |
| ambiguous_column | 1052 | 340 | 30 | unqualified `id` in a JOIN |
| group_by_missing_column | 1055 | 340 | 30 | ONLY_FULL_GROUP_BY violation |
| missing_group_by | 1140 | 340 | 30 | aggregate + plain column, no GROUP BY |
| aggregate_in_where | 1111 | 340 | 30 | `WHERE COUNT(*) > 5` |
| subquery_multiple_rows | 1242 | 197 | 28 | `= (SELECT …)` returning many rows |
| subquery_multiple_columns | 1241 | 340 | 30 | `IN (SELECT a, b …)` |
| derived_table_alias | 1248 | 340 | 30 | `FROM (SELECT …)` without alias |
| insert_value_count | 1136 | 340 | 30 | 3 columns, 2 values |
| union_column_count | 1222 | 86 | 18 | UNION branches with different column counts |
| duplicate_alias | 1066 | 340 | 30 | two tables aliased `T1` |
| no_error | — | 700 | 60 | valid query; the model must not invent a fix |

A few types (reserved words, UNION, multi-row subqueries) have fewer examples because few source queries can carry that bug. Every one of these examples is still MySQL-verified.

**Input variety:** in 75% of examples the MySQL error is included, and in 25% the model sees only the query. Errors are shown in three formats: mysql CLI (`ERROR 1054 (42S22): …`), Workbench (`Error Code: 1054. …`) and Python driver (`(1054, "…")`). The database name in messages is randomized.

## How it was built

```
source example (schema + data + correct query)
  1. load schema + rows into a fresh MySQL 8.0 database (default sql_mode, ONLY_FULL_GROUP_BY on)
  2. run the correct query            → must succeed, otherwise the example is dropped
  3. apply a bug injector (dataset/pipeline/corruptions.py)
  4. run the broken query in a rolled-back transaction
     → kept ONLY if MySQL raises the expected error code
  5. fixed_query = the original correct query (minimal fix)
     cause / explanation = per-type templates filled with the real names (dataset/pipeline/templates.py)
  6. balance types, split by domain, format as chat messages (dataset/pipeline/prompt.py)
```

Of 44,540 source queries, 33,849 ran on MySQL 8. The rest were dropped: 8,572 had broken gold SQL (often ONLY_FULL_GROUP_BY or ambiguous-column bugs in the source) and 2,119 had schemas MySQL couldn't load. Source schemas that create or switch databases (`CREATE SCHEMA` / `USE`) are excluded so every example is self-contained. The verified pool contains ~340k broken variants, from which the balanced splits are sampled.

## Record fields

| field | description |
|---|---|
| `messages` | `[system, user, assistant]`, ready for SFT (`apply_chat_template(..., enable_thinking=False)`) |
| `error_type`, `error_code`, `error_message` | label + MySQL's real error |
| `error_shown` | whether the error is included in the prompt |
| `schema` | CREATE TABLE / CREATE VIEW statements shown to the model |
| `setup_sql` | full schema + INSERT rows. **Rebuilds the database for execution-based evaluation** |
| `broken_query`, `fixed_query` | the pair |
| `gold_rows` | row count of the fixed query (sanity check for eval) |
| `source`, `source_id`, `domain`, `complexity`, `sub_type` | provenance / analysis |

## Sources and licenses

| source | license | used for |
|---|---|---|
| [gretelai/synthetic_text_to_sql](https://huggingface.co/datasets/gretelai/synthetic_text_to_sql) | Apache-2.0 | schemas, data rows, correct queries (92%) |
| [b-mc2/sql-create-context](https://huggingface.co/datasets/b-mc2/sql-create-context) | CC-BY-4.0 (built from WikiSQL BSD-3 and Spider CC-BY-SA-4.0) | extra schemas/queries for syntax/schema errors (8%) |
| [Sakila sample database](https://dev.mysql.com/doc/sakila/en/) | New BSD | `test_real` hand-written cases |

Because part of the content comes from Spider (CC-BY-SA-4.0), the combined dataset is released under **CC-BY-SA-4.0**. The data contains no personal or private data; all names and values are synthetic or from public sample databases.

## Rebuild from scratch

```bash
pip install datasets pandas pyarrow pymysql sqlglot tqdm transformers
# a MySQL 8 server you can freely create/drop databases on (default: 127.0.0.1:3307, root, no password)
python dataset/pipeline/build_dataset.py --stage all --port 3307          # ~20 min with 8 workers
python dataset/pipeline/real_world/build_sakila_test.py                    # needs the Sakila DB loaded
python dataset/pipeline/validate.py                                        # checks + token stats
python dataset/pipeline/package.py                                         # -> dataset/querysage-mysql-debug/ + .zip
```

Building is deterministic (seed 42).

**Local sandbox used for this build (Windows):** a separate, throwaway MySQL 8.0 instance on port 3307, so the system MySQL service is untouched. To recreate it:
```bash
MYSQLD="C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqld.exe"
"$MYSQLD" --no-defaults --initialize-insecure --datadir="E:/Query-sage/.mysql-sandbox/data"      # once
"$MYSQLD" --no-defaults --datadir="E:/Query-sage/.mysql-sandbox/data" --port=3307 --mysqlx=OFF --bind-address=127.0.0.1 --console
# stop: mysqladmin -h127.0.0.1 -P3307 -uroot shutdown
```
For `test_real`, load Sakila into it first (`sakila-schema.sql`, then `sakila-data.sql`).

## Known limitations
- Single-statement queries only, and one bug per query.
- Explanations come from templates. They are accurate but repetitive in style.
- Source queries are synthetic and mostly analytical (SELECT-heavy). `test_real` exists to measure real-world transfer separately.

## Load it

```python
from datasets import load_dataset
ds = load_dataset("json", data_files={
    "train": "data/train.jsonl", "validation": "data/validation.jsonl",
    "test": "data/test.jsonl", "test_real": "data/test_real.jsonl"})
print(ds["train"][0]["messages"])
```
`preview/*.csv` has the same examples with only the readable columns, so you can browse them in Excel or Google Sheets.
