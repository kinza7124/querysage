/** Demo queries on MySQL's Sakila sample database. `schema` is used in Paste-schema mode. */
/** `error` is MySQL's real message for the query, prefilled in Paste-schema mode (Live mode captures it itself). */
export type Example = { title: string; hint: string; type: string; sql: string; schema: string; error?: string }

const FILM =
  "CREATE TABLE film (film_id SMALLINT UNSIGNED PRIMARY KEY, title VARCHAR(128), description TEXT, release_year YEAR, language_id TINYINT UNSIGNED, rental_duration TINYINT UNSIGNED, rental_rate DECIMAL(4,2), length SMALLINT UNSIGNED, replacement_cost DECIMAL(5,2), rating ENUM('G','PG','PG-13','R','NC-17'), last_update TIMESTAMP);"
const RENTAL =
  'CREATE TABLE rental (rental_id INT PRIMARY KEY, rental_date DATETIME, inventory_id MEDIUMINT UNSIGNED, customer_id SMALLINT UNSIGNED, return_date DATETIME, staff_id TINYINT UNSIGNED, last_update TIMESTAMP);'
const CUSTOMER =
  'CREATE TABLE customer (customer_id SMALLINT UNSIGNED PRIMARY KEY, store_id TINYINT UNSIGNED, first_name VARCHAR(45), last_name VARCHAR(45), email VARCHAR(50), address_id SMALLINT UNSIGNED, active TINYINT(1), create_date DATETIME, last_update TIMESTAMP);'
const FILM_ACTOR = 'CREATE TABLE film_actor (actor_id SMALLINT UNSIGNED, film_id SMALLINT UNSIGNED, last_update TIMESTAMP, PRIMARY KEY (actor_id, film_id));'
const PAYMENT =
  'CREATE TABLE payment (payment_id SMALLINT UNSIGNED PRIMARY KEY, customer_id SMALLINT UNSIGNED, staff_id TINYINT UNSIGNED, rental_id INT, amount DECIMAL(5,2), payment_date DATETIME, last_update TIMESTAMP);'

export const EXAMPLES: Example[] = [
  {
    title: 'Aggregate in WHERE',
    hint: 'Top renters',
    type: 'aggregate_in_where',
    sql: 'SELECT customer_id, COUNT(*) AS rentals\nFROM rental\nWHERE COUNT(*) > 40\nGROUP BY customer_id;',
    schema: RENTAL,
    error: 'ERROR 1111 (HY000): Invalid use of group function',
  },
  {
    title: 'SQL Server habit',
    hint: 'TOP instead of LIMIT',
    type: 'dialect_mismatch',
    sql: 'SELECT TOP 10 title, rental_rate\nFROM film\nORDER BY rental_rate DESC;',
    schema: FILM,
    error:
      "ERROR 1064 (42000): You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '10 title, rental_rate FROM film ORDER BY rental_rate DESC' at line 1",
  },
  {
    title: 'Wrong column name',
    hint: 'release_date?',
    type: 'unknown_column',
    sql: "SELECT title, release_date\nFROM film\nWHERE rating = 'R';",
    schema: FILM,
    error: "ERROR 1054 (42S22): Unknown column 'release_date' in 'field list'",
  },
  {
    title: 'ONLY_FULL_GROUP_BY',
    hint: 'Ungrouped column',
    type: 'group_by_missing_column',
    sql: 'SELECT store_id, active, COUNT(*) AS customers\nFROM customer\nGROUP BY store_id;',
    schema: CUSTOMER,
    error:
      "ERROR 1055 (42000): Expression #2 of SELECT list is not in GROUP BY clause and contains nonaggregated column 'sakila.customer.active' which is not functionally dependent on columns in GROUP BY clause; this is incompatible with sql_mode=only_full_group_by",
  },
  {
    title: 'Subquery with =',
    hint: 'Returns many rows',
    type: 'subquery_multiple_rows',
    sql: 'SELECT title\nFROM film\nWHERE film_id = (SELECT film_id FROM film_actor WHERE actor_id = 1);',
    schema: FILM + '\n' + FILM_ACTOR,
    error: 'ERROR 1242 (21000): Subquery returns more than 1 row',
  },
  {
    title: 'Missing commas',
    hint: 'Column list',
    type: 'missing_comma',
    sql: 'SELECT first_name last_name email\nFROM customer\nWHERE active = 1;',
    schema: CUSTOMER,
    error:
      "ERROR 1064 (42000): You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near 'email FROM customer WHERE active = 1' at line 1",
  },
  {
    title: 'A valid query',
    hint: 'Nothing to fix',
    type: 'no_error',
    sql: 'SELECT customer_id, SUM(amount) AS total\nFROM payment\nGROUP BY customer_id\nORDER BY total DESC\nLIMIT 5;',
    schema: PAYMENT,
  },
]
