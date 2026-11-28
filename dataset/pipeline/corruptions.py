"""Bug injectors. Each takes a *working* MySQL query and returns candidate broken versions.

Every injector returns a list of dicts:
    {"broken": str, "slots": dict, "expect": set[int], ...optional "context": [...], "fixed": str}
`expect` is the set of MySQL error codes that make the candidate valid. The builder runs every
candidate on a real MySQL 8 server and keeps it only if MySQL raises one of those codes, so a
label is never trusted without MySQL confirming it.
"""
import re
import random

from sqltools import Tok, tokenize, replace_span, paren_match, depths, count_selects

# ----------------------------------------------------------------------------- helpers

CLAUSE_TYPES = ("WHERE", "GROUP_BY", "HAVING", "ORDER_BY", "LIMIT")
CLAUSE_NAMES = {"WHERE": "WHERE", "GROUP_BY": "GROUP BY", "HAVING": "HAVING", "ORDER_BY": "ORDER BY", "LIMIT": "LIMIT"}
CLAUSE_ORDER_IDX = {k: i for i, k in enumerate(CLAUSE_TYPES)}

MYSQL_RESERVED = {
    "rank", "order", "group", "desc", "key", "keys", "condition", "range", "interval", "usage",
    "release", "match", "window", "lead", "lag", "option", "read", "change", "function", "system",
    "rows", "row", "groups", "check", "default", "index", "limit", "trigger", "values", "div", "mod",
    "references", "select", "from", "where", "table", "to", "from", "in", "is", "on", "by", "as",
    "and", "or", "not", "like", "between", "case", "when", "then", "else", "end", "union", "all",
    "distinct", "having", "join", "left", "right", "inner", "outer", "cross", "natural", "using",
    "insert", "update", "delete", "set", "into", "create", "drop", "alter", "add", "primary",
    "foreign", "unique", "exists", "null", "true", "false", "with", "load", "lines", "fields",
}


def raw(sql, t: Tok) -> str:
    return sql[t.start:t.end + 1]


def operand_text(sql, toks, pm, i, direction):
    """Text of the operand at token i, extending over a function call / parenthesised group."""
    t = toks[i]
    if direction == "left":
        if t.type == "R_PAREN" and i in pm:
            j = pm[i]
            if j > 0 and toks[j - 1].type == "VAR":
                j -= 1
            return sql[toks[j].start:t.end + 1]
        if i >= 2 and toks[i - 1].type == "DOT":
            return sql[toks[i - 2].start:t.end + 1]
        return raw(sql, t)
    else:
        if t.type == "VAR" and i + 1 < len(toks) and toks[i + 1].type == "L_PAREN" and (i + 1) in pm:
            return sql[t.start:toks[pm[i + 1]].end + 1]
        if t.type == "L_PAREN" and i in pm:
            return sql[t.start:toks[pm[i]].end + 1]
        if i + 2 < len(toks) and toks[i + 1].type == "DOT":
            return sql[t.start:toks[i + 2].end + 1]
        return raw(sql, t)


def match_case(new: str, like: str) -> str:
    if like.isupper():
        return new.upper()
    if like.islower():
        return new.lower()
    return new


def typo_variants(word: str, rng: random.Random) -> list[str]:
    w = word
    out = set()
    if len(w) >= 4:
        for i in range(1, len(w) - 1):           # drop an interior char
            out.add(w[:i] + w[i + 1:])
    for i in range(len(w) - 1):                   # swap adjacent chars
        if w[i] != w[i + 1]:
            out.add(w[:i] + w[i + 1] + w[i] + w[i + 2:])
    if len(w) >= 3:
        i = rng.randrange(1, len(w))
        out.add(w[:i] + w[i - 1] + w[i:])         # doubled char
    out.discard(w)
    out = [o for o in out if o.lower() != w.lower() and "_" not in (o[0], o[-1])]
    rng.shuffle(out)
    return out


def is_simple_select(toks):
    return toks and toks[0].type == "SELECT" and count_selects(toks) == 1


