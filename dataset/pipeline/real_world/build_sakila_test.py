"""Hand-written, realistic MySQL bugs on the Sakila sample database -> dataset/pipeline/work/processed/test_real.jsonl

Every case is checked on a real MySQL 8 server with Sakila loaded:
  * the fixed query must run without error
  * the broken query must fail, and its error code is recorded from MySQL (not typed by hand)
Sakila: https://dev.mysql.com/doc/sakila/en/  (New BSD license)
"""
import json
import os
import re
import sys

import pymysql

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from prompt import build_messages, format_error  # noqa: E402

PIPE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # dataset/pipeline

# (error_type, broken, fixed, cause, explanation)
CASES = [
    ("keyword_typo", "SELECT title, rental_rate FORM film WHERE rating = 'PG' ORDER BY rental_rate DESC LIMIT 10;",
     "SELECT title, rental_rate FROM film WHERE rating = 'PG' ORDER BY rental_rate DESC LIMIT 10;",
     "`FORM` is a typo for the keyword `FROM`, so MySQL cannot parse the statement.", "Corrected `FORM` to `FROM`."),
    ("keyword_typo", "SELECT c.first_name, c.last_name, SUM(p.amount) AS total FROM customer c JOIN payment p ON c.customer_id = p.customer_id GROUP BY c.customer_id ORDR BY total DESC LIMIT 5;",
     "SELECT c.first_name, c.last_name, SUM(p.amount) AS total FROM customer c JOIN payment p ON c.customer_id = p.customer_id GROUP BY c.customer_id ORDER BY total DESC LIMIT 5;",
     "`ORDR BY` is a misspelling of `ORDER BY`.", "Fixed the typo `ORDR` → `ORDER`."),
    ("keyword_typo", "SELCT COUNT(*) FROM rental WHERE return_date IS NULL;",
     "SELECT COUNT(*) FROM rental WHERE return_date IS NULL;",
     "The statement starts with `SELCT`, a typo for `SELECT`.", "Corrected `SELCT` to `SELECT`."),
    ("missing_keyword", "SELECT rating, COUNT(*) FROM film GROUP rating;",
     "SELECT rating, COUNT(*) FROM film GROUP BY rating;",
     "`GROUP` must be followed by `BY`; the keyword `BY` is missing.", "Changed `GROUP rating` to `GROUP BY rating`."),
    ("missing_keyword", "SELECT f.title, l.name FROM film f JOIN language l f.language_id = l.language_id;",
     "SELECT f.title, l.name FROM film f JOIN language l ON f.language_id = l.language_id;",
     "The JOIN condition is missing the `ON` keyword.", "Added `ON` before the join condition."),
    ("missing_keyword", "UPDATE film rental_rate = 0.99 WHERE film_id = 1;",
     "UPDATE film SET rental_rate = 0.99 WHERE film_id = 1;",
     "An UPDATE statement needs `SET` before the column assignments.", "Added the missing `SET` keyword."),
    ("missing_comma", "SELECT first_name last_name email FROM customer WHERE active = 1;",
     "SELECT first_name, last_name, email FROM customer WHERE active = 1;",
     "The columns in the SELECT list are not separated by commas.", "Added commas between `first_name`, `last_name` and `email`."),
    ("missing_comma", "SELECT title, length rental_rate replacement_cost FROM film;",
     "SELECT title, length, rental_rate, replacement_cost FROM film;",
     "Commas are missing between `length`, `rental_rate` and `replacement_cost`.", "Inserted the missing commas in the column list."),
    ("trailing_comma", "SELECT film_id, title, description, FROM film WHERE length > 120;",
     "SELECT film_id, title, description FROM film WHERE length > 120;",
     "There is a trailing comma after `description`, right before FROM.", "Removed the comma after the last column."),
    ("trailing_comma", "INSERT INTO actor (first_name, last_name,) VALUES ('TOM', 'HANKS');",
     "INSERT INTO actor (first_name, last_name) VALUES ('TOM', 'HANKS');",
     "The INSERT column list ends with a comma, leaving an empty column name.", "Removed the trailing comma after `last_name`."),
    ("unbalanced_parentheses", "SELECT customer_id, ROUND(AVG(amount, 2) AS avg_payment FROM payment GROUP BY customer_id;",
     "SELECT customer_id, ROUND(AVG(amount), 2) AS avg_payment FROM payment GROUP BY customer_id;",
     "`AVG(amount` is never closed, so `2` ends up inside AVG and ROUND is left unclosed.", "Closed AVG before the second ROUND argument: `ROUND(AVG(amount), 2)`."),
    ("unbalanced_parentheses", "SELECT title FROM film WHERE film_id IN (SELECT film_id FROM film_category WHERE category_id = 5;",
     "SELECT title FROM film WHERE film_id IN (SELECT film_id FROM film_category WHERE category_id = 5);",
     "The subquery opened with `(` is never closed.", "Added the closing parenthesis after the subquery."),
    ("unclosed_quote", "SELECT * FROM customer WHERE last_name = 'SMITH;",
     "SELECT * FROM customer WHERE last_name = 'SMITH';",
     "The string 'SMITH is missing its closing quote.", "Closed the string literal: 'SMITH'."),
    ("unclosed_quote", "SELECT title FROM film WHERE description LIKE '%Drama%;",
     "SELECT title FROM film WHERE description LIKE '%Drama%';",
     "The LIKE pattern '%Drama% is never closed with a quote.", "Added the closing quote to the pattern."),
    ("clause_order", "SELECT rating, AVG(length) FROM film GROUP BY rating WHERE rental_rate > 2;",
     "SELECT rating, AVG(length) FROM film WHERE rental_rate > 2 GROUP BY rating;",
     "WHERE is placed after GROUP BY; in MySQL WHERE must come before GROUP BY.", "Moved the WHERE clause before GROUP BY."),
    ("clause_order", "SELECT title, length FROM film LIMIT 10 ORDER BY length DESC;",
     "SELECT title, length FROM film ORDER BY length DESC LIMIT 10;",
     "LIMIT must be the last clause; ORDER BY cannot follow it.", "Put ORDER BY before LIMIT."),
    ("reserved_word_identifier", "SELECT customer_id, COUNT(*) AS rank FROM rental GROUP BY customer_id ORDER BY rank DESC LIMIT 10;",
     "SELECT customer_id, COUNT(*) AS `rank` FROM rental GROUP BY customer_id ORDER BY `rank` DESC LIMIT 10;",
     "`rank` is a reserved word in MySQL 8 (window function RANK), so it cannot be used unquoted as an alias.", "Quoted the alias with backticks: `rank`."),
    ("reserved_word_identifier", "SELECT title, RANK() OVER (ORDER BY length DESC) AS rank FROM film LIMIT 5;",
     "SELECT title, RANK() OVER (ORDER BY length DESC) AS `rank` FROM film LIMIT 5;",
     "The alias `rank` is a MySQL 8 reserved word.", "Wrapped the alias in backticks."),
    ("dialect_mismatch", "SELECT TOP 10 title, rental_rate FROM film ORDER BY rental_rate DESC;",
     "SELECT title, rental_rate FROM film ORDER BY rental_rate DESC LIMIT 10;",
     "`TOP 10` is SQL Server syntax; MySQL does not support TOP.", "Removed TOP 10 and added LIMIT 10 at the end."),
    ("dialect_mismatch", "SELECT first_name, last_name FROM actor WHERE last_name ILIKE 'gu%';",
     "SELECT first_name, last_name FROM actor WHERE last_name LIKE 'gu%';",
     "`ILIKE` is PostgreSQL-only; MySQL has no ILIKE operator.", "Used LIKE, which is case-insensitive with MySQL's default collation."),
    ("dialect_mismatch", "SELECT rental_id FROM rental WHERE return_date IS NULL AND rental_date < DATE_SUB(GETDATE(), INTERVAL 7 DAY);",
     "SELECT rental_id FROM rental WHERE return_date IS NULL AND rental_date < DATE_SUB(NOW(), INTERVAL 7 DAY);",
     "`GETDATE()` is a SQL Server function and does not exist in MySQL.", "Replaced GETDATE() with NOW()."),
    ("dialect_mismatch", "SELECT title, LEN(description) AS desc_len FROM film ORDER BY desc_len DESC LIMIT 5;",
     "SELECT title, LENGTH(description) AS desc_len FROM film ORDER BY desc_len DESC LIMIT 5;",
     "`LEN()` is SQL Server; MySQL uses LENGTH() or CHAR_LENGTH().", "Replaced LEN with LENGTH."),
    ("dialect_mismatch", "SELECT rental_id, ISNULL(return_date, 'not returned') AS returned FROM rental LIMIT 20;",
     "SELECT rental_id, IFNULL(return_date, 'not returned') AS returned FROM rental LIMIT 20;",
     "MySQL's ISNULL() takes one argument; the two-argument form is SQL Server.", "Used IFNULL(a, b) instead."),
    ("dialect_mismatch", "SELECT title, rental_rate::int AS rate FROM film;",
     "SELECT title, CAST(rental_rate AS SIGNED) AS rate FROM film;",
     "The `::` cast is PostgreSQL syntax and is not valid in MySQL.", "Used CAST(rental_rate AS SIGNED)."),
    ("dialect_mismatch", "SELECT rental_id, DATEDIFF(day, rental_date, return_date) AS days FROM rental WHERE return_date IS NOT NULL;",
     "SELECT rental_id, DATEDIFF(return_date, rental_date) AS days FROM rental WHERE return_date IS NOT NULL;",
     "DATEDIFF(unit, start, end) is SQL Server syntax; MySQL's DATEDIFF takes two dates and returns days.", "Rewrote it as DATEDIFF(return_date, rental_date)."),
    ("unknown_column", "SELECT title, release_date FROM film WHERE rating = 'R';",
     "SELECT title, release_year FROM film WHERE rating = 'R';",
     "Table `film` has no column `release_date`; the column is `release_year`.", "Replaced release_date with release_year."),
    ("unknown_column", "SELECT customer_id, SUM(amount) FROM payment WHERE payment_data >= '2005-07-01' GROUP BY customer_id;",
     "SELECT customer_id, SUM(amount) FROM payment WHERE payment_date >= '2005-07-01' GROUP BY customer_id;",
     "`payment_data` is a typo; the column is `payment_date`.", "Corrected the column name to payment_date."),
    ("unknown_column", "SELECT c.name, COUNT(*) FROM category c JOIN film_category fc ON c.id = fc.category_id GROUP BY c.name;",
     "SELECT c.name, COUNT(*) FROM category c JOIN film_category fc ON c.category_id = fc.category_id GROUP BY c.name;",
     "`category` has no `id` column; its key is `category_id`.", "Used c.category_id in the join condition."),
    ("unknown_table", "SELECT COUNT(*) FROM films WHERE length > 150;",
     "SELECT COUNT(*) FROM film WHERE length > 150;",
     "There is no table `films`; the table is named `film`.", "Changed films to film."),
    ("unknown_table", "SELECT a.first_name, f.title FROM actor a JOIN film_actors fa ON a.actor_id = fa.actor_id JOIN film f ON fa.film_id = f.film_id LIMIT 10;",
     "SELECT a.first_name, f.title FROM actor a JOIN film_actor fa ON a.actor_id = fa.actor_id JOIN film f ON fa.film_id = f.film_id LIMIT 10;",
     "Table `film_actors` does not exist; the link table is `film_actor`.", "Corrected the table name to film_actor."),
    ("ambiguous_column", "SELECT film_id, title FROM film f JOIN inventory i ON f.film_id = i.film_id WHERE i.store_id = 1;",
     "SELECT f.film_id, title FROM film f JOIN inventory i ON f.film_id = i.film_id WHERE i.store_id = 1;",
     "`film_id` exists in both `film` and `inventory`, so the unqualified column is ambiguous.", "Qualified it as f.film_id."),
    ("ambiguous_column", "SELECT c.first_name, c.last_name, p.amount FROM customer c JOIN payment p ON c.customer_id = p.customer_id ORDER BY customer_id;",
     "SELECT c.first_name, c.last_name, p.amount FROM customer c JOIN payment p ON c.customer_id = p.customer_id ORDER BY c.customer_id;",
     "`customer_id` in ORDER BY is ambiguous: both customer and payment have it.", "Qualified it as c.customer_id."),
    ("group_by_missing_column", "SELECT c.name, f.rating, COUNT(*) AS films FROM category c JOIN film_category fc ON c.category_id = fc.category_id JOIN film f ON fc.film_id = f.film_id GROUP BY c.name;",
     "SELECT c.name, f.rating, COUNT(*) AS films FROM category c JOIN film_category fc ON c.category_id = fc.category_id JOIN film f ON fc.film_id = f.film_id GROUP BY c.name, f.rating;",
     "`f.rating` is selected but not in GROUP BY, which ONLY_FULL_GROUP_BY rejects.", "Added f.rating to GROUP BY."),
    ("group_by_missing_column", "SELECT store_id, active, COUNT(*) FROM customer GROUP BY store_id;",
     "SELECT store_id, active, COUNT(*) FROM customer GROUP BY store_id, active;",
     "`active` is selected without being grouped or aggregated.", "Grouped by both store_id and active."),
    ("missing_group_by", "SELECT rating, AVG(rental_rate) FROM film;",
     "SELECT rating, AVG(rental_rate) FROM film GROUP BY rating;",
     "The query selects `rating` next to AVG() but has no GROUP BY.", "Added GROUP BY rating."),
    ("missing_group_by", "SELECT staff_id, SUM(amount) AS revenue FROM payment;",
     "SELECT staff_id, SUM(amount) AS revenue FROM payment GROUP BY staff_id;",
     "`staff_id` is not aggregated and there is no GROUP BY clause.", "Added GROUP BY staff_id."),
    ("aggregate_in_where", "SELECT customer_id, COUNT(*) AS rentals FROM rental WHERE COUNT(*) > 40 GROUP BY customer_id;",
     "SELECT customer_id, COUNT(*) AS rentals FROM rental GROUP BY customer_id HAVING COUNT(*) > 40;",
     "COUNT(*) is used in WHERE, but aggregates are only allowed in HAVING.", "Moved the condition to HAVING."),
    ("aggregate_in_where", "SELECT film_id FROM inventory WHERE store_id = 2 AND COUNT(*) >= 4 GROUP BY film_id;",
     "SELECT film_id FROM inventory WHERE store_id = 2 GROUP BY film_id HAVING COUNT(*) >= 4;",
     "The aggregate condition COUNT(*) >= 4 is in WHERE.", "Kept store_id = 2 in WHERE and moved COUNT(*) >= 4 to HAVING."),
    ("subquery_multiple_rows", "SELECT title FROM film WHERE film_id = (SELECT film_id FROM film_actor WHERE actor_id = 1);",
     "SELECT title FROM film WHERE film_id IN (SELECT film_id FROM film_actor WHERE actor_id = 1);",
     "The subquery returns many film_ids, but `=` expects one value.", "Replaced = with IN."),
    ("subquery_multiple_rows", "SELECT first_name, last_name FROM customer WHERE address_id = (SELECT address_id FROM address WHERE district = 'California');",
     "SELECT first_name, last_name FROM customer WHERE address_id IN (SELECT address_id FROM address WHERE district = 'California');",
     "Several addresses are in California, so the subquery returns more than one row for `=`.", "Used IN instead of =."),
    ("subquery_multiple_columns", "SELECT title FROM film WHERE film_id IN (SELECT film_id, store_id FROM inventory WHERE store_id = 1);",
     "SELECT title FROM film WHERE film_id IN (SELECT film_id FROM inventory WHERE store_id = 1);",
     "The IN subquery returns two columns but is compared with one.", "Removed store_id from the subquery's SELECT list."),
    ("derived_table_alias", "SELECT AVG(cnt) FROM (SELECT customer_id, COUNT(*) AS cnt FROM rental GROUP BY customer_id);",
     "SELECT AVG(cnt) FROM (SELECT customer_id, COUNT(*) AS cnt FROM rental GROUP BY customer_id) AS per_customer;",
     "The subquery in FROM has no alias; MySQL requires one for every derived table.", "Added the alias `per_customer`."),
    ("insert_value_count", "INSERT INTO actor (first_name, last_name, last_update) VALUES ('PENELOPE', 'CRUZ');",
     "INSERT INTO actor (first_name, last_name) VALUES ('PENELOPE', 'CRUZ');",
     "Three columns are listed but only two values are given.", "Removed last_update from the column list (it has a default)."),
    ("insert_value_count", "INSERT INTO category (name) VALUES ('Anime', NOW());",
     "INSERT INTO category (name, last_update) VALUES ('Anime', NOW());",
     "One column is listed but two values are supplied.", "Added last_update to the column list."),
    ("union_column_count", "SELECT first_name, last_name FROM actor UNION SELECT first_name, last_name, email FROM customer;",
     "SELECT first_name, last_name FROM actor UNION SELECT first_name, last_name FROM customer;",
     "The first SELECT returns 2 columns, the second returns 3.", "Removed email so both sides of the UNION return two columns."),
    ("duplicate_alias", "SELECT f.title, c.name FROM film f JOIN film_category fc ON f.film_id = fc.film_id JOIN category f ON fc.category_id = c.category_id;",
     "SELECT f.title, c.name FROM film f JOIN film_category fc ON f.film_id = fc.film_id JOIN category c ON fc.category_id = c.category_id;",
     "Alias `f` is used for both film and category.", "Gave category its own alias `c`."),
    ("quoted_identifier", "SELECT * FROM 'customer' WHERE store_id = 1;",
     "SELECT * FROM customer WHERE store_id = 1;",
     "'customer' in single quotes is a string literal, not a table name.", "Removed the quotes (use backticks if quoting is needed)."),
    ("quoted_identifier", "SELECT COUNT(*) FROM 'rental' WHERE staff_id = 2;",
     "SELECT COUNT(*) FROM rental WHERE staff_id = 2;",
     "Table names cannot be in single quotes in MySQL.", "Wrote the table name without quotes."),
    ("unquoted_string", "SELECT title FROM film WHERE rating = PG;",
     "SELECT title FROM film WHERE rating = 'PG';",
     "PG is not quoted, so MySQL looks for a column named PG.", "Quoted the value: 'PG'."),
    ("unquoted_string", "SELECT first_name, last_name FROM customer WHERE last_name = Smith;",
     "SELECT first_name, last_name FROM customer WHERE last_name = 'Smith';",
     "The value Smith is unquoted and treated as a column name.", "Wrote it as the string 'Smith'."),
    ("no_error", "SELECT c.name AS category, COUNT(*) AS films FROM category c JOIN film_category fc ON c.category_id = fc.category_id GROUP BY c.name ORDER BY films DESC;",
     None, "No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
    ("no_error", "WITH totals AS (SELECT customer_id, SUM(amount) AS total FROM payment GROUP BY customer_id) SELECT customer_id, total FROM totals ORDER BY total DESC LIMIT 5;",
     None, "No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
    ("no_error", "SELECT title, length, RANK() OVER (ORDER BY length DESC) AS len_rank FROM film LIMIT 10;",
     None, "No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
    ("no_error", "UPDATE customer SET active = 0 WHERE customer_id = 5;",
     None, "No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
    ("no_error", "SELECT s.store_id, SUM(p.amount) AS revenue FROM payment p JOIN staff s ON p.staff_id = s.staff_id GROUP BY s.store_id;",
     None, "No error: the query is valid MySQL 8 for this schema.", "No changes are needed."),
]

TABLES = ["actor", "address", "category", "city", "country", "customer", "film", "film_actor", "film_category",
          "inventory", "language", "payment", "rental", "staff", "store"]


def compact_schema(cur, tables):
    lines = []
    for t in tables:
        cur.execute("SELECT column_name, column_type, column_key FROM information_schema.columns "
                    "WHERE table_schema='sakila' AND table_name=%s ORDER BY ordinal_position", (t,))
        cols = [f"{n} {typ.upper()}{' PRIMARY KEY' if key == 'PRI' and t not in ('film_actor', 'film_category') else ''}"
                for n, typ, key in cur.fetchall() if typ not in ("blob", "geometry")]
        lines.append(f"CREATE TABLE {t} ({', '.join(cols)});")
    return "\n".join(lines)


def main():
    conn = pymysql.connect(host="127.0.0.1", port=int(os.environ.get("QS_MYSQL_PORT", 3307)), user="root",
                           password=os.environ.get("QS_MYSQL_PASSWORD", ""), database="sakila", autocommit=False)
    cur = conn.cursor()
    out, problems = [], 0
    for k, (etype, broken, fixed, cause, expl) in enumerate(CASES):
        fixed = fixed or broken

        def run(sql):
            try:
                cur.execute(sql)
                if cur.description:
                    cur.fetchall()
                return 0, None
            except pymysql.MySQLError as e:
                return e.args[0], e.args[1]
            finally:
                conn.rollback()

        fcode, fmsg = run(fixed)
        bcode, bmsg = run(broken) if etype != "no_error" else (0, None)
        if fcode or (etype != "no_error" and not bcode):
            print(f"!! case {k} {etype}: fixed={fcode} {fmsg} broken={bcode}")
            problems += 1
            continue
        used = [t for t in TABLES if re.search(rf"\b{t}\b", fixed, re.I)]
        schema = compact_schema(cur, used)
        bmsg = bmsg.replace("sakila.", "shop_db.") if bmsg else None
        shown = format_error(bcode, bmsg, ["cli", "workbench", "driver"][k % 3]) if bcode else None
        answer = {"error_type": etype, "cause": cause, "fixed_query": fixed, "explanation": expl}
        out.append({
            "id": f"qs-real-{k:03d}", "split": "test_real", "source": "hand-written (Sakila)", "domain": "sakila",
            "error_type": etype, "error_code": bcode or None, "error_message": bmsg, "error_shown": bool(bcode),
            "schema": schema, "setup_sql": ["USE sakila"], "broken_query": broken, "fixed_query": fixed,
            "cause": cause, "explanation": expl, "messages": build_messages(schema, broken, shown, answer),
        })
        print(f"ok {k:02d} {etype:26s} {bcode or '-'}")
    path = os.path.join(PIPE, "work", "processed", "test_real.jsonl")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for r in out:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"wrote {len(out)} cases, {problems} problems -> {path}")


if __name__ == "__main__":
    main()
