#!/usr/bin/env bash
# Downloads local speech models into ./models (about 1 GB in total).
#   Kokoro v1.0 TTS (ONNX)          ~340 MB  github.com/thewh1teagle/kokoro-onnx releases
#   Whisper base.en + small.en (CT2) ~620 MB  huggingface.co/Systran
set -euo pipefail
cd "$(dirname "$0")/.."

KOKORO_DIR=models/kokoro
BASE=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
mkdir -p "$KOKORO_DIR"
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  if [ ! -s "$KOKORO_DIR/$f" ]; then
    echo "Downloading $f"
    curl -fL --retry 3 -o "$KOKORO_DIR/$f.part" "$BASE/$f"
    mv "$KOKORO_DIR/$f.part" "$KOKORO_DIR/$f"
  fi
done

uv run python - <<'EOF'
from faster_whisper import WhisperModel
from turtle_app.settings import settings
for name in {settings.stt_partial_model, settings.stt_final_model}:
    print(f"Fetching Whisper {name}")
    WhisperModel(name, device="cpu", compute_type="int8", download_root=str(settings.whisper_dir))
EOF
echo "Models ready in ./models"
