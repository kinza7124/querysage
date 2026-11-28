"""Cause / explanation templates per error type. Filled with slots returned by the injectors.

Several paraphrases per type so the model learns the reasoning, not one fixed sentence.
"""
import random

T = {
    "keyword_typo": [
        ("The SQL keyword `{bad}` is misspelled, so MySQL cannot parse the statement.",
         "Corrected `{bad}` to `{good}`."),
        ("`{bad}` is not a MySQL keyword; it is a typo for `{good}`. MySQL reports a syntax error near it.",
         "Replaced the misspelled keyword `{bad}` with `{good}`."),
        ("MySQL hit a syntax error because `{good}` was written as `{bad}`.",
         "Fixed the typo: `{bad}` → `{good}`. The rest of the query is unchanged."),
    ],
    "missing_keyword": [
        ("The keyword `{missing}` is missing {where}, so the statement is not valid syntax.",
         "Added the missing `{missing}` keyword ({clause})."),
        ("The required keyword `{missing}` was left out {where}, which makes the statement a syntax error.",
         "Inserted the keyword `{missing}` where MySQL expects it."),
    ],
    "missing_comma": [
        ("A comma is missing between `{left}` and `{right}`, so MySQL cannot separate the two items and reports a syntax error.",
         "Added a comma between `{left}` and `{right}`."),
        ("Items in a list must be separated by commas; there is no comma between `{left}` and `{right}`.",
         "Inserted the missing comma after `{left}`."),
    ],
    "trailing_comma": [
        ("There is an extra comma after `{last}`, the last item before FROM. MySQL expects another expression after a comma.",
         "Removed the trailing comma after `{last}`."),
        ("The SELECT list ends with a comma (`{last},`), which leaves an empty item before FROM and causes a syntax error.",
         "Deleted the comma after the last selected expression `{last}`."),
    ],
    "unbalanced_parentheses": [
        ("The parentheses are unbalanced: the {which} parenthesis `{paren}` of `{expr}` is missing.",
         "Restored the {which} parenthesis so it reads `{expr}`."),
        ("`{expr}` is missing its {which} `{paren}`, so MySQL reaches an unexpected token and reports a syntax error.",
         "Added the missing `{paren}` to balance the parentheses."),
    ],
    "unclosed_quote": [
        ("The string literal {literal} is missing its closing quote, so MySQL reads the rest of the query as part of the string.",
         "Closed the string literal with a matching {quote} quote: {literal}."),
        ("An unterminated string: the value {literal} starts with a quote but never ends with one.",
         "Added the missing closing quote to {literal}."),
    ],
    "clause_order": [
        ("The clauses are in the wrong order: `{first}` must come before `{second}` in a MySQL SELECT statement.",
         "Moved the `{first}` clause before `{second}`. MySQL order is SELECT … FROM … WHERE … GROUP BY … HAVING … ORDER BY … LIMIT."),
        ("`{second}` appears before `{first}`, but MySQL requires `{first}` first, so the statement fails to parse.",
         "Reordered the clauses so `{first}` precedes `{second}`."),
    ],
    "reserved_word_identifier": [
        ("`{word}` is a reserved word in MySQL 8, so it cannot be used as a column or table name without quoting.",
         "Wrapped `{word}` in backticks so MySQL reads it as an identifier, not a keyword."),
        ("The identifier {word_upper} collides with a MySQL reserved keyword, which causes a syntax error.",
         "Quoted the reserved-word identifier `{word}` with backticks everywhere it is used."),
    ],
    "unknown_column": [
        ("Column `{bad}` does not exist. Table `{table}` has the columns: {columns}. The intended column is `{good}`.",
         "Replaced `{bad}` with the existing column `{good}`."),
        ("MySQL cannot find a column named `{bad}`. The schema defines `{good}` in `{table}` instead.",
         "Changed the column reference `{bad}` to `{good}`."),
    ],
    "unknown_table": [
        ("Table `{bad}` does not exist in this database. Available tables: {tables}. The intended table is `{good}`.",
         "Replaced the table name `{bad}` with `{good}`."),
        ("The query references a table `{bad}` that is not in the schema; the correct name is `{good}`.",
         "Fixed the table name to `{good}`."),
    ],
    "ambiguous_column": [
        ("Column `{col}` exists in more than one joined table ({tables}), so MySQL cannot tell which one is meant.",
         "Qualified the column with its table/alias: `{qualifier}.{col}`."),
        ("`{col}` is ambiguous because both {tables} have a column with that name.",
         "Prefixed the column with `{qualifier}.` to remove the ambiguity."),
    ],
    "group_by_missing_column": [
        ("With ONLY_FULL_GROUP_BY (the MySQL 8 default) every non-aggregated column in SELECT must appear in GROUP BY; `{col}` is selected but not grouped.",
         "Added `{col}` to the GROUP BY clause: GROUP BY {group_items}."),
        ("`{col}` is neither aggregated nor listed in GROUP BY, which MySQL 8 rejects under sql_mode=only_full_group_by.",
         "Included `{col}` in GROUP BY so each selected column is grouped or aggregated."),
    ],
    "missing_group_by": [
        ("The query mixes an aggregate function with the non-aggregated column `{col}` but has no GROUP BY clause, which MySQL 8 rejects under ONLY_FULL_GROUP_BY.",
         "Added `GROUP BY {col}` so the aggregate is computed per `{col}`."),
        ("Selecting `{col}` next to an aggregate requires grouping by it; the GROUP BY clause is missing.",
         "Added the missing GROUP BY {col} clause."),
    ],
    "aggregate_in_where": [
        ("An aggregate function is used in WHERE (`{cond}`). WHERE filters rows before grouping, so aggregates are not allowed there.",
         "Moved the aggregate condition `{cond}` from WHERE into a HAVING clause after GROUP BY."),
        ("`{cond}` uses an aggregate, which is invalid in a WHERE clause (\"Invalid use of group function\").",
         "Filtered the groups with HAVING {cond} instead of WHERE."),
    ],
    "subquery_multiple_rows": [
        ("The subquery returns more than one row, but it is compared with `{op}`, which needs exactly one value.",
         "Replaced `{op}` with `{good_op}` so the value is compared against every row the subquery returns."),
        ("A scalar comparison (`{op}`) is used with a subquery that can return several rows.",
         "Used `{good_op} (SELECT …)` instead of `{op} (SELECT …)`."),
    ],
    "subquery_multiple_columns": [
        ("The subquery used with IN selects two columns (`{col}`, `{extra}`), but IN compares against a single column.",
         "Removed `{extra}` so the subquery returns only `{col}`."),
        ("Operand should contain 1 column: the IN subquery must return exactly one column, but it returns `{col}` and `{extra}`.",
         "Kept only `{col}` in the subquery's SELECT list."),
    ],
    "derived_table_alias": [
        ("A subquery in the FROM clause (a derived table) has no alias, and MySQL requires every derived table to have one.",
         "Gave the derived table the alias `{alias}`."),
        ("MySQL reports that every derived table must have its own alias; the subquery in FROM is missing one.",
         "Added the alias `{alias}` after the closing parenthesis of the subquery."),
    ],
    "insert_value_count": [
        ("The INSERT lists {n_cols} column(s) but supplies {n_vals} value(s); the counts must match.",
         "Restored the missing {kind} `{missing}` so the number of columns and values match."),
        ("Column count doesn't match value count: each row in VALUES must have exactly one value per listed column.",
         "Added back `{missing}` so every row has as many values as there are columns."),
    ],
    "union_column_count": [
        ("The SELECT statements combined with UNION return different numbers of columns; UNION requires the same number in each.",
         "Added `{removed}` back to the second SELECT so both sides return the same number of columns."),
        ("Each branch of a UNION must select the same number of columns, but the second branch is missing one (`{removed}`).",
         "Restored `{removed}` in the second SELECT list."),
    ],
    "duplicate_alias": [
        ("The alias `{alias}` is used for two tables (`{t1}` and `{t2}`); table aliases must be unique within a query.",
         "Gave `{t2}` its own alias `{orig_alias}`."),
        ("Not unique table/alias: both `{t1}` and `{t2}` are aliased as `{alias}`.",
         "Renamed the alias of `{t2}` back to `{orig_alias}` so each table has a distinct alias."),
    ],
    "quoted_identifier": [
        ("The table name is wrapped in single quotes ('{name}'). In MySQL single quotes create string literals; identifiers use backticks or no quotes.",
         "Removed the single quotes around `{name}` (use backticks if quoting is needed)."),
        ("'{name}' is a string, not a table name, so MySQL reports a syntax error after FROM.",
         "Wrote the table name without single quotes: {name}."),
    ],
    "unquoted_string": [
        ("The text value {literal} is not in quotes, so MySQL treats it as a column name and cannot find it.",
         "Put the string value in single quotes: {quoted}."),
        ("`{literal}` is meant to be a string literal but is unquoted, so MySQL looks for a column called `{literal}`.",
         "Quoted the value as {quoted}."),
    ],
    "no_error": [
        ("No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
        ("The query is syntactically and semantically valid for the given schema.", "The query can be run as is."),
    ],
}

DIALECT = {
    "top": [("`TOP {n}` is SQL Server syntax; MySQL does not support TOP.",
             "Removed `TOP {n}` and added `LIMIT {n}` at the end of the query.")],
    "ilike": [("`ILIKE` is a PostgreSQL operator and does not exist in MySQL.",
               "Replaced `ILIKE` with `LIKE` (MySQL's default collations already compare case-insensitively).")],
    "len": [("`LEN()` is a SQL Server function; MySQL does not have it.",
             "Used MySQL's `{orig}()` instead of `LEN()`.")],
    "getdate": [("`GETDATE()` is a SQL Server function that does not exist in MySQL.",
                 "Replaced `GETDATE()` with MySQL's `{orig}`.")],
    "isnull": [("In MySQL `ISNULL(expr)` takes a single argument and only tests for NULL; the two-argument form is SQL Server syntax.",
                "Used `{orig}(a, b)` to return a fallback value when the first argument is NULL.")],
    "datepart": [("`DATEPART()` is SQL Server syntax; MySQL does not have this function.",
                  "Used MySQL's `{orig}(…)` instead of `DATEPART({unit}, …)`.")],
    "pg_interval": [("`INTERVAL '{n} …'` with the unit inside the quotes is PostgreSQL syntax; MySQL expects `INTERVAL {n} {unit}`.",
                     "Rewrote it in MySQL syntax: `{orig}`.")],
    "pg_cast": [("The `::` cast operator is PostgreSQL syntax and is not supported by MySQL.",
                 "Used `{orig}`, MySQL's CAST syntax.")],
    "datediff": [("`DATEDIFF(unit, start, end)` is SQL Server syntax; MySQL's DATEDIFF takes exactly two dates (end, start) and returns days.",
                  "Rewrote it as MySQL `{orig}`.")],
}


def render(error_type: str, slots: dict, rng: random.Random) -> tuple[str, str]:
    if error_type == "dialect_mismatch":
        cause, expl = rng.choice(DIALECT[slots["sub"]])
    else:
        cause, expl = rng.choice(T[error_type])
    return cause.format(**slots), expl.format(**slots)