def top_level_clauses(sql, toks):
    """For a single-SELECT query: list of (type, start_char, end_char_inclusive) at depth 0, and tail."""
    d = depths(toks)
    starts = [(t.type, t.start, i) for i, t in enumerate(toks) if d[i] == 0 and t.type in CLAUSE_TYPES]
    end_of_query = len(sql.rstrip())
    tail = ""
    if sql.rstrip().endswith(";"):
        end_of_query = sql.rstrip().rfind(";")
        tail = ";"
    clauses = []
    for k, (typ, st, _) in enumerate(starts):
        en = starts[k + 1][1] if k + 1 < len(starts) else end_of_query
        clauses.append((typ, st, en))
    return clauses, end_of_query, tail


def clause_items(text_after_kw: str):
    """Split a clause body on depth-0 commas."""
    items, buf, d, q = [], [], 0, None
    for ch in text_after_kw:
        if q:
            buf.append(ch)
            if ch == q:
                q = None
            continue
        if ch in "'\"`":
            q = ch
        elif ch == "(":
            d += 1
        elif ch == ")":
            d -= 1
        elif ch == "," and d == 0:
            items.append("".join(buf).strip()); buf = []; continue
        buf.append(ch)
    if "".join(buf).strip():
        items.append("".join(buf).strip())
    return items


def table_decls(toks):
    """Indices of table-name tokens right after FROM / JOIN / UPDATE / INTO, with optional alias index."""
    out = []
    for i, t in enumerate(toks[:-1]):
        if t.type in ("FROM", "JOIN", "UPDATE", "INTO") and toks[i + 1].type == "VAR":
            if i + 2 < len(toks) and toks[i + 2].type == "DOT":
                continue
            alias_idx = None
            j = i + 2
            if j < len(toks) and toks[j].type == "ALIAS":
                j += 1
            if j < len(toks) and toks[j].type == "VAR":
                alias_idx = j
            out.append((i + 1, alias_idx))
    return out


def all_names(schema):
    names = {t.lower() for t in schema}
    for cols in schema.values():
        names |= {c.lower() for c in cols}
    return names


# ----------------------------------------------------------------------------- injectors

TYPO_KW = {"SELECT", "FROM", "WHERE", "JOIN", "HAVING", "INSERT", "INTO", "VALUES", "UPDATE",
           "SET", "DELETE", "DISTINCT", "GROUP_BY", "ORDER_BY"}


def keyword_typo(sql, toks, schema, rng):
    cands = [t for t in toks if t.type in TYPO_KW]
    rng.shuffle(cands)
    out = []
    for t in cands[:3]:
        good = raw(sql, t)
        if " " in good.strip():                      # GROUP BY / ORDER BY
            first, rest = good.split(None, 1)
            variants = [v + " " + rest for v in typo_variants(first, rng)[:2]] + [first + rest]
        else:
            variants = typo_variants(good, rng)[:2]
        names = all_names(schema)
        for v in variants:
            if v.lower() in names:
                continue
            out.append({"broken": replace_span(sql, t.start, t.end, v),
                        "slots": {"bad": v, "good": " ".join(good.split()).upper()}, "expect": {1064}})
            break
    return out


def missing_keyword(sql, toks, schema, rng):
    out = []
    for i, t in enumerate(toks):
        r = raw(sql, t)
        if t.type in ("GROUP_BY", "ORDER_BY"):
            first = r.split()[0]
            out.append({"broken": replace_span(sql, t.start, t.end, first),
                        "slots": {"missing": "BY", "clause": " ".join(r.split()).upper(), "where": f"after {first.upper()}"},
                        "expect": {1064}})
        elif t.type in ("ON", "SET", "VALUES") and i > 0:
            ctx = {"ON": "the JOIN condition", "SET": "the UPDATE statement", "VALUES": "the INSERT statement"}[t.type]
            end = t.end + 1
            while end < len(sql) and sql[end] == " ":
                end += 1
            out.append({"broken": sql[:t.start] + sql[end:],
                        "slots": {"missing": r.upper(), "clause": r.upper(), "where": f"in {ctx}"},
                        "expect": {1064}})
    rng.shuffle(out)
    return out[:2]


