<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/querysage-logo-dark.png">
    <img src="brand/querysage-logo-light.png" alt="QuerySage" width="440">
  </picture>
</p>

<h3 align="center">The MySQL debugger that runs on your machine.</h3>

<p align="center">
  A fine-tuned <b>Qwen3-0.6B</b> that finds the bug in your query, writes the smallest fix, explains it,<br>
  and tests it on your database. It's a 639 MB model, takes about 4 s on a laptop CPU, and needs no GPU and no cloud.
</p>

<p align="center">
  <img alt="Base model: Qwen3-0.6B" src="https://img.shields.io/badge/base%20model-Qwen3--0.6B-615CED?style=flat-square">
  <img alt="Fine-tune: LoRA with Unsloth" src="https://img.shields.io/badge/fine--tune-LoRA%20%C2%B7%20Unsloth-1d6b56?style=flat-square">
  <img alt="Runtime: GGUF with llama.cpp" src="https://img.shields.io/badge/runtime-GGUF%20%C2%B7%20llama.cpp-24806a?style=flat-square">
  <img alt="Runs on CPU, no GPU" src="https://img.shields.io/badge/runs%20on-CPU%2C%20no%20GPU-2f6152?style=flat-square">
  <img alt="MySQL 8" src="https://img.shields.io/badge/MySQL-8-00758F?style=flat-square&logo=mysql&logoColor=white">
  <br>
  <img alt="Fix accuracy: 34% to 90%" src="https://img.shields.io/badge/fix%20accuracy-34%25%20%E2%86%92%2090%25-22964f?style=flat-square">
  <img alt="Real-world bugs: 87%" src="https://img.shields.io/badge/real--world%20bugs-87%25-22964f?style=flat-square">
  <img alt="Dataset license: CC-BY-SA-4.0" src="https://img.shields.io/badge/dataset-CC--BY--SA--4.0-555?style=flat-square">
  <a href="https://github.com/kinza7124/querysage/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/kinza7124/querysage/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="https://querysage-nu.vercel.app"><b>▶ Try it in your browser</b></a> ·
  <a href="#results"><b>Results</b></a> ·
  <a href="#how-it-was-built"><b>How it was built</b></a> ·
  <a href="#the-app"><b>The app</b></a> ·
  <a href="docs/LOCAL_SETUP.md"><b>Run locally</b></a> ·
  <a href="docs/DEPLOY.md"><b>Deploy</b></a> ·
  <a href="video/"><b>Launch video</b></a>
</p>

<p align="center">
  <img src="docs/assets/demo.gif" alt="QuerySage debugging a query on a live MySQL database, then in Paste-schema mode" width="860">
  <br>
  <sub>Live database: run → diagnose → verify. Paste schema: no database needed. The model output shown is real.</sub>
</p>

<p align="center">
  🎬 <b><a href="https://github.com/kinza7124/querysage/releases/download/v1.0/querysage-launch.mp4">Launch video</a></b> &nbsp;·&nbsp;
  🤗 <b><a href="https://huggingface.co/Kinzaaa/QuerySage-Qwen3-0.6B-GGUF">Model on Hugging Face</a></b> &nbsp;·&nbsp;
  📊 <b><a href="dataset/querysage-mysql-debug/README.md">Dataset</a></b> &nbsp;·&nbsp;
  📓 <b><a href="train/querysage_finetune.ipynb">Training notebook</a></b>
</p>

## Links

