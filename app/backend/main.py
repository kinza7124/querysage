"""QuerySage backend: connects the React UI to a local MySQL server and the fine-tuned QuerySage model.

The model runs inside this process with llama.cpp (deploy/querysage-Q8_0.gguf), or through Ollama.
See engine.py. Run:  uvicorn main:app --port 8000   (from app/backend)
"""
from __future__ import annotations

import difflib
import json
import os
import re
import time
from contextlib import contextmanager
from pathlib import Path

import pymysql
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).with_name(".env"))

from engine import EngineError, make_engine  # noqa: E402  (reads env, so import after load_dotenv)

ENGINE = make_engine()
MYSQL = {
    "host": os.getenv("QS_MYSQL_HOST", "127.0.0.1"),
    "port": int(os.getenv("QS_MYSQL_PORT", "3306")),
    "user": os.getenv("QS_MYSQL_USER", "root"),
    "password": os.getenv("QS_MYSQL_PASSWORD", ""),
}
MAX_ROWS = 200
MAX_SCHEMA_TABLES = 10
SYSTEM_DBS = {"mysql", "information_schema", "performance_schema", "sys"}

# Must match dataset/pipeline/prompt.py exactly: the model was trained on this prompt.
SYSTEM_PROMPT = (
    "You are QuerySage, a MySQL 8 debugging assistant. Given a database schema, a SQL query "
    "and optionally the MySQL error it produced, find the bug, fix it with the smallest "
    "possible change, and explain the fix. Respond ONLY with a JSON object with the keys "
    '"error_type", "cause", "fixed_query" and "explanation". If the query is already '
    'correct, use "error_type": "no_error" and return the query unchanged.'
)
SQLSTATE = {
    1052: "23000", 1054: "42S22", 1055: "42000", 1064: "42000", 1066: "42000", 1111: "HY000", 1136: "21S01",
    1140: "42000", 1146: "42S02", 1222: "21000", 1241: "21000", 1242: "21000", 1248: "42000", 1305: "42000",
    1582: "42000",
}
# Statements that would commit implicitly or change the server; never executed from the UI.
BLOCKED = re.compile(r"^\s*(DROP|TRUNCATE|ALTER|CREATE|RENAME|GRANT|REVOKE|LOCK|UNLOCK|SHUTDOWN|KILL|SET\s+GLOBAL|"
                     r"FLUSH|RESET|PURGE|INSTALL|UNINSTALL|LOAD|CALL|HANDLER|XA|START|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|USE)\b",
                     re.I)

app = FastAPI(title="QuerySage API")


@app.on_event("startup")
def _warm_up_model():
    ENGINE.preload_in_background()   # load the GGUF now so the first diagnosis is fast
