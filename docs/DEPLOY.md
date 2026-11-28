# Deploying QuerySage

**Live site:** https://querysage-nu.vercel.app

The fine-tuned model runs **inside the visitor's browser** with llama.cpp compiled to WebAssembly ([wllama](https://github.com/ngxson/wllama)). The browser downloads the GGUF straight from Hugging Face once, then caches it. A small Vercel Python function connects the site to a **shared demo MySQL** with the Sakila database, so visitors can also Run queries and Verify fixes.

```
browser ── React app ◀────────── Vercel (app/frontend, VITE_ENGINE=browser VITE_LIVE_DB=hosted)
   │  ├─ querysage-Q8_0.gguf ◀── huggingface.co/Kinzaaa/QuerySage-Qwen3-0.6B-GGUF  (downloaded once, cached;
   │  │                           runs in a Web Worker: llama.cpp → WebAssembly)
   │  └─ /api/* ───────────────▶ Vercel Python function (app/frontend/api/index.py)
   │                                └─▶ Aiven MySQL 8.4 · sakila · user qs_demo (rows only)
```

| Mode | Hosted site | Local app ([LOCAL_SETUP.md](LOCAL_SETUP.md)) |
|---|---|---|
| **Paste schema** | ✅ the model runs in your browser; nothing is sent to a server | ✅ the model runs in the FastAPI backend |
| **Live database** (Run, Debug, Verify) | ✅ on the shared Sakila demo database | ✅ on your own MySQL |

## What is deployed

| Piece | Where | Config |
|---|---|---|
| Model files (Q8_0, Q4_K_M) + model card | Hugging Face: `Kinzaaa/QuerySage-Qwen3-0.6B-GGUF` | uploaded once |
| Website + `/api` function | Vercel project `querysage`, root directory `app/frontend` | [`app/frontend/vercel.json`](../app/frontend/vercel.json) |
| Demo database | Aiven MySQL 8.4, Developer-1 plan on free trial credits, no card on file | [`deploy/aiven/`](../deploy/aiven/) |
| CI | GitHub Actions | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) |

