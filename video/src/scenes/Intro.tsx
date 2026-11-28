import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Background, Eyebrow, Mark, Rise, Sql, Wordmark, Words} from '../components';
import {C, easeOut, mono, sans} from '../theme';

/* ================================================================== 1. Hook: a query breaks */

const QUERY = 'SELECT customer_id, COUNT(*) AS rentals\nFROM rental\nWHERE COUNT(*) > 40\nGROUP BY customer_id;';

export const Hook: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const typed = Math.floor(interpolate(f, [12, 78], [0, QUERY.length], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}));
  const err = spring({frame: f - 90, fps, config: {damping: 14, stiffness: 180}});
  const shake = f >= 90 && f < 104 ? Math.sin((f - 90) * 2.2) * (104 - f) * 0.9 : 0;
  const card = spring({frame: f, fps, config: {damping: 200}});
  const caretOn = Math.floor(f / 8) % 2 === 0 && f < 92;
  return (
    <AbsoluteFill>
      <Background glow={0.5} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
        <div
          style={{
            width: 1400,
            borderRadius: 24,
            background: 'rgba(255,255,255,0.94)',
            boxShadow: `0 0 0 1px ${C.line2}, ${C.shadow}`,
            padding: '34px 44px 40px',
            transform: `translateX(${shake}px) scale(${0.96 + 0.04 * card})`,
            opacity: card,
          }}
        >
          <div style={{display: 'flex', gap: 10, marginBottom: 28}}>
            {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
              <span key={c} style={{width: 15, height: 15, borderRadius: 99, background: c, opacity: 0.85}} />
            ))}
            <span style={{marginLeft: 16, fontFamily: mono, fontSize: 20, color: C.text3}}>mysql — sakila</span>
          </div>
          <div style={{fontFamily: mono, fontSize: 40, lineHeight: 1.55, minHeight: 250}}>
            <span style={{color: C.accent}}>mysql&gt; </span>
            <Sql code={QUERY.slice(0, typed)} />
            {caretOn && <span style={{display: 'inline-block', width: 20, height: 44, background: C.accent, verticalAlign: 'text-bottom', marginLeft: 2}} />}
          </div>
          <div
            style={{
              marginTop: 18,
              fontFamily: mono,
              fontSize: 32,
              color: C.red,
              opacity: err,
              transform: `translateY(${(1 - err) * 16}px)`,
              borderRadius: 14,
              background: C.redSoft,
              padding: '16px 22px',
            }}
          >
            ERROR 1111 (HY000): Invalid use of group function
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 2. The problem: a wall of errors */

const ERRORS = [
  "ERROR 1054 (42S22): Unknown column 'release_date' in 'field list'",
  'ERROR 1055 (42000): Expression #2 of SELECT list is not in GROUP BY clause',
  "ERROR 1064 (42000): You have an error in your SQL syntax near '10 title'",
  'ERROR 1242 (21000): Subquery returns more than 1 row',
  "ERROR 1146 (42S02): Table 'shop_db.films' doesn't exist",
  "ERROR 1052 (23000): Column 'film_id' in field list is ambiguous",
  'ERROR 1111 (HY000): Invalid use of group function',
  'ERROR 1136 (21S01): Column count doesn’t match value count at row 1',
  'ERROR 1248 (42000): Every derived table must have its own alias',
  'ERROR 1305 (42000): FUNCTION shop_db.GETDATE does not exist',
  'ERROR 1222 (21000): The used SELECT statements have a different number of columns',
  "ERROR 1066 (42000): Not unique table/alias: 'f'",
];