# Browsers may only call this API from these origins. Add your hosted frontend, e.g.
#   QS_CORS_ORIGINS=https://querysage.vercel.app
CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"] + [
    o.strip().rstrip("/") for o in os.getenv("QS_CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


# ----------------------------------------------------------------------------- MySQL helpers

@contextmanager
def mysql_conn(db: str | None = None):
    conn = pymysql.connect(**MYSQL, database=db or None, autocommit=False, connect_timeout=3,
                           read_timeout=15, write_timeout=15, charset="utf8mb4")
    try:
        yield conn
    finally:
        conn.close()


def check_db_name(db: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_$]{1,64}", db or ""):
        raise HTTPException(400, "Invalid database name")
    return db


def format_error(code: int, msg: str) -> str:
    return f"ERROR {code} ({SQLSTATE.get(code, 'HY000')}): {msg}"


def _jsonable(v):
    if v is None or isinstance(v, (int, float, str, bool)):
        return v
    if isinstance(v, (bytes, bytearray)):
        try:
            return v.decode("utf-8")
        except UnicodeDecodeError:
            return "0x" + v.hex()[:64]
    return str(v)


def execute(db: str, sql: str) -> dict:
    """Run a single statement inside a transaction that is always rolled back."""
    sql = (sql or "").strip()
    if not sql:
        raise HTTPException(400, "The query is empty.")
    if BLOCKED.match(sql):
        return {"ok": False, "blocked": True, "error": {
            "code": None, "sqlstate": None, "formatted": None,
            "message": "QuerySage only runs SELECT, INSERT, UPDATE, DELETE and WITH statements, inside a "
                       "transaction that is rolled back. Schema-changing statements are not executed."}}
    t0 = time.perf_counter()
    try:
        with mysql_conn(db) as conn:
            cur = conn.cursor()
            cur.execute("SET SESSION max_execution_time = 5000")
            cur.execute("START TRANSACTION")
            try:
                cur.execute(sql)
                elapsed = (time.perf_counter() - t0) * 1000
                if cur.description:
                    cols = [d[0] for d in cur.description]
                    rows = cur.fetchmany(MAX_ROWS)
                    rest = len(cur.fetchall())
                    return {"ok": True, "kind": "rows", "columns": cols,
                            "rows": [[_jsonable(v) for v in r] for r in rows],
                            "row_count": len(rows) + rest, "truncated": rest > 0, "elapsed_ms": round(elapsed, 1)}
                return {"ok": True, "kind": "write", "affected_rows": cur.rowcount, "rolled_back": True,
                        "elapsed_ms": round(elapsed, 1)}
            finally:
                conn.rollback()
    except pymysql.MySQLError as e:
        code = e.args[0] if e.args and isinstance(e.args[0], int) else None
        msg = e.args[1] if len(e.args) > 1 else str(e)
        if code in (2003, 1045, 2013):   # cannot connect / auth / lost connection
            raise HTTPException(503, f"MySQL is not reachable: {msg}")
        return {"ok": False, "error": {"code": code, "sqlstate": SQLSTATE.get(code), "message": msg,
                                       "formatted": format_error(code, msg) if code else msg}}


def table_columns(db: str) -> dict[str, list[dict]]:
    with mysql_conn() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT c.table_name, c.column_name, c.column_type, c.column_key, t.table_type "
            "FROM information_schema.columns c JOIN information_schema.tables t "
            "  ON t.table_schema = c.table_schema AND t.table_name = c.table_name "
            "WHERE c.table_schema = %s ORDER BY c.table_name, c.ordinal_position", (db,))
        tables: dict[str, list[dict]] = {}
        for tname, col, ctype, key, ttype in cur.fetchall():
            tables.setdefault(tname, []).append(
                {"name": col, "type": ctype.upper() if isinstance(ctype, str) else str(ctype).upper(),
                 "key": key, "view": ttype == "VIEW"})
        return tables


def create_statement(tname: str, cols: list[dict]) -> str:
    kind = "VIEW" if cols and cols[0]["view"] else "TABLE"
    pk = [c for c in cols if c["key"] == "PRI"]
    parts = [f"{c['name']} {c['type']}{' PRIMARY KEY' if len(pk) == 1 and c['key'] == 'PRI' else ''}"
             for c in cols if c["type"] not in ("BLOB", "LONGBLOB", "GEOMETRY")]
    if len(pk) > 1:
        parts.append(f"PRIMARY KEY ({', '.join(c['name'] for c in pk)})")
    return f"CREATE {kind} {tname} ({', '.join(parts)});"


def relevant_tables(tables: dict, sql: str) -> list[str]:
    """Tables the query refers to, including near-misses (typos like `films` -> `film`)."""
    bare = re.sub(r"'[^']*'|\"[^\"]*\"", "", sql)
    words = {w.lower() for w in re.findall(r"[A-Za-z_][A-Za-z0-9_$]*", bare)}
    by_lower = {t.lower(): t for t in tables}
    picked = [by_lower[w] for w in words if w in by_lower]
    # fuzzy-match only words in table positions, so keywords like COUNT never match a `country` table
    table_words = {w.lower() for w in re.findall(r"\b(?:FROM|JOIN|INTO|UPDATE)\s+[`'\"]?([A-Za-z_][A-Za-z0-9_$]*)", bare, re.I)}
    for w in table_words:
        if w in by_lower or len(w) < 3:
            continue
        for m in difflib.get_close_matches(w, list(by_lower), n=1, cutoff=0.8):
            if by_lower[m] not in picked:
                picked.append(by_lower[m])
    if not picked:
        picked = list(tables)[:MAX_SCHEMA_TABLES] if len(tables) <= MAX_SCHEMA_TABLES else []
    return sorted(picked)[:MAX_SCHEMA_TABLES]


# ----------------------------------------------------------------------------- model helpers