def missing_comma(sql, toks, schema, rng):
    pm = paren_match(toks)
    idxs = [i for i, t in enumerate(toks) if t.type == "COMMA" and 0 < i < len(toks) - 1]
    rng.shuffle(idxs)
    out = []
    for i in idxs[:4]:
        c = toks[i]
        left = operand_text(sql, toks, pm, i - 1, "left")
        right = operand_text(sql, toks, pm, i + 1, "right")
        broken = sql[:c.start] + sql[c.end + 1:]
        if sql[c.end + 1:c.end + 2] != " ":
            broken = sql[:c.start] + " " + sql[c.end + 1:]
        out.append({"broken": broken, "slots": {"left": left, "right": right}, "expect": {1064}})
    return out


def trailing_comma(sql, toks, schema, rng):
    if not toks or toks[0].type != "SELECT":
        return []
    d = depths(toks)
    pm = paren_match(toks)
    for i, t in enumerate(toks):
        if t.type == "FROM" and d[i] == 0 and i > 1:
            prev = toks[i - 1]
            if prev.type == "COMMA":
                return []
            last = operand_text(sql, toks, pm, i - 1, "left")
            return [{"broken": sql[:prev.end + 1] + "," + sql[prev.end + 1:],
                     "slots": {"last": last}, "expect": {1064}}]
    return []


def unbalanced_parens(sql, toks, schema, rng):
    pm = paren_match(toks)
    pairs = [(i, j) for i, j in pm.items() if toks[i].type == "L_PAREN"]
    rng.shuffle(pairs)
    out = []
    for i, j in pairs[:2]:
        s = i - 1 if i > 0 and toks[i - 1].type == "VAR" else i
        expr = sql[toks[s].start:toks[j].end + 1]
        if len(expr) > 80:
            continue
        if rng.random() < 0.75:
            out.append({"broken": replace_span(sql, toks[j].start, toks[j].end, ""),
                        "slots": {"expr": expr, "which": "closing", "paren": ")"}, "expect": {1064}})
        else:
            out.append({"broken": replace_span(sql, toks[i].start, toks[i].end, ""),
                        "slots": {"expr": expr, "which": "opening", "paren": "("}, "expect": {1064}})
    return out


def unclosed_quote(sql, toks, schema, rng):
    strs = [t for t in toks if t.type == "STRING" and raw(sql, t)[-1:] in ("'", '"')]
    rng.shuffle(strs)
    return [{"broken": sql[:t.end] + sql[t.end + 1:], "slots": {"literal": raw(sql, t), "quote": raw(sql, t)[-1]},
             "expect": {1064}} for t in strs[:2]]


def clause_order(sql, toks, schema, rng):
    if not is_simple_select(toks):
        return []
    clauses, eoq, tail = top_level_clauses(sql, toks)
    types = [c[0] for c in clauses]
    if len(types) != len(set(types)) or len(clauses) < 2:
        return []
    texts = {typ: sql[s:e].strip() for typ, s, e in clauses}
    prefix = sql[:clauses[0][1]].rstrip()
    options = []
    for a, b in (("WHERE", "GROUP_BY"), ("WHERE", "ORDER_BY"), ("ORDER_BY", "LIMIT"), ("GROUP_BY", "ORDER_BY"), ("WHERE", "LIMIT")):
        if a in texts and b in texts:
            options.append((a, b))
    rng.shuffle(options)
    out = []
    for a, b in options[:1]:
        order = types[:]
        ia, ib = order.index(a), order.index(b)
        order[ia], order[ib] = order[ib], order[ia]
        broken = prefix + " " + " ".join(texts[t] for t in order) + tail
        out.append({"broken": broken, "slots": {"first": CLAUSE_NAMES[a], "second": CLAUSE_NAMES[b]}, "expect": {1064}})
    return out


RESERVED_TARGETS = ["rank", "order", "group", "key", "condition", "range", "interval", "usage", "release",
                    "window", "lead", "option", "change", "function", "system", "rows", "groups", "keys",
                    "index", "limit", "check", "match", "read", "desc", "default", "trigger", "references"]
_RESERVED_SUFFIX = {"ranking": "rank", "ranks": "rank", "rank": "rank", "order": "order", "group": "group",
                    "groups": "groups", "key": "key", "keys": "keys", "condition": "condition", "range": "range",
                    "interval": "interval", "usage": "usage", "release": "release", "window": "window",
                    "option": "option", "change": "change", "function": "function", "system": "system",
                    "index": "index", "limit": "limit", "match": "match", "lead": "lead", "description": "desc",
                    "desc": "desc", "default": "default", "status_check": "check", "check": "check"}


