import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ChevronRight, Eye, KeyRound, Search, Table2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { describe, FAMILY_TINT } from '../lib/errorTypes'
import type { Example } from '../lib/examples'
import { timeAgo } from '../lib/hooks'
import type { HistoryItem, Mode, Schema } from '../lib/types'
import { IconButton, Spinner } from './ui'

const Heading = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="mb-1.5 flex h-5 items-center justify-between px-2">
    <h3 className="eyebrow">{children}</h3>
    {right}
  </div>
)

const rowCls = 'focus-ring flex w-full items-center gap-2 rounded-[6px] text-left transition-colors hover:bg-fill-2 active:bg-fill'

function SchemaTree({ schema, loading, onInsert }: { schema: Schema | null; loading: boolean; onInsert: (t: string) => void }) {
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const f = filter.trim().toLowerCase()
  const tables = useMemo(() => {
    if (!schema) return []
    if (!f) return schema.tables
    return schema.tables.filter((t) => t.name.toLowerCase().includes(f) || t.columns.some((c) => c.name.toLowerCase().includes(f)))
  }, [schema, f])

  return (
    <div>
      <Heading right={loading ? <Spinner className="size-3 text-label-3" /> : <span className="text-[11px] tabular-nums text-label-3">{schema?.tables.length ?? 0}</span>}>
        Tables
      </Heading>
      <div className="relative mb-1.5 px-1">
        <Search className="pointer-events-none absolute left-3 top-[7px] size-3.5 text-label-3" strokeWidth={2} />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter"
          aria-label="Filter tables and columns"
          className="focus-ring h-7 w-full rounded-[6px] bg-fill-2 pl-7 pr-2 text-[12.5px] text-label placeholder:text-label-3"
        />
      </div>
      <ul>
        {tables.map((t) => {
          const expanded = open[t.name] ?? (!!f && tables.length <= 5)
          return (
            <li key={t.name}>
              <div className="group flex items-center">
                <button
                  onClick={() => setOpen((o) => ({ ...o, [t.name]: !expanded }))}
                  aria-expanded={expanded}
                  aria-label={`${expanded ? 'Collapse' : 'Expand'} ${t.name}`}
                  className="focus-ring grid h-[26px] w-5 shrink-0 place-items-center rounded-[5px] text-label-3 hover:text-label"
                >
                  <ChevronRight className={cx('size-3 transition-transform duration-200 ease-apple', expanded && 'rotate-90')} strokeWidth={2.5} />
                </button>
                <button onClick={() => onInsert(t.name)} title={`Insert ${t.name}`} className={cx(rowCls, 'h-[26px] min-w-0 px-1.5 text-[13px]')}>
                  {t.view ? (
                    <Eye className="size-[14px] shrink-0 text-[var(--purple)]" strokeWidth={1.8} />
                  ) : (
                    <Table2 className="size-[14px] shrink-0 text-accent" strokeWidth={1.8} />
                  )}
                  <span className="truncate">{t.name}</span>
                </button>
              </div>
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.ul
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                    className="overflow-hidden"
                  >
                    {t.columns.map((c) => (
                      <li key={c.name}>
                        <button onClick={() => onInsert(c.name)} title={`Insert ${c.name}`} className={cx(rowCls, 'h-6 pl-[42px] pr-2 text-[12px]')}>
                          <span className={cx('truncate', c.key === 'PRI' ? 'font-medium text-label' : 'text-label-2')}>{c.name}</span>
                          {c.key === 'PRI' && <KeyRound className="size-3 shrink-0 text-warn" strokeWidth={2} aria-label="primary key" />}
                          <span className="ml-auto max-w-[48%] truncate font-mono text-[10.5px] lowercase text-label-3">{c.type}</span>
                        </button>
                      </li>
                    ))}
                  </motion.ul>
                )}
              </AnimatePresence>
            </li>
          )
        })}
        {schema && !tables.length && <li className="px-2 py-2 text-[12px] text-label-3">No matches</li>}
      </ul>
    </div>
  )
}

export type SidebarProps = {
  open: boolean
  onClose: () => void
  mode: Mode
  modeSwitch: ReactNode
  databases: string[]
  database: string | null
  onDatabase: (db: string) => void
  schema: Schema | null
  schemaLoading: boolean
  pastedSchema: string
  onPastedSchema: (v: string) => void
  onInsert: (text: string) => void
  examples: Example[]
  activeExample: string | null
  onExample: (e: Example) => void
  history: HistoryItem[]
  onHistory: (h: HistoryItem) => void
  onClearHistory: () => void
}

