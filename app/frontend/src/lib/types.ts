export type Status = {
  model: {
    ok: boolean
    name: string
    url: string | null
    detail: string | null
    engine?: 'llama.cpp' | 'ollama' | 'browser'
    variant?: string | null
    file?: string | null
    loaded?: boolean
  }
  mysql: { ok: boolean; version: string | null; detail: string | null; host: string }
}

export type Column = { name: string; type: string; key: string }
export type Table = { name: string; view: boolean; columns: Column[] }
export type Schema = { database: string; tables: Table[] }

export type Cell = string | number | boolean | null

export type RunRows = {
  ok: true
  kind: 'rows'
  columns: string[]
  rows: Cell[][]
  row_count: number
  truncated: boolean
  elapsed_ms: number
}
export type RunWrite = { ok: true; kind: 'write'; affected_rows: number; rolled_back: boolean; elapsed_ms: number }
export type RunError = {
  ok: false
  blocked?: boolean
  error: { code: number | null; sqlstate: string | null; message: string; formatted: string | null }
}
export type RunResult = RunRows | RunWrite | RunError

export type Answer = { error_type: string; cause: string; fixed_query: string; explanation: string }
export type Diagnosis = {
  answer: Answer
  raw: string
  schema_used: string
  metrics: { latency_ms: number; output_tokens: number; tokens_per_sec: number | null; model: string }
}

export type Mode = 'live' | 'paste'
export type StepState = 'idle' | 'active' | 'done' | 'error' | 'skipped'
export type Steps = { run: StepState; diagnose: StepState; verify: StepState }

export type Session = {
  id: number
  kind: 'run' | 'debug'
  sql: string
  steps: Steps
  run?: RunResult
  diagnosis?: Diagnosis
  verify?: RunResult
  failure?: string
  applied?: boolean
}

export type HistoryItem = { id: number; sql: string; errorType: string; at: number; db: string | null }
