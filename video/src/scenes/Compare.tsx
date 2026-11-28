import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Background, Eyebrow, Mark, Rise, Sql, Words} from '../components';
import {C, mono, sans} from '../theme';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const sp = (f: number, fps: number, at: number, damping = 200) => spring({frame: f - at, fps, config: {damping}});

const Check: React.FC<{size?: number; color?: string}> = ({size = 16, color = '#fff'}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
);
const Cross: React.FC<{size?: number; color?: string}> = ({size = 16, color = '#fff'}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3.4" strokeLinecap="round">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/** SQL with one substring highlighted (the part the model changed). */
const MarkedSql: React.FC<{code: string; mark?: string; tone?: 'good' | 'bad'; style?: React.CSSProperties}> = ({code, mark, tone = 'good', style}) => {
  if (!mark || !code.includes(mark)) return <Sql code={code} style={style} />;
  const [a, b] = [code.slice(0, code.indexOf(mark)), code.slice(code.indexOf(mark) + mark.length)];
  const bg = tone === 'good' ? 'rgba(34,150,79,0.13)' : 'rgba(229,72,77,0.12)';
  const ring = tone === 'good' ? 'rgba(34,150,79,0.45)' : 'rgba(214,52,47,0.45)';
  return (
    <span style={{whiteSpace: 'pre-wrap', ...style}}>
      <Sql code={a} />
      <span style={{background: bg, boxShadow: `0 0 0 1.5px ${ring}`, borderRadius: 6, padding: '0 3px'}}>
        <Sql code={mark} />
      </span>
      <Sql code={b} />
    </span>
  );
};

/* ================================================================== Paste-schema mode */

const SCHEMA = "CREATE TABLE film (\n  film_id SMALLINT PRIMARY KEY,\n  title VARCHAR(128),\n  rental_rate DECIMAL(4,2),\n  rating ENUM('G','PG','R')\n);";
const QUERY = 'SELECT TOP 10 title, rental_rate\nFROM film\nORDER BY rental_rate DESC;';
const FIXED = 'SELECT title, rental_rate\nFROM film\nORDER BY rental_rate DESC\nLIMIT 10;';

const PStep: React.FC<{label: string; state: 'skip' | 'active' | 'done' | 'idle'; detail: string; f: number}> = ({label, state, detail, f}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 14, height: 40}}>
    <span
      style={{
        width: 26,
        height: 26,
        borderRadius: 99,
        display: 'grid',
        placeItems: 'center',
        position: 'relative',
        background: state === 'done' ? C.green : 'transparent',
        boxShadow: state === 'done' ? 'none' : `inset 0 0 0 2px ${state === 'skip' ? C.line : C.line2}`,
      }}
    >
      {state === 'done' && <Check size={14} />}
      {state === 'active' && (
        <svg width="26" height="26" viewBox="0 0 26 26" style={{position: 'absolute', inset: 0, transform: `rotate(${f * 14}deg)`}}>
          <path d="M13 2 a11 11 0 0 1 11 11" fill="none" stroke={C.accent} strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
    </span>
    <span style={{fontSize: 21, color: state === 'skip' || state === 'idle' ? C.text3 : C.text}}>{label}</span>
    <span style={{marginLeft: 'auto', fontSize: 17, color: C.text3}}>{detail}</span>
  </div>
);

export const PasteMode: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const win = sp(f, fps, 8);
  const chars = Math.round(interpolate(f, [24, 74], [0, SCHEMA.length], clamp));
  const errIn = sp(f, fps, 80);
  const press = interpolate(f, [100, 106, 112], [0, 1, 0], clamp);
  const diag = f < 108 ? 'idle' : f < 158 ? 'active' : 'done';
  const reveal = sp(f, fps, 158, 18);
  const phase = ['Reading the pasted schema…', 'Matching it against the query…', 'Finding the smallest fix…'][
    Math.min(2, Math.max(0, Math.floor((f - 108) / 17)))
  ];

  return (
    <AbsoluteFill>
      <Background glow={0.7} />
      <AbsoluteFill style={{fontFamily: sans, alignItems: 'center'}}>
        <div style={{marginTop: 64, textAlign: 'center'}}>
          <Rise>
            <Eyebrow>Mode 2 · Paste schema</Eyebrow>
          </Rise>
          <div style={{fontSize: 64, fontWeight: 600, letterSpacing: '-0.035em', color: C.text, marginTop: 10}}>
            <Words text="No database? Paste the schema." delay={4} stagger={4} wordStyle={(i) => (i >= 2 ? {color: C.accent} : undefined)} />
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            top: 226,
            width: 1640,
            height: 724,
            borderRadius: 24,
            overflow: 'hidden',
            background: C.pane,
            boxShadow: `0 0 0 1px ${C.line2}, ${C.shadow}`,
            opacity: win,
            transform: `translateY(${(1 - win) * 60}px) scale(${0.96 + 0.04 * win})`,
          }}
        >
          {/* title bar */}
          <div style={{height: 64, display: 'flex', alignItems: 'center', padding: '0 22px', background: C.pane2, boxShadow: `inset 0 -1px 0 ${C.line}`}}>
            <div style={{display: 'flex', gap: 9, marginRight: 22}}>
              {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
                <span key={c} style={{width: 14, height: 14, borderRadius: 99, background: c}} />
              ))}
            </div>
            <Mark size={32} />
            <span style={{marginLeft: 12, fontSize: 23, letterSpacing: '-0.02em'}}>
              <span style={{fontWeight: 600, color: C.text}}>Query</span>
              <span style={{fontWeight: 500, color: C.brandText}}>Sage</span>
            </span>
            <div style={{marginLeft: 110, display: 'flex', padding: 4, borderRadius: 12, background: C.fill2, fontSize: 19, fontWeight: 500}}>
              <span style={{padding: '8px 18px', color: C.text3}}>Live database</span>
              <span style={{padding: '8px 18px', borderRadius: 9, background: C.fill, color: C.text}}>Paste schema</span>
            </div>
            <span
              style={{
                marginLeft: 'auto',
                height: 44,
                padding: '0 22px',
                borderRadius: 11,
                display: 'flex',
                alignItems: 'center',
                fontSize: 20,
                fontWeight: 600,
                color: '#fff',
                background: C.accentFill,
                boxShadow: press > 0 ? `0 0 0 ${6 * press}px rgba(111,209,171,0.25)` : 'none',
                transform: `scale(${1 - 0.06 * press})`,
              }}
            >
              ✦ Debug
            </span>
          </div>

          <div style={{display: 'flex', height: 660}}>
            {/* pasted schema */}
            <div style={{width: 430, background: C.pane2, boxShadow: `inset -1px 0 0 ${C.line}`, padding: 24}}>
              <div style={{fontSize: 15, fontWeight: 700, letterSpacing: '0.1em', color: C.text3, marginBottom: 12}}>SCHEMA</div>
              <div style={{borderRadius: 14, background: C.sunken, boxShadow: `inset 0 0 0 1.5px rgba(29,107,86,0.3)`, padding: 18, minHeight: 210}}>
                <Sql code={SCHEMA.slice(0, chars)} style={{fontSize: 17, lineHeight: 1.65, whiteSpace: 'pre'}} />
                {f < 80 && <span style={{display: 'inline-block', width: 2, height: 20, background: C.accent, opacity: Math.floor(f / 8) % 2, verticalAlign: 'middle'}} />}
              </div>
              <div style={{fontSize: 17, color: C.text3, marginTop: 14, lineHeight: 1.5}}>No connection needed. The model reads the pasted tables.</div>
            </div>

            {/* query + pasted error */}
            <div style={{flex: 1, display: 'flex', flexDirection: 'column'}}>
              <div style={{height: 300, padding: '30px 0', display: 'flex', fontSize: 30, lineHeight: 1.7}}>
                <div style={{width: 64, textAlign: 'right', paddingRight: 22, fontFamily: mono, fontSize: 20, color: C.text3, lineHeight: '51px'}}>
                  {[1, 2, 3].map((n) => (
                    <div key={n}>{n}</div>
                  ))}
                </div>
                <Sql code={QUERY} />
              </div>
              <div style={{boxShadow: `inset 0 1px 0 ${C.line}`, flex: 1, padding: 26, opacity: errIn, transform: `translateY(${(1 - errIn) * 16}px)`}}>
                <div style={{fontSize: 21, fontWeight: 600, color: C.text, marginBottom: 14}}>MySQL error <span style={{color: C.text3, fontWeight: 400}}>(optional)</span></div>
                <div style={{borderRadius: 14, background: C.redSoft, boxShadow: `inset 3px 0 0 ${C.red}`, padding: '16px 20px', fontFamily: mono, fontSize: 19, lineHeight: 1.55, color: C.text2}}>
                  <span style={{color: C.red, fontWeight: 600}}>ERROR 1064 (42000)</span>: You have an error in your SQL syntax … near '10 title, rental_rate FROM film'
                </div>
                <div style={{fontSize: 17, color: C.text3, marginTop: 12}}>Pasted from your client, so the model sees exactly what MySQL said.</div>
              </div>
            </div>

            {/* inspector */}
            <div style={{width: 540, boxShadow: `inset 1px 0 0 ${C.line}`, padding: '24px 30px', background: C.pane2}}>
              <div style={{fontSize: 22, fontWeight: 600, color: C.text, marginBottom: 12}}>Diagnosis</div>
              <PStep f={f} label="Run on MySQL" state="skip" detail="skipped in Paste mode" />
              <PStep f={f} label="Diagnose" state={diag} detail={diag === 'done' ? 'Not MySQL syntax' : diag === 'active' ? 'on-device' : ''} />
              <PStep f={f} label="Verify the fix" state="skip" detail="needs a live database" />

              {diag === 'active' && (
                <div style={{marginTop: 24, padding: 20, borderRadius: 16, background: C.fill2, boxShadow: `inset 0 0 0 1px ${C.line}`}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: 12, fontSize: 20, color: C.text2, fontWeight: 500}}>
                    <Mark size={28} style={{transform: `scale(${1 - 0.07 * Math.sin(f / 4)})`}} /> {phase}
                  </div>
                  {[88, 70, 80].map((w, i) => (
                    <div key={i} style={{height: 11, width: `${w}%`, marginTop: 13, borderRadius: 9, background: C.fill2, overflow: 'hidden'}}>
                      <div
                        style={{
                          height: '100%',
                          width: '35%',
                          background: 'linear-gradient(90deg, transparent, rgba(29,107,86,0.18), transparent)',
                          transform: `translateX(${((f * 7 + i * 40) % 400) - 120}%)`,
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {diag === 'done' && (
                <div style={{marginTop: 18, opacity: reveal, transform: `translateY(${(1 - reveal) * 16}px)`}}>
                  <span style={{display: 'inline-flex', alignItems: 'center', height: 32, padding: '0 14px', borderRadius: 99, background: C.pinkSoft, color: C.pink, fontSize: 18, fontWeight: 600}}>
                    ● Dialect issue
                  </span>
                  <div style={{fontSize: 34, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, marginTop: 12}}>Not MySQL syntax</div>
                  <div style={{fontSize: 20, lineHeight: 1.5, color: C.text2, marginTop: 8}}>
                    <code style={{fontFamily: mono, background: C.fill2, borderRadius: 6, padding: '1px 6px'}}>TOP 10</code> is SQL Server syntax. MySQL uses{' '}
                    <code style={{fontFamily: mono, background: C.fill2, borderRadius: 6, padding: '1px 6px'}}>LIMIT</code> at the end.
                  </div>
                  <div style={{marginTop: 16, borderRadius: 14, background: C.greenSoft, boxShadow: `inset 3px 0 0 ${C.green}`, padding: '14px 18px', fontSize: 20, lineHeight: 1.6}}>
                    <MarkedSql code={FIXED} mark="LIMIT 10" />
                  </div>
                  <div style={{display: 'flex', gap: 10, marginTop: 14, fontSize: 18, color: C.text3}}>
                    <span>4.3 s</span>·<span>laptop CPU</span>·<span style={{color: C.accent, fontWeight: 600}}>on-device</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ================================================================== Before / after: same bug, two models */

/* Real predictions from results/preds_{base,finetuned}_test_real.jsonl (ids qs-real-038, -022, -014). */
type Case = {
  title: string;
  broken: string;
  error: string;
  base: string;
  baseMark?: string;
  baseVerdict: string;
  tuned: string;
  tunedMark: string;
};

const CASES: Case[] = [
  {
    title: 'Subquery returns many rows',
    broken: 'SELECT title FROM film\nWHERE film_id = (\n  SELECT film_id FROM film_actor WHERE actor_id = 1);',
    error: 'ERROR 1242 (21000): Subquery returns more than 1 row',
    base: 'SELECT title FROM film\nWHERE film_id = (\n  SELECT film_id FROM film_actor\n  WHERE actor_id = 1 AND film_id IS NULL);',
    baseMark: 'AND film_id IS NULL',
    baseVerdict: 'Runs, but returns the wrong rows',
    tuned: 'SELECT title FROM film\nWHERE film_id IN (\n  SELECT film_id FROM film_actor\n  WHERE actor_id = 1);',
    tunedMark: 'IN',
  },
  {
    title: 'A SQL Server habit',
    broken: "SELECT rental_id,\n  ISNULL(return_date, 'not returned')\n    AS returned\nFROM rental LIMIT 20;",
    error: "ERROR 1582 (42000): Incorrect parameter count in the call to native function 'ISNULL'",
    base: "SELECT rental_id,\n  ISNULL(return_date, 'not returned')\n    AS returned\nFROM rental LIMIT 20;",
    baseVerdict: 'Unchanged: still fails on MySQL',
    tuned: "SELECT rental_id,\n  COALESCE(return_date, 'not returned')\n    AS returned\nFROM rental LIMIT 20;",
    tunedMark: 'COALESCE',
  },
  {
    title: 'Clauses in the wrong order',
    broken: 'SELECT rating, AVG(length) FROM film\nGROUP BY rating\nWHERE rental_rate > 2;',
    error: "ERROR 1064 (42000): You have an error in your SQL syntax … near 'WHERE rental_rate > 2'",
    base: 'SELECT rating, AVG(length) FROM film\nGROUP BY rating\nWHERE rental_rate > 2',
    baseVerdict: 'Unchanged: still fails on MySQL',
    tuned: 'SELECT rating, AVG(length) FROM film\nWHERE rental_rate > 2\nGROUP BY rating;',
    tunedMark: 'WHERE rental_rate > 2',
  },
];

const CASE_START = 34;
const CASE_LEN = 138;

const Verdict: React.FC<{ok: boolean; text: string; p: number}> = ({ok, text, p}) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 12,
      height: 46,
      padding: '0 20px 0 12px',
      borderRadius: 99,
      background: ok ? C.greenSoft : C.redSoft,
      color: ok ? C.green : C.red,
      fontSize: 21,
      fontWeight: 600,
      opacity: p,
      transform: `scale(${0.85 + 0.15 * p})`,
      transformOrigin: 'left center',
    }}
  >
    <span style={{width: 28, height: 28, borderRadius: 99, display: 'grid', placeItems: 'center', background: ok ? C.green : C.red}}>
      {ok ? <Check size={15} /> : <Cross size={14} />}
    </span>
    {text}
  </div>
);

const ModelCard: React.FC<{name: string; tag: string; hero: boolean; code: string; mark?: string; ok: boolean; verdict: string; p: number; vp: number}> = ({
  name,
  tag,
  hero,
  code,
  mark,
  ok,
  verdict,
  p,
  vp,
}) => (
  <div
    style={{
      flex: 1,
      borderRadius: 22,
      padding: '26px 30px',
      background: hero ? 'linear-gradient(180deg, #eef7f2, #ffffff)' : C.pane,
      boxShadow: hero ? `inset 0 0 0 1.5px rgba(29,107,86,0.35), ${C.shadow}` : `inset 0 0 0 1px ${C.line2}, ${C.shadowSm}`,
      opacity: p,
      transform: `translateY(${(1 - p) * 30}px)`,
    }}
  >
    <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
      {hero ? <Mark size={36} /> : <span style={{width: 36, height: 36, borderRadius: 10, background: '#e9ebe9', display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 700, color: C.text2}}>Q</span>}
      <span style={{fontSize: 28, fontWeight: 600, color: hero ? C.text : C.text2}}>{name}</span>
      <span style={{fontSize: 18, color: C.text3}}>{tag}</span>
    </div>
    <div style={{marginTop: 20, minHeight: 150, borderRadius: 14, background: C.sunken, padding: '18px 22px', fontSize: 23, lineHeight: 1.6}}>
      <MarkedSql code={code} mark={mark} tone={ok ? 'good' : 'bad'} />
    </div>
    <div style={{marginTop: 20}}>
      <Verdict ok={ok} text={verdict} p={vp} />
    </div>
  </div>
);

export const BeforeAfter: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const idx = Math.min(CASES.length - 1, Math.max(0, Math.floor((f - CASE_START) / CASE_LEN)));
  const c = CASES[idx];
  const lf = f - CASE_START - idx * CASE_LEN; // local frame in this case
  const last = idx === CASES.length - 1;
  const out = last ? 1 : interpolate(lf, [CASE_LEN - 12, CASE_LEN], [1, 0], clamp);
  const qIn = sp(lf, fps, 0);
  const bIn = sp(lf, fps, 16);
  const tIn = sp(lf, fps, 34);
  const bV = sp(lf, fps, 50, 14);
  const tV = sp(lf, fps, 68, 14);
  const tally = sp(f, fps, CASE_START + 2 * CASE_LEN + 96);

  return (
    <AbsoluteFill>
      <Background glow={0.75} hue="mint" />
      <AbsoluteFill style={{fontFamily: sans, padding: '70px 140px'}}>
        <div style={{display: 'flex', alignItems: 'flex-end'}}>
          <div>
            <Rise>
              <Eyebrow>Before / after · real outputs on hand-written Sakila bugs</Eyebrow>
            </Rise>
            <div style={{fontSize: 76, fontWeight: 600, letterSpacing: '-0.04em', color: C.text, marginTop: 10, lineHeight: 1.05}}>
              <Words text="Same bug. Two models." delay={4} stagger={4} wordStyle={(i) => (i >= 2 ? {color: C.accent} : undefined)} />
            </div>
          </div>
          <div style={{marginLeft: 'auto', display: 'flex', gap: 10, paddingBottom: 14}}>
            {CASES.map((_, i) => (
              <span key={i} style={{width: i === idx ? 40 : 12, height: 12, borderRadius: 99, background: i === idx ? C.accent : C.fill}} />
            ))}
          </div>
        </div>

        <div style={{opacity: out}}>
          {/* the broken query */}
          <div
            style={{
              marginTop: 30,
              borderRadius: 22,
              padding: '22px 30px',
              background: C.pane,
              boxShadow: `inset 0 0 0 1px ${C.line2}, ${C.shadowSm}`,
              opacity: qIn,
              transform: `translateY(${(1 - qIn) * 24}px)`,
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 14, fontSize: 20, color: C.text3, marginBottom: 12}}>
              <span style={{fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase'}}>The bug</span>
              <span style={{color: C.text2, fontSize: 22}}>· {c.title}</span>
            </div>
            <div style={{display: 'flex', gap: 40, alignItems: 'center'}}>
              <div style={{fontSize: 24, lineHeight: 1.6, flex: 1.25}}>
                <Sql code={c.broken} />
              </div>
              <div style={{flex: 1, borderRadius: 12, background: C.redSoft, boxShadow: `inset 3px 0 0 ${C.red}`, padding: '14px 18px', fontFamily: mono, fontSize: 18, lineHeight: 1.5, color: C.text2}}>
                {c.error}
              </div>
            </div>
          </div>

          {/* the two answers */}
          <div style={{display: 'flex', gap: 34, marginTop: 28}}>
            <ModelCard name="Qwen3-0.6B" tag="base model" hero={false} code={c.base} mark={c.baseMark} ok={false} verdict={c.baseVerdict} p={bIn} vp={bV} />
            <ModelCard name="QuerySage" tag="fine-tuned · same 0.6B size" hero code={c.tuned} mark={c.tunedMark} ok verdict="Same rows as the correct query" p={tIn} vp={tV} />
          </div>
        </div>

        {/* tally */}
        <div
          style={{
            position: 'absolute',
            left: 140,
            right: 140,
            bottom: 196,
            textAlign: 'center',
            fontSize: 32,
            color: C.text2,
            opacity: tally,
            transform: `translateY(${(1 - tally) * 16}px)`,
          }}
        >
          Across all 55 real-world bugs: the base model fixes <b style={{color: C.text, fontWeight: 600}}>20</b>, QuerySage fixes{' '}
          <b style={{color: C.accent, fontWeight: 700, fontSize: 40}}>48</b>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const BEFORE_AFTER_FRAMES = CASE_START + CASES.length * CASE_LEN + 60;
