#!/usr/bin/env bash
set -euo pipefail
python -m pip install piper-tts==1.3.0
voice=https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium
curl -fsSL --retry 3 "$voice.onnx" -o voice.onnx
curl -fsSL --retry 3 "$voice.onnx.json" -o voice.onnx.json
echo "5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f  voice.onnx" | sha256sum -c -
echo "efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0  voice.onnx.json" | sha256sum -c -
python tests/decks/runner/generated.py
