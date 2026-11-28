"""Generate the conversational voiceover + word-timed captions for the launch video.

    python scripts/make_voiceover.py
      -> public/voiceover.wav   (48 kHz stereo, all lines placed on the timeline)
      -> src/voiceover.json     (lines with per-word timings, in frames, for the captions)

Voice: Microsoft neural TTS via edge-tts (only this script's text is sent to the service).
Each line has a start time (seconds) and a deadline (the next scene cut). If a line would
overrun its deadline, it is re-synthesized slightly faster.
"""
import asyncio
import json
import subprocess
import tempfile
import wave
from pathlib import Path

import edge_tts
import numpy as np

VOICE = 'en-US-AndrewMultilingualNeural'
SR = 48000
FPS = 30
DUR = 95.4
ROOT = Path(__file__).resolve().parents[1]

# (start s, must end by s, text). Scene cuts: hook 0, errors 4.5, logo 8.9, how 13.4, demo 20.6,
# paste 40.1, compare 48.5, results 64.9, types 75.4, laptop 80.9, outro 88.3, end 95.3
LINES = [
    (0.4, 4.4, "You write a query, hit enter... and MySQL says *no*."),
    (4.8, 8.9, "It tells you *what* broke. Never *how* to fix it."),
    (9.4, 13.4, "Meet *QuerySage*: a MySQL debugger that lives on *your laptop*."),
    (13.8, 20.4, "It *runs* your query, *finds* the real cause, and *tests* the fix before you ever see it."),
    (21.0, 26.0, "Let's try one. This query counts rentals per customer... and it *fails*."),
    (26.4, 31.0, "QuerySage spots it right away: you can't put *COUNT* inside a *WHERE*."),
    (31.3, 35.6, "So it moves that check into *HAVING*, and tests it on *your data*."),
    (35.9, 39.9, "One click to apply. *Real rows*, safely rolled back."),
    (40.4, 48.3, "No database handy? Just *paste your tables*. It still catches things like *TOP 10*, which isn't MySQL."),
    (48.8, 53.6, "But does the fine-tuning really help? *Same bug*, *two models*."),
    (54.4, 58.8, "The original model often hands your query back *unchanged*. Still broken."),
    (59.4, 64.6, "Across fifty-five real bugs, base Qwen fixes *twenty*. QuerySage fixes *forty-eight*."),
    (65.3, 75.2, "On seven hundred unseen queries, fix accuracy jumps from *thirty-four* to *ninety percent*. And every fix is checked by *actually running it*."),
    (75.8, 80.8, "It gets better at almost *every kind* of bug."),
    (81.3, 88.1, "The whole model is *640 megabytes*. No GPU. No cloud. Your schema *never leaves your machine*."),
    (88.8, 94.8, "QuerySage. Find the bug, get the fix, *on your machine*. Try it free on *GitHub*."),
]


CACHE = ROOT / '.vo-cache'   # git-ignored: finished lines are never requested twice


async def synth(text: str, mp3: Path):
    import hashlib, shutil
    CACHE.mkdir(exist_ok=True)
    key = hashlib.sha1(f'{VOICE}|{text}'.encode()).hexdigest()[:16]
    c_mp3, c_json = CACHE / f'{key}.mp3', CACHE / f'{key}.json'
    if c_mp3.exists() and c_json.exists():
        shutil.copy(c_mp3, mp3)
        return json.loads(c_json.read_text(encoding='utf-8'))
    for attempt in range(12):                      # the free endpoint rate-limits bursts
        try:
            words = await _synth(text, mp3)
            shutil.copy(mp3, c_mp3)
            c_json.write_text(json.dumps(words), encoding='utf-8')
            await asyncio.sleep(20)   # pace requests: the free endpoint throttles bursts
            return words
        except edge_tts.exceptions.NoAudioReceived:
            wait = 45 + 15 * attempt
            print(f'    (rate-limited, retrying in {wait}s)')
            await asyncio.sleep(wait)
    raise RuntimeError(f'TTS failed: {text}')


async def _synth(text: str, mp3: Path):
    words = []
    com = edge_tts.Communicate(text.replace('*', ''), VOICE, boundary='WordBoundary')
    with open(mp3, 'wb') as fh:
        async for chunk in com.stream():
            if chunk['type'] == 'audio':
                fh.write(chunk['data'])
            elif chunk['type'] == 'WordBoundary':
                words.append({'text': chunk['text'], 'start': chunk['offset'] / 1e7, 'end': (chunk['offset'] + chunk['duration']) / 1e7})
    return words


def decode(mp3: Path) -> np.ndarray:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mp3), '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768


async def main():
    track = np.zeros(int(SR * DUR), dtype=np.float32)
    out_lines = []
    tmp = Path(tempfile.mkdtemp())
    for i, (start, deadline, text) in enumerate(LINES):
        mp3 = tmp / f'l{i}.mp3'
        words = await synth(text, mp3)
        pcm = decode(mp3)
        nz = np.flatnonzero(np.abs(pcm) > 0.01)            # trim silence at both ends
        lead = nz[0] / SR
        pcm = pcm[nz[0]: nz[-1] + 1]
        tempo = max(1.0, (len(pcm) / SR) / (deadline - start))
        if tempo > 1.0:                                       # speed up (pitch-preserving) to fit the scene
            tempo = min(tempo, 1.22)
            wav = tmp / f'l{i}.wav'
            sf = (pcm * 32767).astype('<i2').tobytes()
            pcm = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', f'atempo={tempo:.4f}', '-f', 's16le', '-'],
                                               input=sf, capture_output=True, check=True).stdout, dtype='<i2').astype(np.float32) / 32768
        a = int(start * SR)
        track[a:a + len(pcm)] += pcm[: len(track) - a]
        # keyword flags from *markers*, matched to spoken words in order
        flagged, inside = [], False
        for tok in text.split():
            opens = tok.startswith('*')
            closes = tok.rstrip('.,:?!').endswith('*')
            flagged.append(inside or opens)
            inside = (inside or opens) and not closes
        out_words = []
        for k, w in enumerate(words):
            t0 = start + (w['start'] - lead) / tempo
            t1 = start + (w['end'] - lead) / tempo
            shown = text.split()[k].replace('*', '') if len(words) == len(text.split()) else w['text']   # keep the script's punctuation
            out_words.append({'text': shown, 'key': bool(flagged[k]) if k < len(flagged) else False, 'start': round(t0 * FPS), 'end': round(t1 * FPS)})
        out_lines.append({'start': round(start * FPS), 'end': round((start + len(pcm) / SR) * FPS), 'text': text.replace('*', ''), 'words': out_words})
        over = start + len(pcm) / SR - deadline
        print(f'{start:5.1f}s  x{tempo:.2f}  {len(pcm) / SR:4.1f}s / {deadline - start:4.1f}s  {"OVER %.2fs" % over if over > 0.05 else ""} {text[:55]}')

    track = track / max(1e-6, np.abs(track).max()) * 0.9
    pcm = (np.stack([track, track], axis=1) * 32767).astype('<i2')
    with wave.open(str(ROOT / 'public' / 'voiceover.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    (ROOT / 'src' / 'voiceover.json').write_text(json.dumps(out_lines, indent=1), encoding='utf-8')
    print('wrote public/voiceover.wav and src/voiceover.json')


asyncio.run(main())
