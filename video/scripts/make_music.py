"""Synthesize an original ambient score for the launch video (royalty-free: generated here).

    python scripts/make_music.py   ->  public/music.wav  (48 kHz stereo, ~97 s)

Timeline (seconds) matches the Remotion scene cuts in src/Launch.tsx:
  0.0  hook + error wall : low drone, tension
  8.9  logo reveal       : swell + bloom chord
 20.6  live-database demo: pad progression + arpeggio + soft pulse
 40.1  paste-schema demo : (continues)
 48.5  before / after    : soft bloom accent
 64.9  results           : lift (brighter voicing)
 88.3  outro             : resolve, pulse stops, long tail
"""
import wave
from pathlib import Path

import numpy as np

SR = 48000          # same rate as the video's AAC track: no resampling, no clipping
DUR = 97.0
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(7)

LOGO, DEMO, PASTE, COMPARE, RESULTS, OUTRO, END = 8.93, 20.6, 40.07, 48.53, 64.93, 88.33, 95.33
BPM = 100
BEAT = 60 / BPM


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env(start, attack, hold, release):
    """Linear-attack / exponential-release envelope over the whole timeline."""
    e = np.zeros(N)
    a0, a1 = int(start * SR), int((start + attack) * SR)
    h1 = int((start + attack + hold) * SR)
    r1 = min(N, int((start + attack + hold + release) * SR))
    a1, h1 = min(a1, N), min(h1, N)
    if a1 > a0:
        e[a0:a1] = np.linspace(0, 1, a1 - a0)
    e[a1:h1] = 1
    if r1 > h1:
        e[h1:r1] = np.exp(-np.linspace(0, 6, r1 - h1))
    return e


def soft_saw(freq, harmonics=10, detune=0.0):
    out = np.zeros(N)
    for k in range(1, harmonics + 1):
        out += np.sin(2 * np.pi * freq * (1 + detune) * k * t + k) / k ** 1.6   # gentle rolloff = "filtered" saw
    return out


L = np.zeros(N)
R = np.zeros(N)

# ---- 1. tension drone (A1 + E2), slowly breathing, under the hook / error wall
drone = (np.sin(2 * np.pi * midi(33) * t) + 0.5 * np.sin(2 * np.pi * midi(40) * t + 1)) * (0.55 + 0.45 * np.sin(2 * np.pi * 0.25 * t))
drone *= env(0, 1.5, LOGO - 1.5, 2.5) * 0.10
L += drone
R += drone

# ---- 2. riser into the logo (filtered noise swell)
noise = rng.standard_normal(N)
swell = np.convolve(noise, np.ones(40) / 40, mode='same')
swell_env = np.clip((t - (LOGO - 2.4)) / 2.4, 0, 1) ** 2 * (t < LOGO + 0.05)
L += swell * swell_env * 0.22
R += np.roll(swell, 200) * swell_env * 0.22

# ---- 3. bloom chord at the logo
for m, pan in [(57, 0.3), (61, 0.7), (64, 0.5), (68, 0.2), (71, 0.8)]:
    tone = np.sin(2 * np.pi * midi(m) * t) + 0.3 * np.sin(2 * np.pi * midi(m + 12) * t)
    e = env(LOGO, 0.02, 0.2, 5.0) * 0.07
    L += tone * e * (1 - pan)
    R += tone * e * pan

# ---- 4. pad progression from the logo to the outro: A  F#m  D  E  (A major, hopeful)
CHORDS = [[45, 57, 61, 64, 68], [42, 54, 57, 61, 66], [38, 50, 57, 62, 66], [40, 52, 56, 59, 64]]
bar = 4 * BEAT
start = LOGO + 1.0
i = 0
while start < OUTRO:
    notes = CHORDS[i % 4]
    if start >= RESULTS:
        notes = notes + [notes[2] + 12]          # brighter voicing for the results lift
    length = min(2 * bar, OUTRO - start)
    e = env(start, 1.2, length - 0.6, 2.6) * 0.035
    for j, m in enumerate(notes):
        v = soft_saw(midi(m), 8, detune=0.0015 * (j % 2 * 2 - 1))
        pan = 0.35 + 0.3 * (j % 2)
        g = 0.8 if m < 50 else 1
        L += v * e * (1 - pan) * g
        R += v * e * pan * g
    start += 2 * bar
    i += 1