| | |
|---|---|
| ▶ **Live demo** (model runs in your browser) | https://querysage-nu.vercel.app |
| 🤗 **Model** (GGUF Q8_0 + Q4_K_M, model card) | https://huggingface.co/Kinzaaa/QuerySage-Qwen3-0.6B-GGUF |
| 🎬 **Launch video** (95 s, narrated) | [GitHub release v1.0](https://github.com/kinza7124/querysage/releases/tag/v1.0) |
| 📊 **Dataset** (train / validation / test / test_real) | [dataset/querysage-mysql-debug](dataset/querysage-mysql-debug/README.md) |
| 📓 **Training notebook** (free Colab T4) | [train/querysage_finetune.ipynb](train/querysage_finetune.ipynb) |
| 🏁 **Hackathon entry** | [finetune-anywhere PR #45](https://github.com/junaiddshaukat/finetune-anywhere/pull/45) |
| 🛠 **Run locally** / **Deploy** | [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) · [docs/DEPLOY.md](docs/DEPLOY.md) |

---

## Highlights

- **Finds the real cause:** 23 kinds of MySQL bugs, including ONLY_FULL_GROUP_BY, aggregates in WHERE, ambiguous or unknown columns, subqueries that return many rows, SQL Server/Postgres habits (`TOP`, `ILIKE`, `GETDATE()`) and typos.
- **Smallest correct fix:** it changes only what's broken and explains why, in plain English, with a before/after diff.
- **Verified, not guessed:** in Live mode, every fix is run on your database inside a transaction that is rolled back. Schema-changing statements are never executed.
- **Works without a database:** paste your `CREATE TABLE` statements (and the error, if you have it).
- **Private by design:** the model is a 639 MB GGUF loaded inside the backend, so your schema and queries never leave your machine.
- **Measured, not vibes:** fix accuracy is checked by *executing* every predicted fix on MySQL 8: 34% → 90% on 735 unseen queries.

Built for the **Qwen Local Hackathon 2026** (Qwen Pakistan).

---

## Results

**Fix accuracy** counts a fix as correct only if the fixed query **runs on MySQL 8 and returns the same rows as the correct query**. Each predicted fix is executed and compared.

| Test set | Qwen3-0.6B (base) | **QuerySage** |
|---|---|---|
| 735 unseen synthetic queries (held-out domains and schemas) | 34.1% | **90.3%** |
| 55 hand-written real-world bugs (MySQL's Sakila database) | 36.4% | **87.3%** |
| Error type identified correctly (test) | 13.6% | **91.6%** |
| Valid JSON output (test) | 97.4% | **100%** |
| Fix accuracy when MySQL's error message is included | 47.3% | **94.8%** |

<p align="center"><img src="results/per_type.png" alt="Fix accuracy per error type, base vs fine-tuned" width="560"></p>

**Running locally** (llama.cpp on an Intel Core 11th-gen laptop CPU, no GPU, on the 55 real-world bugs):

| File | Size | Error type correct | Exact fix match | Median time per diagnosis |
|---|---|---|---|---|
| `querysage-Q8_0.gguf` (default) | 639 MB | 90.9% | 78.2% | 4.4 s |
| `querysage-Q4_K_M.gguf` | 397 MB | 85.5% | 78.2% | 3.1 s |

Q8_0 matches the full-precision model almost exactly (92.7% / 80.0%). Exact match is stricter than fix accuracy: a fix that is different but equivalent gets no credit.

**Known limits:**
- **False alarms:** on queries that are already correct, the fine-tuned model reports an error 13.6% of the time (base: 1.7%).
- **Weakest error types:** `INSERT` column/value count mismatches (43%) and ONLY_FULL_GROUP_BY (67%).

All the numbers and per-example predictions are in [`results/`](results/).

---

## How it was built

| | |
|---|---|
| **Base model** | [Qwen/Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B), with thinking mode off |
| **Task** | Given a schema, a query and an optional MySQL error, return JSON with `error_type`, `cause`, `fixed_query` and `explanation` |
| **Data** | 7,940 training examples covering **23 MySQL error types** plus a "no error" class. They're built from [gretelai/synthetic_text_to_sql](https://huggingface.co/datasets/gretelai/synthetic_text_to_sql) and [b-mc2/sql-create-context](https://huggingface.co/datasets/b-mc2/sql-create-context) by injecting one bug into a working query. Each broken query was **run on a real MySQL 8 server**, and kept only if MySQL raised the expected error code. Test data is held out: Gretel queries by domain (14 domains never seen in training) and Spider/WikiSQL queries by schema. Details: [`dataset/`](dataset/querysage-mysql-debug/README.md) |
| **Method** | LoRA (r 16, α 32) on all attention and MLP projections, with [Unsloth](https://github.com/unslothai/unsloth). 2 epochs, learning rate 2e-4 with cosine decay, batch 16, fp16, loss on the answer only. Notebook: [`train/querysage_finetune.ipynb`](train/querysage_finetune.ipynb) |
| **Training hardware** | Free Google Colab **Tesla T4**: **36 minutes**, 3.2 GB peak VRAM, final train loss 0.082 |
| **Quantization** | GGUF **Q8_0** (default) and **Q4_K_M**, exported with Unsloth/llama.cpp |
| **Inference** | The GGUF runs **inside the FastAPI backend** with llama-cpp-python (CPU). Ollama is optional |

---

## The app

A local web app (React + FastAPI) with two ways to debug:
- **Live database:** pick a MySQL database. QuerySage runs your query to capture the exact error, diagnoses it, then **tests the fix** on your data inside a rolled-back transaction. Schema-changing statements are never executed.
- **Paste schema:** no database needed. Paste the `CREATE TABLE` statements and, optionally, the error message.

```
React (Vite, Tailwind, CodeMirror)  ──/api──▶  FastAPI backend ──▶ querysage GGUF (llama.cpp, in-process)
                                                     └──────────▶ MySQL 8 (your database, rolled back)
```

**Run it locally:** step by step in [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md). In short:
```powershell
# 1. put the GGUF at deploy/querysage-Q8_0.gguf
cd app/backend;  python -m venv .venv;  .venv\Scripts\activate;  pip install -r requirements.txt
copy .env.example .env      # add your MySQL login
cd ../frontend;  npm install;  npm run build
cd ../backend;   uvicorn main:app --port 8000     # open http://localhost:8000
```

**Try it without installing anything:** [querysage-nu.vercel.app](https://querysage-nu.vercel.app). The model runs inside your browser with llama.cpp compiled to WebAssembly. **Live database** mode runs your queries on a shared MySQL 8 demo database (Sakila), with Run, Debug, Verify and Apply fix; every query is rolled back. **Paste schema** mode sends nothing to any server. To debug against your own database, run the app locally. Deployment and the CI/CD pipeline are described in [`docs/DEPLOY.md`](docs/DEPLOY.md).

---

## Repository map

| Folder | What's inside |
|---|---|
| [`app/`](app/) | `backend/` (FastAPI, `engine.py` runs the GGUF) and `frontend/` (React UI) |
| [`dataset/`](dataset/) | The final dataset (`querysage-mysql-debug/`: train / validation / test / test_real) and the `pipeline/` that built it |
| [`train/`](train/) | The Colab notebook: baseline evaluation → LoRA training → evaluation → GGUF export |
| [`eval/`](eval/) | `bench_gguf.py`: accuracy and speed of a GGUF on your own CPU |
| [`results/`](results/) | Before/after metrics, the per-type chart, predictions, local benchmarks |
| [`deploy/`](deploy/) | Ollama `Modelfile` and the Hugging Face Space (`hf-space/`) |
| [`video/`](video/) | The 95 s launch video, made with Remotion (live demo, paste demo, before/after, results) |
| [`brand/`](brand/) | Logo, colors and social images |
| [`docs/`](docs/) | Local setup, deployment guide and the original project plan |

The model files (`*.gguf`) and rendered videos are not stored in git; they're published on Hugging Face and YouTube.

---

## Licenses

- **Base model:** Qwen3-0.6B, Apache-2.0.
- **Dataset:** CC-BY-SA-4.0. It includes material derived from Spider (CC-BY-SA-4.0), alongside Gretel (Apache-2.0) and the MySQL Sakila sample database (BSD).
- **Code:** [Apache-2.0](LICENSE).
