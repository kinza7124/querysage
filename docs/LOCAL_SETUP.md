# Running QuerySage locally

This guide gets the full app running on your machine: **the model file → MySQL → backend (FastAPI) → frontend (React)**.
Commands are written for **Windows PowerShell**. macOS/Linux differences are noted where they matter.

```
Browser ──► Frontend (React)  ──/api──►  Backend (FastAPI :8000)
                                           ├─ fine-tuned model, loaded in-process with llama.cpp
                                           │    (deploy/querysage-Q8_0.gguf; no extra service)
                                           └─ MySQL (:3306, e.g. the sakila database)
```

> **Ollama is optional.** By default the backend loads the GGUF itself with llama.cpp. Ollama is only needed if you set
> `QS_ENGINE=ollama` (the Hugging Face Space uses it).

---

## 0. What you need

| Tool | Version | Check with |
|---|---|---|
| Python | 3.10 or newer | `python --version` |
| Node.js | 20.19+ or 22.12+ | `node --version` |
| MySQL Server | 8.0 or newer | MySQL Workbench, or the service `MySQL80` |
| The QuerySage GGUF | from the Colab notebook | `MyDrive/querysage/gguf/` on Google Drive |

---

## 1. Put the model file in place (one time)

1. Download the GGUFs from Google Drive (`MyDrive/querysage/gguf/`).
2. Save them in the project's `deploy` folder with these names:
   ```
   E:\Query-sage\deploy\querysage-Q8_0.gguf      ← used by default (610 MB, most accurate)
   E:\Query-sage\deploy\querysage-Q4_K_M.gguf    ← optional (378 MB, faster)
   ```
   To use Q4_K_M instead, set `QS_GGUF=../../deploy/querysage-Q4_K_M.gguf` in `app\backend\.env`.

That's it. The backend loads the file itself when it starts (step 3 installs llama.cpp for this).

<details>
<summary>Optional: run the model through Ollama instead</summary>

```powershell
winget install Ollama.Ollama
cd E:\Query-sage\deploy
ollama create querysage -f Modelfile
```
Then set `QS_ENGINE=ollama` in `app\backend\.env`.
</details>

---

## 2. Set up MySQL (one time)

### 2a. Load the Sakila demo database
The examples in the app use MySQL's free **Sakila** sample database.

1. Download https://downloads.mysql.com/docs/sakila-db.zip and unzip it, e.g. to `C:\sakila-db\`.
2. Load it. PowerShell doesn't support `<` redirection, so use `SOURCE`:
   ```powershell
   $mysql = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
   & $mysql -u root -p -e "SOURCE C:/sakila-db/sakila-schema.sql; SOURCE C:/sakila-db/sakila-data.sql;"
   ```
   Or use **MySQL Workbench → File → Run SQL Script…**: run `sakila-schema.sql` first, then `sakila-data.sql`.

   On macOS/Linux: `mysql -u root -p < sakila-schema.sql && mysql -u root -p < sakila-data.sql`

3. Check it worked:
   ```powershell
   & $mysql -u root -p -e "SELECT COUNT(*) FROM sakila.film;"     # should print 1000
   ```

### 2b. Create a limited user for QuerySage (recommended)
QuerySage already rolls back every query and blocks `DROP`/`ALTER`/`CREATE`. A dedicated user that can't change the schema adds a second layer of safety:
```powershell
& $mysql -u root -p -e "CREATE USER 'querysage'@'localhost' IDENTIFIED BY 'qs-local-pass'; GRANT SELECT, INSERT, UPDATE, DELETE ON sakila.* TO 'querysage'@'localhost';"
```
Choose your own password; you'll put it in the `.env` file next.

---

## 3. Set up the backend (one time)

```powershell
cd E:\Query-sage\app\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
notepad .env
```

> If `Activate.ps1` is blocked with *"running scripts is disabled on this system"*, run this once and try again:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
> (macOS/Linux: `source .venv/bin/activate`, and `cp .env.example .env`)

Fill in `.env`:
```ini
QS_MYSQL_HOST=127.0.0.1
QS_MYSQL_PORT=3306
QS_MYSQL_USER=querysage
QS_MYSQL_PASSWORD=qs-local-pass

QS_ENGINE=auto          # runs deploy/querysage-Q8_0.gguf inside the backend
```

`pip install -r requirements.txt` also installs **llama-cpp-python** from its prebuilt CPU packages, so no C++ compiler is needed.
When the backend starts, it loads the model in the background (a second or two).

