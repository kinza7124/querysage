import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, easeOut, mono, sans} from './theme';

/* ------------------------------------------------------------------ background */

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.5 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/** Deep near-black with a slow-drifting sage glow, vignette and film grain. */
export const Background: React.FC<{glow?: number; hue?: 'sage' | 'mint'}> = ({glow = 1, hue = 'sage'}) => {
  const f = useCurrentFrame();
  const x = 50 + Math.sin(f / 90) * 12;
  const y = 42 + Math.cos(f / 110) * 8;
  const g = hue === 'sage' ? 'rgba(111,209,171,' : 'rgba(150,222,190,';
  return (
    <AbsoluteFill style={{backgroundColor: C.bg}}>
      <AbsoluteFill style={{background: `radial-gradient(900px 640px at ${x}% ${y}%, ${g}${0.30 * glow}), transparent 70%)`}} />
      <AbsoluteFill
        style={{background: `radial-gradient(700px 500px at ${100 - x}% ${100 - y}%, rgba(29,107,86,${0.06 * glow}), transparent 70%)`}}
      />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, transparent 60%, rgba(15,20,18,0.06) 100%)'}} />
      <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.035, mixBlendMode: 'multiply'}} />
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ text */

/** Word-by-word masked rise, like a keynote title. */
export const Words: React.FC<{
  text: string;
  delay?: number;
  stagger?: number;
  style?: React.CSSProperties;
  wordStyle?: (i: number) => React.CSSProperties | undefined;
}> = ({text, delay = 0, stagger = 3, style, wordStyle}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <span style={{display: 'inline-block', ...style}}>
      {text.split(' ').map((w, i) => {
        const p = spring({frame: f - delay - i * stagger, fps, config: {damping: 200, mass: 0.7}});
        return (
          <span key={i} style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '0.12em', marginRight: '0.26em'}}>
            <span style={{display: 'inline-block', transform: `translateY(${(1 - p) * 105}%)`, opacity: Math.min(1, p * 1.4), ...wordStyle?.(i)}}>
              {w}
            </span>
          </span>
        );
      })}
    </span>
  );
};

/** Fade + rise for any block. */
export const Rise: React.FC<{delay?: number; y?: number; children: React.ReactNode; style?: React.CSSProperties}> = ({
  delay = 0,
  y = 24,
  children,
  style,
}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: f - delay, fps, config: {damping: 200, mass: 0.8}});
  return <div style={{opacity: p, transform: `translateY(${(1 - p) * y}px)`, ...style}}>{children}</div>;
};

export const Eyebrow: React.FC<{children: React.ReactNode; color?: string; style?: React.CSSProperties}> = ({children, color = C.accent, style}) => (
  <div style={{fontFamily: sans, fontSize: 22, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color, ...style}}>{children}</div>
);

/* ------------------------------------------------------------------ brand */

const RING = 2 * Math.PI * 13;

/** The QuerySage mark. tile/draw/leaf are 0..1 animation progress. */
export const Mark: React.FC<{size: number; tile?: number; draw?: number; leaf?: number; style?: React.CSSProperties}> = ({
  size,
  tile = 1,
  draw = 1,
  leaf = 1,
  style,
}) => (
  <svg width={size} height={size} viewBox="0 0 64 64" style={style}>
    <defs>
      <linearGradient id="qs-tile" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#2f6152" />
        <stop offset="1" stopColor="#1c3d33" />
      </linearGradient>
    </defs>
    <g style={{transformOrigin: '32px 32px', transform: `scale(${0.85 + 0.15 * tile})`, opacity: tile}}>
      <rect width="64" height="64" rx="15" fill="url(#qs-tile)" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="14.5" fill="none" stroke="#fff" strokeOpacity=".1" />
    </g>
    <circle
      cx="27.5"
      cy="27.5"
      r="13"
      fill="none"
      stroke="#fff"
      strokeWidth="6.5"
      strokeLinecap="round"
      strokeDasharray={RING}
      strokeDashoffset={RING * (1 - draw)}
      transform="rotate(45 27.5 27.5)"
    />
    <g transform={`translate(35 35) scale(${leaf}) translate(-35 -35)`}>
      <path d="M35 35C43 31.5 52.5 40.5 52.5 52.5 40.5 52.5 31.5 43 35 35Z" fill={C.leaf} />
      <path d="M37.5 37.5 49.5 49.5" stroke="#24503f" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  </svg>
);

