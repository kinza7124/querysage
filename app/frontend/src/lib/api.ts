import type { Diagnosis, RunResult, Schema, Status } from './types'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Backend origin. Empty = same origin (local dev / backend serving the UI).
 *  Set VITE_API_URL at build time when the UI is hosted elsewhere, e.g. https://you-querysage.hf.space */
export const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/+$/, '')
export const REMOTE = API_BASE !== ''
/** Hosted static build: the model runs in the visitor's browser (wllama); Live database needs the local app. */
export const BROWSER = (import.meta.env.VITE_ENGINE as string | undefined) === 'browser'
/** Hosted build with the shared demo MySQL behind /api (Vercel function): Live database works online too. */
export const HOSTED_DB = BROWSER && (import.meta.env.VITE_LIVE_DB as string | undefined) === 'hosted'
export const BROWSER_LIVE_MESSAGE = HOSTED_DB
  ? 'The shared demo database is unavailable right now. Paste schema still runs right here in your browser.'
  : 'Live database mode needs the local app, which can reach your MySQL. Paste schema runs right here in your browser.'

export const OFFLINE_MESSAGE = REMOTE
  ? 'Cannot reach the QuerySage server. A free Hugging Face Space sleeps when idle and takes about a minute to wake up, so try again shortly.'
  : 'Cannot reach the QuerySage backend. Start it with: uvicorn main:app --port 8000'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(API_BASE + path, { headers: { 'Content-Type': 'application/json' }, ...init })
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = data && typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`
    throw new ApiError(detail, res.status)
  }
  return data as T
}

async function browserStatus(): Promise<Status> {
  const { getLoadState, MODEL_FILE, MODEL_VARIANT } = await import('./browserEngine')
  const st = getLoadState()
  return {
    model: {
      ok: st.phase !== 'error',
      name: 'querysage',
      url: null,
      detail: st.phase === 'error' ? st.message : null,
      engine: 'browser',
      variant: MODEL_VARIANT,
      file: MODEL_FILE,
      loaded: st.phase === 'ready',
    },
    mysql: HOSTED_DB
      ? await request<{ mysql: Status['mysql'] }>('/api/status')
          .then((r) => r.mysql)
          .catch(() => ({ ok: false, version: null, detail: BROWSER_LIVE_MESSAGE, host: '' }))
      : { ok: false, version: null, detail: BROWSER_LIVE_MESSAGE, host: '' },
  }
}

export const api = {
  status: () => (BROWSER ? browserStatus() : request<Status>('/api/status')),
  databases: () => (BROWSER && !HOSTED_DB ? Promise.resolve([] as string[]) : request<string[]>('/api/databases')),
  schema: (db: string) => request<Schema>(`/api/schema/${encodeURIComponent(db)}`),
  run: (database: string, sql: string) =>
    request<RunResult>('/api/run', { method: 'POST', body: JSON.stringify({ database, sql }) }),
  diagnose: async (body: { sql: string; database?: string; schema_sql?: string; error?: string }) => {
    if (!BROWSER) return request<Diagnosis>('/api/diagnose', { method: 'POST', body: JSON.stringify(body) })
    const { diagnoseInBrowser } = await import('./browserEngine')
    if (body.database && !body.schema_sql) {
      // Live mode on the hosted site: the function returns CREATE statements for the tables the query uses.
      const ctx = await request<{ schema_sql: string }>('/api/context', {
        method: 'POST',
        body: JSON.stringify({ database: body.database, sql: body.sql }),
      })
      return diagnoseInBrowser({ ...body, schema_sql: ctx.schema_sql })
    }
    return diagnoseInBrowser(body)
  },
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
