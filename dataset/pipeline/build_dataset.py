"""Build the QuerySage MySQL-debugging dataset.

Stage 1 (verify): for every source example, load its schema+data into a fresh MySQL 8 database,
check the gold query runs, apply each bug injector and keep only the broken queries for which
MySQL raises the expected error. Results are cached in work/interim/verified.jsonl.

Stage 2 (select): balance error types, split by domain (no schema leakage), render the
cause/explanation, format the chat messages and write work/processed/{train,val,test}.jsonl.

Usage:
    python dataset/pipeline/build_dataset.py --stage all            # needs a MySQL 8 server (see --port)
    python dataset/pipeline/build_dataset.py --stage select         # re-select from the cache only
"""
import argparse
import collections
import hashlib
import json
import os
import random
import re
import sys
import time
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pymysql  # noqa: E402

from corruptions import INJECTORS, SCHEMA_ONLY_TYPES  # noqa: E402
from prompt import build_messages, format_error  # noqa: E402
from sqltools import normalize_context_for_mysql, parse_schema, schema_only, tokenize  # noqa: E402
from templates import render  # noqa: E402

PIPE = os.path.dirname(os.path.abspath(__file__))          # dataset/pipeline
WORK = os.path.join(PIPE, "work")                          # scratch space (git-ignored)
RAW = os.path.join(WORK, "raw")
INTERIM = os.path.join(WORK, "interim")
OUT = os.path.join(WORK, "processed")

SEED = 42
MAX_CONTEXT_CHARS = 2500
MAX_SQL_CHARS = 700

# Per error type targets (each type) and no_error counts per split.
TARGETS = {"train": (340, 700), "val": (18, 40), "test": (30, 60)}
SPIDER_MAX_SHARE = 0.4   # cap of sql-create-context examples within one error type

_SWITCHES_DB = re.compile(r"(^|;)\s*(CREATE\s+(SCHEMA|DATABASE)|USE\s)", re.I | re.M)

DB_NAMES = ["shop_db", "company", "analytics", "app_db", "school", "inventory", "hr_db", "sales", "mydb", "crm",
            "library", "clinic", "store", "reporting", "main_db"]

# ----------------------------------------------------------------------------- sources


def load_candidates(n_gretel, n_spider, seed=SEED):
    from datasets import load_from_disk, concatenate_datasets

    rng = random.Random(seed)
    g = load_from_disk(os.path.join(RAW, "synthetic_text_to_sql"))
    # gretel's train and test splits reuse the same ids, so the uid must include the origin split
    g = concatenate_datasets([g["train"].add_column("origin", ["train"] * len(g["train"])),
                              g["test"].add_column("origin", ["test"] * len(g["test"]))])
    domains = sorted(set(g["domain"]))
    rng.shuffle(domains)
    test_domains, val_domains = set(domains[:14]), set(domains[14:20])

    priority = {"set operations", "subqueries", "multiple_joins", "CTEs", "window functions", "single join", "aggregation"}
    seen = set()
    pri, rest = [], []
    for r in g:
        if r["sql_task_type"] == "data definition":
            continue
        if _SWITCHES_DB.search(r["sql_context"]):
            continue
        if len(r["sql_context"]) > MAX_CONTEXT_CHARS or len(r["sql"]) > MAX_SQL_CHARS:
            continue
        key = hashlib.md5((r["sql_context"] + "||" + r["sql"]).encode()).hexdigest()
        if key in seen:
            continue
        seen.add(key)
        split = "test" if r["domain"] in test_domains else "val" if r["domain"] in val_domains else "train"
        c = {"uid": f"g{r['origin']}-{r['id']}", "source": "gretelai/synthetic_text_to_sql", "split": split,
             "domain": r["domain"], "complexity": r["sql_complexity"], "context": r["sql_context"], "gold": r["sql"].strip()}
        is_pri = r["sql_complexity"] in priority or r["sql_task_type"] == "data manipulation"
        (pri if is_pri else rest).append(c)
    rng.shuffle(pri); rng.shuffle(rest)
    gretel = (pri + rest)[:n_gretel]

    s = load_from_disk(os.path.join(RAW, "sql-create-context"))["train"]
    spider = []
    for i, r in enumerate(s):
        if re.search(r"\btable_\w*\d", r["context"]) or len(r["context"]) > MAX_CONTEXT_CHARS:
            continue
        key = hashlib.md5((r["context"] + "||" + r["answer"]).encode()).hexdigest()
        if key in seen:
            continue
        seen.add(key)
        h = int(hashlib.md5(r["context"].encode()).hexdigest(), 16) % 100   # split by schema
        split = "test" if h < 8 else "val" if h < 12 else "train"
        spider.append({"uid": f"s{i}", "source": "b-mc2/sql-create-context", "split": split, "domain": "spider/wikisql",
                       "complexity": "unknown", "context": r["context"], "gold": r["answer"].strip()})
    rng.shuffle(spider)
    return gretel + spider[:n_spider]

