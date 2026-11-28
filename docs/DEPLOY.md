# Deploying QuerySage (free): model + backend on Hugging Face, frontend on Vercel

This guide puts QuerySage online for free:

```
                         HTTPS  /api/*
 Vercel (free)   ───────────────────────────►   Hugging Face Space (free · Docker · 2 vCPU / 16 GB)
 React UI                                        ├─ FastAPI backend  (port 7860, public)
 querysage.vercel.app                            ├─ querysage GGUF, loaded in-process (llama.cpp)
                                                 └─ MySQL 8 + Sakila demo DB  (internal only)
                                                          ▲
                                     GGUF downloaded at build time from your
                                     Hugging Face model repo
```

| Piece | Where | Cost |
|---|---|---|
| Model weights (adapter + GGUF) | Hugging Face **model repo** | Free |
| Model inference + API + demo database | Hugging Face **Docker Space**, *CPU basic* | Free |
| Web UI | **Vercel**, Hobby plan | Free (personal, non-commercial use) |

**Why this split?** Hugging Face's free serverless inference doesn't serve small custom models, and Inference Endpoints are paid. Vercel only serves static sites and short functions; it can't hold a 640 MB model in memory or run MySQL. A Docker Space can run all of the backend in one container for free.

> For running everything on your own computer instead, see [`LOCAL_SETUP.md`](LOCAL_SETUP.md).
> The hackathon judges score **"runs locally"**, so a hosted demo is a bonus, not a replacement for your local demo video.

---

## Files used for deployment

```
deploy/
├── Modelfile                 only for the optional Ollama route (not used by the Space)
└── hf-space/
    ├── Dockerfile            builds the UI, installs MySQL + Sakila + llama.cpp, downloads the GGUF
    ├── start.sh              starts MySQL, then the API on :7860 (which loads the model)
    ├── README.md             the Space card (title, emoji, sdk: docker, app_port: 7860)
    └── assemble.py           copies everything the Space needs into deploy/hf-space/build/
app/frontend/.env.example     VITE_API_URL: where the UI finds the backend
app/backend/.env.example      QS_CORS_ORIGINS: which websites may call the backend
```

---

## 0. Before you start

You need:
- A **Hugging Face** account and a **write** token: https://huggingface.co/settings/tokens
- A **Vercel** account (sign in with GitHub): https://vercel.com/signup
- Your project in a **GitHub** repository (Vercel deploys from GitHub)
- The Hugging Face CLI on your computer:
  ```powershell
  pip install -U "huggingface_hub[cli]"
  hf auth login            # paste your write token
  ```
  On older versions the command is `huggingface-cli login`, and `huggingface-cli upload` instead of `hf upload`.

---

## 1. Publish the model to Hugging Face

**Option A, from the Colab notebook (easiest):** run **section 16, "Publish to Hugging Face"**. It creates:
- `YOUR-USERNAME/QuerySage-Qwen3-0.6B-LoRA` (the adapter)
- `YOUR-USERNAME/QuerySage-Qwen3-0.6B-GGUF` (Q8_0 and Q4_K_M)
- `YOUR-USERNAME/querysage-mysql-debug` (the dataset)

**Option B, upload manually** from your computer:
```powershell
hf repo create QuerySage-Qwen3-0.6B-GGUF --repo-type model
hf upload YOUR-USERNAME/QuerySage-Qwen3-0.6B-GGUF .\deploy\querysage-Q8_0.gguf querysage-Q8_0.gguf
```

**Get the download link:** open the GGUF repo on huggingface.co → **Files** → click the `.gguf` file → **Copy download link**.
It looks like:
```
https://huggingface.co/YOUR-USERNAME/QuerySage-Qwen3-0.6B-GGUF/resolve/main/<file-name>.gguf
```

> The model repo must be **public** for the Space to download the file during its build.

---

## 2. Create the Hugging Face Space (backend + model)