export const Wordmark: React.FC<{size: number; reveal?: number}> = ({size, reveal = 1}) => (
  <div style={{fontFamily: sans, fontSize: size, letterSpacing: '-0.02em', lineHeight: 1.1, overflow: 'hidden', paddingBottom: size * 0.24, marginBottom: -size * 0.12}}>
    <div style={{transform: `translateY(${(1 - reveal) * 110}%)`, opacity: reveal}}>
      <span style={{fontWeight: 600, color: C.text}}>Query</span>
      <span style={{fontWeight: 500, color: C.brandText}}>Sage</span>
    </div>
  </div>
);

/* ------------------------------------------------------------------ numbers */

export const CountUp: React.FC<{from?: number; to: number; start: number; dur?: number; decimals?: number; suffix?: string}> = ({
  from = 0,
  to,
  start,
  dur = 40,
  decimals = 1,
  suffix = '',
}) => {
  const f = useCurrentFrame();
  const v = interpolate(f, [start, start + dur], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut});
  return (
    <span style={{fontVariantNumeric: 'tabular-nums'}}>
      {v.toFixed(decimals)}
      {suffix}
    </span>
  );
};

/* ------------------------------------------------------------------ SQL */

const KW = new Set([
  'SELECT', 'FROM', 'WHERE', 'GROUP', 'BY', 'ORDER', 'HAVING', 'LIMIT', 'TOP', 'DESC', 'ASC', 'AS', 'IN', 'AND', 'OR', 'JOIN', 'ON', 'NOT', 'NULL', 'IS', 'CREATE', 'TABLE', 'PRIMARY', 'KEY',
]);
const FN = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'NOW', 'ISNULL', 'COALESCE', 'SMALLINT', 'VARCHAR', 'DECIMAL', 'ENUM']);

/** Minimal SQL highlighter (Xcode dark colors). */
export const Sql: React.FC<{code: string; style?: React.CSSProperties}> = ({code, style}) => {
  const parts = code.split(/('[^']*'|\b\d+\b|\b[A-Za-z_]+\b)/g);
  return (
    <span style={{fontFamily: mono, whiteSpace: 'pre-wrap', ...style}}>
      {parts.map((p, i) => {
        if (!p) return null;
        const up = p.toUpperCase();
        let color: string = C.text;
        if (p.startsWith("'")) color = C.str;
        else if (/^\d+$/.test(p)) color = C.num;
        else if (KW.has(up)) color = C.kw;
        else if (FN.has(up)) color = C.fn;
        else if (/^[(),;*.>=<]+$/.test(p.trim())) color = C.op;
        return (
          <span key={i} style={{color, fontWeight: KW.has(up) ? 500 : 400}}>
            {p}
          </span>
        );
      })}
    </span>
  );
};

/* ------------------------------------------------------------------ cursor */

export const Cursor: React.FC<{x: number; y: number; click?: number}> = ({x, y, click = 0}) => (
  <div style={{position: 'absolute', left: x, top: y, width: 0, height: 0, zIndex: 50, pointerEvents: 'none'}}>
    {click > 0 && click < 1 && (
      <div
        style={{
          position: 'absolute',
          left: -28,
          top: -28,
          width: 56,
          height: 56,
          borderRadius: 999,
          border: `3px solid ${C.accent}`,
          opacity: 1 - click,
          transform: `scale(${0.4 + click * 1.1})`,
        }}
      />
    )}
    <svg width="34" height="40" viewBox="0 0 17 20" style={{transform: `scale(${1 - 0.12 * Math.sin(Math.PI * Math.min(1, click * 2))})`, filter: 'drop-shadow(0 3px 6px rgba(15,20,18,0.3))'}}>
      <path d="M1 1 L1 15.5 L4.6 12.2 L7.2 18.2 L9.8 17.1 L7.3 11.3 L12.2 11.3 Z" fill="#fff" stroke="#111" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  </div>
);
