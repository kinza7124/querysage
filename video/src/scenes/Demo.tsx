import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Background, Cursor, Mark, Sql} from '../components';
import {C, easeInOut, easeOut, mono, sans} from '../theme';

/* Real data: model output from querysage-Q8_0.gguf on this query, and the verified rows from Sakila. */
const BROKEN = 'SELECT customer_id, COUNT(*) AS rentals\nFROM rental\nWHERE COUNT(*) > 40\nGROUP BY customer_id;';
const FIXED = 'SELECT customer_id, COUNT(*) AS rentals\nFROM rental\nGROUP BY customer_id\nHAVING COUNT(*) > 40;';
const CAUSE = 'An aggregate function is used in WHERE (`COUNT(*) > 40`). WHERE filters rows before grouping, so aggregates are not allowed there.';
const EXPLAIN = 'Moved the aggregate condition `COUNT(*) > 40` from WHERE into a HAVING clause after GROUP BY.';
const ROWS = [
  [75, 41],
  [144, 42],
  [148, 46],
  [236, 42],
  [526, 45],
];

// window geometry (px, inside the 1920x1080 frame)
const WX = 180;
const WY = 56;
const WW = 1560;
const WH = 880;
const TB = 54; // title bar
const SB = 36; // status bar
const SIDE = 250;
const INS = 500;
const MID = WW - SIDE - INS;
const BODY = WH - TB - SB;

const T = {
  click: 80,
  runDone: 100,
  diagDone: 190,
  verifyDone: 262,
  zoomIn: [282, 320],
  zoomOut: [362, 396],
  applyClick: 432,
};

const sp = (f: number, fps: number, at: number, damping = 200) => spring({frame: f - at, fps, config: {damping}});

const Pill: React.FC<{children: React.ReactNode; fg: string; bg: string; style?: React.CSSProperties}> = ({children, fg, bg, style}) => (
  <span
    style={{display: 'inline-flex', alignItems: 'center', gap: 8, height: 32, padding: '0 14px', borderRadius: 99, background: bg, color: fg, fontSize: 18, fontWeight: 600, ...style}}
  >
    {children}
  </span>
);

const Check: React.FC<{size?: number; color?: string}> = ({size = 14, color = '#fff'}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
);