def reserved_word_identifier(sql, toks, schema, rng, context_stmts=None):
    if not context_stmts:
        return []
    used = {t.text.lower() for t in toks if t.type == "VAR"}
    names = all_names(schema)
    cands = []
    for table, cols in schema.items():
        for c in cols:
            if c.lower() not in used:
                continue
            parts = c.lower().split("_")
            tgt = _RESERVED_SUFFIX.get(parts[-1]) if len(parts) > 1 else None
            if tgt and tgt not in names:
                cands.append((c, tgt))
    if not cands:
        return []
    col, tgt = rng.choice(cands)

    def rename(s, quote):
        ts = tokenize(s)
        if ts is None:
            return None
        for t in reversed(ts):
            if t.type in ("VAR", "IDENTIFIER") and t.text.lower() == col.lower():
                s = replace_span(s, t.start, t.end, f"`{tgt}`" if quote else tgt)
        return s

    new_ctx = [rename(s, True) for s in context_stmts]
    fixed = rename(sql, True)
    broken = rename(sql, False)
    if None in new_ctx or fixed is None or broken is None or broken == fixed:
        return []
    return [{"broken": broken, "fixed": fixed, "context": new_ctx,
             "slots": {"word": tgt, "word_upper": tgt.upper()}, "expect": {1064}}]


def dialect_mismatch(sql, toks, schema, rng):
    out = []
    pm = paren_match(toks)
    # SQL Server TOP n instead of LIMIT n
    if is_simple_select(toks):
        lim = [i for i, t in enumerate(toks) if t.type == "LIMIT"]
        if len(lim) == 1:
            i = lim[0]
            rest = [t for t in toks[i + 1:] if t.type != "SEMICOLON"]
            if len(rest) == 1 and rest[0].type == "NUMBER":
                n = rest[0].text
                s = sql[:toks[i].start].rstrip() + sql[rest[0].end + 1:]
                after = toks[1] if toks[1].type == "DISTINCT" else toks[0]
                s = s[:after.end + 1] + f" TOP {n}" + s[after.end + 1:]
                out.append({"broken": s, "slots": {"sub": "top", "n": n}, "expect": {1064}})
    for i, t in enumerate(toks):
        nxt = toks[i + 1] if i + 1 < len(toks) else None
        up = t.text.upper()
        if t.type == "LIKE":
            out.append({"broken": replace_span(sql, t.start, t.end, "ILIKE"), "slots": {"sub": "ilike"}, "expect": {1064}})
        elif t.type == "VAR" and up in ("LENGTH", "CHAR_LENGTH") and nxt and nxt.type == "L_PAREN":
            out.append({"broken": replace_span(sql, t.start, t.end, "LEN"), "slots": {"sub": "len", "orig": up},
                        "expect": {1305}})
        elif (t.type == "VAR" and up in ("NOW", "CURDATE") and nxt and nxt.type == "L_PAREN" and i + 2 < len(toks)
              and toks[i + 2].type == "R_PAREN"):
            out.append({"broken": replace_span(sql, t.start, toks[i + 2].end, "GETDATE()"),
                        "slots": {"sub": "getdate", "orig": up + "()"}, "expect": {1305}})
        elif t.type == "CURRENT_DATE":
            end = toks[i + 2].end if (nxt and nxt.type == "L_PAREN" and i + 2 < len(toks) and toks[i + 2].type == "R_PAREN") else t.end
            out.append({"broken": replace_span(sql, t.start, end, "GETDATE()"),
                        "slots": {"sub": "getdate", "orig": "CURRENT_DATE"}, "expect": {1305}})
        elif t.type == "VAR" and up in ("IFNULL", "COALESCE") and nxt and nxt.type == "L_PAREN" and (i + 1) in pm:
            inner = sql[nxt.end + 1:toks[pm[i + 1]].start]
            from_items = clause_items(inner)
            if len(from_items) == 2:
                out.append({"broken": replace_span(sql, t.start, t.end, "ISNULL"), "slots": {"sub": "isnull", "orig": up},
                            "expect": {1582}})
        elif t.type == "VAR" and up in ("YEAR", "MONTH") and nxt and nxt.type == "L_PAREN":
            out.append({"broken": replace_span(sql, t.start, nxt.end, f"DATEPART({up.lower()}, "),
                        "slots": {"sub": "datepart", "orig": up, "unit": up.lower()}, "expect": {1305}})
    m = re.search(r"DATE_(SUB|ADD)\(\s*(NOW\(\)|CURDATE\(\)|CURRENT_DATE(?:\(\))?)\s*,\s*INTERVAL\s+(\d+)\s+(\w+)\s*\)", sql, re.I)
    if m:
        op = "-" if m.group(1).upper() == "SUB" else "+"
        rep = f"{m.group(2)} {op} INTERVAL '{m.group(3)} {m.group(4).lower()}'"
        out.append({"broken": sql[:m.start()] + rep + sql[m.end():],
                    "slots": {"sub": "pg_interval", "orig": m.group(0), "n": m.group(3), "unit": m.group(4).upper()},
                    "expect": {1064}})
    m = re.search(r"CAST\(\s*([\w.]+)\s+AS\s+(\w+(?:\(\d+(?:\s*,\s*\d+)?\))?)\s*\)", sql, re.I)
    if m:
        out.append({"broken": sql[:m.start()] + f"{m.group(1)}::{m.group(2)}" + sql[m.end():],
                    "slots": {"sub": "pg_cast", "orig": m.group(0), "type": m.group(2)}, "expect": {1064}})
    m = re.search(r"DATEDIFF\(\s*([^,()]+(?:\(\))?)\s*,\s*([^,()]+(?:\(\))?)\s*\)", sql, re.I)
    if m:
        out.append({"broken": sql[:m.start()] + f"DATEDIFF(day, {m.group(2).strip()}, {m.group(1).strip()})" + sql[m.end():],
                    "slots": {"sub": "datediff", "orig": m.group(0)}, "expect": {1582}})
    rng.shuffle(out)
    # keep at most one candidate per sub-kind
    seen, uniq = set(), []
    for c in out:
        if c["slots"]["sub"] not in seen:
            seen.add(c["slots"]["sub"]); uniq.append(c)
    return uniq