export function Sidebar(p: SidebarProps) {
  const body = (
    <div className="space-y-6 px-2 pb-8 pt-3">
      <div className="md:hidden">{p.modeSwitch}</div>
      {p.mode === 'live' ? (
        <>
          <div>
            <Heading>Database</Heading>
            <div className="relative px-1">
              <select
                value={p.database ?? ''}
                onChange={(e) => p.onDatabase(e.target.value)}
                disabled={!p.databases.length}
                aria-label="Database"
                className="focus-ring h-[30px] w-full appearance-none rounded-[7px] bg-pane pl-2.5 pr-8 text-[13px] font-medium text-label shadow-[0_0_0_1px_var(--hairline-strong)] disabled:text-label-3 dark:bg-fill"
              >
                {!p.databases.length && <option value="">{p.schemaLoading ? 'Loading…' : 'Not connected'}</option>}
                {p.databases.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-2 size-3.5 text-label-3" strokeWidth={2.2} />
            </div>
          </div>
          <SchemaTree schema={p.schema} loading={p.schemaLoading} onInsert={p.onInsert} />
        </>
      ) : (
        <div>
          <Heading>Schema</Heading>
          <div className="px-1">
            <textarea
              value={p.pastedSchema}
              onChange={(e) => p.onPastedSchema(e.target.value)}
              spellCheck={false}
              rows={11}
              aria-label="Schema (CREATE TABLE statements)"
              placeholder={'CREATE TABLE orders (\n  id INT PRIMARY KEY,\n  total DECIMAL(10,2)\n);'}
              className="focus-ring w-full resize-y rounded-[7px] bg-pane p-2.5 font-mono text-[11.5px] leading-relaxed text-label shadow-[0_0_0_1px_var(--hairline-strong)] placeholder:text-label-3 dark:bg-fill-2"
            />
            <p className="mt-1 px-0.5 text-[11.5px] leading-snug text-label-3">CREATE TABLE statements for the tables your query uses.</p>
          </div>
        </div>
      )}

      <div>
        <Heading>Examples</Heading>
        <ul>
          {p.examples.map((e) => {
            const tint = FAMILY_TINT[describe(e.type).family]
            const active = p.activeExample === e.title
            return (
              <li key={e.title}>
                <button
                  onClick={() => p.onExample(e)}
                  title={e.hint}
                  aria-current={active || undefined}
                  className={cx(rowCls, 'h-[30px] px-2 text-[13px]', active && 'bg-accent-soft font-medium text-accent hover:bg-accent-soft')}
                >
                  <span className="size-[7px] shrink-0 rounded-full" style={{ background: tint.fg }} aria-hidden />
                  <span className="truncate">{e.title}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {p.history.length > 0 && (
        <div>
          <Heading
            right={
              <button onClick={p.onClearHistory} className="focus-ring rounded px-1 text-[11.5px] text-label-3 hover:text-label">
                Clear
              </button>
            }
          >
            Recent
          </Heading>
          <ul>
            {p.history.map((h) => {
              const info = describe(h.errorType)
              return (
                <li key={h.id}>
                  <button onClick={() => p.onHistory(h)} className={cx(rowCls, 'items-start px-2 py-1.5')}>
                    <span className="mt-[6px] size-[7px] shrink-0 rounded-full" style={{ background: FAMILY_TINT[info.family].fg }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[11.5px] text-label">{h.sql.replace(/\s+/g, ' ')}</span>
                      <span className="block truncate text-[11px] text-label-3">
                        {info.label} · {timeAgo(h.at)}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )

  return (
    <>
      <aside className="hidden w-[248px] shrink-0 overflow-y-auto bg-sidebar shadow-[inset_-1px_0_0_var(--hairline)] xl:block" aria-label="Sidebar">
        {body}
      </aside>
      <AnimatePresence>
        {p.open && (
          <motion.div className="fixed inset-0 z-50 xl:hidden" initial="hidden" animate="show" exit="hidden">
            <motion.div className="absolute inset-0 bg-black/25" variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }} onClick={p.onClose} />
            <motion.aside
              variants={{ hidden: { x: '-100%' }, show: { x: 0 } }}
              transition={{ type: 'spring', stiffness: 440, damping: 42 }}
              className="absolute inset-y-0 left-0 w-[300px] max-w-[86vw] overflow-y-auto bg-sidebar shadow-pop"
              aria-label="Sidebar"
            >
              <div className="flex justify-end px-2 pt-2">
                <IconButton label="Close sidebar" onClick={p.onClose}>
                  <X className="size-4" strokeWidth={2} />
                </IconButton>
              </div>
              {body}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