function inline(code: string) {
  // render `code` spans in mono
  return code.split(/(`[^`]+`)/g).map((p, i) =>
    p.startsWith('`') ? (
      <code key={i} style={{fontFamily: mono, fontSize: '0.92em', background: C.fill2, borderRadius: 6, padding: '1px 6px'}}>
        {p.slice(1, -1)}
      </code>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

/* ------------------------------------------------------------------ inspector step row */

const Step: React.FC<{label: string; state: 'idle' | 'active' | 'done'; detail: string; f: number}> = ({label, state, detail, f}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 14, height: 36}}>
    <span
      style={{
        width: 26,
        height: 26,
        borderRadius: 99,
        display: 'grid',
        placeItems: 'center',
        background: state === 'done' ? C.green : C.pane,
        boxShadow: state === 'idle' ? `inset 0 0 0 2px ${C.line2}` : state === 'active' ? `inset 0 0 0 2px ${C.fill}` : 'none',
        position: 'relative',
      }}
    >
      {state === 'done' && <Check />}
      {state === 'active' && (
        <svg width="26" height="26" viewBox="0 0 26 26" style={{position: 'absolute', inset: 0, transform: `rotate(${f * 14}deg)`}}>
          <path d="M13 2 a11 11 0 0 1 11 11" fill="none" stroke={C.accent} strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
    </span>
    <span style={{fontSize: 20, color: state === 'idle' ? C.text3 : C.text}}>{label}</span>
    <span style={{marginLeft: 'auto', fontSize: 17, color: C.text3}}>{detail}</span>
  </div>
);

/* ------------------------------------------------------------------ scene */

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();

  const win = sp(f, fps, 0);
  const runState = f < T.click ? 'idle' : f < T.runDone ? 'active' : 'done';
  const diagState = f < T.runDone ? 'idle' : f < T.diagDone ? 'active' : 'done';
  const verState = f < T.diagDone + 40 ? 'idle' : f < T.verifyDone ? 'active' : 'done';
  const applied = f >= T.applyClick;
  const debugging = f >= T.click;

  // camera: zoom on the inspector, then back
  const z = interpolate(f, [T.zoomIn[0], T.zoomIn[1], T.zoomOut[0], T.zoomOut[1]], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: easeInOut,
  });
  const scale = 1 + 0.3 * z;
  const originX = WX + SIDE + MID + INS / 2;
  const originY = WY + WH / 2;

  // cursor path (window coordinates)
  const debugBtn = {x: SIDE + MID - 74, y: TB + 30};
  const applyBtn = {x: SIDE + MID + INS - 92, y: TB + BODY - 34};
  const start = {x: SIDE + MID - 330, y: TB + 520};
  const toDebug = interpolate(f, [36, 74], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOut});
  const toApply = interpolate(f, [398, 426], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOut});
  let cx = start.x + (debugBtn.x - start.x) * toDebug;
  let cy = start.y + (debugBtn.y - start.y) * toDebug;
  if (f >= 398) {
    cx = debugBtn.x + (applyBtn.x - debugBtn.x) * toApply;
    cy = debugBtn.y + (applyBtn.y - debugBtn.y) * toApply;
  }
  const clickA = interpolate(f, [T.click, T.click + 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const clickB = interpolate(f, [T.applyClick, T.applyClick + 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const cursorOpacity = interpolate(f, [24, 34, 470, 490], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

  const phase = ['Reading the query…', 'Matching it against the schema…', 'Finding the smallest fix…'][Math.min(2, Math.max(0, Math.floor((f - T.runDone) / 30)))];
  const flash = f < T.applyClick ? 0 : interpolate(f, [T.applyClick + 2, T.applyClick + 40], [0.32, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const toast = interpolate(f, [T.applyClick + 4, T.applyClick + 14, T.applyClick + 80, T.applyClick + 92], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const reveal = (d: number) => {
    const p = sp(f, fps, T.diagDone + d);
    return {opacity: p, transform: `translateY(${(1 - p) * 14}px)`};
  };

  return (
    <AbsoluteFill>
      <Background glow={0.55} />
      <AbsoluteFill style={{transformOrigin: `${originX}px ${originY}px`, transform: `scale(${scale})`}}>
        <div
          style={{
            position: 'absolute',
            left: WX,
            top: WY,
            width: WW,
            height: WH,
            borderRadius: 18,
            overflow: 'hidden',
            fontFamily: sans,
            color: C.text,
            background: C.pane,
            boxShadow: `0 0 0 1px ${C.line2}, ${C.shadow}`,
            opacity: win,
            transform: `translateY(${(1 - win) * 60}px) scale(${0.95 + 0.05 * win})`,
          }}
        >
          {/* ---------------- title bar */}
          <div style={{height: TB, display: 'flex', alignItems: 'center', padding: '0 20px', background: C.pane2, boxShadow: `inset 0 -1px 0 ${C.line}`}}>
            <div style={{display: 'flex', gap: 9, marginRight: 22}}>
              {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
                <span key={c} style={{width: 14, height: 14, borderRadius: 99, background: c}} />
              ))}
            </div>
            <Mark size={30} />
            <span style={{marginLeft: 10, fontSize: 21, letterSpacing: '-0.01em'}}>
              <b style={{fontWeight: 600}}>Query</b>
              <span style={{fontWeight: 500, color: C.brandText}}>Sage</span>
            </span>
            <div style={{position: 'absolute', left: WW / 2 - 165, display: 'flex', background: C.fill, borderRadius: 10, padding: 3}}>
              <span style={{padding: '6px 18px', borderRadius: 8, background: '#fff', boxShadow: '0 1px 3px rgba(15,20,18,0.15)', fontSize: 17, fontWeight: 500}}>Live database</span>
              <span style={{padding: '6px 18px', fontSize: 17, fontWeight: 500, color: C.text2}}>Paste schema</span>
            </div>
          </div>

          <div style={{display: 'flex', height: BODY}}>
            {/* ---------------- sidebar */}
            <div style={{width: SIDE, background: C.pane2, boxShadow: `inset -1px 0 0 ${C.line}`, padding: '18px 14px', fontSize: 18}}>
              <div style={{fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', color: C.text3, marginBottom: 8}}>DATABASE</div>
              <div style={{height: 40, borderRadius: 9, background: C.fill, display: 'flex', alignItems: 'center', padding: '0 14px', fontWeight: 500}}>sakila</div>
              <div style={{fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', color: C.text3, margin: '22px 0 8px'}}>TABLES</div>
              {['actor', 'address', 'category', 'customer', 'film', 'film_actor', 'inventory', 'payment', 'rental', 'staff', 'store'].map((t) => (
                <div
                  key={t}
                  style={{
                    height: 34,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '0 10px',
                    borderRadius: 7,
                    background: t === 'rental' ? C.accentSoft : 'transparent',
                    color: t === 'rental' ? C.accent : C.text,
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M3 10h18M9 10v10" />
                  </svg>
                  {t}
                </div>
              ))}
            </div>

            {/* ---------------- center: editor + results */}
            <div style={{width: MID, display: 'flex', flexDirection: 'column'}}>
              <div style={{height: 60, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', boxShadow: `inset 0 -1px 0 ${C.line}`}}>
                <span style={{fontSize: 20, fontWeight: 600}}>{applied ? 'Untitled query' : 'Aggregate in WHERE'}</span>
                <span style={{fontFamily: mono, fontSize: 15, padding: '2px 9px', borderRadius: 6, background: C.fill2, color: C.text2}}>sakila</span>
                <span style={{marginLeft: 'auto', height: 40, padding: '0 16px', borderRadius: 9, display: 'flex', alignItems: 'center', fontSize: 18, background: C.fill, fontWeight: 500}}>
                  ▶&nbsp;&nbsp;Run
                </span>
                <span
                  style={{
                    height: 40,
                    padding: '0 18px',
                    borderRadius: 9,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 18,
                    fontWeight: 600,
                    background: C.accentFill,
                    color: '#fff',
                    transform: `scale(${1 - 0.06 * Math.sin(Math.PI * clickA)})`,
                    boxShadow: debugging && f < T.diagDone ? `0 0 24px rgba(111,209,171,0.45)` : 'none',
                  }}
                >
                  ✦ Debug
                </span>
              </div>
              {/* editor */}
              <div style={{height: 300, position: 'relative', padding: '20px 0', display: 'flex', fontSize: 25, lineHeight: 1.7}}>
                <div style={{width: 60, textAlign: 'right', paddingRight: 18, fontFamily: mono, color: C.text3, fontSize: 19, lineHeight: '42.5px'}}>
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n}>{n}</div>
                  ))}
                </div>
                <Sql code={applied ? FIXED : BROKEN} />
                <div style={{position: 'absolute', inset: 0, background: `rgba(111,209,171,${flash})`}} />
              </div>
              {/* results */}
              <div style={{boxShadow: `inset 0 1px 0 ${C.line2}`, flex: 1, display: 'flex', flexDirection: 'column'}}>
                <div style={{height: 52, display: 'flex', alignItems: 'center', gap: 12, padding: '0 22px', boxShadow: `inset 0 -1px 0 ${C.line}`}}>
                  <span style={{fontSize: 19, fontWeight: 600}}>Result</span>
                  {applied && (
                    <Pill fg={C.green} bg={C.greenSoft} style={{height: 28, fontSize: 16, opacity: sp(f, fps, T.applyClick + 8)}}>
                      <Check color={C.green} size={13} /> Fixed query, verified
                    </Pill>
                  )}
                  {applied && <span style={{marginLeft: 'auto', fontSize: 16, color: C.text3}}>5 rows</span>}
                </div>
                <div style={{padding: 22, flex: 1}}>
                  {!applied && f >= T.runDone && (
                    <div
                      style={{
                        display: 'flex',
                        gap: 16,
                        padding: 20,
                        borderRadius: 14,
                        background: C.redSoft,
                        opacity: sp(f, fps, T.runDone),
                      }}
                    >
                      <span style={{width: 4, borderRadius: 4, background: C.red}} />
                      <div>
                        <div style={{fontSize: 20, fontWeight: 600}}>
                          Error 1111 <span style={{fontFamily: mono, fontWeight: 400, fontSize: 16, color: C.text3, marginLeft: 8}}>SQLSTATE HY000</span>
                        </div>
                        <div style={{fontFamily: mono, fontSize: 19, color: C.text2, marginTop: 6}}>Invalid use of group function</div>
                      </div>
                    </div>
                  )}
                  {applied && (
                    <div style={{fontFamily: mono, fontSize: 19}}>
                      <div style={{display: 'flex', color: C.text2, fontFamily: sans, fontWeight: 600, fontSize: 17, paddingBottom: 10, boxShadow: `inset 0 -1px 0 ${C.line}`}}>
                        <span style={{width: 60, color: C.text3}}>#</span>
                        <span style={{width: 260}}>customer_id</span>
                        <span>rentals</span>
                      </div>
                      {ROWS.map((r, i) => {
                        const p = sp(f, fps, T.applyClick + 14 + i * 4);
                        return (
                          <div key={i} style={{display: 'flex', height: 38, alignItems: 'center', boxShadow: `inset 0 -1px 0 ${C.line}`, opacity: p, transform: `translateX(${(1 - p) * 16}px)`}}>
                            <span style={{width: 60, color: C.text3}}>{i + 1}</span>
                            <span style={{width: 260}}>{r[0]}</span>
                            <span>{r[1]}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ---------------- inspector */}
            <div style={{width: INS, boxShadow: `inset 1px 0 0 ${C.line2}`, display: 'flex', flexDirection: 'column'}}>
              <div style={{height: 60, flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 24px', boxShadow: `inset 0 -1px 0 ${C.line}`}}>
                <span style={{fontSize: 20, fontWeight: 600}}>Diagnosis</span>
                {f >= T.diagDone && <span style={{marginLeft: 'auto', fontSize: 16, color: C.text3, opacity: sp(f, fps, T.diagDone)}}>4.57 s · 22 tok/s</span>}
              </div>
              <div style={{padding: '14px 24px', flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative'}}>
                {!debugging ? (
                  <div style={{paddingTop: 90}}>
                    <Mark size={64} />
                    <div style={{fontSize: 26, fontWeight: 600, marginTop: 20}}>Ready when you are</div>
                    <div style={{fontSize: 18, color: C.text2, marginTop: 8, lineHeight: 1.5}}>Write or paste a query, then debug it.</div>
                  </div>
                ) : (
                  <>
                    <Step f={f} label="Run on MySQL" state={runState} detail={runState === 'done' ? 'Error 1111' : 'Capturing the error'} />
                    <Step f={f} label="Diagnose" state={diagState} detail={diagState === 'done' ? 'Aggregate in WHERE' : diagState === 'active' ? 'Reading query + schema' : '—'} />
                    <Step f={f} label="Verify the fix" state={verState} detail={verState === 'done' ? 'Passed · 5 rows' : verState === 'active' ? 'Running fixed query' : '—'} />

                    {diagState === 'active' && (
                      <div style={{marginTop: 24, borderRadius: 14, background: C.sunken, boxShadow: `inset 0 0 0 1px ${C.line}`, padding: 20}}>
                        <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
                          <Mark size={28} style={{transform: `scale(${1 - 0.06 * Math.sin(f / 5)})`}} />
                          <span style={{fontSize: 19, color: C.text2, fontWeight: 500}}>{phase}</span>
                        </div>
                        {[90, 72, 84].map((w, i) => (
                          <div key={i} style={{height: 12, width: `${w}%`, borderRadius: 99, background: C.fill2, marginTop: 14, overflow: 'hidden'}}>
                            <div
                              style={{
                                height: '100%',
                                width: '35%',
                                background: `linear-gradient(90deg, transparent, ${C.fill}, transparent)`,
                                transform: `translateX(${((f * 6 + i * 40) % 400) - 120}%)`,
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {diagState === 'done' && (
                      <div style={{marginTop: 14}}>
                        <div style={reveal(0)}>
                          <Pill fg={C.teal} bg={C.tealSoft}>● Grouping issue</Pill>
                          <div style={{fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 10}}>Aggregate in WHERE</div>
                        </div>
                        <div style={{...reveal(6), marginTop: 12}}>
                          <div style={{fontSize: 16, color: C.text3, marginBottom: 4}}>What’s wrong</div>
                          <div style={{fontSize: 18.5, lineHeight: 1.5}}>{inline(CAUSE)}</div>
                        </div>
                        <div style={{...reveal(14), marginTop: 12, borderRadius: 12, overflow: 'hidden', boxShadow: `inset 0 0 0 1px ${C.line}`, fontFamily: mono, fontSize: 16, lineHeight: 1.6}}>
                          <div style={{background: C.redSoft, padding: '10px 14px', display: 'flex', gap: 10}}>
                            <span style={{color: C.red}}>−</span>
                            <span>
                              … FROM rental <mark style={{background: 'rgba(255,107,99,0.3)', color: C.red, borderRadius: 4, padding: '0 3px'}}>WHERE COUNT(*) &gt; 40</mark> GROUP BY customer_id;
                            </span>
                          </div>
                          <div style={{background: C.greenSoft, padding: '10px 14px', display: 'flex', gap: 10}}>
                            <span style={{color: C.green}}>+</span>
                            <span>
                              … GROUP BY customer_id <mark style={{background: 'rgba(58,211,106,0.28)', color: C.green, borderRadius: 4, padding: '0 3px'}}>HAVING COUNT(*) &gt; 40</mark>;
                            </span>
                          </div>
                        </div>
                        <div style={{...reveal(22), marginTop: 12}}>
                          <div style={{fontSize: 16, color: C.text3, marginBottom: 4}}>Why this works</div>
                          <div style={{fontSize: 18, lineHeight: 1.5, color: C.text2}}>{inline(EXPLAIN)}</div>
                        </div>
                        {verState === 'done' && (
                          <div
                            style={{
                              marginTop: 12,
                              borderRadius: 12,
                              background: C.greenSoft,
                              padding: '12px 16px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              fontSize: 18,
                              opacity: sp(f, fps, T.verifyDone + 2),
                            }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.green} strokeWidth="2.4">
                              <path d="M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6z" />
                              <path d="M8.5 12.5l2.4 2.4 4.6-5" />
                            </svg>
                            <b style={{fontWeight: 600}}>Verified on MySQL</b>
                            <span style={{color: C.text2}}>5 rows</span>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
              {diagState === 'done' && (
                <div style={{height: 68, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, padding: '0 24px', boxShadow: `inset 0 1px 0 ${C.line}`, opacity: sp(f, fps, T.diagDone + 24)}}>
                  <span style={{height: 42, padding: '0 16px', borderRadius: 9, display: 'flex', alignItems: 'center', fontSize: 18, background: C.fill, fontWeight: 500}}>Copy</span>
                  <span
                    style={{
                      height: 42,
                      padding: '0 18px',
                      borderRadius: 9,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 18,
                      fontWeight: 600,
                      background: applied ? 'rgba(36,128,106,0.45)' : C.accentFill,
                      color: '#fff',
                      transform: `scale(${1 - 0.06 * Math.sin(Math.PI * clickB)})`,
                    }}
                  >
                    {applied ? (
                      <>
                        <Check /> Applied
                      </>
                    ) : (
                      '✦ Apply fix'
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ---------------- status bar */}
          <div style={{height: SB, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 15, color: C.text2, background: C.pane2, boxShadow: `inset 0 1px 0 ${C.line}`}}>
            <span style={{width: 8, height: 8, borderRadius: 9, background: C.green, marginRight: 8}} /> MySQL 8.0 · sakila
            <span style={{marginLeft: 'auto', display: 'flex', alignItems: 'center'}}>
              <span style={{width: 8, height: 8, borderRadius: 9, background: C.green, marginRight: 8}} /> querysage Q8_0 · on-device
            </span>
          </div>

          {/* toast */}
          <div
            style={{
              position: 'absolute',
              left: SIDE + MID / 2 - 170,
              bottom: 64,
              opacity: toast,
              transform: `translateY(${(1 - toast) * 12}px)`,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 20px 10px 12px',
              borderRadius: 99,
              background: '#ffffff',
              boxShadow: `0 0 0 1px ${C.line2}, ${C.shadowSm}`,
              fontSize: 18,
              fontWeight: 500,
            }}
          >
            <span style={{width: 26, height: 26, borderRadius: 99, background: C.green, display: 'grid', placeItems: 'center'}}>
              <Check />
            </span>
            Fix applied to the editor
          </div>

          <div style={{position: 'absolute', inset: 0, opacity: cursorOpacity}}>
            <Cursor x={cx} y={cy} click={f >= T.applyClick ? clickB : clickA} />
          </div>
        </div>
      </AbsoluteFill>

    </AbsoluteFill>
  );
};