export const ErrorWall: React.FC = () => {
  const f = useCurrentFrame();
  const rows = Array.from({length: 12}, (_, i) => i);
  return (
    <AbsoluteFill>
      <Background glow={0.6} />
      <AbsoluteFill style={{overflow: 'hidden'}}>
        {rows.map((i) => {
          const depth = [0.45, 0.7, 1][i % 3];
          const dir = i % 2 === 0 ? -1 : 1;
          const x = dir * (f * 2.4 * depth) - 300 + ((i * 397) % 600);
          const appear = interpolate(f, [i * 2, i * 2 + 20], [0, 1], {extrapolateRight: 'clamp'});
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: 40 + i * 86,
                left: x,
                whiteSpace: 'nowrap',
                fontFamily: mono,
                fontSize: 26 + depth * 10,
                color: C.red,
                opacity: appear * (0.12 + depth * 0.22),
                filter: `blur(${(1 - depth) * 4}px)`,
              }}
            >
              {ERRORS[i]}&nbsp;&nbsp;&nbsp;&nbsp;{ERRORS[(i + 5) % 12]}
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(ellipse 60% 45% at center, rgba(245,246,243,0.97), rgba(245,246,243,0.65) 70%, transparent)'}} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: sans}}>
        <div style={{fontSize: 76, fontWeight: 600, letterSpacing: '-0.03em', color: C.text, lineHeight: 1.15}}>
          <Words text="MySQL tells you what broke." delay={8} />
        </div>
        <div style={{fontSize: 76, fontWeight: 600, letterSpacing: '-0.03em', color: C.text3, lineHeight: 1.15, marginTop: 6}}>
          <Words text="Not how to fix it." delay={46} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 3. Logo reveal */

export const LogoReveal: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const tile = spring({frame: f - 2, fps, config: {damping: 16, stiffness: 120}});
  const draw = interpolate(f, [8, 42], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut});
  const leaf = spring({frame: f - 34, fps, config: {damping: 10, stiffness: 140}});
  const slide = spring({frame: f - 58, fps, config: {damping: 200}});
  const word = spring({frame: f - 64, fps, config: {damping: 200}});
  const glow = interpolate(f, [30, 70, 150], [0, 1, 0.75], {extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill>
      <Background glow={0.8 + glow * 0.6} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 44 * slide, transform: `translateX(${(1 - slide) * 0}px)`}}>
          <div style={{position: 'relative'}}>
            <div
              style={{
                position: 'absolute',
                inset: -120,
                background: `radial-gradient(closest-side, rgba(111,209,171,${0.28 * glow}), transparent)`,
              }}
            />
            <Mark size={220} tile={tile} draw={draw} leaf={leaf} style={{position: 'relative', filter: 'drop-shadow(0 24px 40px rgba(29,107,86,0.35))'}} />
          </div>
          <div style={{width: 780 * slide, overflow: 'hidden'}}>
            <Wordmark size={150} reveal={word} />
          </div>
        </div>
        <div style={{position: 'absolute', top: 700, fontFamily: sans, fontSize: 40, color: C.text2, letterSpacing: '-0.01em'}}>
          <Words text="The MySQL debugger that runs on your machine." delay={88} stagger={2} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== 4. How it works */

const STEPS = [
  {n: '01', title: 'Run', body: 'Runs your query on MySQL and captures the exact error.', icon: 'db'},
  {n: '02', title: 'Diagnose', body: 'A fine-tuned Qwen3-0.6B finds the cause and the smallest fix.', icon: 'spark'},
  {n: '03', title: 'Verify', body: 'Tests the fix on your database, then rolls it back.', icon: 'shield'},
];

const StepIcon: React.FC<{kind: string}> = ({kind}) => (
  <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'db' && (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
        <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
      </>
    )}
    {kind === 'spark' && (
      <>
        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
        <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
      </>
    )}
    {kind === 'shield' && (
      <>
        <path d="M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6z" />
        <path d="M8.5 12.5l2.4 2.4 4.6-5" />
      </>
    )}
  </svg>
);

export const HowItWorks: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const line = interpolate(f, [70, 190], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut});
  return (
    <AbsoluteFill>
      <Background glow={0.7} />
      <AbsoluteFill style={{alignItems: 'center', paddingTop: 150, fontFamily: sans}}>
        <Rise delay={0}>
          <Eyebrow style={{textAlign: 'center'}}>How it works</Eyebrow>
        </Rise>
        <div style={{fontSize: 92, fontWeight: 600, letterSpacing: '-0.035em', color: C.text, marginTop: 18}}>
          <Words text="Run. Diagnose. Verify." delay={8} stagger={6} />
        </div>

        <div style={{position: 'relative', display: 'flex', gap: 48, marginTop: 110}}>
          <div style={{position: 'absolute', left: 190, right: 190, top: 52, height: 2, background: C.line2}} />
          <div style={{position: 'absolute', left: 190, top: 52, height: 2, width: (1500 - 380) * line, background: C.accent, boxShadow: `0 0 18px ${C.accent}`}} />
          {STEPS.map((s, i) => {
            const p = spring({frame: f - 40 - i * 26, fps, config: {damping: 200}});
            const done = spring({frame: f - 110 - i * 40, fps, config: {damping: 12, stiffness: 160}});
            return (
              <div
                key={s.n}
                style={{
                  width: 468,
                  opacity: p,
                  transform: `translateY(${(1 - p) * 40}px)`,
                  borderRadius: 28,
                  padding: '0 36px 40px',
                  background: '#ffffff',
                  boxShadow: `0 0 0 1px ${C.line2}, ${C.shadowSm}`,
                }}
              >
                <div
                  style={{
                    width: 104,
                    height: 104,
                    borderRadius: 30,
                    margin: '0 auto',
                    transform: 'translateY(-40%)',
                    display: 'grid',
                    placeItems: 'center',
                    background: C.accentSoft,
                    boxShadow: `0 0 0 1px rgba(111,209,171,${0.2 + 0.5 * done}), 0 0 ${40 * done}px rgba(111,209,171,${0.35 * done})`,
                  }}
                >
                  <StepIcon kind={s.icon} />
                </div>
                <div style={{fontFamily: mono, fontSize: 22, color: C.accent, marginTop: -10}}>{s.n}</div>
                <div style={{fontSize: 46, fontWeight: 600, color: C.text, marginTop: 6, letterSpacing: '-0.02em'}}>{s.title}</div>
                <div style={{fontSize: 27, lineHeight: 1.45, color: C.text2, marginTop: 12}}>{s.body}</div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