### 2.1 Point the Dockerfile at your model
Open `deploy/hf-space/Dockerfile` and replace the placeholder on this line with the link from step 1:
```dockerfile
ARG GGUF_URL=https://huggingface.co/YOUR-USERNAME/QuerySage-Qwen3-0.6B-GGUF/resolve/main/YOUR-FILE.Q8_0.gguf
```
To use the smaller, faster model on the free CPU, use the `Q4_K_M` link instead. The file is saved as `deploy/querysage-Q8_0.gguf` either way, which is where the backend looks for it.

### 2.2 Create the Space
On https://huggingface.co/new-space:

| Setting | Value |
|---|---|
| Space name | `querysage` |
| SDK | **Docker** → *Blank* |
| Hardware | **CPU basic · free** |
| Visibility | **Public**. A private Space needs an auth token, which can't be kept secret in a browser app. |

### 2.3 Upload the Space files
```powershell
cd E:\Query-sage
python deploy\hf-space\assemble.py
hf upload YOUR-USERNAME/querysage deploy\hf-space\build . --repo-type=space
```
`assemble.py` copies the Dockerfile, start script, Space card, backend (`main.py`, `engine.py`) and frontend source (without `node_modules`/`dist`) into `deploy/hf-space/build/`. It warns you if `GGUF_URL` still has the placeholder.

### 2.4 Watch it build
Open `https://huggingface.co/spaces/YOUR-USERNAME/querysage` → **Logs**. The first build takes about **10–20 minutes**: it builds the UI, installs MySQL, downloads the GGUF and loads Sakila. When the status turns **Running**, open:

```
https://YOUR-USERNAME-querysage.hf.space/api/status
```
You should see `"ok": true` for both `model` and `mysql`. The Space also serves the full UI at `https://YOUR-USERNAME-querysage.hf.space/`, so the demo already works at this point, even without Vercel.

> The public URL format is `https://<username>-<space-name>.hf.space`. Dots or underscores in names become `-`.
> You can always copy the exact URL from the Space page: **⋮ → Embed this Space → Direct URL**.

---

## 3. Deploy the frontend on Vercel

### 3.1 Push the project to GitHub
Make sure `app/frontend` is in your GitHub repo. `node_modules/`, `dist/` and `.env` are already in `.gitignore`.

### 3.2 Import into Vercel
1. https://vercel.com/new → **Import** your GitHub repository.
2. Configure:

| Setting | Value |
|---|---|
| **Root Directory** | `app/frontend` (click *Edit* and select it) |
| Framework Preset | **Vite** (detected automatically) |
| Build Command | `npm run build` (default) |
| Output Directory | `dist` (default) |
| **Environment Variable** | `VITE_API_URL` = `https://YOUR-USERNAME-querysage.hf.space` (no trailing slash) |

3. Click **Deploy**. When it's done, you get a URL like `https://querysage.vercel.app` (or `querysage-xyz.vercel.app`).

**Using the Vercel CLI instead of the website:**
```powershell
npm i -g vercel
cd E:\Query-sage\app\frontend
vercel link
vercel env add VITE_API_URL production      # paste the Space URL when asked
vercel --prod
```

> `VITE_API_URL` is baked into the UI **at build time**. If you change it later, redeploy: **Deployments → ⋯ → Redeploy**.

---

## 4. Connect the two (CORS)

Browsers block the Vercel page from calling the Space unless the backend allows that origin.

1. Open your Space → **Settings → Variables and secrets → New variable**:

   | Name | Value |
   |---|---|
   | `QS_CORS_ORIGINS` | `https://querysage.vercel.app` |

   Use your exact Vercel URL with no trailing slash. For several sites, separate them with commas:
   `https://querysage.vercel.app,https://querysage-git-main-you.vercel.app`
2. **Restart** the Space (Settings → *Restart this Space*) so the variable takes effect.

---

## 5. Check the whole setup

1. Open your Vercel URL.
2. The status bar at the bottom should show **● MySQL 8.0.x · sakila** and **● querysage · hosted demo**.
3. Click **Examples → Aggregate in WHERE → Debug**. The Diagnosis panel should show three green steps: *Run on MySQL → Diagnose → Verify the fix*.
4. Open the model status popover (bottom right). It should say the model runs on the **hosted demo server**, and warn people not to paste private data. The UI switches to this wording automatically when `VITE_API_URL` is set.

