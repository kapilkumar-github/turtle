"""Keeps speech models loaded and swaps them when settings change."""

import copy
import threading

from .settings import Settings
from .stt import Transcriber
from .tts import KokoroTTS, OpenAICompatibleTTS


class Speech:
    def __init__(self) -> None:
        self._stt_lock = threading.Lock()
        self._kokoro_lock = threading.Lock()
        self._stt: Transcriber | None = None
        self._stt_key: tuple[str, str] | None = None
        self._kokoro: KokoroTTS | None = None

    def stt(self, s: Settings) -> Transcriber:
        key = (s.stt_partial_model, s.stt_final_model)
        with self._stt_lock:
            if key != self._stt_key:
                self._stt = Transcriber(*key)
                self._stt_key = key
            return self._stt

    def kokoro(self) -> KokoroTTS:
        with self._kokoro_lock:
            if self._kokoro is None:
                self._kokoro = KokoroTTS(voice="am_michael", speed=1.0)
            return self._kokoro

    def tts(self, s: Settings) -> KokoroTTS | OpenAICompatibleTTS:
        if s.tts_provider == "openai":
            return OpenAICompatibleTTS(s)
        voice = copy.copy(self.kokoro())  # shares the loaded model
        voice.voice, voice.speed = s.tts_voice, s.tts_speed
        return voice
