import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Background, CountUp, Eyebrow, Mark, Rise, Wordmark, Words} from '../components';
import {C, easeOut, mono, sans} from '../theme';

/* ================================================================== 6. Results */

const Bar: React.FC<{label: string; base: number; tuned: number; start: number}> = ({label, base, tuned, start}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const b = spring({frame: f - start, fps, config: {damping: 200, mass: 1.2}});
  const t = spring({frame: f - start - 14, fps, config: {damping: 200, mass: 1.2}});
  const W = 1180;
  const row = (name: string, v: number, p: number, color: string, glow: boolean, delay: number) => (
    <div style={{display: 'flex', alignItems: 'center', gap: 28, height: 76}}>
      <div style={{width: 230, fontSize: 28, color: glow ? C.text : C.text2, textAlign: 'right'}}>{name}</div>
      <div style={{width: W, height: 56, borderRadius: 14, background: C.fill2, position: 'relative', overflow: 'hidden'}}>
        <div
          style={{
            width: `${v * p}%`,
            height: '100%',
            borderRadius: 14,
            background: color,
            boxShadow: glow ? `0 0 40px rgba(111,209,171,0.35)` : 'none',
          }}
        />
      </div>
      <div style={{width: 170, fontSize: 48, fontWeight: 600, color: glow ? C.accent : C.text2, letterSpacing: '-0.02em'}}>
        <CountUp to={v} start={start + delay} dur={36} suffix="%" />
      </div>
    </div>
  );
  return (
    <div style={{marginTop: 36}}>
      <div style={{fontSize: 26, color: C.text3, marginLeft: 258, marginBottom: 8}}>{label}</div>
      {row('Qwen3-0.6B', base, b, 'linear-gradient(90deg, #c3c8c5, #aab1ad)', false, 0)}
      {row('QuerySage', tuned, t, `linear-gradient(90deg, ${C.accentFill}, ${C.accent})`, true, 14)}
    </div>
  );
};