# ----------------------------------------------------------------------------- MySQL worker


_conn = None
_args = None
_counter = 0


def _connect():
    return pymysql.connect(host=_args["host"], port=_args["port"], user=_args["user"], password=_args["password"],
                           autocommit=False, read_timeout=15, write_timeout=15, charset="utf8mb4")


def _init(args):
    global _conn, _args
    _args = args
    _conn = _connect()


def _exec(cur, sql):
    """Run sql inside a transaction that is always rolled back. Returns (errno, message, n_rows)."""
    try:
        cur.execute("START TRANSACTION")
        cur.execute(sql)
        n = len(cur.fetchall()) if cur.description else cur.rowcount
        return 0, None, n
    except pymysql.MySQLError as e:
        code = e.args[0] if e.args and isinstance(e.args[0], int) else -1
        msg = e.args[1] if len(e.args) > 1 else str(e)
        return code, msg, None
    finally:
        try:
            _conn.rollback()
        except Exception:
            pass


def _load_db(cur, db, stmts):
    cur.execute(f"DROP DATABASE IF EXISTS `{db}`")
    cur.execute(f"CREATE DATABASE `{db}`")
    cur.execute(f"USE `{db}`")
    cur.execute("SET SESSION max_execution_time = 3000")
    for s in stmts:
        cur.execute(s)
    _conn.commit()


def verify(cand):
    global _conn, _counter
    _counter += 1
    db = f"qs_{os.getpid()}_{_counter}"
    rng = random.Random(f"{SEED}-{cand['uid']}")
    res = {"uid": cand["uid"], "ok": False, "variants": []}
    try:
        _conn.ping(reconnect=True)
        cur = _conn.cursor()
        stmts = normalize_context_for_mysql(cand["context"])
        try:
            _load_db(cur, db, stmts)
        except pymysql.MySQLError as e:
            res["reason"] = f"context:{e.args[0]}"
            return res
        code, msg, n = _exec(cur, cand["gold"])
        if code:
            res["reason"] = f"gold:{code}"
            return res
        res.update(ok=True, gold_rows=n, stmts=stmts)
        toks = tokenize(cand["gold"])
        schema = parse_schema(stmts)
        if not toks or not schema:
            res["reason"] = "parse"
            return res
        for etype, fn in INJECTORS.items():
            if cand["source"] != "gretelai/synthetic_text_to_sql" and etype not in SCHEMA_ONLY_TYPES:
                continue
            try:
                if etype == "reserved_word_identifier":
                    cands = fn(cand["gold"], toks, schema, rng, context_stmts=stmts)
                else:
                    cands = fn(cand["gold"], toks, schema, rng)
            except Exception:
                continue
            for c in cands:
                broken = c["broken"]
                fixed = c.get("fixed", cand["gold"])
                if broken.strip() == fixed.strip():
                    continue
                if "context" in c:
                    db2 = db + "_r"
                    try:
                        _load_db(cur, db2, c["context"])
                        fcode, _, _ = _exec(cur, fixed)
                        bcode, bmsg, _ = _exec(cur, broken) if not fcode else (fcode, None, None)
                    except pymysql.MySQLError:
                        fcode, bcode = -1, -1
                    finally:
                        cur.execute(f"DROP DATABASE IF EXISTS `{db2}`")
                        cur.execute(f"USE `{db}`")
                    if fcode:
                        continue
                else:
                    bcode, bmsg, _ = _exec(cur, broken)
                if bcode in c["expect"]:
                    msg = re.sub(r"qs_\d+_\d+(_r)?", "{DB}", bmsg)
                    res["variants"].append({"type": etype, "broken": broken, "fixed": fixed, "slots": c["slots"],
                                            "code": bcode, "msg": msg, "context": c.get("context")})
                    break
        return res
    except Exception as e:  # connection problems etc.
        res["reason"] = f"exc:{type(e).__name__}:{e}"[:200]
        try:
            _conn.close()
        except Exception:
            pass
        _conn = _connect()
        return res
    finally:
        try:
            c2 = _conn.cursor()
            c2.execute(f"DROP DATABASE IF EXISTS `{db}`")
        except Exception:
            pass


