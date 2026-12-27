# Build and host VoiceDeck

[Speaker guide](../README.md) · [Architecture](ARCHITECTURE.md) · [Release and rollback](RELEASE.md)

VoiceDeck is a static site. The browser renders slides and runs English speech recognition. The host serves the application and model files without a backend for presentations or speech.

## Local setup

Use Node.js 22.12+ with npm, Python 3.12 in a virtual environment, and tar with bzip2 support. The first build needs internet access. Build the [pinned source](../sherpa.json) on Linux or WSL2 with Bash, CMake, Make, a C++ build toolchain and Emscripten 4.0.23 activated in your shell. Source builds also download upstream CMake dependencies.

```sh
git clone https://github.com/skanga/VoiceDeck.git
cd VoiceDeck
npm ci --legacy-peer-deps
python -m pip install numpy==1.26.4 onnxruntime==1.17.1
npm run setup:offline
npm run build
npm run preview
```

Open the localhost address printed by Vite. For development, run `npm run dev` after setup. The production build in `build/` includes the service worker. Host it on HTTPS or localhost. The manual Pages workflow requires GitHub Pages configured for GitHub Actions.

The installer verifies the upstream archives, packages English Zipformer 20M and GigaSpeech 3.3M INT8 together and builds a single sherpa-onnx WASM runtime. The 1.x runtime uses converted ORT graphs. The 2.x runtime loads the original INT8 ONNX graphs because it failed to initialize the converted graphs. For a rebuild with existing archives, use `npm run setup:offline -- source.tar.gz model.tar.bz2 keywords.tar.bz2`. CMake may still fetch build dependencies. Generated binaries stay out of Git. Rerun setup after a pin change so the loader and model metadata match.

## Self-host the production build

1. Run the setup and build commands above. For a script-only site, set `VITE_DECK_IMPORT=false` before running `npm run build`.
2. Publish the **contents of `build/`** to a dedicated HTTPS origin. Keep the directory structure intact, including the model files, PDF assets, worker scripts, manifest and audience page. Serve WebAssembly as `application/wasm`. Keep test decks and recordings outside the web root.
3. Open the site in a fresh browser profile. Wait for **Ready**, allow microphone access and read a test script. Open a sample deck and confirm **Present** displays the selected slide in the audience window.
4. In **Rehearse**, choose **Natural** under **Display**. Pause briefly, say “next slide” and pause again. Verify one move. **Test voice commands** shows the result without moving slides. See the [command guide](VOICE_COMMANDS.md).
5. Save the sample deck, select **Prepare offline** and wait for **Presentation ready offline**. Disconnect and reopen the same URL in the same profile to check the cached build.

Use a dedicated origin because browser storage is shared with other code on the same origin. Changing the host or browser profile does not migrate saved scripts or decks. For GitHub Pages, follow the [release guide](RELEASE.md).

## Input limits

Use standard unencrypted UTF-8 PowerPoint packages. Limits are 100 MiB input, 500 MiB declared expansion, 10,000 entries, 300 slides, 4 MiB per extracted XML part, 32 MiB total XML reads and a 20-second timeout. ZIP64, split archives, macro-enabled files and legacy .ppt files are unsupported. PDFs must be unencrypted and contain 1–300 pages.

## Check a change

Run [Cross-browser diagnostics](https://github.com/skanga/VoiceDeck/actions/workflows/diagnostics.yml) manually from **main**. The default smoke check uses generated slides on Firefox, Chrome, Edge and native Safari on Intel and Apple silicon. See the [diagnostic guide](../tests/decks/README.md#manual-cross-browser-diagnostics) for private speech fixtures and individual targets. This workflow does not publish a release.

After the production build, run the following from the repository root. The speech test uses [the JFK recording](https://github.com/ggml-org/whisper.cpp/raw/master/samples/jfk.wav) as audio input.

```sh
npm test
node --experimental-strip-types tests/decks/advance.mjs
python -m pip install playwright
python -m playwright install firefox
python tests/persistence.py
python tests/pwa.py
python tests/startup.py build
python tests/offline.py path/to/jfk.wav firefox
```

The npm check validates TypeScript. The Firefox tests exercise stored state, offline startup, timings and speech-driven scrolling. Set `TEST_FULLSCREEN=1` to include fullscreen controls in the speech test.

See the [offline Firefox regression and benchmark guide](../tests/decks/README.md) to test a local deck or regenerate the M0 fixtures.

## Project references

[Requirements](PRD.md) · [Implementation plan](IMPLEMENTATION_PLAN.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Source snapshot](https://github.com/skanga/voice-activated-teleprompter/tree/7214249174e085c6e00ba4cf96bebd639a3a3559)
