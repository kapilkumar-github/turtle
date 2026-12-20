"""Speech to text with faster-whisper on CPU.

A small model gives quick partial captions while the candidate speaks;
a larger one produces the final transcript once they stop.
"""

import threading

import numpy as np
from faster_whisper import WhisperModel

from .settings import WHISPER_DIR


class _Model:
    def __init__(self, name: str, beam_size: int) -> None:
        kwargs = dict(device="cpu", compute_type="int8", download_root=str(WHISPER_DIR))
        try:
            # Offline first: an online check stalls startup when the network is slow.
            self.model = WhisperModel(name, local_files_only=True, **kwargs)
        except Exception:
            self.model = WhisperModel(name, **kwargs)  # not downloaded yet
        self.beam_size = beam_size
        self._lock = threading.Lock()  # one decode at a time per model

    def transcribe(self, audio: np.ndarray) -> str:
        with self._lock:
            segments, _ = self.model.transcribe(
                audio,
                language="en",
                beam_size=self.beam_size,
                condition_on_previous_text=False,
                vad_filter=False,
                without_timestamps=True,
            )
            return " ".join(s.text.strip() for s in segments).strip()


class Transcriber:
    def __init__(self, partial_model: str, final_model: str) -> None:
        self.final = _Model(final_model, beam_size=3)
        if partial_model == final_model:
            self.partial = self.final
        else:
            self.partial = _Model(partial_model, beam_size=1)
