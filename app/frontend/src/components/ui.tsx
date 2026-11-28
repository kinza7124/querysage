import { motion } from 'motion/react'
import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'plain'
  size?: 'sm' | 'md'
  icon?: ReactNode
  trailing?: ReactNode
}

/** macOS-style push button: rounded rectangle, hairline border, subtle press. */
export function Button({ variant = 'secondary', size = 'md', icon, trailing, className, children, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      className={cx(
        'focus-ring inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] font-medium',
        'transition-[background-color,color,box-shadow,opacity] duration-150 active:brightness-95',
        'disabled:opacity-40 disabled:active:brightness-100',
        size === 'sm' && 'h-[26px] px-2.5 text-[12.5px]',
        size === 'md' && 'h-[30px] px-3 text-[13px]',
        variant === 'primary' &&
          'bg-accent-fill bg-[image:linear-gradient(180deg,rgba(255,255,255,0.10),rgba(255,255,255,0))] text-white shadow-btn hover:bg-accent-fill-hover',
        variant === 'secondary' &&
          'bg-pane text-label shadow-[0_0_0_1px_var(--hairline-strong),0_1px_1px_rgba(0,0,0,0.04)] hover:bg-fill-2 dark:bg-fill',
        variant === 'plain' && 'text-label-2 hover:bg-fill-2 hover:text-label',
        className,
      )}
    >
      {icon}
      {children}
      {trailing}
    </button>
  )
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx(
        'focus-ring grid size-7 place-items-center rounded-[6px] text-label-2 transition-colors duration-150',
        'hover:bg-fill-2 hover:text-label active:bg-fill disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-fill-2 px-1 font-sans text-[11px] font-medium text-label-2 shadow-[inset_0_-1px_0_var(--hairline-strong)]">
      {children}
    </kbd>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; title?: string }[]
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex rounded-[8px] bg-fill p-[2px]">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            aria-label={o.title}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'focus-ring relative z-10 flex items-center justify-center gap-1.5 rounded-[6px] font-medium transition-colors duration-150',
              size === 'md' ? 'h-[24px] px-3 text-[12.5px]' : 'h-[22px] px-2 text-[12px]',
              active ? 'text-label' : 'text-label-2 hover:text-label',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${label}`}
                className="absolute inset-0 -z-10 rounded-[6px] bg-pane shadow-[0_1px_2px_rgba(0,0,0,0.14),0_0_0_0.5px_rgba(0,0,0,0.05)] dark:bg-[#5a5a5f]"
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx('size-4 animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

/** QuerySage mark: a Q whose tail is a sage leaf (also reads as a magnifier). Source: /brand/querysage-mark.svg */
export function AppMark({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f6152" />
          <stop offset="1" stopColor="#1c3d33" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <rect x="0.5" y="0.5" width="63" height="63" rx="14.5" fill="none" stroke="#fff" strokeOpacity=".08" />
      <circle cx="27.5" cy="27.5" r="13" fill="none" stroke="#fff" strokeWidth="6.5" />
      <path d="M35 35C43 31.5 52.5 40.5 52.5 52.5 40.5 52.5 31.5 43 35 35Z" fill="#b8e0ab" />
      <path d="M37.5 37.5 49.5 49.5" stroke="#24503f" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** Wordmark: "Query" in the label color, "Sage" in the brand green. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx('text-[15px] tracking-[-0.015em]', className)}>
      <span className="font-semibold text-label">Query</span>
      <span className="font-medium text-brand">Sage</span>
    </span>
  )
}

export function Dot({ tone }: { tone: 'ok' | 'bad' | 'idle' }) {
  return (
    <span
      className={cx('inline-block size-[7px] shrink-0 rounded-full', tone === 'ok' && 'bg-ok', tone === 'bad' && 'bg-bad', tone === 'idle' && 'bg-label-3')}
      aria-hidden
    />
  )
}
