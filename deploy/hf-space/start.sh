#!/usr/bin/env bash
# Starts MySQL in the background, waits until it answers, then runs the API (which loads the GGUF) on port 7860.
set -euo pipefail

mysqld --no-defaults --datadir="$MYSQL_DIR/data" --socket="$MYSQL_DIR/mysql.sock" --pid-file="$MYSQL_DIR/mysqld.pid" \
  --secure-file-priv="$MYSQL_DIR/files" --mysqlx=OFF --bind-address=127.0.0.1 --port=3306 \
  --log-error="$MYSQL_DIR/mysqld.err" &

echo "Waiting for MySQL…"
for _ in $(seq 1 90); do mysqladmin --socket="$MYSQL_DIR/mysql.sock" -uroot ping >/dev/null 2>&1 && break; sleep 1; done
if ! mysqladmin --socket="$MYSQL_DIR/mysql.sock" -uroot ping >/dev/null 2>&1; then
  echo "MySQL did not start. Its log:"; cat "$MYSQL_DIR/mysqld.err" || true   # shows up in the Space's Logs tab
fi

echo "Starting QuerySage API on :7860 (model: $QS_GGUF)"
cd "$HOME/app/app/backend"   # main.py serves the UI from ../frontend/dist
exec uvicorn main:app --host 0.0.0.0 --port 7860 --proxy-headers --forwarded-allow-ips='*'