def stage_verify(args):
    os.makedirs(INTERIM, exist_ok=True)
    cands = load_candidates(args.n_gretel, args.n_spider)
    print(f"candidates: {len(cands)}  " + str(collections.Counter(c['split'] for c in cands)))
    by_uid = {c["uid"]: c for c in cands}
    assert len(by_uid) == len(cands), "candidate uids must be unique"
    conn_args = {"host": args.host, "port": args.port, "user": args.user, "password": args.password}
    t0 = time.time()
    stats = collections.Counter()
    path = os.path.join(INTERIM, "verified.jsonl")
    with Pool(args.workers, initializer=_init, initargs=(conn_args,)) as pool, open(path, "w", encoding="utf-8") as f:
        for k, res in enumerate(pool.imap_unordered(verify, cands, chunksize=4), 1):
            stats["ok" if res["ok"] else res.get("reason", "?").split(":")[0]] += 1
            for v in res["variants"]:
                stats["v:" + v["type"]] += 1
            if res["ok"]:
                c = by_uid[res["uid"]]
                rec = {**c, "gold_rows": res.get("gold_rows"), "stmts": res["stmts"], "variants": res["variants"]}
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            if k % 1000 == 0:
                rate = k / (time.time() - t0)
                print(f"{k}/{len(cands)}  {rate:.1f}/s  ok={stats['ok']}", flush=True)
    print(f"done in {time.time() - t0:.0f}s")
    for k, v in sorted(stats.items()):
        print(f"  {k:35s} {v}")

# ----------------------------------------------------------------------------- selection


def make_record(base, etype, variant, rng, idx):
    stmts = variant["context"] if variant and variant.get("context") else base["stmts"]
    schema = schema_only(stmts)
    if etype == "no_error":
        broken = fixed = base["gold"]
        slots, code, raw_msg, shown = {}, None, None, None
    else:
        broken, fixed, slots, code = variant["broken"], variant["fixed"], variant["slots"], variant["code"]
        raw_msg = variant["msg"].replace("{DB}", rng.choice(DB_NAMES))
        r = rng.random()
        if r < 0.75:
            style = rng.choices(["cli", "workbench", "driver"], weights=[60, 25, 15])[0]
            shown = format_error(code, raw_msg, style)
        else:
            shown = None
    cause, expl = render(etype, slots, rng)
    answer = {"error_type": etype, "cause": cause, "fixed_query": fixed, "explanation": expl}
    return {
        "id": f"qs-{base['split']}-{idx:05d}",
        "split": base["split"], "source": base["source"], "source_id": base["uid"], "domain": base["domain"],
        "complexity": base["complexity"], "error_type": etype, "error_code": code, "error_message": raw_msg,
        "error_shown": shown is not None, "schema": schema, "setup_sql": stmts, "broken_query": broken,
        "fixed_query": fixed, "gold_rows": base.get("gold_rows"), "cause": cause, "explanation": expl,
        "sub_type": slots.get("sub") if etype == "dialect_mismatch" else None,
        "messages": build_messages(schema, broken, shown, answer),
    }