def _mutate_name(name, rng, taken):
    opts = []
    low = name.lower()
    opts += [("typo", v) for v in typo_variants(name, rng)[:2]]
    opts.append(("plural", name[:-1] if low.endswith("s") and len(name) > 3 else name + "s"))
    parts = name.split("_")
    if len(parts) > 1:
        opts.append(("partial", "_".join(parts[:-1])))
        opts.append(("partial", "_".join(parts[1:])))
        opts.append(("camel", parts[0] + "".join(p[:1].upper() + p[1:] for p in parts[1:])))
        opts.append(("nounderscore", "".join(parts)))
    rng.shuffle(opts)
    for kind, o in opts:
        if o and o.lower() not in taken and o.lower() not in MYSQL_RESERVED and not o[0].isdigit():
            if kind == "camel" and o.lower() == "".join(parts).lower() and "nounderscore" in [k for k, _ in opts]:
                pass
            return kind, o
    return None, None


def unknown_column(sql, toks, schema, rng):
    col_owner = {}
    for tname, cols in schema.items():
        for c in cols:
            col_owner.setdefault(c.lower(), tname)
    table_names = {t.lower() for t in schema}
    idxs = [i for i, t in enumerate(toks) if t.type == "VAR" and t.text.lower() in col_owner
            and t.text.lower() not in table_names
            and not (i + 1 < len(toks) and toks[i + 1].type in ("L_PAREN", "DOT"))]
    rng.shuffle(idxs)
    out = []
    taken = all_names(schema)
    for i in idxs[:2]:
        t = toks[i]
        kind, new = _mutate_name(t.text, rng, taken)
        if not new:
            continue
        owner = col_owner[t.text.lower()]
        good = next(c for c in schema[owner] if c.lower() == t.text.lower())
        out.append({"broken": replace_span(sql, t.start, t.end, new),
                    "slots": {"bad": new, "good": good, "table": owner, "columns": ", ".join(schema[owner]), "kind": kind},
                    "expect": {1054}})
    return out