`vercel.json` does four things:
- **Builds the hosted variant** with `VITE_ENGINE=browser VITE_LIVE_DB=hosted npm run build`.
- **Sends cross-origin isolation headers** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`). They unlock multi-threaded WebAssembly; without them the model still runs, on one thread.
- **Routes `/api/*` to the Python function** and everything else to the single-page app.
- **Caches hashed assets** for a year.

The browser engine is [`app/frontend/src/lib/browserEngine.ts`](../app/frontend/src/lib/browserEngine.ts). It uses the same system prompt, chat template, input format and JSON parsing as the backend. In Live mode it gets its schema from the function's `/api/context`, just as the backend builds it.

**The function's safety rules** are the backend's, and a test keeps them identical:
- every statement runs in a transaction that is rolled back;
- schema-changing and server-level statements are blocked;
- there's a 5 s execution limit and a 200-row cap;
- only the `sakila` database is allowed.

On top of that, the database user `qs_demo` can only SELECT, INSERT, UPDATE and DELETE rows in `sakila`, with at most 20 connections and 20,000 queries an hour. Every session is pinned to stock MySQL 8 `sql_mode`, because Aiven defaults to ANSI mode, which changes the error messages the model sees.

## The demo database (one-time setup)

1. **Create the service.** In the Aiven console, create a MySQL service. This account has no Free MySQL plan, so it's Developer-1 on the $50 trial credits. Without a payment method nothing can be charged, and the service powers off when the 30-day trial ends; the site then falls back to Paste schema.
2. **Save the admin URI.** Put the service URI in `deploy/aiven/.env` as `AIVEN_ADMIN_URI=...` (git-ignored). Optionally save the CA certificate as `deploy/aiven/ca.pem`, so the connection is verified, not just encrypted.
3. **Run the setup:** `python deploy/aiven/setup_demo_db.py [sakila-db.zip]`. It loads Sakila, creates `qs_demo` with a random password, and writes `deploy/aiven/.env.vercel` (git-ignored).
4. **Push the settings to Vercel:** `pwsh -ExecutionPolicy Bypass -File deploy/aiven/push-vercel-env.ps1`. It stores them as encrypted Vercel variables and rebuilds production.

Check: https://querysage-nu.vercel.app/api/status should report `"ok": true`.

## The pipeline (CI/CD)

1. **Pull request:** GitHub Actions runs three jobs, and Vercel builds a **preview URL** and comments it on the PR.
   - **Python:** `ruff` lint and 29 tests. They cover prompt consistency across the dataset, backend and browser engine, the answer parser, the SQL safety filter (backend and hosted function), dataset integrity and held-out splits.
   - **Frontend:** lint, then type-check and build both the local and the hosted variant.
   - **Video:** type-check.
2. **Merge or push to `main`:** CI runs again and Vercel deploys to **production** automatically.

There are no secrets in CI. Vercel deploys through its GitHub app. The database settings live only in Vercel's encrypted environment variables.

Run the same checks locally:
```powershell
ruff check .
app\backend\.venv\Scripts\python -m pytest tests -q
cd app\frontend; npm run lint; npm run build; $env:VITE_ENGINE="browser"; $env:VITE_LIVE_DB="hosted"; npm run build
```

## Rebuilding without a commit

Pushing to `main` is the normal way to deploy. To rebuild production without a commit, for example after changing environment variables:
```powershell
cd app\frontend
npx vercel redeploy querysage-nu.vercel.app --target production
```
Don't use `vercel deploy` from inside `app/frontend`. The project's root directory is `app/frontend`, so uploading only that folder fails with "Root Directory does not exist".

## Updating the model

1. Upload the new GGUF to the Hugging Face repo (same file name, or a new one).
2. If the repo or file name changed, update `MODEL_REPO` / `MODEL_FILE` in `browserEngine.ts`.
3. Push to `main`. Browsers that cached the old file keep it until the URL changes, so use a new file name for a new model.

The site uses **Q8_0** (639 MB). On the bundled examples, Q4_K_M (397 MB) gives worse fixes. For example, on "Aggregate in WHERE" it writes a filter instead of moving the condition to `HAVING`, so the smaller file is not worth the download saving.

## Optional: a server backend (Live database for everyone)

To offer the Live-database mode on the web, the FastAPI backend, the model and MySQL must run on a server. The repo includes a ready Docker setup in [`deploy/hf-space/`](../deploy/hf-space/): the backend, llama.cpp, MySQL 8 with Sakila, and the built UI on port 7860.
- **Hugging Face Docker Spaces now need a PRO subscription**, even on CPU basic.
- Any Docker host with about 2 GB of RAM works (Google Cloud Run, a small VM, and so on).

```powershell
python deploy\hf-space\assemble.py          # builds deploy/hf-space/build/ (GGUF_URL is already set)
docker build -t querysage deploy\hf-space\build
docker run -p 7860:7860 querysage           # open http://localhost:7860
```
To point the Vercel site at that server instead of the browser engine:
- Set the Vercel environment variable `VITE_API_URL=https://your-server`.
- Change the build command to `npm run build`, without `VITE_ENGINE`.
- Set `QS_CORS_ORIGINS=https://querysage-nu.vercel.app` on the server.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| The first Debug takes a few minutes | The browser is downloading the 639 MB model | One-time; the toast shows progress, and later visits load from the cache |
| Diagnosis is slow (10+ s) | Single-threaded WebAssembly (Safari, or isolation headers missing) or no WebGPU | Use Chrome or Edge; check that the response has the `Cross-Origin-*` headers |
| "Could not load the model in this browser" | Low memory (mobile) or blocked huggingface.co | Use a desktop browser; the model needs about 1 GB of RAM |
| A Vercel build fails on `npm ci` | `package-lock.json` is out of sync | Run `npm install` in `app/frontend` and commit the lockfile |
| Live database is unavailable on the site | By design: a web page can't reach your MySQL | Run the local app ([LOCAL_SETUP.md](LOCAL_SETUP.md)) |
