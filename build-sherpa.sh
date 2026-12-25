set -euo pipefail
cd "$(mktemp -d)"
curl -fsSL https://codeload.github.com/k2-fsa/sherpa-onnx/tar.gz/refs/tags/v2.0.4 -o source.tar.gz
echo "f3688e5c97c6f2bf8cfd2bcfb4740005373a281054663162c52b026eebca2de1  source.tar.gz" | sha256sum -c -
tar xzf source.tar.gz --strip-components=1
for f in encoder.onnx decoder.onnx joiner.onnx tokens.txt; do echo x > wasm/asr/assets/$f; done
./build-wasm-simd-asr.sh