def stage_select(args):
    rng = random.Random(SEED)
    bases = [json.loads(l) for l in open(os.path.join(INTERIM, "verified.jsonl"), encoding="utf-8")]
    # drop examples whose setup creates/switches databases: they leak state between examples
    bases = [b for b in bases if not any(_SWITCHES_DB.match(s) for s in b["stmts"])]
    rng.shuffle(bases)
    os.makedirs(OUT, exist_ok=True)
    summary = {}
    for split, (per_type, n_noerr) in TARGETS.items():
        pool = collections.defaultdict(list)
        sb = [b for b in bases if b["split"] == split]
        for b in sb:
            for v in b["variants"]:
                pool[v["type"]].append((b, v))
        used = collections.Counter()
        chosen = []
        # rarest types first so they get first pick of source queries
        for etype in sorted(pool, key=lambda t: len(pool[t])):
            items = pool[etype]
            rng.shuffle(items)
            if etype == "dialect_mismatch":   # round-robin over sub-kinds for balance
                subs = collections.defaultdict(list)
                for it in items:
                    subs[it[1]["slots"]["sub"]].append(it)
                items = [x for grp in __import__("itertools").zip_longest(*subs.values()) for x in grp if x]
            spider_cap = int(per_type * SPIDER_MAX_SHARE)
            picked, n_spider = [], 0
            for max_use in (1, 2, 3):
                for b, v in items:
                    if len(picked) >= per_type:
                        break
                    if used[b["uid"]] >= max_use or any(p[0] is b for p in picked):
                        continue
                    is_spider = b["source"] != "gretelai/synthetic_text_to_sql"
                    if is_spider and n_spider >= spider_cap:
                        continue
                    picked.append((b, v)); used[b["uid"]] += 1; n_spider += is_spider
            chosen += [(etype, b, v) for b, v in picked]
        noerr = [b for b in sb if b["source"] == "gretelai/synthetic_text_to_sql" or rng.random() < 0.3]
        rng.shuffle(noerr)
        chosen += [("no_error", b, None) for b in noerr[:n_noerr]]
        rng.shuffle(chosen)
        recs = [make_record(b, et, v, rng, i) for i, (et, b, v) in enumerate(chosen)]
        with open(os.path.join(OUT, f"{split}.jsonl"), "w", encoding="utf-8") as f:
            for r in recs:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        summary[split] = {
            "total": len(recs),
            "by_type": dict(sorted(collections.Counter(r["error_type"] for r in recs).items())),
            "by_source": dict(collections.Counter(r["source"] for r in recs)),
            "error_shown": sum(r["error_shown"] for r in recs),
            "dialect_subtypes": dict(collections.Counter(r["sub_type"] for r in recs if r["sub_type"])),
            "domains": len({r["domain"] for r in recs}),
        }
        print(split, json.dumps(summary[split], indent=1))
    # leakage check: no source query and no domain shared across splits
    ids = {s: {json.loads(l)["source_id"] for l in open(os.path.join(OUT, f"{s}.jsonl"), encoding="utf-8")} for s in TARGETS}
    doms = {s: {json.loads(l)["domain"] for l in open(os.path.join(OUT, f"{s}.jsonl"), encoding="utf-8")} - {"spider/wikisql"}
            for s in TARGETS}
    summary["leakage"] = {
        "source_overlap_train_test": len(ids["train"] & ids["test"]),
        "source_overlap_train_val": len(ids["train"] & ids["val"]),
        "domain_overlap_train_test": len(doms["train"] & doms["test"]),
    }
    print("leakage", summary["leakage"])
    json.dump(summary, open(os.path.join(OUT, "stats.json"), "w"), indent=2)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", choices=["verify", "select", "all"], default="all")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=3307)
    ap.add_argument("--user", default="root")
    ap.add_argument("--password", default="")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--n-gretel", type=int, default=40000)
    ap.add_argument("--n-spider", type=int, default=8000)
    a = ap.parse_args()
    if a.stage in ("verify", "all"):
        stage_verify(a)
    if a.stage in ("select", "all"):
        stage_select(a)