def unknown_table(sql, toks, schema, rng):
    decls = [i for i, _ in table_decls(toks) if toks[i].text.lower() in {t.lower() for t in schema}]
    rng.shuffle(decls)
    taken = all_names(schema)
    out = []
    for i in decls[:1]:
        t = toks[i]
        kind, new = _mutate_name(t.text, rng, taken)
        if not new:
            continue
        good = next(n for n in schema if n.lower() == t.text.lower())
        out.append({"broken": replace_span(sql, t.start, t.end, new),
                    "slots": {"bad": new, "good": good, "tables": ", ".join(schema), "kind": kind}, "expect": {1146}})
    return out


def ambiguous_column(sql, toks, schema, rng):
    in_query = {t.text.lower() for t in toks if t.type == "VAR"}
    owners = {}
    for tname, cols in schema.items():
        if tname.lower() in in_query:
            for c in cols:
                owners.setdefault(c.lower(), []).append(tname)
    cands = [i for i in range(len(toks) - 2) if toks[i].type == "VAR" and toks[i + 1].type == "DOT"
             and toks[i + 2].type == "VAR" and len(owners.get(toks[i + 2].text.lower(), [])) >= 2
             and not (i > 0 and toks[i - 1].type == "DOT")]
    rng.shuffle(cands)
    out = []
    for i in cands[:1]:
        col = toks[i + 2].text
        out.append({"broken": sql[:toks[i].start] + sql[toks[i + 1].end + 1:],
                    "slots": {"col": col, "qualifier": toks[i].text, "tables": " and ".join(owners[col.lower()][:3])},
                    "expect": {1052}})
    return out


def _group_by_parts(sql, toks):
    if not is_simple_select(toks):
        return None
    clauses, eoq, tail = top_level_clauses(sql, toks)
    for typ, s, e in clauses:
        if typ == "GROUP_BY":
            kw = toks[[i for i, t in enumerate(toks) if t.start == s][0]]
            body = sql[kw.end + 1:e]
            return clauses, s, e, raw(sql, kw), clause_items(body), tail
    return None


def group_by_missing_column(sql, toks, schema, rng):
    gp = _group_by_parts(sql, toks)
    if not gp:
        return []
    clauses, s, e, kw, items, tail = gp
    if len(items) < 2:
        return []
    k = rng.randrange(len(items))
    removed = items[k]
    rest = items[:k] + items[k + 1:]
    broken = sql[:s] + kw + " " + ", ".join(rest) + (" " if sql[e:e + 1] not in ("", ";") else "") + sql[e:].lstrip()
    return [{"broken": broken, "slots": {"col": removed, "group_items": ", ".join(items)}, "expect": {1055}}]


def missing_group_by(sql, toks, schema, rng):
    gp = _group_by_parts(sql, toks)
    if not gp:
        return []
    clauses, s, e, kw, items, tail = gp
    if len(items) != 1 or any(c[0] == "HAVING" for c in clauses):
        return []
    broken = sql[:s].rstrip() + (" " + sql[e:].lstrip() if sql[e:].strip() not in ("", ";") else sql[e:].strip())
    return [{"broken": broken, "slots": {"col": items[0]}, "expect": {1140}}]


def aggregate_in_where(sql, toks, schema, rng):
    if not is_simple_select(toks):
        return []
    clauses, eoq, tail = top_level_clauses(sql, toks)
    ctypes = [c[0] for c in clauses]
    if "HAVING" not in ctypes or "GROUP_BY" not in ctypes or len(set(ctypes)) != len(ctypes):
        return []
    texts = {typ: sql[s:e].strip() for typ, s, e in clauses}
    cond = texts["HAVING"].split(None, 1)[1] if len(texts["HAVING"].split(None, 1)) > 1 else ""
    if not cond:
        return []
    prefix = sql[:clauses[0][1]].rstrip()
    new = []
    if "WHERE" in texts:
        new.append(texts["WHERE"] + " AND " + cond)
    else:
        new.append("WHERE " + cond)
    for typ in ctypes:
        if typ in ("WHERE", "HAVING"):
            continue
        new.append(texts[typ])
    broken = prefix + " " + " ".join(new) + tail
    return [{"broken": broken, "slots": {"cond": cond}, "expect": {1111}}]


