"""SQL helpers: statement splitting, tokenizing with character spans, schema extraction."""
import re
from dataclasses import dataclass

import sqlglot
from sqlglot import exp
from sqlglot.dialects.mysql import MySQL

_DIALECT = MySQL()


@dataclass
class Tok:
    type: str   # sqlglot token type name, e.g. SELECT, VAR, STRING, COMMA
    text: str   # token text (without quotes for strings/identifiers)
    start: int  # inclusive char offset in the original sql
    end: int    # inclusive char offset

    @property
    def raw_len(self):
        return self.end - self.start + 1


def tokenize(sql: str) -> list[Tok] | None:
    try:
        return [Tok(t.token_type.name, t.text, t.start, t.end) for t in _DIALECT.tokenize(sql)]
    except Exception:
        return None


def replace_span(sql: str, start: int, end: int, new: str) -> str:
    """Replace sql[start:end+1] (inclusive end) with new."""
    return sql[:start] + new + sql[end + 1:]


def split_statements(sql: str) -> list[str]:
    """Split on semicolons that are outside quotes/backticks."""
    out, buf, quote = [], [], None
    i = 0
    while i < len(sql):
        ch = sql[i]
        if quote:
            buf.append(ch)
            if ch == "\\" and quote != "`" and i + 1 < len(sql):
                buf.append(sql[i + 1]); i += 2; continue
            if ch == quote:
                if i + 1 < len(sql) and sql[i + 1] == quote:  # doubled quote escape
                    buf.append(sql[i + 1]); i += 2; continue
                quote = None
        elif ch in ("'", '"', "`"):
            quote = ch; buf.append(ch)
        elif ch == ";":
            s = "".join(buf).strip()
            if s:
                out.append(s)
            buf = []
        else:
            buf.append(ch)
        i += 1
    s = "".join(buf).strip()
    if s:
        out.append(s)
    return out


_VARCHAR_NO_LEN = re.compile(r"\b(N?VARCHAR)\b(?!\s*\()", re.IGNORECASE)


def normalize_context_for_mysql(context: str) -> list[str]:
    """Make SQLite/generic DDL loadable on MySQL 8 where it is trivially fixable."""
    stmts = []
    for s in split_statements(context):
        if re.match(r"^\s*CREATE\s+TABLE", s, re.IGNORECASE):
            s = _VARCHAR_NO_LEN.sub(r"\1(255)", s)
        stmts.append(s)
    return stmts


def schema_only(stmts: list[str]) -> str:
    """The CREATE TABLE / CREATE VIEW statements, one per line - what the model sees as the schema."""
    creates = [s for s in stmts if re.match(r"^\s*CREATE\s+(TABLE|(OR\s+REPLACE\s+)?(\w+\s*=\s*\w+\s+)?VIEW)", s, re.IGNORECASE)]
    return "\n".join(re.sub(r"\s+", " ", c).strip() + ";" for c in creates)


def parse_schema(stmts: list[str]) -> dict[str, list[str]]:
    """table name -> list of column names (original case)."""
    tables: dict[str, list[str]] = {}
    for s in stmts:
        if not re.match(r"^\s*CREATE\s+TABLE", s, re.IGNORECASE):
            continue
        try:
            node = sqlglot.parse_one(s, read="mysql")
        except Exception:
            continue
        if not isinstance(node, exp.Create) or not isinstance(node.this, exp.Schema):
            continue
        tname = node.this.this.name
        cols = [c.name for c in node.this.expressions if isinstance(c, exp.ColumnDef)]
        if tname and cols:
            tables[tname] = cols
    return tables


def paren_match(toks: list[Tok]) -> dict[int, int]:
    """index of L_PAREN -> index of matching R_PAREN (and reverse)."""
    stack, m = [], {}
    for i, t in enumerate(toks):
        if t.type == "L_PAREN":
            stack.append(i)
        elif t.type == "R_PAREN" and stack:
            j = stack.pop()
            m[j] = i
            m[i] = j
    return m


def depths(toks: list[Tok]) -> list[int]:
    d, out = 0, []
    for t in toks:
        if t.type == "R_PAREN":
            d -= 1
        out.append(d)
        if t.type == "L_PAREN":
            d += 1
    return out


def count_selects(toks: list[Tok]) -> int:
    return sum(1 for t in toks if t.type == "SELECT")
