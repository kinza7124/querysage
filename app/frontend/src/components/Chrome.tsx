import { AnimatePresence, motion } from 'motion/react'
import { Monitor, Moon, PanelLeft, Sun } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BROWSER, HOSTED_DB, REMOTE } from '../lib/api'
import { cx } from '../lib/cx'
import type { ThemePref } from '../lib/hooks'
import type { Diagnosis, Mode, Status } from '../lib/types'
import { AppMark, Dot, IconButton, Segmented, Wordmark } from './ui'

/* ------------------------------------------------------------------ title bar */

export function Titlebar({
  mode,
  onMode,
  theme,
  onTheme,
  onToggleSidebar,
}: {
  mode: Mode
  onMode: (m: Mode) => void
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  onToggleSidebar: () => void
}) {
  return (
    <header className="vibrancy rule-b relative z-30 flex h-12 shrink-0 items-center gap-2 px-3">
      <IconButton label="Toggle sidebar" onClick={onToggleSidebar} className="xl:hidden">
        <PanelLeft className="size-[17px]" strokeWidth={1.6} />
      </IconButton>
      <div className="flex items-center gap-2 pl-1">
        <AppMark className="size-[24px] drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]" />
        <Wordmark />
      </div>

      <div className="absolute left-1/2 hidden -translate-x-1/2 md:block">
        <Segmented<Mode>
          label="Schema source"
          value={mode}
          onChange={onMode}
          options={[
            { value: 'live', label: 'Live database', title: 'Read the schema from MySQL, run and verify queries' },
            { value: 'paste', label: 'Paste schema', title: 'No database: paste CREATE TABLE statements' },
          ]}
        />
      </div>

      <div className="ml-auto">
        <Segmented<ThemePref>
          label="Appearance"
          size="sm"
          value={theme}
          onChange={onTheme}
          options={[
            { value: 'light', label: <Sun className="size-[13px]" strokeWidth={2} />, title: 'Light appearance' },
            { value: 'system', label: <Monitor className="size-[13px]" strokeWidth={2} />, title: 'Match system appearance' },
            { value: 'dark', label: <Moon className="size-[13px]" strokeWidth={2} />, title: 'Dark appearance' },
          ]}
        />
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ status bar */

function StatusItem({
  tone,
  children,
  title,
  body,
  align = 'left',
}: {
  tone: 'ok' | 'bad' | 'idle'
  children: ReactNode
  title: string
  body: ReactNode
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="focus-ring flex h-[22px] items-center gap-1.5 rounded-[5px] px-1.5 text-label-2 transition-colors hover:bg-fill-2 hover:text-label"
      >
        <Dot tone={tone} />
        {children}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={title}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.1 } }}
            transition={{ type: 'spring', stiffness: 560, damping: 38 }}
            className={cx('vibrancy absolute bottom-7 z-50', align === 'left' ? 'left-0' : 'right-0', ' w-[320px] rounded-[12px] p-3.5 text-[12.5px] leading-relaxed shadow-pop')}
          >
            <p className="mb-1 font-semibold text-label">{title}</p>
            <div className="space-y-2 text-label-2">{body}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const Cmd = ({ children }: { children: ReactNode }) => (
  <code className="block rounded-[6px] bg-fill-2 px-2 py-1.5 text-[11.5px] text-label">{children}</code>
)

export function StatusBar({ status, database, last }: { status: Status | null; database: string | null; last: Diagnosis['metrics'] | null }) {
  const db = status?.mysql
  const m = status?.model
  const modelLabel = m ? `${m.name}${m.variant ? ` ${m.variant}` : ''}` : 'querysage'
  return (
    <footer className="vibrancy rule-t relative z-30 flex h-[28px] shrink-0 items-center gap-1 px-2 text-[11.5px]">
      <StatusItem
        tone={!status ? 'idle' : db?.ok ? 'ok' : 'bad'}
        title={db?.ok ? `MySQL ${db.version}` : 'MySQL is not connected'}
        body={
          db?.ok ? (
            <p>
              {HOSTED_DB ? 'Connected to the shared demo database (Sakila). ' : <>Connected to <span className="font-mono">{db.host}</span>. </>}
              Every query runs in a transaction that is rolled back, and schema-changing statements are never executed.
            </p>
          ) : (
            <>
              <p>{db?.detail ?? 'Checking…'}</p>
              {BROWSER ? (
                <p>
                  Run it locally in a few commands:{' '}
                  <a className="text-accent underline" href="https://github.com/kinza7124/querysage/blob/main/docs/LOCAL_SETUP.md" target="_blank" rel="noreferrer">
                    setup guide
                  </a>
                  .
                </p>
              ) : (
                !REMOTE && (
                  <p>
                    Set your credentials in <span className="font-mono">app/backend/.env</span> and restart the backend, or switch to Paste schema.
                  </p>
                )
              )}
            </>
          )
        }
      >
        {db?.ok ? (
          <>
            MySQL {db.version?.split('-')[0]}
            {database && <span className="text-label-3">· {database}</span>}
          </>
        ) : BROWSER ? (
          HOSTED_DB ? 'Demo database offline' : 'Live database: local app only'
        ) : (
          'MySQL offline'
        )}
      </StatusItem>

      <span className="ml-auto" />
      {last && (
        <span className="hidden items-center gap-2 px-1.5 tabular-nums text-label-3 sm:flex">
          Last diagnosis {(last.latency_ms / 1000).toFixed(2)} s
          {last.tokens_per_sec != null && <> · {last.tokens_per_sec.toFixed(0)} tok/s</>}
        </span>
      )}
      <StatusItem
        align="right"
        tone={!status ? 'idle' : m?.ok ? 'ok' : 'bad'}
        title={m?.ok ? `${modelLabel} is ready` : 'Model not available'}
        body={
          m?.ok ? (
            <p>
              {m.engine === 'browser' ? (
                <>
                  Fine-tuned Qwen3-0.6B ({m.variant}), running inside this browser tab with llama.cpp compiled to WebAssembly. It downloads once
                  (about 640 MB) and is then cached{m.loaded ? '' : '. It loads on your first Debug'}. Your queries and schema never leave this machine.
                </>
              ) : REMOTE ? (
                'Running on the hosted QuerySage demo server. Queries and schemas you enter are sent to that server, so don’t paste private data.'
              ) : m.engine === 'llama.cpp' ? (
                <>
                  Fine-tuned Qwen3-0.6B, loaded inside the backend with llama.cpp from <span className="font-mono">{m.file}</span>
                  {m.loaded ? '' : ' (loading…)'}. Your queries and schema never leave this machine.
                </>
              ) : (
                <>
                  Running in Ollama at <span className="font-mono">{m.url}</span>. Your queries and schema never leave this machine.
                </>
              )}
            </p>
          ) : (
            <>
              <p>{m?.detail ?? 'Checking…'}</p>
              {!REMOTE &&
                (m?.engine === 'ollama' ? (
                  <>
                    <p>Or run the model inside the backend: put the GGUF at</p>
                    <Cmd>deploy/querysage-Q8_0.gguf</Cmd>
                    <p>and restart the backend.</p>
                  </>
                ) : (
                  <p>Download the GGUF into the deploy folder as querysage-Q8_0.gguf, then restart the backend.</p>
                ))}
            </>
          )
        }
      >
        <span className={cx(!m?.ok && 'text-label-2')}>{m?.ok ? `${modelLabel} · ${m.engine === 'browser' ? 'in your browser' : REMOTE ? 'hosted demo' : 'on-device'}` : 'Model offline'}</span>
      </StatusItem>
    </footer>
  )
}
