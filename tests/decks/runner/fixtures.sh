#!/usr/bin/env bash
set -euo pipefail
python -m pip install piper-tts==1.3.0
download_voice() {
  local locale="$1" speaker="$2" file="$3"
  local path="https://huggingface.co/rhasspy/piper-voices/resolve/main/en/$locale/$speaker/medium/${locale}-$speaker-medium"
  curl -fsSL --retry 3 "$path.onnx" -o "$file.onnx"
  curl -fsSL --retry 3 "$path.onnx.json" -o "$file.onnx.json"
}
download_voice en_US lessac voice
download_voice en_US amy amy
download_voice en_GB northern_english_male northern_english_male
download_voice en_US ryan ryan
sha256sum -c <<'CHECKSUMS'
5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f  voice.onnx
efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0  voice.onnx.json
cf9ccdec59f05adee47173f6fb4d89e8b0c5f30c178748d2572fe4efd1d2724c  amy.onnx
27490c2197e3e7b566b051fc0b1dae21200e72b44c209731419effdbbe0789e5  amy.onnx.json
41199d55776c142c151e018cf77bea80ca5f01b7b834f81cd781df5b751bf2fb  northern_english_male.onnx
0159d481609238e47e31114496d004b86d7b49d1f95a81adfb6e5ff758d99013  northern_english_male.onnx.json
33b53106e049f68a51f014e4fa10bf5a04e0f7d6668692dc05228cc4554c1d71  ryan.onnx
d29061675e660113d51f81650e922134d94cab750271f9ce2bcb05121f925a60  ryan.onnx.json
CHECKSUMS
python tests/decks/runner/generated.py
