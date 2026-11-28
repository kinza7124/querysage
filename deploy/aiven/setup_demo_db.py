"""One-time setup of the shared demo database used by the hosted site's Live-database mode.

    python deploy/aiven/setup_demo_db.py [path/to/sakila-db.zip]

Reads AIVEN_ADMIN_URI from deploy/aiven/.env (the service URI from the Aiven console, git-ignored).
Uses deploy/aiven/ca.pem to verify the server certificate if it exists.

1. Loads MySQL's Sakila sample database (tables, data and views). Triggers, procedures and
   functions are skipped: managed MySQL services don't allow creating them without SUPER.
2. Creates `qs_demo`, a user that can only SELECT/INSERT/UPDATE/DELETE rows in sakila, with
   connection and query limits. The app rolls every statement back anyway.
3. Writes that user's settings to deploy/aiven/.env.vercel (git-ignored) for the Vercel function.
   Passwords are never printed.
"""
import io
import re
import secrets
import ssl
import sys
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

HERE = Path(__file__).resolve().parent
SAKILA_ZIP = "https://downloads.mysql.com/docs/sakila-db.zip"   # official MySQL sample database
MYSQL8_SQL_MODE = "ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION"


def read_env(path: Path) -> dict:
    out = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def ssl_args():
    ca = HERE / "ca.pem"
    if ca.exists():
        return {"ssl": {"ca": str(ca)}}, ca.read_text(encoding="utf-8")
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return {"ssl": ctx}, ""


def statements(sql: str):
    """Split a mysqldump-style script; skip DELIMITER blocks (triggers, procedures, functions)."""
    delim, buf, skipping = ";", [], False
    for line in sql.splitlines():
        m = re.match(r"\s*DELIMITER\s+(\S+)", line, re.I)
        if m:
            delim = m.group(1)
            skipping = delim != ";"
            buf = []
            continue
        if skipping or not line.strip() or line.lstrip().startswith("--"):
            continue
        buf.append(line)
        if line.rstrip().endswith(delim):
            stmt = "\n".join(buf).strip()[: -len(delim)].strip()
            buf = []
            if stmt:
                yield stmt


def main():
    env_file = HERE / ".env"
    if not env_file.exists():
        sys.exit(f"Create {env_file} with AIVEN_ADMIN_URI=<service URI from the Aiven console>")
    uri = urlparse(read_env(env_file)["AIVEN_ADMIN_URI"])
    host, port = uri.hostname, uri.port or 3306
    admin = dict(host=host, port=port, user=unquote(uri.username), password=unquote(uri.password or ""))
    sslkw, ca_pem = ssl_args()
    print(f"Connecting to {host}:{port} as {admin['user']} (TLS{', verified' if ca_pem else ''})")
    conn = pymysql.connect(**admin, **sslkw, autocommit=True, charset="utf8mb4", connect_timeout=15,
                           init_command=f"SET SESSION sql_mode = '{MYSQL8_SQL_MODE}'")
    cur = conn.cursor()
    cur.execute("SELECT VERSION()")
    print("MySQL", cur.fetchone()[0])

    if len(sys.argv) > 1:                              # optional: path to an already downloaded sakila-db.zip
        data = Path(sys.argv[1]).read_bytes()
    else:
        print("Downloading Sakila from", SAKILA_ZIP)
        data = urllib.request.urlopen(SAKILA_ZIP, timeout=120).read()
    z = zipfile.ZipFile(io.BytesIO(data))
    read = lambda name: z.read(next(n for n in z.namelist() if n.endswith(name))).decode("utf-8")  # noqa: E731

    cur.execute("DROP DATABASE IF EXISTS sakila")
    n = 0
    for part in ("sakila-schema.sql", "sakila-data.sql"):
        for stmt in statements(read(part)):
            # managed MySQL rejects DEFINER=... without SUPER; the object then runs as the admin user
            stmt = re.sub(r"\bDEFINER\s*=\s*\S+@\S+\s*", "", stmt)
            try:
                cur.execute(stmt)
                n += 1
            except pymysql.MySQLError as e:
                if re.match(r"\s*(CREATE\s+(DEFINER|TRIGGER|PROCEDURE|FUNCTION)|SET\s+@@SESSION\.SQL_LOG_BIN)", stmt, re.I):
                    continue
                print(f"  ! skipped a statement ({e.args[0]}): {stmt[:80]!r}")
    cur.execute("USE sakila")
    cur.execute("SELECT COUNT(*) FROM film")
    films = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM rental")
    rentals = cur.fetchone()[0]
    print(f"Loaded sakila: {n} statements, {films} films, {rentals} rentals")

    pw = secrets.token_urlsafe(24)
    cur.execute("DROP USER IF EXISTS 'qs_demo'@'%'")
    cur.execute("CREATE USER 'qs_demo'@'%%' IDENTIFIED BY %s WITH MAX_USER_CONNECTIONS 20 MAX_QUERIES_PER_HOUR 20000", (pw,))
    cur.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON sakila.* TO 'qs_demo'@'%'")
    print("Created user qs_demo (SELECT/INSERT/UPDATE/DELETE on sakila only)")

    out = HERE / ".env.vercel"
    lines = [f"QS_MYSQL_HOST={host}", f"QS_MYSQL_PORT={port}", "QS_MYSQL_USER=qs_demo", f"QS_MYSQL_PASSWORD={pw}", "QS_ALLOWED_DBS=sakila"]
    if ca_pem:
        lines.append("QS_MYSQL_SSL_CA=" + ca_pem.strip().replace("\n", "\\n"))
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote the demo user's settings to {out} (git-ignored). Next: deploy/aiven/push-vercel-env.ps1")


if __name__ == "__main__":
    main()
