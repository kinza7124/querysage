| split     | model     |   n |   fix_accuracy_% |   error_type_accuracy_% |   valid_json_% |   fixed_query_runs_% |   exact_match_% |   fix_acc_with_error_msg_% |   fix_acc_query_only_% |   false_alarm_on_valid_% |
|:----------|:----------|----:|-----------------:|------------------------:|---------------:|---------------------:|----------------:|---------------------------:|-----------------------:|-------------------------:|
| test      | base      | 735 |             34.1 |                    13.6 |           97.4 |                 39.6 |            27.5 |                       47.3 |                    5   |                      1.7 |
| test      | finetuned | 735 |             90.3 |                    91.6 |          100   |                 94   |            88.3 |                       94.8 |                   79.3 |                     13.6 |
| test_real | base      |  55 |             36.4 |                    16.4 |          100   |                 52.7 |            34.5 |                       40   |                  nan   |                      0   |
| test_real | finetuned |  55 |             87.3 |                    92.7 |          100   |                 89.1 |            80   |                       88   |                  nan   |                      0   |

| error_type                |   base |   finetuned |
|:--------------------------|-------:|------------:|
| aggregate_in_where        |   20   |       100   |
| ambiguous_column          |   53.3 |        86.7 |
| clause_order              |   10   |        96.7 |
| derived_table_alias       |   26.7 |        93.3 |
| dialect_mismatch          |   13.3 |        80   |
| duplicate_alias           |   46.7 |       100   |
| group_by_missing_column   |    0   |        66.7 |
| insert_value_count        |   10   |        43.3 |
| keyword_typo              |   66.7 |       100   |
| missing_comma             |   30   |        83.3 |
| missing_group_by          |   46.7 |        86.7 |
| missing_keyword           |   56.7 |        93.3 |
| no_error                  |   11.9 |        86.4 |
| quoted_identifier         |   80   |       100   |
| reserved_word_identifier  |    3.3 |        90   |
| subquery_multiple_columns |   26.7 |        96.7 |
| subquery_multiple_rows    |    7.1 |       100   |
| trailing_comma            |   10   |       100   |
| unbalanced_parentheses    |   50   |        93.3 |
| unclosed_quote            |   76.7 |        96.7 |
| union_column_count        |   16.7 |        94.4 |
| unknown_column            |   70   |        90   |
| unknown_table             |   46.7 |        96.7 |
| unquoted_string           |   53.3 |       100   |
