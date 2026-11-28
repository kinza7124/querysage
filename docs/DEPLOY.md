# Deploying QuerySage

**Live site:** https://querysage-nu.vercel.app

The hosted site needs no server. Vercel serves the React app as static files, and the fine-tuned model runs **inside the visitor's browser** with llama.cpp compiled to WebAssembly ([wllama](https://github.com/ngxson/wllama)). The browser downloads the GGUF straight from Hugging Face once and then caches it, so schemas and queries never leave the visitor's machine.

```
browser ── static app ◀── Vercel (app/frontend, built with VITE_ENGINE=browser)
   │
   └── querysage-Q8_0.gguf ◀── huggingface.co/Kinzaaa/QuerySage-Qwen3-0.6B-GGUF  (downloaded once, cached)
       runs in a Web Worker: llama.cpp → WebAssembly
```

| Mode | Hosted site | Local app ([LOCAL_SETUP.md](LOCAL_SETUP.md)) |
|---|---|---|
| **Paste schema** | ✅ the model runs in your browser | ✅ the model runs in the FastAPI backend |
| **Live database** (run, diagnose, verify on your MySQL) | ➖ a web page can't reach your database | ✅ |

## What is deployed

| Piece | Where | Config |
|---|---|---|
| Model files (Q8_0, Q4_K_M) + model card | Hugging Face: `Kinzaaa/QuerySage-Qwen3-0.6B-GGUF` | uploaded once |
| Website | Vercel project `querysage`, root directory `app/frontend` | [`app/frontend/vercel.json`](../app/frontend/vercel.json) |
| CI | GitHub Actions | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) |

`vercel.json` does three things:
- **Builds the browser variant** with `VITE_ENGINE=browser npm run build`.
- **Sends cross-origin isolation headers** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`). They unlock multi-threaded WebAssembly; without them the model still runs, on one thread.
- **Routes the single-page app** and caches hashed assets for a year.

The browser engine is [`app/frontend/src/lib/browserEngine.ts`](../app/frontend/src/lib/browserEngine.ts). It uses the same system prompt, chat template, input format and JSON parsing as the backend. A test fails if the prompt drifts from the training prompt.

## The pipeline (CI/CD)

1. **Pull request:** GitHub Actions runs three jobs, and Vercel builds a **preview URL** and comments it on the PR.
   - **Python:** `ruff` lint and 25 tests. They cover prompt consistency across the dataset, backend and browser engine, the answer parser, the SQL safety filter, dataset integrity and held-out splits.
   - **Frontend:** lint, then type-check and build both the local and the browser variant.
   - **Video:** type-check.
2. **Merge or push to `main`:** CI runs again and Vercel deploys to **production** automatically.

There are no secrets in CI. Vercel deploys through its GitHub app.

Run the same checks locally:
```powershell
ruff check .
app\backend\.venv\Scripts\python -m pytest tests -q
cd app\frontend; npm run lint; npm run build; $env:VITE_ENGINE="browser"; npm run build
```

## Manual deploy (without git)

```powershell
cd app\frontend
npx vercel deploy --prod
```
The folder is linked to the Vercel project through `.vercel/project.json`, which git ignores.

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
