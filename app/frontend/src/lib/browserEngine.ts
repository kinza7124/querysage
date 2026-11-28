/* In-browser engine: runs the QuerySage GGUF with llama.cpp compiled to WebAssembly (wllama).
   Used by the hosted site (VITE_ENGINE=browser), so the demo needs no server and the
   schema and query never leave the visitor's machine. Mirrors app/backend/main.py exactly:
   same system prompt, chat template, user message and lenient JSON parsing. */
import { Wllama } from '@wllama/wllama'
import wasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url'
import type { Answer, Diagnosis } from './types'

export const MODEL_REPO = 'Kinzaaa/QuerySage-Qwen3-0.6B-GGUF'
export const MODEL_FILE = 'querysage-Q8_0.gguf'
export const MODEL_VARIANT = 'Q8_0'
const MODEL_URL = `https://huggingface.co/${MODEL_REPO}/resolve/main/${MODEL_FILE}`

// Must match dataset/pipeline/prompt.py exactly: the model was trained on this prompt.
const SYSTEM_PROMPT =
  'You are QuerySage, a MySQL 8 debugging assistant. Given a database schema, a SQL query ' +
  'and optionally the MySQL error it produced, find the bug, fix it with the smallest ' +
  'possible change, and explain the fix. Respond ONLY with a JSON object with the keys ' +
  '"error_type", "cause", "fixed_query" and "explanation". If the query is already ' +
  'correct, use "error_type": "no_error" and return the query unchanged.'

export type LoadState =
  | { phase: 'idle' }
  | { phase: 'downloading'; loaded: number; total: number }
  | { phase: 'loading' }
  | { phase: 'ready' }
  | { phase: 'error'; message: string }

let state: LoadState = { phase: 'idle' }
const listeners = new Set<(s: LoadState) => void>()
const set = (s: LoadState) => {
  state = s
  listeners.forEach((l) => l(s))
}
export const getLoadState = () => state
export const onLoadState = (fn: (s: LoadState) => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

let wllama: Wllama | null = null
let loading: Promise<Wllama> | null = null

/** Download (first time only; then served from the browser cache) and load the model. */
export function loadModel(): Promise<Wllama> {
  if (wllama) return Promise.resolve(wllama)
  if (loading) return loading
  loading = (async () => {
    try {
      const w = new Wllama({ default: wasmUrl }, { suppressNativeLog: true })
      set({ phase: 'downloading', loaded: 0, total: 0 })
      await w.loadModelFromUrl(MODEL_URL, {
        n_ctx: 4096,
        useCache: true,
        progressCallback: ({ loaded, total }) => {
          if (loaded >= total && total > 0) set({ phase: 'loading' })
          else set({ phase: 'downloading', loaded, total })
        },
      })
      wllama = w
      set({ phase: 'ready' })
      return w
    } catch (e) {
      loading = null
      const message = e instanceof Error ? e.message : String(e)
      set({ phase: 'error', message })
      throw new Error(`Could not load the model in this browser: ${message}`)
    }
  })()
  return loading
}

function buildUserMessage(schema: string, query: string, error?: string) {
  const parts = ['### Schema', schema.trim(), '', '### Query', query.trim()]
  if (error && error.trim()) parts.push('', '### Error', error.trim())
  return parts.join('\n')
}

/** Lenient JSON parse: the model keeps the user's line breaks inside "fixed_query" as raw newlines. */
function parseAnswer(text: string): Answer | null {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  t = t.replace(/^```(?:json)?|```$/gm, '').trim()
  const start = t.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  let end = -1
  for (let i = start; i < t.length; i++) {
    const c = t[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      end = i
      break
    }
  }
  if (end < 0) return null
  // escape raw control characters that appear inside strings, then parse
  let fixed = ''
  inStr = false
  esc = false
  for (const c of t.slice(start, end + 1)) {
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      if (c === '\n') fixed += '\\n'
      else if (c === '\r') fixed += '\\r'
      else if (c === '\t') fixed += '\\t'
      else fixed += c
    } else {
      if (c === '"') inStr = true
      fixed += c
    }
  }
  try {
    const obj = JSON.parse(fixed)
    if (!obj || typeof obj !== 'object') return null
    const s = (k: string) => (obj[k] == null ? '' : String(obj[k]))
    return { error_type: s('error_type'), cause: s('cause'), fixed_query: s('fixed_query'), explanation: s('explanation') }
  } catch {
    return null
  }
}

export async function diagnoseInBrowser(body: { sql: string; schema_sql?: string; error?: string }): Promise<Diagnosis> {
  const schema = (body.schema_sql ?? '').trim()
  if (!schema) throw new Error('Paste the CREATE TABLE statements for the tables in your query first.')
  const w = await loadModel()
  const prompt =
    `<|im_start|>system\n${SYSTEM_PROMPT}<|im_end|>\n` +
    `<|im_start|>user\n${buildUserMessage(schema, body.sql, body.error)}<|im_end|>\n` +
    '<|im_start|>assistant\n<think>\n\n</think>\n\n'
  const t0 = performance.now()
  const res = await w.createCompletion({
    prompt,
    max_tokens: 512,
    temperature: 0,
    stop: ['<|im_end|>'],
    // greedy decoding, same as the backend (llama.cpp, temperature 0)
    temp: 0,
    top_k: 1,
    penalty_repeat: 1,
  })
  const latency = performance.now() - t0
  const raw = res.choices[0]?.text ?? ''
  const answer = parseAnswer(raw)
  if (!answer) throw new Error('The model returned an answer that is not valid JSON. Try again.')
  const outTok = res.usage?.completion_tokens ?? 0
  return {
    answer,
    raw,
    schema_used: schema,
    metrics: {
      latency_ms: Math.round(latency),
      output_tokens: outTok,
      tokens_per_sec: outTok && latency ? Math.round((outTok / latency) * 10000) / 10 : null,
      model: `querysage ${MODEL_VARIANT} · in your browser`,
    },
  }
}
