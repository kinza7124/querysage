"""Prompt format shared by dataset building, training, evaluation and the app backend.

Keep this file the single source of truth: if the prompt changes, rebuild the dataset.
"""
import json

SYSTEM_PROMPT = (
    "You are QuerySage, a MySQL 8 debugging assistant. Given a database schema, a SQL query "
    "and optionally the MySQL error it produced, find the bug, fix it with the smallest "
    "possible change, and explain the fix. Respond ONLY with a JSON object with the keys "
    '"error_type", "cause", "fixed_query" and "explanation". If the query is already '
    'correct, use "error_type": "no_error" and return the query unchanged.'
)

OUTPUT_KEYS = ("error_type", "cause", "fixed_query", "explanation")

# SQLSTATE for the error codes the dataset produces (pymysql only exposes errno + message).
SQLSTATE = {
    1052: "23000", 1054: "42S22", 1055: "42000", 1064: "42000", 1066: "42000",
    1111: "HY000", 1136: "21S01", 1140: "42000", 1146: "42S02", 1222: "21000",
    1241: "21000", 1242: "21000", 1248: "42000", 1305: "42000", 1582: "42000",
}

# Different tools print MySQL errors differently; train on all of them.
ERROR_FORMATS = {
    "cli": "ERROR {code} ({state}): {msg}",                 # mysql command line client
    "workbench": "Error Code: {code}. {msg}",               # MySQL Workbench
    "driver": "({code}, \"{msg}\")",                         # Python drivers (pymysql / mysqlclient)
}


def format_error(code: int, msg: str, style: str = "cli") -> str:
    return ERROR_FORMATS[style].format(code=code, state=SQLSTATE.get(code, "HY000"), msg=msg)


def build_user_message(schema: str, query: str, error: str | None = None) -> str:
    parts = ["### Schema", schema.strip(), "", "### Query", query.strip()]
    if error:
        parts += ["", "### Error", error.strip()]
    return "\n".join(parts)


def build_assistant_message(error_type: str, cause: str, fixed_query: str, explanation: str) -> str:
    return json.dumps(
        {"error_type": error_type, "cause": cause, "fixed_query": fixed_query, "explanation": explanation},
        ensure_ascii=False,
        indent=None,
    )


def build_messages(schema, query, error, answer: dict | None = None):
    msgs = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": build_user_message(schema, query, error)},
    ]
    if answer is not None:
        msgs.append({"role": "assistant", "content": build_assistant_message(**answer)})
    return msgs
