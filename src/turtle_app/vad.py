"""Streaming Silero VAD, using the ONNX model bundled with faster-whisper."""

from importlib.resources import files

import numpy as np
import onnxruntime

SAMPLE_RATE = 16000
CHUNK = 512  # samples per VAD step at 16 kHz (32 ms)
_CONTEXT = 64


class StreamingVAD:
    """Returns a speech probability for each 512-sample chunk, keeping RNN state across calls."""

    _session: onnxruntime.InferenceSession | None = None

    def __init__(self) -> None:
        if StreamingVAD._session is None:
            opts = onnxruntime.SessionOptions()
            opts.inter_op_num_threads = 1
            opts.intra_op_num_threads = 1
            opts.log_severity_level = 4
            path = files("faster_whisper") / "assets" / "silero_vad_v6.onnx"
            StreamingVAD._session = onnxruntime.InferenceSession(
                str(path), providers=["CPUExecutionProvider"], sess_options=opts
            )
        self.reset()

    def reset(self) -> None:
        self._h = np.zeros((1, 1, 128), dtype=np.float32)
        self._c = np.zeros((1, 1, 128), dtype=np.float32)
        self._context = np.zeros(_CONTEXT, dtype=np.float32)

    def __call__(self, chunk: np.ndarray) -> float:
        if chunk.shape != (CHUNK,):
            raise ValueError(f"VAD expects {CHUNK} samples, got {chunk.shape}")
        x = np.concatenate([self._context, chunk])[None, :]
        prob, self._h, self._c = self._session.run(
            None, {"input": x, "h": self._h, "c": self._c}
        )
        self._context = chunk[-_CONTEXT:]
        return float(np.asarray(prob).reshape(-1)[0])
