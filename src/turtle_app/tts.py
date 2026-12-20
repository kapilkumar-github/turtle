"""Text to speech.

Speech is made one sentence at a time so playback can start before the whole
reply is synthesized. Each clip comes with estimated word timings for captions.
"""

import io
import json
import re
import urllib.request
import wave
from dataclasses import dataclass

import numpy as np

from .settings import KOKORO_MODEL, KOKORO_VOICES, Settings

_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in _SENTENCE_END.split(text) if s.strip()]


@dataclass
class Clip:
    text: str
    wav: bytes
    duration: float
    words: list[dict]  # [{"w": str, "start": s, "end": s}]


def _word_timings(text: str, duration: float) -> list[dict]:
    """Spread the clip duration over words by character count (an estimate)."""
    words = text.split()
    total = sum(len(w) + 1 for w in words) or 1
    t, out = 0.0, []
    for w in words:
        d = duration * (len(w) + 1) / total
        out.append({"w": w, "start": round(t, 3), "end": round(t + d, 3)})
        t += d
    return out


def _to_wav(samples: np.ndarray, sample_rate: int) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def _wav_duration(data: bytes) -> float:
    with wave.open(io.BytesIO(data)) as w:
        return w.getnframes() / w.getframerate()


class KokoroTTS:
    def __init__(self, voice: str, speed: float) -> None:
        from kokoro_onnx import Kokoro

        for p in (KOKORO_MODEL, KOKORO_VOICES):
            if not p.exists():
                raise FileNotFoundError(f"{p} missing: run scripts/download_models.sh")
        self._kokoro = Kokoro(str(KOKORO_MODEL), str(KOKORO_VOICES))
        self.voice, self.speed = voice, speed

    def synthesize(self, text: str) -> Clip:
        samples, sr = self._kokoro.create(text, voice=self.voice, speed=self.speed, lang="en-us")
        duration = len(samples) / sr
        return Clip(text, _to_wav(samples, sr), duration, _word_timings(text, duration))


class OpenAICompatibleTTS:
    """Any server exposing POST {base}/audio/speech (OpenRouter, Chatterbox API, Kokoro-FastAPI)."""

    def __init__(self, s: Settings) -> None:
        if not (s.openai_tts_base_url and s.openai_tts_model):
            raise ValueError("Set the endpoint URL and model in Settings to use a remote voice")
        self._url = s.openai_tts_base_url.rstrip("/") + "/audio/speech"
        self._s = s

    def synthesize(self, text: str) -> Clip:
        body = json.dumps(
            {
                "model": self._s.openai_tts_model,
                "input": text,
                "voice": self._s.tts_voice,
                "speed": self._s.tts_speed,
                "response_format": "wav",
            }
        ).encode()
        headers = {"Content-Type": "application/json"}
        if self._s.openai_tts_api_key:
            headers["Authorization"] = f"Bearer {self._s.openai_tts_api_key}"
        req = urllib.request.Request(self._url, data=body, headers=headers)
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read()
        duration = _wav_duration(data)
        return Clip(text, data, duration, _word_timings(text, duration))
