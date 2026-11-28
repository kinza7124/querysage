export type Family = 'syntax' | 'schema' | 'grouping' | 'subquery' | 'dialect' | 'shape' | 'ok' | 'other'

type Info = { label: string; family: Family }

const TYPES: Record<string, Info> = {
  keyword_typo: { label: 'Misspelled keyword', family: 'syntax' },
  missing_keyword: { label: 'Missing keyword', family: 'syntax' },
  missing_comma: { label: 'Missing comma', family: 'syntax' },
  trailing_comma: { label: 'Trailing comma', family: 'syntax' },
  unbalanced_parentheses: { label: 'Unbalanced parentheses', family: 'syntax' },
  unclosed_quote: { label: 'Unclosed string', family: 'syntax' },
  clause_order: { label: 'Clauses out of order', family: 'syntax' },
  reserved_word_identifier: { label: 'Reserved word as name', family: 'syntax' },
  quoted_identifier: { label: 'Quoted table name', family: 'syntax' },
  dialect_mismatch: { label: 'Not MySQL syntax', family: 'dialect' },
  unknown_column: { label: 'Unknown column', family: 'schema' },
  unknown_table: { label: 'Unknown table', family: 'schema' },
  unquoted_string: { label: 'Unquoted text value', family: 'schema' },
  ambiguous_column: { label: 'Ambiguous column', family: 'schema' },
  duplicate_alias: { label: 'Duplicate alias', family: 'schema' },
  group_by_missing_column: { label: 'Column missing from GROUP BY', family: 'grouping' },
  missing_group_by: { label: 'Missing GROUP BY', family: 'grouping' },
  aggregate_in_where: { label: 'Aggregate in WHERE', family: 'grouping' },
  subquery_multiple_rows: { label: 'Subquery returns many rows', family: 'subquery' },
  subquery_multiple_columns: { label: 'Subquery returns many columns', family: 'subquery' },
  derived_table_alias: { label: 'Derived table needs alias', family: 'subquery' },
  insert_value_count: { label: 'Column / value count mismatch', family: 'shape' },
  union_column_count: { label: 'UNION column mismatch', family: 'shape' },
  no_error: { label: 'No errors found', family: 'ok' },
}

export const FAMILY_NAME: Record<Family, string> = {
  syntax: 'Syntax',
  schema: 'Schema',
  grouping: 'Grouping',
  subquery: 'Subquery',
  dialect: 'Dialect',
  shape: 'Shape',
  ok: 'Valid',
  other: 'Issue',
}

/** CSS variable pair (text, background) for each family. */
export const FAMILY_TINT: Record<Family, { fg: string; bg: string }> = {
  syntax: { fg: 'var(--orange)', bg: 'var(--orange-soft)' },
  schema: { fg: 'var(--purple)', bg: 'var(--purple-soft)' },
  grouping: { fg: 'var(--teal)', bg: 'var(--teal-soft)' },
  subquery: { fg: 'var(--indigo)', bg: 'var(--indigo-soft)' },
  dialect: { fg: 'var(--pink)', bg: 'var(--pink-soft)' },
  shape: { fg: 'var(--accent)', bg: 'var(--accent-soft)' },
  ok: { fg: 'var(--green)', bg: 'var(--green-soft)' },
  other: { fg: 'var(--label-2)', bg: 'var(--fill)' },
}

export function describe(type: string): Info {
  if (TYPES[type]) return TYPES[type]
  const pretty = type.replace(/_/g, ' ').trim()
  return { label: pretty ? pretty[0].toUpperCase() + pretty.slice(1) : 'Issue', family: 'other' }
}
