import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, ChevronRight, Copy, CornerDownLeft, RotateCcw, ShieldCheck, Wand2 } from 'lucide-react'
import { diffWordsWithSpace } from 'diff'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { HOSTED_DB, REMOTE } from '../lib/api'
import { cx } from '../lib/cx'
import { describe, FAMILY_NAME, FAMILY_TINT } from '../lib/errorTypes'
import { MOD } from '../lib/hooks'
import type { Cell, RunError, RunResult, RunRows, Session, StepState } from '../lib/types'
import { SqlBlock } from './SqlEditor'
import { AppMark, Button, Kbd, Segmented, Spinner } from './ui'

const fade = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0.1 } },
  transition: { type: 'spring' as const, stiffness: 420, damping: 36 },
}

export function PaneHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="rule-b flex h-[38px] shrink-0 items-center gap-2 px-4">
      <h2 className="text-[13px] font-semibold">{title}</h2>
      {children}
    </div>
  )
}

/* ================================================================== results */

function CellView({ v }: { v: Cell }) {
  if (v === null) return <span className="text-label-3">NULL</span>
  return <>{String(v)}</>
}

export function ResultTable({ result, maxH }: { result: RunRows; maxH?: string }) {
  if (!result.rows.length) return <p className="px-4 py-6 text-[13px] text-label-3">No rows returned.</p>
  return (
    <div className={cx('overflow-auto', maxH)}>
      <table className="w-full border-separate border-spacing-0 text-left text-[12.5px]">
        <thead className="sticky top-0 z-10">
          <tr>
            <th className="w-10 bg-pane px-3 py-[7px] text-right font-mono text-[11px] font-normal text-label-3 shadow-[inset_0_-1px_0_var(--hairline)]">#</th>
            {result.columns.map((c, i) => (
              <th
                key={i}
                scope="col"
                className="whitespace-nowrap bg-pane px-3 py-[7px] text-[12px] font-semibold text-label-2 shadow-[inset_0_-1px_0_var(--hairline),inset_1px_0_0_var(--hairline)]"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {result.rows.map((r, i) => (
            <tr key={i} className="hover:bg-accent-soft">
              <td className="px-3 py-[5px] text-right text-[11px] tabular-nums text-label-3 shadow-[inset_0_-1px_0_var(--hairline)]">{i + 1}</td>
              {r.map((v, j) => (
                <td
                  key={j}
                  className="max-w-[340px] truncate whitespace-nowrap px-3 py-[5px] tabular-nums text-label shadow-[inset_0_-1px_0_var(--hairline),inset_1px_0_0_var(--hairline)]"
                >
                  <CellView v={v} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function summarize(r: RunResult): string {
  if (!r.ok) return ''
  if (r.kind === 'write') return `${r.affected_rows} row${r.affected_rows === 1 ? '' : 's'} affected, rolled back`
  return `${r.row_count.toLocaleString()} row${r.row_count === 1 ? '' : 's'}${r.truncated ? `, first ${r.rows.length} shown` : ''}`
}

function ErrorView({ result, onDebug, debugging }: { result: RunError; onDebug?: () => void; debugging?: boolean }) {
  const e = result.error
  return (
    <motion.div {...fade} className="m-4 overflow-hidden rounded-[10px] bg-bad-soft">
      <div className="flex gap-3 p-4">
        <span className="w-[3px] shrink-0 self-stretch rounded-full bg-bad" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-label">
            {result.blocked ? 'Not executed' : e.code ? `Error ${e.code}` : 'MySQL error'}
            {e.sqlstate && <span className="ml-2 font-mono text-[11.5px] font-normal text-label-3">SQLSTATE {e.sqlstate}</span>}
          </p>
          <p className={cx('mt-1 break-words text-[13px] leading-relaxed text-label-2', !result.blocked && 'font-mono text-[12.5px]')}>{e.message}</p>
        </div>
        {onDebug && !result.blocked && (
          <Button variant="primary" size="sm" onClick={onDebug} disabled={debugging} className="self-start" icon={<Wand2 className="size-3.5" strokeWidth={2} />}>
            Debug this error
          </Button>
        )}
      </div>
    </motion.div>
  )
}

export function ResultsPane({
  live,
  run,
  note,
  running,
  onDebug,
  debugging,
  pastedError,
  onPastedError,
}: {
  live: boolean
  run?: RunResult
  note?: string
  running: boolean
  onDebug?: () => void
  debugging: boolean
  pastedError: string
  onPastedError: (v: string) => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHeader title={live ? 'Result' : 'MySQL error'}>
        {live && note && (
          <span className="inline-flex h-5 items-center gap-1 rounded-full bg-ok-soft px-2 text-[11.5px] font-semibold text-ok">
            <Check className="size-3" strokeWidth={3} />
            {note}
          </span>
        )}
        {live && run?.ok && <span className="ml-auto text-[12px] tabular-nums text-label-3">{summarize(run)} · {run.elapsed_ms.toFixed(0)} ms</span>}
        {live && running && <Spinner className="ml-auto size-3.5 text-label-3" />}
      </PaneHeader>
      <div className="min-h-0 flex-1 overflow-auto">
        {!live ? (
          <div className="space-y-2 p-4">
            <textarea
              value={pastedError}
              onChange={(e) => onPastedError(e.target.value)}
              spellCheck={false}
              rows={3}
              aria-label="MySQL error message (optional)"
              placeholder="ERROR 1054 (42S22): Unknown column 'x' in 'field list'"
              className="focus-ring w-full resize-none rounded-[8px] bg-sunken p-3 font-mono text-[12.5px] leading-relaxed text-label shadow-[inset_0_0_0_1px_var(--hairline)] placeholder:text-label-3"
            />
            <p className="text-[12.5px] leading-relaxed text-label-3">
              Optional. Paste mode doesn’t execute queries, but MySQL’s message helps the model pinpoint the bug.
            </p>
          </div>
        ) : !run ? (
          <div className="flex h-full min-h-[120px] items-center justify-center gap-1.5 text-[13px] text-label-3">
            {running ? (
              'Running…'
            ) : (
              <>
                Run the query to see its result <Kbd>{MOD}</Kbd>
                <Kbd>
                  <CornerDownLeft className="size-3" strokeWidth={2.2} />
                </Kbd>
              </>
            )}
          </div>
        ) : !run.ok ? (
          <ErrorView result={run} onDebug={onDebug} debugging={debugging} />
        ) : run.kind === 'rows' ? (
          <ResultTable result={run} />
        ) : (
          <p className="p-4 text-[13px] leading-relaxed text-label-2">
            This statement would change <span className="font-semibold text-label">{run.affected_rows}</span> row{run.affected_rows === 1 ? '' : 's'}. It ran
            inside a transaction that was rolled back, so your data is unchanged.
          </p>
        )}
      </div>
    </div>
  )
}

/* ================================================================== inspector */

function StepIcon({ state }: { state: StepState }) {
  return (
    <span
      className={cx(
        'relative z-10 grid size-[18px] shrink-0 place-items-center rounded-full',
        state === 'done' && 'bg-ok text-white',
        state === 'error' && 'bg-bad text-white',
        state === 'active' && 'bg-pane text-accent',
        (state === 'idle' || state === 'skipped') && 'bg-pane text-label-3 shadow-[inset_0_0_0_1.5px_var(--hairline-strong)]',
      )}
    >
      {state === 'done' ? (
        <Check className="size-3" strokeWidth={3.2} />
      ) : state === 'error' ? (
        <span className="text-[11px] font-bold leading-none">!</span>
      ) : state === 'active' ? (
        <Spinner className="size-[18px]" />
      ) : null}
    </span>
  )
}

function Steps({ s, live }: { s: Session; live: boolean }) {
  const d = s.diagnosis
  const rows: { label: string; state: StepState; detail: string }[] = [
    {
      label: 'Run on MySQL',
      state: s.steps.run,
      detail: !live
        ? 'Skipped in Paste mode'
        : s.run
          ? s.run.ok
            ? 'Ran without errors'
            : s.run.error.code
              ? `Error ${s.run.error.code}`
              : 'Not executed'
          : 'Capturing MySQL’s error',
    },
    {
      label: 'Diagnose',
      state: s.steps.diagnose,
      detail: d ? describe(d.answer.error_type).label : s.steps.diagnose === 'active' ? 'Reading the query and schema' : '—',
    },
    {
      label: 'Verify the fix',
      state: s.steps.verify,
      detail: !live
        ? 'Needs a live database'
        : s.verify
          ? s.verify.ok
            ? `Passed · ${summarize(s.verify)}`
            : 'Fix still fails'
          : s.steps.verify === 'active'
            ? 'Running the fixed query'
            : d?.answer.error_type === 'no_error'
              ? 'Nothing to verify'
              : '—',
    },
  ]
  return (
    <ol className="relative space-y-3" aria-label="Debugging steps">
      <span className="absolute bottom-2 left-[8.5px] top-2 w-px bg-hairline-strong" aria-hidden />
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3" aria-current={r.state === 'active' ? 'step' : undefined}>
          <StepIcon state={r.state} />
          <span className={cx('text-[13px]', r.state === 'idle' || r.state === 'skipped' ? 'text-label-3' : 'text-label')}>{r.label}</span>
          <span className="ml-auto truncate pl-2 text-[12px] text-label-3">{r.detail}</span>
        </li>
      ))}
    </ol>
  )
}

function InlineDiff({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => {
    const flat = (q: string) => q.replace(/\s+/g, ' ').trim()
    return diffWordsWithSpace(flat(before), flat(after))
  }, [before, after])
  // Stacked before/after: each side highlights only its own changes, so moved clauses stay readable.
  const side = (which: 'removed' | 'added') => (
    <div className="flex gap-2.5 px-3.5 py-2.5">
      <span
        className={cx('select-none pt-px font-mono text-[12px] font-semibold', which === 'removed' ? 'text-bad' : 'text-ok')}
        aria-label={which === 'removed' ? 'Before' : 'After'}
      >
        {which === 'removed' ? '−' : '+'}
      </span>
      <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[12.5px] leading-[1.75] text-label">
        {parts.map((p, i) => {
          if (p[which])
            return (
              <mark
                key={i}
                className={cx(
                  'rounded-[3px] px-[1px]',
                  which === 'removed' ? 'bg-[color-mix(in_srgb,var(--red)_22%,transparent)] text-bad' : 'bg-[color-mix(in_srgb,var(--green)_22%,transparent)] text-ok',
                )}
              >
                {p.value}
              </mark>
            )
          if (p.added || p.removed) return null
          return <span key={i}>{p.value}</span>
        })}
      </pre>
    </div>
  )
  return (
    <div className="pb-1">
      <div className="bg-bad-soft">{side('removed')}</div>
      <div className="bg-ok-soft">{side('added')}</div>
    </div>
  )
}

const Label = ({ children }: { children: ReactNode }) => <h3 className="mb-1 text-[12px] font-medium text-label-3">{children}</h3>

function Verify({ s, live, onDebugAgain }: { s: Session; live: boolean; onDebugAgain: () => void }) {
  const [open, setOpen] = useState(false)
  if (!live || s.steps.verify === 'active' || !s.verify) return null
  const v = s.verify
  if (!v.ok)
    return (
      <div className="rounded-[10px] bg-warn-soft p-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-px size-4 shrink-0 text-warn" strokeWidth={2} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">The fix still fails on MySQL</p>
            <p className="mt-0.5 break-words font-mono text-[12px] text-label-2">{v.error.formatted ?? v.error.message}</p>
          </div>
        </div>
        <Button size="sm" variant="secondary" className="mt-2.5" onClick={onDebugAgain} icon={<RotateCcw className="size-3" strokeWidth={2.4} />}>
          Debug the fixed query
        </Button>
      </div>
    )
  const hasRows = v.kind === 'rows' && v.rows.length > 0
  return (
    <div className="overflow-hidden rounded-[10px] bg-ok-soft">
      <button
        onClick={() => hasRows && setOpen((o) => !o)}
        aria-expanded={hasRows ? open : undefined}
        className={cx('focus-ring flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12.5px]', !hasRows && 'cursor-default')}
      >
        <ShieldCheck className="size-4 shrink-0 text-ok" strokeWidth={2.2} />
        <span className="font-semibold">Verified on MySQL</span>
        <span className="truncate text-label-2">{summarize(v)}</span>
        {hasRows && <ChevronRight className={cx('ml-auto size-3.5 shrink-0 text-label-3 transition-transform', open && 'rotate-90')} strokeWidth={2.4} />}
      </button>
      <AnimatePresence initial={false}>
        {open && v.kind === 'rows' && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="overflow-hidden bg-pane"
          >
            <ResultTable result={v} maxH="max-h-60" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const PHASES = ['Reading the query', 'Matching it against the schema', 'Finding the smallest fix', 'Writing the explanation']

function Thinking() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => Math.min(n + 1, PHASES.length - 1)), 900)
    return () => clearInterval(t)
  }, [])
  return (
    <motion.div {...fade} className="rounded-[12px] bg-sunken p-4 shadow-[inset_0_0_0_1px_var(--hairline)]" aria-live="polite">
      <div className="flex items-center gap-2.5">
        <AppMark className="size-5 animate-[breathe_1.6s_ease-in-out_infinite]" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={i}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="text-[13px] font-medium text-label-2"
          >
            {PHASES[i]}…
          </motion.span>
        </AnimatePresence>
      </div>
      <div className="mt-4 space-y-2" aria-hidden>
        {[92, 74, 86].map((w, k) => (
          <div key={k} className="h-2 overflow-hidden rounded-full bg-fill-2" style={{ width: `${w}%` }}>
            <div className="h-full w-1/3 animate-[shimmer_1.3s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-transparent via-[var(--fill)] to-transparent" />
          </div>
        ))}
      </div>
    </motion.div>
  )
}

function Idle({ live, modelReady, canDebug, onDebug }: { live: boolean; modelReady: boolean; canDebug: boolean; onDebug: () => void }) {
  const steps = live
    ? [
        ['Run', 'QuerySage runs your query on MySQL to capture the exact error.'],
        ['Diagnose', 'The fine-tuned model finds the cause and writes the smallest fix.'],
        ['Verify', 'The fix is tested on your database, then rolled back.'],
      ]
    : [
        ['Read', 'QuerySage reads your query, the pasted schema and any error message.'],
        ['Diagnose', 'The fine-tuned model finds the cause and writes the smallest fix.'],
        ['Review', 'Check the before / after diff, then apply it to the editor.'],
      ]
  return (
    <div className="flex min-h-full flex-col px-6 pb-6 pt-10">
      <div className="relative mb-5 size-12">
        <div className="absolute -inset-6 rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)]" aria-hidden />
        <AppMark className="relative size-12 drop-shadow-[0_2px_6px_rgba(0,0,0,0.18)]" />
      </div>
      {modelReady ? (
        <>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em]">Ready when you are</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-label-2">Write or paste a query, then debug it. Here’s what happens:</p>
        </>
      ) : (
        <>
          <h3 className="text-[17px] font-semibold tracking-[-0.015em]">The model isn’t running</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-label-2">
            {REMOTE
              ? 'The demo server is waking up. Give it a minute.'
              : 'Start Ollama and create the querysage model. Click “Model offline” in the status bar for the steps.'}
          </p>
        </>
      )}

      <ol className="mt-6 space-y-4">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold">{title}</p>
              <p className="text-[12.5px] leading-relaxed text-label-2">{body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-7 flex items-center gap-2.5">
        <Button variant="primary" onClick={onDebug} disabled={!canDebug} icon={<Wand2 className="size-3.5" strokeWidth={2} />}>
          Debug query
        </Button>
        <span className="flex items-center gap-1 text-[12px] text-label-3">
          <Kbd>{MOD}</Kbd>
          <Kbd>⇧</Kbd>
          <Kbd>
            <CornerDownLeft className="size-3" strokeWidth={2.2} />
          </Kbd>
        </span>
      </div>

      <div className="mt-auto pt-10">
        <div className="rounded-[10px] bg-sunken px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--hairline)]">
          <p className="eyebrow">Model</p>
          <p className="mt-1 text-[12.5px] text-label">Qwen3-0.6B · LoRA fine-tuned for MySQL 8</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-label-3">
            {HOSTED_DB ? 'The model runs in your browser. Live mode runs queries on a shared demo database, so don’t enter private data.' : REMOTE ? 'Hosted demo: don’t paste private schemas or data.' : 'Runs on this machine. Your schema and queries never leave it.'}
          </p>
        </div>
      </div>
    </div>
  )
}

const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 420, damping: 36 } },
}

export function Inspector({
  session,
  live,
  modelReady,
  canDebug,
  onDebug,
  onApply,
  onCopy,
  onDebugAgain,
}: {
  session: Session | null
  live: boolean
  modelReady: boolean
  canDebug: boolean
  onDebug: () => void
  onApply: () => void
  onCopy: (t: string) => void
  onDebugAgain: () => void
}) {
  const s = session?.kind === 'debug' ? session : null
  const d = s?.diagnosis
  const a = d?.answer
  const info = a ? describe(a.error_type) : null
  const tint = info ? FAMILY_TINT[info.family] : null
  const ok = a?.error_type === 'no_error'
  const hasFix = !!a && !ok && a.fixed_query.trim() !== s!.sql.trim()
  const [view, setView] = useState<'changes' | 'fixed'>('changes')
  const [ctx, setCtx] = useState(false)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHeader title="Diagnosis">
        {d && (
          <span className="ml-auto text-[12px] tabular-nums text-label-3">
            {(d.metrics.latency_ms / 1000).toFixed(2)} s{d.metrics.tokens_per_sec != null && ` · ${d.metrics.tokens_per_sec.toFixed(0)} tok/s`}
          </span>
        )}
      </PaneHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!s ? (
          <Idle live={live} modelReady={modelReady} canDebug={canDebug} onDebug={onDebug} />
        ) : (
          <div className="space-y-6 p-4">
            <Steps s={s} live={live} />

            {s.failure && (
              <div className="rounded-[10px] bg-bad-soft p-3 text-[13px] leading-relaxed text-label-2" role="alert">
                {s.failure}
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              {s.steps.diagnose === 'active' && <Thinking key="t" />}
              {a && info && tint && (
                <motion.div
                  key={`d-${s.id}`}
                  initial="hidden"
                  animate="show"
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  variants={{ show: { transition: { staggerChildren: 0.06 } } }}
                  className="space-y-5"
                >
                  <motion.div variants={item}>
                    <span
                      className="inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[11.5px] font-semibold"
                      style={{ background: tint.bg, color: tint.fg }}
                    >
                      {ok ? <Check className="size-3" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}
                      {ok ? 'Looks good' : `${FAMILY_NAME[info.family]} issue`}
                    </span>
                    <h3 className="mt-2 text-[20px] font-semibold leading-tight tracking-[-0.02em]">{info.label}</h3>
                  </motion.div>

                  <motion.div variants={item}>
                    <Label>{ok ? 'Summary' : 'What’s wrong'}</Label>
                    <p className="text-[14px] leading-relaxed">{a.cause}</p>
                  </motion.div>

                  {hasFix && (
                    <motion.div variants={item} className="overflow-hidden rounded-[12px] bg-sunken shadow-[inset_0_0_0_1px_var(--hairline)]">
                      <div className="flex items-center justify-between px-2 py-2">
                        <Segmented
                          label="Fix view"
                          size="sm"
                          value={view}
                          onChange={setView}
                          options={[
                            { value: 'changes', label: 'Changes' },
                            { value: 'fixed', label: 'Fixed query' },
                          ]}
                        />
                      </div>
                      {view === 'changes' ? (
                        <InlineDiff before={s.sql} after={a.fixed_query} />
                      ) : (
                        <div className="px-1 py-1">
                          <SqlBlock value={a.fixed_query} />
                        </div>
                      )}
                    </motion.div>
                  )}

                  <motion.div variants={item}>
                    <Label>{ok ? 'Details' : 'Why this works'}</Label>
                    <p className="text-[13.5px] leading-relaxed text-label-2">{a.explanation}</p>
                  </motion.div>

                  {s.steps.verify === 'active' && (
                    <p className="flex items-center gap-2 text-[12.5px] text-label-2">
                      <Spinner className="size-3.5 text-accent" /> Testing the fix on MySQL…
                    </p>
                  )}
                  <Verify s={s} live={live} onDebugAgain={onDebugAgain} />

                  <div>
                    <button
                      onClick={() => setCtx((c) => !c)}
                      aria-expanded={ctx}
                      className="focus-ring -ml-1 flex items-center gap-1 rounded px-1 text-[12px] text-label-3 hover:text-label-2"
                    >
                      <ChevronRight className={cx('size-3.5 transition-transform duration-200', ctx && 'rotate-90')} strokeWidth={2.2} />
                      Schema sent to the model
                    </button>
                    <AnimatePresence initial={false}>
                      {ctx && (
                        <motion.pre
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                          className="overflow-hidden whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-label-3"
                        >
                          <span className="block pt-2">{d!.schema_used}</span>
                        </motion.pre>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {hasFix && (
        <div className="rule-t flex shrink-0 items-center justify-end gap-2 bg-pane px-4 py-3">
          <Button variant="secondary" onClick={() => onCopy(a!.fixed_query)} icon={<Copy className="size-3.5" strokeWidth={2} />}>
            Copy
          </Button>
          <Button
            variant="primary"
            onClick={onApply}
            disabled={s!.applied}
            icon={s!.applied ? <Check className="size-3.5" strokeWidth={2.6} /> : <Wand2 className="size-3.5" strokeWidth={2} />}
          >
            {s!.applied ? 'Applied' : 'Apply fix'}
          </Button>
        </div>
      )}
    </div>
  )
}
