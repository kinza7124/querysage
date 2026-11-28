"""Guards for the parts of QuerySage that break silently.

The model only works with the exact prompt it was trained on, and that prompt lives in three
places (dataset pipeline, FastAPI backend, in-browser engine). These tests fail if they drift,
and they check the answer parser, the safety filter and the published dataset.
"""
import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "dataset" / "pipeline"))
sys.path.insert(0, str(ROOT / "app" / "backend"))

import prompt as pipeline  # noqa: E402
import main as backend  # noqa: E402

DATA = ROOT / "dataset" / "querysage-mysql-debug" / "data"
BROWSER_ENGINE = ROOT / "app" / "frontend" / "src" / "lib" / "browserEngine.ts"


def ts_string_constant(source: str, name: str) -> str:
    """Evaluate a TypeScript `const NAME = 'a' + "b" + ...` made only of string literals."""
    m = re.search(rf"const {name} =\s*((?:\s*(?:'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\")\s*\+?)+)", source)
    assert m, f"{name} not found"
    parts = re.findall(r"'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\"", m.group(1))
    return "".join(a or b for a, b in parts)


# ----------------------------------------------------------------------------- prompt consistency

def test_backend_prompt_matches_training_prompt():
    assert backend.SYSTEM_PROMPT == pipeline.SYSTEM_PROMPT


def test_browser_prompt_matches_training_prompt():
    assert ts_string_constant(BROWSER_ENGINE.read_text(encoding="utf-8"), "SYSTEM_PROMPT") == pipeline.SYSTEM_PROMPT


@pytest.mark.parametrize("error", [None, "ERROR 1111 (HY000): Invalid use of group function"])
def test_user_message_format_matches_training(error):
    schema, query = "CREATE TABLE t (id INT);", "SELECT id FROM t;"
    assert backend.build_user_message(schema, query, error) == pipeline.build_user_message(schema, query, error)


# ----------------------------------------------------------------------------- answer parsing

def test_parse_answer_accepts_raw_newlines_in_fixed_query():
    raw = '{"error_type": "aggregate_in_where", "cause": "c", "fixed_query": "SELECT a\nFROM t\nGROUP BY a;", "explanation": "e"}'
    ans = backend.parse_answer(raw)
    assert ans and ans["fixed_query"] == "SELECT a\nFROM t\nGROUP BY a;"


def test_parse_answer_strips_think_block_and_code_fence():
    raw = '<think>\n\n</think>\n```json\n{"error_type": "no_error", "cause": "", "fixed_query": "SELECT 1;", "explanation": ""}\n```'
    assert backend.parse_answer(raw)["error_type"] == "no_error"


def test_parse_answer_rejects_non_json():
    assert backend.parse_answer("I think the query is fine.") is None


# ----------------------------------------------------------------------------- safety filter

@pytest.mark.parametrize("sql", ["DROP TABLE film", "  alter table x add c int", "TRUNCATE rental", "CREATE TABLE z (a int)",
                                 "GRANT ALL ON *.* TO u", "SET GLOBAL sql_mode=''", "use sakila"])
def test_schema_changing_statements_are_blocked(sql):
    assert backend.BLOCKED.match(sql)


@pytest.mark.parametrize("sql", ["SELECT * FROM film", "UPDATE film SET title='x' WHERE film_id=1",
                                 "DELETE FROM rental WHERE rental_id=1", "INSERT INTO category (name) VALUES ('x')",
                                 "SELECT created_at FROM t"])
def test_data_queries_are_allowed(sql):
    assert not backend.BLOCKED.match(sql)


def test_fuzzy_table_match_ignores_keywords():
    # COUNT must not pull in a `country` table; a typo in a table position should still match.
    tables = {"country": [], "film": [], "rental": []}
    assert backend.relevant_tables(tables, "SELECT COUNT(*) FROM rental") == ["rental"]
    assert "film" in backend.relevant_tables(tables, "SELECT title FROM films")


# ----------------------------------------------------------------------------- published dataset

EXPECTED = {"train": 7940, "validation": 447, "test": 736, "test_real": 55}


@pytest.mark.parametrize("split,count", EXPECTED.items())
def test_dataset_split_is_complete_and_well_formed(split, count):
    rows = [json.loads(line) for line in (DATA / f"{split}.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    assert len(rows) == count
    for r in rows:
        roles = [m["role"] for m in r["messages"]]
        assert roles == ["system", "user", "assistant"]
        assert r["messages"][0]["content"] == pipeline.SYSTEM_PROMPT
        answer = json.loads(r["messages"][2]["content"])
        assert set(answer) == {"error_type", "cause", "fixed_query", "explanation"}


def test_test_data_is_held_out():
    """Gretel queries are split by domain; Spider/WikiSQL queries (one catch-all domain) are split by schema."""
    def rows(split):
        lines = (DATA / f"{split}.jsonl").read_text(encoding="utf-8").splitlines()
        return [json.loads(line) for line in lines if line.strip()]
    train, test = rows("train"), rows("test")
    gretel = lambda rs: {r["domain"] for r in rs if r["domain"] != "spider/wikisql"}  # noqa: E731
    spider = lambda rs: {r["schema"].strip() for r in rs if r["domain"] == "spider/wikisql"}  # noqa: E731
    assert not gretel(train) & gretel(test)
    assert not spider(train) & spider(test)
    assert not {r["source_id"] for r in train} & {r["source_id"] for r in test}


# ----------------------------------------------------------------------------- hosted Live-database function

def _load_hosted_api():
    import importlib.util
    spec = importlib.util.spec_from_file_location("hosted_api", ROOT / "app" / "frontend" / "api" / "index.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


hosted = _load_hosted_api()


def test_hosted_function_has_the_same_safety_rules_as_the_backend():
    assert hosted.BLOCKED.pattern == backend.BLOCKED.pattern
    assert hosted.BLOCKED.flags == backend.BLOCKED.flags
    assert hosted.MAX_ROWS == backend.MAX_ROWS
    assert hosted.SQLSTATE == backend.SQLSTATE


def test_hosted_function_builds_the_same_schema_context():
    cols = {"film": [{"name": "film_id", "type": "SMALLINT", "key": "PRI", "view": False},
                     {"name": "title", "type": "VARCHAR(128)", "key": "", "view": False}],
            "country": [{"name": "country_id", "type": "SMALLINT", "key": "PRI", "view": False}]}
    sql = "SELECT COUNT(*) FROM films"
    assert hosted.relevant_tables(cols, sql) == backend.relevant_tables(cols, sql)
    assert hosted.create_statement("film", cols["film"]) == backend.create_statement("film", cols["film"])


def test_hosted_function_only_allows_the_demo_database():
    from fastapi import HTTPException
    assert hosted.check_db_name("sakila") == "sakila"
    for bad in ("mysql", "information_schema", "sakila; DROP", ""):
        with pytest.raises(HTTPException):
            hosted.check_db_name(bad)


def test_hosted_function_blocks_ddl_without_touching_the_database():
    out = hosted.execute("sakila", "DROP TABLE film")
    assert out["ok"] is False and out["blocked"] is True