def subquery_multiple_rows(sql, toks, schema, rng):
    out = []
    for i in range(len(toks) - 2):
        if toks[i].type == "IN" and toks[i + 1].type == "L_PAREN" and toks[i + 2].type == "SELECT":
            if i > 0 and toks[i - 1].type == "NOT":
                out.append({"broken": replace_span(sql, toks[i - 1].start, toks[i].end, "!="),
                            "slots": {"op": "!=", "good_op": "NOT IN"}, "expect": {1242}})
            else:
                out.append({"broken": replace_span(sql, toks[i].start, toks[i].end, "="),
                            "slots": {"op": "=", "good_op": "IN"}, "expect": {1242}})
    rng.shuffle(out)
    return out[:1]


def subquery_multiple_columns(sql, toks, schema, rng):
    lower_schema = {t.lower(): cols for t, cols in schema.items()}
    for i in range(len(toks) - 4):
        if toks[i].type == "IN" and toks[i + 1].type == "L_PAREN" and toks[i + 2].type == "SELECT":
            j = i + 3
            if toks[j].type == "DISTINCT":
                j += 1
            if j + 2 < len(toks) and toks[j].type == "VAR" and toks[j + 1].type == "FROM" and toks[j + 2].type == "VAR":
                cols = lower_schema.get(toks[j + 2].text.lower())
                if not cols:
                    continue
                others = [c for c in cols if c.lower() != toks[j].text.lower()]
                if not others:
                    continue
                extra = rng.choice(others)
                return [{"broken": sql[:toks[j].end + 1] + f", {extra}" + sql[toks[j].end + 1:],
                         "slots": {"col": toks[j].text, "extra": extra}, "expect": {1241}}]
    return []


def derived_table_alias(sql, toks, schema, rng):
    pm = paren_match(toks)
    for i in range(1, len(toks) - 1):
        if toks[i].type == "L_PAREN" and toks[i - 1].type in ("FROM", "JOIN") and toks[i + 1].type == "SELECT" and i in pm:
            j = pm[i]
            k = j + 1
            if k < len(toks) and toks[k].type == "ALIAS":
                k += 1
            if k < len(toks) and toks[k].type == "VAR":
                return [{"broken": sql[:toks[j].end + 1] + sql[toks[k].end + 1:],
                         "slots": {"alias": toks[k].text}, "expect": {1248}}]
    return []


def insert_value_count(sql, toks, schema, rng):
    if not toks or toks[0].type != "INSERT":
        return []
    pm = paren_match(toks)
    vi = next((i for i, t in enumerate(toks) if t.type == "VALUES"), None)
    if vi is None or vi + 1 >= len(toks) or toks[vi + 1].type != "L_PAREN":
        return []
    out = []
    # drop the last value of the first row
    l = vi + 1
    r = pm.get(l)
    if r is not None:
        vals = clause_items(sql[toks[l].end + 1:toks[r].start])
        if len(vals) >= 2:
            body = ", ".join(vals[:-1])
            out.append({"broken": sql[:toks[l].end + 1] + body + sql[toks[r].start:],
                        "slots": {"n_cols": len(vals), "n_vals": len(vals) - 1, "missing": vals[-1], "kind": "value"},
                        "expect": {1136}})
    # drop the last column from the column list
    if vi >= 2 and toks[vi - 1].type == "R_PAREN" and (vi - 1) in pm:
        cl, cr = pm[vi - 1], vi - 1
        cols = clause_items(sql[toks[cl].end + 1:toks[cr].start])
        if len(cols) >= 2:
            out.append({"broken": sql[:toks[cl].end + 1] + ", ".join(cols[:-1]) + sql[toks[cr].start:],
                        "slots": {"n_cols": len(cols) - 1, "n_vals": len(cols), "missing": cols[-1], "kind": "column"},
                        "expect": {1136}})
    rng.shuffle(out)
    return out[:1]