export const Results: React.FC = () => {
  return (
    <AbsoluteFill>
      <Background glow={0.8} />
      <AbsoluteFill style={{padding: '110px 140px', fontFamily: sans}}>
        <Rise>
          <Eyebrow>Results · fix accuracy, checked by running every fix on MySQL 8</Eyebrow>
        </Rise>
        <div style={{fontSize: 104, fontWeight: 600, letterSpacing: '-0.04em', color: C.text, marginTop: 14, lineHeight: 1}}>
          <Words text="From 34% to 90%." delay={6} stagger={5} wordStyle={(i) => (i >= 2 ? {color: C.accent} : undefined)} />
        </div>
        <Bar label="735 unseen test queries" base={34.1} tuned={90.3} start={40} />
        <Bar label="55 real-world bugs, hand-written on MySQL's Sakila database" base={36.4} tuned={87.3} start={90} />
        <div style={{display: 'flex', gap: 22, marginTop: 50, marginLeft: 258}}>
          {[
            ['91.6%', 'error type correct'],
            ['100%', 'valid JSON'],
            ['94.8%', 'when MySQL’s error is included'],
          ].map(([n, l], i) => (
            <Rise key={l} delay={170 + i * 10}>
              <div style={{padding: '18px 28px', borderRadius: 18, background: '#ffffff', boxShadow: `0 0 0 1px ${C.line2}, ${C.shadowSm}`}}>
                <span style={{fontSize: 36, fontWeight: 600, color: C.text}}>{n}</span>
                <span style={{fontSize: 26, color: C.text2, marginLeft: 12}}>{l}</span>
              </div>
            </Rise>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 7. Every error type */

const TYPES: [string, number, number][] = [
  ['aggregate in WHERE', 20, 100],
  ['duplicate alias', 46.7, 100],
  ['keyword typo', 66.7, 100],
  ['quoted identifier', 80, 100],
  ['subquery: many rows', 7.1, 100],
  ['trailing comma', 10, 100],
  ['unquoted string', 53.3, 100],
  ['clause order', 10, 96.7],
  ['subquery: many columns', 26.7, 96.7],
  ['unclosed quote', 76.7, 96.7],
  ['unknown table', 46.7, 96.7],
  ['UNION column count', 16.7, 94.4],
  ['derived table alias', 26.7, 93.3],
  ['missing keyword', 56.7, 93.3],
  ['unbalanced parentheses', 50, 93.3],
  ['reserved word', 3.3, 90],
  ['unknown column', 70, 90],
  ['ambiguous column', 53.3, 86.7],
  ['missing GROUP BY', 46.7, 86.7],
  ['valid query (no error)', 11.9, 86.4],
  ['missing comma', 30, 83.3],
  ['SQL dialect (TOP, ILIKE…)', 13.3, 80],
  ['ONLY_FULL_GROUP_BY', 0, 66.7],
  ['INSERT value count', 10, 43.3],
];

export const PerType: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const half = Math.ceil(TYPES.length / 2);
  const col = (items: [string, number, number][], offset: number) => (
    <div style={{width: 780}}>
      {items.map(([name, b, t], i) => {
        const k = offset + i;
        const p = spring({frame: f - 22 - k * 2.2, fps, config: {damping: 200}});
        return (
          <div key={name} style={{display: 'flex', alignItems: 'center', height: 54, gap: 18}}>
            <div style={{width: 310, fontSize: 22, color: C.text2, textAlign: 'right', whiteSpace: 'nowrap'}}>{name}</div>
            <div style={{flex: 1, position: 'relative', height: 28}}>
              <div style={{position: 'absolute', left: 0, top: 0, height: 12, width: `${b * p}%`, borderRadius: 6, background: '#c3c8c5'}} />
              <div
                style={{position: 'absolute', left: 0, top: 15, height: 12, width: `${t * p}%`, borderRadius: 6, background: `linear-gradient(90deg, ${C.accentFill}, ${C.accent})`}}
              />
            </div>
            <div style={{width: 74, fontFamily: mono, fontSize: 21, color: C.accent, opacity: p}}>{Math.round(t)}%</div>
          </div>
        );
      })}
    </div>
  );
  return (
    <AbsoluteFill>
      <Background glow={0.6} />
      <AbsoluteFill style={{padding: '84px 120px', fontFamily: sans}}>
        <div style={{display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between'}}>
          <div style={{fontSize: 70, fontWeight: 600, letterSpacing: '-0.035em', color: C.text}}>
            <Words text="Better at every kind of bug." delay={2} />
          </div>
          <Rise delay={14} style={{display: 'flex', gap: 28, fontSize: 22, color: C.text2, paddingBottom: 14}}>
            <span>
              <span style={{display: 'inline-block', width: 28, height: 10, borderRadius: 5, background: '#c3c8c5', marginRight: 10}} />
              base
            </span>
            <span>
              <span style={{display: 'inline-block', width: 28, height: 10, borderRadius: 5, background: C.accent, marginRight: 10}} />
              fine-tuned
            </span>
          </Rise>
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', marginTop: 44}}>
          {col(TYPES.slice(0, half), 0)}
          {col(TYPES.slice(half), half)}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 8. Small enough for a laptop */

const STATS: {value: number; decimals: number; unit: string; label: string}[] = [
  {value: 0.6, decimals: 1, unit: 'B', label: 'parameters. Qwen3-0.6B with a LoRA fine-tune'},
  {value: 639, decimals: 0, unit: ' MB', label: 'model file (GGUF Q8_0), essentially lossless'},
  {value: 4.4, decimals: 1, unit: ' s', label: 'per diagnosis on a laptop CPU (median)'},
  {value: 36, decimals: 0, unit: ' min', label: 'to train on a free Colab T4'},
];

export const Laptop: React.FC = () => {
  const f = useCurrentFrame();
  const tag = interpolate(f, [150, 175], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut});
  return (
    <AbsoluteFill>
      <Background glow={0.9} hue="mint" />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: sans}}>
        <div style={{fontSize: 96, fontWeight: 600, letterSpacing: '-0.04em', color: C.text}}>
          <Words text="Small enough for a laptop." delay={2} stagger={4} />
        </div>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(4, 360px)', gap: 28, marginTop: 70}}>
          {STATS.map((s, i) => (
            <Rise key={s.label} delay={26 + i * 10} y={36}>
              <div
                style={{
                  height: 280,
                  borderRadius: 28,
                  padding: '38px 34px',
                  background: '#ffffff',
                  boxShadow: `0 0 0 1px ${C.line2}, ${C.shadow}`,
                }}
              >
                <div style={{fontSize: 92, fontWeight: 600, letterSpacing: '-0.04em', color: C.text, lineHeight: 1}}>
                  <CountUp to={s.value} decimals={s.decimals} start={30 + i * 10} dur={44} />
                  <span style={{fontSize: 44, color: C.accent, marginLeft: 4}}>{s.unit}</span>
                </div>
                <div style={{fontSize: 25, lineHeight: 1.4, color: C.text2, marginTop: 26}}>{s.label}</div>
              </div>
            </Rise>
          ))}
        </div>
        <div style={{marginTop: 64, fontSize: 38, color: C.text, opacity: tag, transform: `translateY(${(1 - tag) * 12}px)`, letterSpacing: '-0.01em'}}>
          No GPU. No cloud. <span style={{color: C.accent}}>Your schema never leaves your machine.</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 9. Outro */

export const OutroCard: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const mark = spring({frame: f - 4, fps, config: {damping: 14, stiffness: 120}});
  const word = spring({frame: f - 16, fps, config: {damping: 200}});
  const fadeOut = interpolate(f, [180, 210], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{opacity: fadeOut}}>
      <Background glow={1.1} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: sans}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 36}}>
          <Mark size={150} tile={mark} draw={mark} leaf={mark} style={{filter: 'drop-shadow(0 24px 40px rgba(29,107,86,0.35))'}} />
          <Wordmark size={120} reveal={word} />
        </div>
        <div style={{marginTop: 46, fontSize: 40, color: C.text2}}>
          <Words text="Find the bug. Get the fix. On your machine." delay={36} stagger={2} />
        </div>
        <Rise delay={70} style={{marginTop: 70, display: 'flex', gap: 14}}>
          {['Qwen3-0.6B', 'LoRA', 'GGUF', 'llama.cpp', 'MySQL 8'].map((t) => (
            <span key={t} style={{fontFamily: mono, fontSize: 22, color: C.text2, padding: '8px 18px', borderRadius: 99, boxShadow: `0 0 0 1px ${C.line2}`}}>
              {t}
            </span>
          ))}
        </Rise>
        <Rise delay={92} style={{position: 'absolute', bottom: 160, fontSize: 24, color: C.text3, letterSpacing: '0.02em'}}>
          Built for the Qwen Local Hackathon 2026
        </Rise>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
