/* Kinetic, word-timed captions for the voiceover (explainer style).
   Each word rises in as it is spoken; *keywords* from the script are set in the brand green. */
import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import vo from './voiceover.json';
import {C, easeOut, sans} from './theme';

type Word = {text: string; key: boolean; start: number; end: number};
type Line = {start: number; end: number; text: string; words: Word[]};
/** Split each spoken line into short phrases (break after . ? ! : or every ~7 words), subtitle style. */
const MAX = 7;
const CHUNKS: Line[] = (vo as Line[]).flatMap((l) => {
  const out: Word[][] = [[]];
  l.words.forEach((w, i) => {
    const cur = out[out.length - 1];
    cur.push(w);
    const brk = /[.?!:]$/.test(w.text) || (/,$/.test(w.text) && cur.length >= 4) || cur.length >= MAX;
    if (brk && i < l.words.length - 1) out.push([]);
  });
  // merge a dangling 1–2 word tail into the previous phrase
  if (out.length > 1 && out[out.length - 1].length <= 2 && out[out.length - 2].length <= MAX) out[out.length - 2].push(...out.pop()!);
  return out.map((ws, i, arr) => ({
    start: ws[0].start,
    end: i < arr.length - 1 ? arr[i + 1][0].start - 1 : l.end,
    text: ws.map((w) => w.text).join(' '),
    words: ws,
  }));
});

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export const Captions: React.FC = () => {
  const f = useCurrentFrame();
  let idx = -1;
  for (let i = 0; i < CHUNKS.length; i++) if (f >= CHUNKS[i].start - 4) idx = i; // latest phrase that has begun
  if (idx < 0 || f > CHUNKS[idx].end + 12) return null;
  const line = CHUNKS[idx];
  const prev = CHUNKS[idx - 1];
  const next = CHUNKS[idx + 1];
  const joinedIn = prev && line.start - prev.end <= 2; // phrase follows another directly: no box re-entry
  const joinedOut = next && next.start - line.end <= 2;

  const boxIn = joinedIn ? 1 : interpolate(f, [line.start - 4, line.start + 6], [0, 1], {...clamp, easing: easeOut});
  const boxOut = joinedOut ? 1 : interpolate(f, [line.end + 2, line.end + 12], [1, 0], {...clamp, easing: easeOut});
  const box = Math.min(boxIn, boxOut);
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 54, pointerEvents: 'none'}}>
      <div
        style={{
          maxWidth: 1380,
          padding: '14px 30px 16px',
          borderRadius: 22,
          background: 'rgba(255,255,255,0.9)',
          boxShadow: `0 0 0 1px ${C.line}, ${C.shadowSm}`,
          backdropFilter: 'blur(14px)',
          fontFamily: sans,
          fontSize: 38,
          lineHeight: 1.32,
          fontWeight: 500,
          letterSpacing: '-0.015em',
          textAlign: 'center',
          color: C.text,
          opacity: box,
          transform: `translateY(${(1 - box) * 14}px) scale(${0.97 + 0.03 * box})`,
        }}
      >
        {line.words.map((w, i) => {
          const p = interpolate(f, [w.start - 2, w.start + 5], [0, 1], {...clamp, easing: easeOut});
          const speaking = f >= w.start && f < w.end + 3;
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                marginRight: '0.26em',
                opacity: 0.18 + 0.82 * p,
                transform: `translateY(${(1 - p) * 10}px)`,
                color: w.key ? C.accent : C.text,
                fontWeight: w.key ? 650 : 500,
                background: w.key && p > 0.5 ? `linear-gradient(transparent 62%, rgba(111,209,171,${0.35 * p}) 62%)` : undefined,
                textShadow: speaking ? '0 0 0.01px currentColor' : undefined,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
