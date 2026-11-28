import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Check, Eraser, Info, Play, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { StatusBar, Titlebar } from './components/Chrome'
import { Inspector, ResultsPane } from './components/Panes'
import { Sidebar } from './components/Sidebar'
import { SqlEditor, type SqlEditorHandle } from './components/SqlEditor'
import { Button, Segmented, Spinner } from './components/ui'
import { api, BROWSER, BROWSER_LIVE_MESSAGE, errorMessage, HOSTED_DB, OFFLINE_MESSAGE } from './lib/api'
import { cx } from './lib/cx'
import { EXAMPLES, type Example } from './lib/examples'
import { MOD, useMediaQuery, useStoredState, useTheme } from './lib/hooks'
import type { Diagnosis, HistoryItem, Mode, Schema, Session, Status, Steps } from './lib/types'

const OFFLINE: Status = {
  model: { ok: false, name: 'querysage', url: '', detail: OFFLINE_MESSAGE },
  mysql: { ok: false, version: null, detail: OFFLINE_MESSAGE, host: '' },
}

export default function App() {
  const { pref, setPref } = useTheme()
  const wide = useMediaQuery('(min-width: 1024px)')
  const [mode, setMode] = useStoredState<Mode>('qs-mode', 'live')
  const [status, setStatus] = useState<Status | null>(null)
  const [databases, setDatabases] = useState<string[]>([])
  const [database, setDatabase] = useStoredState<string | null>('qs-db', null)
  const [schema, setSchema] = useState<Schema | null>(null)
  const [schemaLoading, setSchemaLoading] = useState(false)
  const [pastedSchema, setPastedSchema] = useStoredState('qs-pasted-schema', EXAMPLES[0].schema)
  const [pastedError, setPastedError] = useState('')
  const [sql, setSql] = useStoredState('qs-sql', EXAMPLES[0].sql)
  const [activeExample, setActiveExample] = useStoredState<string | null>('qs-example', EXAMPLES[0].title)
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState<'run' | 'debug' | null>(null)
  const [history, setHistory] = useStoredState<HistoryItem[]>('qs-history', [])
  const [lastMetrics, setLastMetrics] = useState<Diagnosis['metrics'] | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [split, setSplit] = useStoredState('qs-split', 48)
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'info' } | null>(null)
  const [flash, setFlash] = useState(0)
  const editor = useRef<SqlEditorHandle>(null)
  const workspace = useRef<HTMLElement>(null)
  const reqId = useRef(0)
  const live = mode === 'live'

  /* ---------------- hosted build: model runs in the browser, so start in Paste mode and show download progress */
  useEffect(() => {
    if (!BROWSER) return
    if (mode === 'live' && !HOSTED_DB) setMode('paste')
    let unsub = () => {}
    let lastPct = -1
    import('./lib/browserEngine').then(({ onLoadState }) => {
      const off = onLoadState((st) => {
        if (st.phase === 'downloading' && st.total > 0) {
          const pct = Math.floor((st.loaded / st.total) * 100)
          if (pct === lastPct) return
          lastPct = pct
          setToast({ text: `Downloading the model (first time only): ${pct}% of ${Math.round(st.total / 1e6)} MB`, tone: 'info' })
        } else if (st.phase === 'loading') setToast({ text: 'Starting the model in your browser…', tone: 'info' })
        else if (st.phase === 'ready') setToast({ text: 'Model ready: running in your browser', tone: 'ok' })
      })
      unsub = () => void off()
    })
    return () => unsub()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* hosted site: if the shared demo database is unavailable, fall back to Paste schema */
  useEffect(() => {
    if (BROWSER && status && !status.mysql.ok && mode === 'live') setMode('paste')
  }, [status, mode, setMode])

  /* ---------------- status polling */
  useEffect(() => {
    let alive = true
    const tick = () =>
      api
        .status()
        .then((s) => alive && setStatus(s))
        .catch(() => alive && setStatus(OFFLINE))
    tick()
    const t = setInterval(tick, 8000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  /* ---------------- databases + schema */
  const mysqlOk = !!status?.mysql.ok
  useEffect(() => {
    if (!mysqlOk) return
    api
      .databases()
      .then((dbs) => {
        setDatabases(dbs)
        setDatabase((cur) => (cur && dbs.includes(cur) ? cur : dbs.includes('sakila') ? 'sakila' : (dbs[0] ?? null)))
      })
      .catch(() => setDatabases([]))
  }, [mysqlOk, setDatabase])

  useEffect(() => {
    if (!database || !mysqlOk) return
    let alive = true
    setSchemaLoading(true)
    api
      .schema(database)
      .then((s) => alive && setSchema(s))
      .catch(() => alive && setSchema(null))
      .finally(() => alive && setSchemaLoading(false))
    return () => {
      alive = false
    }
  }, [database, mysqlOk])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), Math.max(1900, toast.text.length * 55))
    return () => clearTimeout(t)
  }, [toast])

  /* ---------------- actions */
  const modelReady = status ? status.model.ok : true
  const canRun = live && mysqlOk && !!database && !!sql.trim() && !busy
  const contextReady = live ? mysqlOk && !!database : !!pastedSchema.trim()
  const canDebug = !!sql.trim() && !busy && contextReady && modelReady

  const reset = () => {
    reqId.current++
    setBusy(null)
    setSession(null)
  }

  const run = useCallback(async () => {
    const q = sql.trim()
    if (!canRun || !database) return
    const id = ++reqId.current
    setBusy('run')
    setSession({ id, kind: 'run', sql: q, steps: { run: 'active', diagnose: 'idle', verify: 'idle' } })
    try {
      const r = await api.run(database, q)
      if (id === reqId.current) setSession((s) => (s?.id === id ? { ...s, run: r, steps: { ...s.steps, run: 'done' } } : s))
    } catch (e) {
      if (id === reqId.current) {
        setToast({ text: errorMessage(e), tone: 'info' })
        setSession(null)
      }
    } finally {
      if (id === reqId.current) setBusy(null)
    }
  }, [sql, canRun, database])

  const debug = useCallback(
    async (override?: string) => {
      const q = (override ?? sql).trim()
      if (!q || busy || !contextReady || !modelReady) return
      const id = ++reqId.current
      setBusy('debug')
      let cur: Session = {
        id,
        kind: 'debug',
        sql: q,
        steps: { run: live ? 'active' : 'skipped', diagnose: live ? 'idle' : 'active', verify: 'idle' },
      }
      const commit = (patch: Omit<Partial<Session>, 'steps'> & { steps?: Partial<Steps> }) => {
        cur = { ...cur, ...patch, steps: { ...cur.steps, ...(patch.steps ?? {}) } }
        if (id === reqId.current) setSession(cur)
      }
      commit({})
      try {
        let errorText: string | undefined = live ? undefined : pastedError.trim() || undefined
        if (live && database) {
          const r = await api.run(database, q)
          if (!r.ok && r.blocked) {
            commit({ run: r, steps: { run: 'error', diagnose: 'skipped', verify: 'skipped' } })
            return
          }
          errorText = !r.ok ? (r.error.formatted ?? undefined) : undefined
          commit({ run: r, steps: { run: 'done', diagnose: 'active' } })
        }
        const d = await api.diagnose(live ? { sql: q, database: database!, error: errorText } : { sql: q, schema_sql: pastedSchema, error: errorText })
        const fixed = d.answer.fixed_query.trim()
        const needsVerify = live && d.answer.error_type !== 'no_error' && !!fixed && fixed !== q
        commit({ diagnosis: d, steps: { diagnose: 'done', verify: needsVerify ? 'active' : 'skipped' } })
        setLastMetrics(d.metrics)
        setHistory((h) =>
          [{ id, sql: q, errorType: d.answer.error_type, at: Date.now(), db: live ? database : null }, ...h.filter((x) => x.sql !== q)].slice(0, 10),
        )
        if (needsVerify && database) {
          const v = await api.run(database, fixed)
          commit({ verify: v, steps: { verify: v.ok ? 'done' : 'error' } })
        }
      } catch (e) {
        const step = cur.steps.run === 'active' ? 'run' : cur.steps.diagnose === 'active' ? 'diagnose' : 'verify'
        commit({ failure: errorMessage(e), steps: { [step]: 'error' } })
      } finally {
        if (id === reqId.current) setBusy(null)
      }
    },
    [sql, busy, contextReady, modelReady, live, database, pastedSchema, pastedError, setHistory],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return
      e.preventDefault()
      if (e.shiftKey) void debug()
      else void run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [debug, run])

  const applyFix = () => {
    const fixed = session?.diagnosis?.answer.fixed_query
    if (!fixed) return
    setSql(fixed)
    setActiveExample(null)
    setSession((s) => (s ? { ...s, applied: true } : s))
    setFlash((n) => n + 1)
    setToast({ text: 'Fix applied to the editor', tone: 'ok' })
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setToast({ text: 'Copied to clipboard', tone: 'ok' })
    } catch {
      setToast({ text: 'Clipboard is not available', tone: 'info' })
    }
  }

  const loadExample = (e: Example) => {
    reset()
    setSql(e.sql)
    setActiveExample(e.title)
    setSidebarOpen(false)
    if (!live) {
      setPastedSchema(e.schema)
      setPastedError(e.error ?? '')
    } else if (databases.includes('sakila')) {
      if (database !== 'sakila') {
        setDatabase('sakila')
        setToast({ text: 'Switched to the sakila database', tone: 'info' })
      }
    } else if (status?.mysql.ok) {
      setMode('paste')
      setPastedSchema(e.schema)
      setPastedError(e.error ?? '')
      setToast({ text: 'Sakila isn’t installed, so this uses Paste schema', tone: 'info' })
    }
  }

  const changeMode = (m: Mode) => {
    if (BROWSER && m === 'live' && !status?.mysql.ok) {
      setToast({ text: BROWSER_LIVE_MESSAGE, tone: 'info' })
      return
    }
    reset()
    setMode(m)
  }

  /* ---------------- resizable split between editor and results */
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = workspace.current?.getBoundingClientRect()
    if (!box) return
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => setSplit(Math.min(78, Math.max(22, ((ev.clientY - box.top) / box.height) * 100)))
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  const s = session
  const example = EXAMPLES.find((e) => e.title === activeExample)
  const title = example && example.sql === sql ? example.title : 'Untitled query'

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh flex-col">
        <Titlebar mode={mode} onMode={changeMode} theme={pref} onTheme={setPref} onToggleSidebar={() => setSidebarOpen((o) => !o)} />

        <div className="flex min-h-0 flex-1">
          <Sidebar
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            mode={mode}
            modeSwitch={
              <Segmented<Mode>
                label="Schema source (compact)"
                value={mode}
                onChange={changeMode}
                options={[
                  { value: 'live', label: 'Live database' },
                  { value: 'paste', label: 'Paste schema' },
                ]}
              />
            }
            databases={databases}
            database={database}
            onDatabase={(d) => {
              setDatabase(d)
              reset()
            }}
            schema={schema}
            schemaLoading={schemaLoading}
            pastedSchema={pastedSchema}
            onPastedSchema={setPastedSchema}
            onInsert={(t) => editor.current?.insert(t)}
            examples={EXAMPLES}
            activeExample={activeExample}
            onExample={loadExample}
            history={history}
            onHistory={(h) => {
              reset()
              setSql(h.sql)
              setActiveExample(null)
              setSidebarOpen(false)
              if (h.db && live && databases.includes(h.db)) setDatabase(h.db)
            }}
            onClearHistory={() => setHistory([])}
          />

          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
            {/* workspace: editor over results */}
            <section ref={workspace} className="flex min-w-0 flex-col bg-pane lg:min-h-0 lg:flex-1" aria-label="Query workspace">
              <div className="flex flex-col" style={wide ? { height: `${split}%` } : undefined}>
                <div className="rule-b flex h-11 shrink-0 items-center gap-2 px-4">
                  <h2 className="truncate text-[13px] font-semibold">{title}</h2>
                  <span className="shrink-0 rounded-[5px] bg-fill-2 px-1.5 py-px font-mono text-[11px] text-label-2">
                    {live ? (database ?? 'no database') : 'pasted schema'}
                  </span>
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="plain"
                      size="sm"
                      onClick={() => {
                        setSql('')
                        setActiveExample(null)
                        reset()
                        editor.current?.focus()
                      }}
                      disabled={!sql}
                      icon={<Eraser className="size-3.5" strokeWidth={1.9} />}
                      className="hidden sm:inline-flex"
                    >
                      Clear
                    </Button>
                    {live && (
                      <Button
                        variant="secondary"
                        onClick={run}
                        disabled={!canRun}
                        title={`Run (${MOD}+Enter)`}
                        icon={busy === 'run' ? <Spinner className="size-3.5" /> : <Play className="size-3 fill-current" strokeWidth={0} />}
                      >
                        Run
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      onClick={() => void debug()}
                      disabled={!canDebug}
                      title={modelReady ? `Debug (${MOD}+Shift+Enter)` : 'The model is not available. Check the status bar.'}
                      icon={busy === 'debug' ? <Spinner className="size-3.5" /> : <Wand2 className="size-3.5" strokeWidth={2} />}
                    >
                      Debug
                    </Button>
                  </div>
                </div>
                <div className={cx('relative min-h-0 flex-1 overflow-hidden', !wide && 'h-[260px] flex-none')}>
                  {/* brief highlight when a fix is applied; an overlay so the editor (and its undo history) stays mounted */}
                  {flash > 0 && <div key={flash} className="pointer-events-none absolute inset-0 z-10 animate-[fix-flash_1.1s_ease-out]" aria-hidden />}
                  <SqlEditor
                    ref={editor}
                    value={sql}
                    onChange={(v) => {
                      setSql(v)
                      setActiveExample(null)
                    }}
                    onRun={run}
                    onDebug={() => void debug()}
                    schema={live ? schema : null}
                  />
                </div>
              </div>

              {wide ? (
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Resize editor and results"
                  onPointerDown={startDrag}
                  onDoubleClick={() => setSplit(48)}
                  className="group relative z-10 -my-[3px] h-[7px] shrink-0 cursor-row-resize"
                >
                  <span className="absolute inset-x-0 top-[3px] h-px bg-hairline-strong transition-colors group-hover:bg-accent group-active:bg-accent" />
                </div>
              ) : (
                <div className="h-px bg-hairline-strong" />
              )}

              <div className={cx('flex flex-col', wide ? 'min-h-0 flex-1' : 'min-h-[220px]')}>
                <ResultsPane
                  live={live}
                  run={s?.applied ? (s.verify?.ok ? s.verify : undefined) : s?.run}
                  note={s?.applied && s.verify?.ok ? 'Fixed query, verified' : undefined}
                  running={busy === 'run' || (s?.kind === 'debug' && s.steps.run === 'active')}
                  onDebug={s?.kind === 'run' ? () => void debug(s.sql) : undefined}
                  debugging={!!busy}
                  pastedError={pastedError}
                  onPastedError={setPastedError}
                />
              </div>
            </section>

            {/* inspector */}
            <aside
              className="flex min-h-[460px] flex-col bg-pane shadow-[inset_0_1px_0_var(--hairline-strong)] lg:min-h-0 lg:w-[400px] lg:shrink-0 lg:shadow-[inset_1px_0_0_var(--hairline-strong)] 2xl:w-[440px]"
              aria-label="Diagnosis"
            >
              <Inspector
                session={s}
                live={live}
                modelReady={modelReady}
                canDebug={canDebug}
                onDebug={() => void debug()}
                onApply={applyFix}
                onCopy={copy}
                onDebugAgain={() => void debug(s?.diagnosis?.answer.fixed_query)}
              />
            </aside>
          </div>
        </div>

        <StatusBar status={status} database={live ? database : null} last={lastMetrics} />

        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', stiffness: 520, damping: 38 }}
              className="vibrancy fixed bottom-10 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full py-2 pl-2.5 pr-4 text-[12.5px] font-medium shadow-pop"
            >
              <span
                className={cx('grid size-5 place-items-center rounded-full text-white', toast.tone === 'ok' ? 'bg-ok' : 'bg-label-3')}
                aria-hidden
              >
                {toast.tone === 'ok' ? <Check className="size-3" strokeWidth={3} /> : <Info className="size-3" strokeWidth={2.6} />}
              </span>
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
