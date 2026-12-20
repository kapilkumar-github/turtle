"""Fixed paths and constants, plus the user-editable settings model.

Editable settings live in the local database (see store.py) and are changed
from the app's Settings screen.
"""

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "models"
DATA_DIR = ROOT / "data"
WHISPER_DIR = MODELS_DIR / "whisper"
KOKORO_MODEL = MODELS_DIR / "kokoro" / "kokoro-v1.0.onnx"
KOKORO_VOICES = MODELS_DIR / "kokoro" / "voices-v1.0.bin"

# Browser origins allowed to call the API and open WebSockets.
ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

# Turn-taking.
VAD_START_THRESHOLD = 0.5
VAD_END_THRESHOLD = 0.35
MAX_UTTERANCE_S = 60.0
PARTIAL_INTERVAL_S = 0.8

AgentName = Literal["claude", "codex", "gemini"]


class Settings(BaseModel):
    agent: AgentName = "claude"
    agent_model: str = ""  # empty: the CLI's own default

    stt_partial_model: str = "base.en"
    stt_final_model: str = "small.en"
    end_silence_ms: int = Field(1000, ge=300, le=4000)

    tts_provider: Literal["kokoro", "openai"] = "kokoro"
    tts_voice: str = "am_michael"
    tts_speed: float = Field(1.0, ge=0.5, le=2.0)
    openai_tts_base_url: str = ""
    openai_tts_model: str = ""
    openai_tts_api_key: str = ""