---

## 6. Updating

| What changed | What to do |
|---|---|
| Frontend code | `git push`. Vercel redeploys automatically. |
| Backend code (`app/backend/main.py`) | `python deploy\hf-space\assemble.py` then `hf upload … --repo-type=space` again. The Space rebuilds. |
| New model version | Upload the new GGUF (step 1), update `GGUF_URL` in the Dockerfile, assemble and upload (step 2.3). |
| Vercel URL changed | Update `QS_CORS_ORIGINS` in the Space and restart it. |
| Space URL changed | Update `VITE_API_URL` in Vercel and redeploy. |

---

## 7. Optional: test the Space container on your computer first

If you have Docker Desktop running:
```powershell
cd E:\Query-sage
python deploy\hf-space\assemble.py
docker build -t querysage-space deploy\hf-space\build
docker run --rm -p 7860:7860 -e QS_CORS_ORIGINS=http://localhost:5173 querysage-space
```
Then open http://localhost:7860. This catches build errors before you spend 15 minutes waiting on a Space build.

---

## 8. Limits of the free tier

| Topic | What to expect |
|---|---|
| **Sleep** | A free Space sleeps after **48 hours** without visitors. The Vercel page still loads instantly and shows *"waking up"*. The first request takes about **1 minute**. |
| **Speed** | 2 shared CPU cores: roughly **5–10 s** per diagnosis (estimate). Use the Q4_K_M GGUF for faster answers. |
| **Disk** | The container is rebuilt on restart. That's fine: the Sakila data is baked into the image, and every query is rolled back anyway. |
| **Vercel Hobby** | Free for personal, non-commercial projects. Bandwidth limits are far above what a hackathon demo uses. |

## 9. Safety for a public demo

Already in place:
- Every query runs in a transaction that is **always rolled back**, and `DROP`/`ALTER`/`CREATE`/`GRANT`/… are never executed.
- The backend connects as a MySQL user that can only `SELECT/INSERT/UPDATE/DELETE` on `sakila`.
- MySQL listens only inside the container, and the model runs inside the API process. Only port 7860 is public.
- `SELECT` statements time out after 5 seconds, and request sizes are capped.
- The UI warns visitors not to paste private data when it runs against the hosted server.

Worth adding if you share the link widely: per-IP rate limiting on `/api/diagnose` and `/api/run`.

---

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Space build fails at `curl … GGUF_URL` (404) | Wrong link, or the model repo is private | Use **Copy download link** on the `.gguf` file; make the repo public |
| Space build fails right after downloading the GGUF (`grep -q GGUF`) | The link pointed to an HTML page, not the file | The link must contain `/resolve/main/`, not `/blob/main/` |
| Space build fails at `npm install` / missing `@rolldown/binding-linux-…` | Lockfile problem | Delete `app/frontend/package-lock.json`, run `npm install`, commit, and assemble and upload again |
| Space shows **Runtime error** | A process failed at start | Space → **Logs** → *Container*. If MySQL fails to start, `start.sh` prints its log there |
| `/api/status` → `"model": {"ok": false}` | The GGUF is missing or failed to load | Check the build log for the download step, and the `detail` field in `/api/status` |
| Vercel page: **"Cannot reach the QuerySage server"** | Space is asleep or still building | Open the Space page once to wake it, then wait about a minute |
| Browser console: **blocked by CORS policy** | `QS_CORS_ORIGINS` missing or wrong | Exact Vercel origin, no trailing slash; restart the Space |
| Vercel page calls `/api/...` on vercel.app (404) | `VITE_API_URL` not set at build time | Add it in Vercel → Settings → Environment Variables, then redeploy |
| Vercel build fails: *"Cannot find module …"* | Wrong Root Directory | Set Root Directory to `app/frontend` |
| Answers are slow | Free CPU | Switch `GGUF_URL` to the Q4_K_M file |