def union_column_count(sql, toks, schema, rng):
    d = depths(toks)
    pm = paren_match(toks)
    for i, t in enumerate(toks):
        if t.type == "UNION":
            j = i + 1
            if j < len(toks) and toks[j].type in ("ALL", "DISTINCT"):
                j += 1
            if j >= len(toks) or toks[j].type != "SELECT":
                continue
            fi = next((k for k in range(j + 1, len(toks)) if toks[k].type == "FROM" and d[k] == d[j]), None)
            if fi is None:
                continue
            commas = [k for k in range(j + 1, fi) if toks[k].type == "COMMA" and d[k] == d[j]]
            if not commas:
                continue
            c = commas[-1]
            removed = sql[toks[c + 1].start:toks[fi - 1].end + 1]
            broken = sql[:toks[c].start] + sql[toks[fi - 1].end + 1:]
            return [{"broken": broken, "slots": {"removed": removed}, "expect": {1222}}]
    return []


def duplicate_alias(sql, toks, schema, rng):
    decls = [(ti, ai) for ti, ai in table_decls(toks) if ai is not None]
    if len(decls) < 2:
        return []
    (t1, a1), (t2, a2) = decls[0], decls[1]
    if toks[a1].text.lower() == toks[a2].text.lower():
        return []
    return [{"broken": replace_span(sql, toks[a2].start, toks[a2].end, toks[a1].text),
             "slots": {"alias": toks[a1].text, "t1": toks[t1].text, "t2": toks[t2].text, "orig_alias": toks[a2].text},
             "expect": {1066}}]


def quoted_identifier(sql, toks, schema, rng):
    decls = [i for i, _ in table_decls(toks) if toks[i - 1].type == "FROM"]
    if not decls:
        return []
    t = toks[rng.choice(decls)]
    return [{"broken": replace_span(sql, t.start, t.end, f"'{t.text}'"), "slots": {"name": t.text}, "expect": {1064}}]


def unquoted_string(sql, toks, schema, rng):
    names = all_names(schema)
    cands = []
    for i, t in enumerate(toks):
        if t.type != "STRING" or i == 0:
            continue
        r = raw(sql, t)
        if r[0] not in "'\"" or not re.fullmatch(r"[A-Za-z][A-Za-z]{2,}", t.text):
            continue
        if t.text.lower() in names or t.text.lower() in MYSQL_RESERVED:
            continue
        if toks[i - 1].type in ("EQ", "NEQ", "COMMA", "L_PAREN"):
            cands.append(t)
    rng.shuffle(cands)
    return [{"broken": replace_span(sql, t.start, t.end, t.text), "slots": {"literal": t.text, "quoted": f"'{t.text}'"},
             "expect": {1054}} for t in cands[:1]]


# ----------------------------------------------------------------------------- registry

INJECTORS = {
    "keyword_typo": keyword_typo,
    "missing_keyword": missing_keyword,
    "missing_comma": missing_comma,
    "trailing_comma": trailing_comma,
    "unbalanced_parentheses": unbalanced_parens,
    "unclosed_quote": unclosed_quote,
    "clause_order": clause_order,
    "reserved_word_identifier": reserved_word_identifier,
    "dialect_mismatch": dialect_mismatch,
    "unknown_column": unknown_column,
    "unknown_table": unknown_table,
    "ambiguous_column": ambiguous_column,
    "group_by_missing_column": group_by_missing_column,
    "missing_group_by": missing_group_by,
    "aggregate_in_where": aggregate_in_where,
    "subquery_multiple_rows": subquery_multiple_rows,
    "subquery_multiple_columns": subquery_multiple_columns,
    "derived_table_alias": derived_table_alias,
    "insert_value_count": insert_value_count,
    "union_column_count": union_column_count,
    "duplicate_alias": duplicate_alias,
    "quoted_identifier": quoted_identifier,
    "unquoted_string": unquoted_string,
}

# Types that only need the schema (no data), so empty-table sources (sql-create-context) can feed them.
SCHEMA_ONLY_TYPES = {"keyword_typo", "missing_keyword", "missing_comma", "trailing_comma", "unbalanced_parentheses",
                     "unclosed_quote", "clause_order", "unknown_column", "unknown_table", "ambiguous_column",
                     "quoted_identifier", "unquoted_string", "dialect_mismatch", "group_by_missing_column",
                     "missing_group_by", "aggregate_in_where", "duplicate_alias", "reserved_word_identifier"}
