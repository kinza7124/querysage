# QuerySage demo Space: the fine-tuned GGUF (llama.cpp, in-process) + MySQL 8 with Sakila + FastAPI + the built UI.
# Built by Hugging Face from the folder that deploy/hf-space/assemble.py creates.

# ---------------------------------------------------------------- 1. build the React UI
FROM node:22-slim AS web
WORKDIR /web
COPY app/frontend/package.json app/frontend/package-lock.json ./
# `npm install` (not `npm ci`) so Linux-only optional binaries are resolved even if the lockfile came from Windows
RUN npm install --no-audit --no-fund
COPY app/frontend/ ./
# VITE_API_URL stays empty: the UI calls /api on the same Space
RUN npm run build

# ---------------------------------------------------------------- 2. runtime
FROM ubuntu:24.04

# >>> EDIT THIS: direct download link of your GGUF on Hugging Face
#     (model repo -> Files -> the .gguf file -> "Copy download link"; must contain /resolve/main/)
ARG GGUF_URL=https://huggingface.co/YOUR-USERNAME/QuerySage-Qwen3-0.6B-GGUF/resolve/main/YOUR-FILE.Q8_0.gguf
# Password of the limited MySQL user. MySQL only listens inside the container, so this is not exposed.
ARG DB_PASSWORD=querysage-demo

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends mysql-server python3 python3-venv curl unzip ca-certificates libgomp1 \
 && rm -rf /var/lib/apt/lists/*

# Hugging Face runs Spaces as UID 1000
RUN if ! id -u 1000 >/dev/null 2>&1; then useradd -m -u 1000 user; fi \
 && mkdir -p /home/user/app && chown -R 1000:1000 /home/user
USER 1000
ENV HOME=/home/user \
    PATH=/home/user/venv/bin:$PATH
WORKDIR /home/user/app

# ---- Python backend (requirements.txt pulls the prebuilt CPU wheel of llama-cpp-python)
COPY --chown=1000:1000 app/backend/requirements.txt app/backend/requirements.txt
RUN python3 -m venv /home/user/venv && pip install --no-cache-dir -r app/backend/requirements.txt
COPY --chown=1000:1000 app/backend/main.py app/backend/engine.py app/backend/
COPY --chown=1000:1000 --from=web /web/dist app/frontend/dist

# ---- Model: baked into the image so cold starts don't re-download it
RUN mkdir -p deploy && curl -fL --retry 3 "$GGUF_URL" -o deploy/querysage-Q8_0.gguf \
 && head -c 4 deploy/querysage-Q8_0.gguf | grep -q GGUF

# ---- MySQL with the Sakila sample database, initialized at build time
ENV MYSQL_DIR=/home/user/mysql
RUN mkdir -p $MYSQL_DIR/files \
 && mysqld --no-defaults --initialize-insecure --datadir=$MYSQL_DIR/data --log-error=$MYSQL_DIR/init.err \
 && curl -fsSL https://downloads.mysql.com/docs/sakila-db.zip -o /tmp/sakila.zip && unzip -q /tmp/sakila.zip -d /tmp \
 && (mysqld --no-defaults --datadir=$MYSQL_DIR/data --socket=$MYSQL_DIR/mysql.sock --pid-file=$MYSQL_DIR/mysqld.pid \
       --secure-file-priv=$MYSQL_DIR/files --mysqlx=OFF --bind-address=127.0.0.1 --port=3306 --log-error=$MYSQL_DIR/build.err &) \
 && for i in $(seq 1 60); do mysqladmin --socket=$MYSQL_DIR/mysql.sock -uroot ping >/dev/null 2>&1 && break; sleep 1; done \
 && mysql --socket=$MYSQL_DIR/mysql.sock -uroot < /tmp/sakila-db/sakila-schema.sql \
 && mysql --socket=$MYSQL_DIR/mysql.sock -uroot < /tmp/sakila-db/sakila-data.sql \
 && mysql --socket=$MYSQL_DIR/mysql.sock -uroot -e "\
      CREATE USER 'querysage'@'localhost' IDENTIFIED BY '$DB_PASSWORD'; \
      CREATE USER 'querysage'@'127.0.0.1' IDENTIFIED BY '$DB_PASSWORD'; \
      GRANT SELECT, INSERT, UPDATE, DELETE ON sakila.* TO 'querysage'@'localhost'; \
      GRANT SELECT, INSERT, UPDATE, DELETE ON sakila.* TO 'querysage'@'127.0.0.1';" \
 && mysqladmin --socket=$MYSQL_DIR/mysql.sock -uroot shutdown \
 && rm -rf /tmp/sakila*

# ---- Backend settings (QS_CORS_ORIGINS is set as a Space variable, not here)
ENV QS_MYSQL_HOST=127.0.0.1 \
    QS_MYSQL_PORT=3306 \
    QS_MYSQL_USER=querysage \
    QS_MYSQL_PASSWORD=$DB_PASSWORD \
    QS_ENGINE=llamacpp \
    QS_GGUF=/home/user/app/deploy/querysage-Q8_0.gguf \
    QS_THREADS=2

COPY --chown=1000:1000 start.sh start.sh
RUN sed -i 's/\r$//' start.sh && chmod +x start.sh

EXPOSE 7860
ENTRYPOINT ["./start.sh"]