def parse_answer(text: str) -> dict | None:
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.M).strip()
    start = text.find("{")
    if start < 0:
        return None
    try:
        # strict=False: the model keeps the user's line breaks inside "fixed_query" as raw newlines,
        # which strict JSON rejects even though the answer is otherwise valid.
        obj, _ = json.JSONDecoder(strict=False).raw_decode(text[start:])
    except json.JSONDecodeError:
        return None
    if not isinstance(obj, dict):
        return None
    return {k: str(obj.get(k, "") or "") for k in ("error_type", "cause", "fixed_query", "explanation")}


def build_user_message(schema: str, query: str, error: str | None) -> str:
    parts = ["### Schema", schema.strip(), "", "### Query", query.strip()]
    if error:
        parts += ["", "### Error", error.strip()]
    return "\n".join(parts)


async def ask_model(schema: str, query: str, error: str | None) -> dict:
    t0 = time.perf_counter()
    try:
        content, tokens, gen_seconds = await ENGINE.generate(SYSTEM_PROMPT, build_user_message(schema, query, error))
    except EngineError as e:
        raise HTTPException(e.status, str(e))
    wall = (time.perf_counter() - t0) * 1000
    st = ENGINE.status() if hasattr(ENGINE, "status") else {}
    return {
        "answer": parse_answer(content), "raw": content,
        "metrics": {"latency_ms": round(wall), "output_tokens": tokens,
                    "tokens_per_sec": round(tokens / gen_seconds, 1) if gen_seconds > 0 and tokens else None,
                    "model": "querysage" + (f" {st.get('variant')}" if st.get("variant") else ""),
                    "engine": ENGINE.kind},
    }


# ----------------------------------------------------------------------------- API

class RunReq(BaseModel):
    database: str
    sql: str = Field(max_length=20000)


class DiagnoseReq(BaseModel):
    sql: str = Field(max_length=20000)
    database: str | None = None          # live mode: schema is read from MySQL
    schema_sql: str | None = Field(default=None, max_length=30000)   # paste mode
    error: str | None = Field(default=None, max_length=4000)


@app.get("/api/status")
async def status():
    model = await ENGINE.status_async() if hasattr(ENGINE, "status_async") else ENGINE.status()
    db = {"ok": False, "version": None, "detail": None, "host": f"{MYSQL['host']}:{MYSQL['port']}"}
    try:
        with mysql_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT VERSION()")
            db.update(ok=True, version=cur.fetchone()[0])
    except pymysql.MySQLError as e:
        db["detail"] = str(e.args[1] if len(e.args) > 1 else e)
    return {"model": model, "mysql": db}


@app.get("/api/databases")
def databases():
    try:
        with mysql_conn() as conn:
            cur = conn.cursor()
            cur.execute("SHOW DATABASES")
            return [r[0] for r in cur.fetchall() if r[0] not in SYSTEM_DBS]
    except pymysql.MySQLError as e:
        raise HTTPException(503, f"MySQL is not reachable: {e.args[-1]}")


@app.get("/api/schema/{database}")
def schema(database: str):
    check_db_name(database)
    try:
        tables = table_columns(database)
    except pymysql.MySQLError as e:
        raise HTTPException(503, f"MySQL is not reachable: {e.args[-1]}")
    return {"database": database,
            "tables": [{"name": t, "view": cols[0]["view"], "columns": [{k: c[k] for k in ("name", "type", "key")}
                                                                         for c in cols]}
                       for t, cols in tables.items()]}


@app.post("/api/run")
def run(req: RunReq):
    return execute(check_db_name(req.database), req.sql)


@app.post("/api/diagnose")
async def diagnose(req: DiagnoseReq):
    if not req.sql.strip():
        raise HTTPException(400, "The query is empty.")
    if req.database:
        check_db_name(req.database)
        tables = table_columns(req.database)
        names = relevant_tables(tables, req.sql)
        if not names:
            raise HTTPException(422, "Could not tell which tables this query uses. Mention a table name, "
                                     "or switch to Paste schema mode.")
        schema_sql = "\n".join(create_statement(t, tables[t]) for t in names)
    elif req.schema_sql and req.schema_sql.strip():
        schema_sql = req.schema_sql.strip()
    else:
        raise HTTPException(400, "Provide a database or paste the schema.")
    out = await ask_model(schema_sql, req.sql, req.error)
    if out["answer"] is None:
        raise HTTPException(502, "The model returned an answer that is not valid JSON. Try again.")
    return {**out, "schema_used": schema_sql}


# Serve the built frontend (app/frontend/dist) so one command runs everything.
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if path and f.is_file() else DIST / "index.html")
