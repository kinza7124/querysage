# QuerySage app

> Step-by-step guides: [`LOCAL_SETUP.md`](../docs/LOCAL_SETUP.md) (run on your computer) · [`DEPLOY.md`](../docs/DEPLOY.md) (Hugging Face + Vercel).

A local web app around the fine-tuned model:

**Run** your query on MySQL → **Diagnose** it with QuerySage → **Verify** the fix on MySQL.

```
React (Vite, Tailwind, CodeMirror)  ──/api──▶  FastAPI backend  ──▶  Ollama (querysage GGUF)
                                                     └──────────▶  MySQL (your database)
```

- Queries run inside a transaction that is **always rolled back**, so your data is never changed. DDL (`DROP`, `ALTER`, `CREATE`…) is never executed.
- The model sees only the tables your query uses (typos like `films` → `film` are matched too). Click *Context sent to the model* to see exactly what it got.
- No database? Switch to **Paste schema** and paste `CREATE TABLE` statements.

## 1. Install the model in Ollama

1. Install Ollama: <https://ollama.com/download> (Windows: `winget install Ollama.Ollama`).
2. From Google Drive `MyDrive/querysage/gguf/`, download the `Q8_0` GGUF into the `deploy/` folder and rename it to `querysage-Q8_0.gguf`. To use the smaller model, take the `Q4_K_M` file and change `FROM` in `deploy/Modelfile`.
3. Create the model:
   ```bash
   cd deploy
   ollama create querysage -f Modelfile
   ollama run querysage "hi"      # quick check, Ctrl+D to exit
   ```

## 2. MySQL + the Sakila demo database

Any MySQL 8 server works. The built-in examples use MySQL's **Sakila** sample database (BSD license):

```bash
# download https://downloads.mysql.com/docs/sakila-db.zip and unzip, then:
mysql -u root -p < sakila-db/sakila-schema.sql
mysql -u root -p < sakila-db/sakila-data.sql
```

For safety, it's best to give QuerySage its own MySQL user that can only read and write data, not change the schema:
```sql
CREATE USER 'querysage'@'localhost' IDENTIFIED BY 'choose-a-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON sakila.* TO 'querysage'@'localhost';
```

## 3. Backend

```bash
cd app/backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # then put your MySQL user/password in .env
uvicorn main:app --port 8000
```

## 4. Frontend

**Option A, one server (for demos):** build once, and the backend serves the UI.
```bash
cd app/frontend
npm install
npm run build
# open http://localhost:8000
```

**Option B, development with hot reload:**
```bash
cd app/frontend
npm install
npm run dev
# open http://localhost:5173  (API calls are proxied to :8000)
```

## Keyboard shortcuts

| Action | Windows / Linux | macOS |
|---|---|---|
| Run | Ctrl + Enter | ⌘ + Enter |
| Debug with QuerySage | Ctrl + Shift + Enter | ⌘ + Shift + Enter |

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/status` | Model and MySQL availability |
| GET | `/api/databases` | Databases on the server (system schemas hidden) |
| GET | `/api/schema/{db}` | Tables, views and columns for the explorer |
| POST | `/api/run` | `{database, sql}` → rows / affected rows / MySQL error (always rolled back) |
| POST | `/api/diagnose` | `{sql, database \| schema_sql, error?}` → `{answer, metrics, schema_used}` |