# soft bloom accents at the paste-schema and before/after cuts
for at in (PASTE, COMPARE):
    for m, pan in [(64, 0.3), (69, 0.7), (73, 0.5)]:
        tone = np.sin(2 * np.pi * midi(m) * t)
        e = env(at, 0.02, 0.1, 3.0) * 0.035
        L += tone * e * (1 - pan)
        R += tone * e * pan

# final resolve chord (A add9) for the outro
for j, m in enumerate([45, 57, 61, 64, 71, 76]):
    v = soft_saw(midi(m), 8, detune=0.001 * j)
    e = env(OUTRO, 0.8, 3.5, 4.0) * 0.04
    L += v * e * (0.6 if j % 2 else 0.4)
    R += v * e * (0.4 if j % 2 else 0.6)

# ---- 5. plucked arpeggio (1/8 notes) from the demo to the outro
step = BEAT / 2
k = 0
tt = DEMO
while tt < OUTRO - 0.2:
    chord = CHORDS[int((tt - (LOGO + 1.0)) // (2 * bar)) % 4]
    pattern = [chord[1] + 12, chord[2] + 12, chord[3] + 12, chord[2] + 12, chord[4] + 12, chord[3] + 12, chord[2] + 12, chord[1] + 24]
    m = pattern[k % 8]
    s0 = int(tt * SR)
    seg = np.arange(min(int(0.6 * SR), N - s0)) / SR
    pluck = (np.sin(2 * np.pi * midi(m) * seg) + 0.25 * np.sin(2 * np.pi * midi(m) * 2 * seg)) * np.exp(-seg * 7) * 0.05
    pan = 0.3 + 0.4 * ((k * 3) % 5) / 4
    L[s0:s0 + len(seg)] += pluck * (1 - pan)
    R[s0:s0 + len(seg)] += pluck * pan
    tt += step
    k += 1

# ---- 6. soft pulse: muted kick on beats 1 and 3, low in the mix
tt = DEMO
while tt < OUTRO:
    s0 = int(tt * SR)
    seg = np.arange(min(int(0.35 * SR), N - s0)) / SR
    f_sweep = 95 * np.exp(-seg * 18) + 42
    kick = np.sin(2 * np.pi * np.cumsum(f_sweep) / SR) * np.exp(-seg * 11) * 0.22
    L[s0:s0 + len(seg)] += kick
    R[s0:s0 + len(seg)] += kick
    tt += 2 * BEAT


# ---- 7. space: feedback delays as a light reverb
def delay(x, seconds, fb, mix):
    d = int(seconds * SR)
    y = x.copy()
    for rep in range(1, 6):
        y[d * rep:] += x[:-d * rep] * (fb ** rep) * mix
    return y


L, R = delay(L, 0.31, 0.45, 0.6), delay(R, 0.37, 0.45, 0.6)

# ---- master: fades, soft limiter, normalize
master = np.clip(t / 0.8, 0, 1) * np.clip((END + 1.0 - t) / 2.5, 0, 1)
L, R = np.tanh(L * master * 1.6), np.tanh(R * master * 1.6)
peak = max(np.abs(L).max(), np.abs(R).max())
L, R = L / peak * 0.8, R / peak * 0.8

out = Path(__file__).resolve().parents[1] / 'public' / 'music.wav'
pcm = (np.stack([L, R], axis=1) * 32767).astype('<i2')
with wave.open(str(out), 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(f'wrote {out} ({DUR:.0f}s)')
