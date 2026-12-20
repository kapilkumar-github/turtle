"""Checks the local speech stack without a mic: Kokoro speaks, VAD finds it, Whisper hears it.

    uv run python scripts/speech_selftest.py
"""

import sys
import time

import numpy as np

from turtle_app.stt import Transcriber
from turtle_app.tts import KokoroTTS
from turtle_app.vad import CHUNK, StreamingVAD

SENTENCE = "I would use a hash map to count the frequency of each element."

t = time.monotonic()
tts = KokoroTTS(voice="am_michael", speed=1.0)
clip = tts._kokoro.create(SENTENCE, voice="am_michael", lang="en-us")
samples, sr = clip
print(f"tts: {len(samples) / sr:.2f}s of audio in {time.monotonic() - t:.2f}s")

audio = np.interp(np.linspace(0, len(samples) - 1, int(len(samples) * 16000 / sr)),
                  np.arange(len(samples)), samples).astype(np.float32)
padded = np.concatenate([np.zeros(8000, np.float32), audio, np.zeros(16000, np.float32)])
vad = StreamingVAD()
probs = [vad(padded[i:i + CHUNK]) for i in range(0, len(padded) - CHUNK + 1, CHUNK)]
voiced = sum(p >= 0.5 for p in probs) * 32
print(f"vad: {voiced} ms voiced of {len(audio) / 16:.0f} ms speech")

stt = Transcriber("base.en", "small.en")
for name, model in (("partial", stt.partial), ("final", stt.final)):
    t = time.monotonic()
    text = model.transcribe(audio)
    print(f"stt {name}: {text!r} in {time.monotonic() - t:.2f}s")

ok = "hash map" in text.lower() and voiced > 1000
print("PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
