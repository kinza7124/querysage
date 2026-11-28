"""Hosted Live-database API (Vercel Python function).

The public site runs the model in the visitor's browser. This function only talks to the shared
demo MySQL (Sakila) so visitors can Run queries and Verify fixes. It mirrors the safety rules of
app/backend/main.py (tests/test_pipeline.py checks they stay identical):

- every statement runs in a transaction that is rolled back,
- schema-changing or server-level statements are never executed,
- 5 s execution limit, 200-row cap, allow-listed databases only, and a MySQL user that only has
  SELECT/INSERT/UPDATE/DELETE on those databases.

Config (Vercel environment variables): QS_MYSQL_HOST, QS_MYSQL_PORT, QS_MYSQL_USER,
QS_MYSQL_PASSWORD, QS_MYSQL_SSL_CA (PEM text, optional), QS_ALLOWED_DBS (default "sakila").
"""
from __future__ import annotations

import difflib
import os
import re
import ssl
import tempfile
import time
from contextlib import contextmanager

import pymysql
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

MAX_ROWS = 200
MAX_SCHEMA_TABLES = 10
# Stock MySQL 8 defaults. Hosted MySQL (e.g. Aiven) may default to ANSI mode, which changes errors.
MYSQL8_SQL_MODE = "ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION"
ALLOWED_DBS = [d.strip() for d in os.getenv("QS_ALLOWED_DBS", "sakila").strip().split(",") if d.strip()]
SQLSTATE = {
    1052: "23000", 1054: "42S22", 1055: "42000", 1064: "42000", 1066: "42000", 1111: "HY000", 1136: "21S01",
    1140: "42000", 1146: "42S02", 1222: "21000", 1241: "21000", 1242: "21000", 1248: "42000", 1305: "42000",
    1582: "42000",
}
# Statements that would commit implicitly or change the server; never executed from the UI.
BLOCKED = re.compile(r"^\s*(DROP|TRUNCATE|ALTER|CREATE|RENAME|GRANT|REVOKE|LOCK|UNLOCK|SHUTDOWN|KILL|SET\s+GLOBAL|"
                     r"FLUSH|RESET|PURGE|INSTALL|UNINSTALL|LOAD|CALL|HANDLER|XA|START|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|USE)\b",
                     re.I)

app = FastAPI(title="QuerySage hosted Live-database API")


def env(name: str, default: str = "") -> str:
    """Environment setting, trimmed (values piped into `vercel env add` can carry a trailing newline)."""
    return os.getenv(name, default).strip()


def _configured() -> bool:
    return bool(env("QS_MYSQL_HOST") and env("QS_MYSQL_USER"))


def _ssl_args() -> dict:
    ca = env("QS_MYSQL_SSL_CA")
    if ca:
        path = os.path.join(tempfile.gettempdir(), "qs-mysql-ca.pem")
        if not os.path.exists(path):
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(ca.replace("\\n", "\n"))
        return {"ssl": {"ca": path}}
    if env("QS_MYSQL_SSL", "required").lower() in ("required", "1", "true"):
        ctx = ssl.create_default_context()        # encrypted; certificate not verified without a CA
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return {"ssl": ctx}
    return {}


@contextmanager
def mysql_conn(db: str | None = None):
    if not _configured():
        raise HTTPException(503, "The hosted demo database is not configured.")
    conn = pymysql.connect(host=env("QS_MYSQL_HOST"), port=int(env("QS_MYSQL_PORT", "3306")),
                           user=env("QS_MYSQL_USER"), password=env("QS_MYSQL_PASSWORD"),
                           database=db or None, autocommit=False, connect_timeout=5, read_timeout=15,
                           write_timeout=15, charset="utf8mb4",
                           init_command=f"SET SESSION sql_mode = '{MYSQL8_SQL_MODE}'", **_ssl_args())
    try:
        yield conn
    finally:
        conn.close()


def check_db_name(db: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_$]{1,64}", db or "") or db not in ALLOWED_DBS:
        raise HTTPException(400, f"Only these demo databases are available: {', '.join(ALLOWED_DBS)}")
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
            raise HTTPException(503, f"The demo database is not reachable: {msg}")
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


# ----------------------------------------------------------------------------- routes

class RunReq(BaseModel):
    database: str
    sql: str = Field(max_length=20000)


class ContextReq(BaseModel):
    database: str
    sql: str = Field(max_length=20000)


@app.get("/api/status")
def status():
    if not _configured():
        return {"mysql": {"ok": False, "version": None, "host": "", "detail": "The hosted demo database is not configured."}}
    try:
        with mysql_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT VERSION()")
            return {"mysql": {"ok": True, "version": cur.fetchone()[0], "host": "shared demo database", "detail": None}}
    except HTTPException as e:
        return {"mysql": {"ok": False, "version": None, "host": "", "detail": e.detail}}
    except pymysql.MySQLError as e:
        return {"mysql": {"ok": False, "version": None, "host": "", "detail": f"The demo database is not reachable: {e}"}}


@app.get("/api/databases")
def databases():
    with mysql_conn() as conn:
        cur = conn.cursor()
        cur.execute("SHOW DATABASES")
        names = {r[0] for r in cur.fetchall()}
    return [d for d in ALLOWED_DBS if d in names]


@app.get("/api/schema/{database}")
def schema(database: str):
    db = check_db_name(database)
    tables = table_columns(db)
    return {"database": db, "tables": [
        {"name": t, "view": cols[0]["view"], "columns": [{k: c[k] for k in ("name", "type", "key")} for c in cols]}
        for t, cols in tables.items()]}


@app.post("/api/run")
def run(req: RunReq):
    return execute(check_db_name(req.database), req.sql)


@app.post("/api/context")
def context(req: ContextReq):
    """CREATE statements for the tables a query uses: what the in-browser model needs as its schema."""
    db = check_db_name(req.database)
    tables = table_columns(db)
    names = relevant_tables(tables, req.sql)
    return {"schema_sql": "\n".join(create_statement(t, tables[t]) for t in names)}
