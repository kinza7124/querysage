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

export const api = {
  status: () => request<Status>('/api/status'),
  databases: () => request<string[]>('/api/databases'),
  schema: (db: string) => request<Schema>(`/api/schema/${encodeURIComponent(db)}`),
  run: (database: string, sql: string) =>
    request<RunResult>('/api/run', { method: 'POST', body: JSON.stringify({ database, sql }) }),
  diagnose: (body: { sql: string; database?: string; schema_sql?: string; error?: string }) =>
    request<Diagnosis>('/api/diagnose', { method: 'POST', body: JSON.stringify(body) }),
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