---

## 4. Set up the frontend (one time)

```powershell
cd E:\Query-sage\app\frontend
npm install
```

---

## 5. Run it

You can run the app in either of two ways.

### Option A — one server (best for the demo video)
Build the frontend once. The backend then serves the UI itself.
```powershell
# build the UI (repeat only after changing frontend code)
cd E:\Query-sage\app\frontend
npm run build

# start the backend
cd E:\Query-sage\app\backend
.\.venv\Scripts\Activate.ps1
uvicorn main:app --port 8000
```
Open **http://localhost:8000**

### Option B — development mode (hot reload while editing the UI)
Use two terminals.

**Terminal 1, backend:**
```powershell
cd E:\Query-sage\app\backend
.\.venv\Scripts\Activate.ps1
uvicorn main:app --port 8000 --reload
```

**Terminal 2, frontend:**
```powershell
cd E:\Query-sage\app\frontend
npm run dev
```
Open **http://localhost:5173**. API calls are forwarded to the backend on port 8000 automatically.

---

## 6. Check everything is connected

1. Look at the **status bar** at the bottom of the app. Both dots should be green:
   `● MySQL 8.0.x · sakila` on the left, and `● querysage · on-device` on the right.
2. Click **Examples → Aggregate in WHERE**, then click **Debug** (or press `Ctrl+Shift+Enter`).
3. The **Diagnosis** panel should show three green steps: *Run on MySQL → Diagnose → Verify the fix*.

You can also check the backend directly: http://localhost:8000/api/status should return `"ok": true` for both `model` and `mysql`.

**No MySQL?** Switch to **Paste schema** in the title bar. That mode only needs the model, and you paste the `CREATE TABLE` statements yourself.

---

## Every day after setup

1. Make sure MySQL is running. It normally starts with Windows as the `MySQL80` service.
2. Start the app (it loads the model itself):
   ```powershell
   cd E:\Query-sage\app\backend
   .\.venv\Scripts\Activate.ps1
   uvicorn main:app --port 8000
   ```
3. Open http://localhost:8000

---

## Troubleshooting

| What you see | Cause | Fix |
|---|---|---|
| Status bar: **Model offline**, *"Model file not found"* | The GGUF isn't at `deploy\querysage-Q8_0.gguf` | Download it (step 1) or point `QS_GGUF` in `.env` at your file, then restart the backend |
| *"Ollama is not running … Or put the GGUF at …"* | llama-cpp-python isn't installed, or `QS_ENGINE=ollama` | `pip install -r requirements.txt` in the backend's venv; or start Ollama if you chose it |
| *"Could not load querysage-….gguf"* | The download is incomplete or corrupted | Check the file size (Q8_0 ≈ 610 MB, Q4_K_M ≈ 378 MB) and download it again |
| `pip install` tries to compile llama-cpp-python | pip couldn't use the prebuilt package | Make sure `requirements.txt` still has its `--extra-index-url` line; use Python 3.10–3.12 |
| Status bar: **MySQL offline**, *"Access denied for user"* | Wrong user/password in `.env` | Fix `.env`, then restart the backend (Ctrl+C, run `uvicorn` again) |
| *"Can't connect to MySQL server"* | MySQL service is stopped | `Start-Service MySQL80` in an **admin** PowerShell, or use Services → MySQL80 → Start |
| The app says *"Cannot reach the QuerySage backend"* | Backend isn't running | Start `uvicorn main:app --port 8000` |
| *"address already in use"* / port 8000 busy | Another program uses port 8000 | `uvicorn main:app --port 8001` and, for dev mode, change the proxy port in `app/frontend/vite.config.ts` |
| Database dropdown is empty | The MySQL user has no databases it can see | Grant the user access (step 2b) or use `root` |
| Examples switch to *Paste schema* by themselves | Sakila isn't installed | Load Sakila (step 2a) |
| http://localhost:8000 shows `{"detail":"Not Found"}` | The frontend hasn't been built | `npm run build` in `app/frontend` (Option A) |
| Answers are slow | Large model file or a busy CPU | Use the `Q4_K_M` GGUF (`QS_GGUF` in `.env`); close heavy apps; try `QS_THREADS` = your number of physical cores |

---

## Ports used

| Service | Port |
|---|---|
| Frontend (dev mode only) | 5173 |
| Backend | 8000 |
| Ollama (only if `QS_ENGINE=ollama`) | 11434 |
| MySQL | 3306 |
