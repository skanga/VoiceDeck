# VoiceDeck

VoiceDeck is a browser-based presentation project for speakers who want to keep their place without touching a scroll wheel. The current build includes an English voice-following teleprompter and a local PowerPoint and PDF preview with editable speaker notes.

[Product requirements](docs/PRD.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md) · [Source snapshot](https://github.com/skanga/voice-activated-teleprompter/tree/7214249174e085c6e00ba4cf96bebd639a3a3559)

## Try the current build

1. Open [VoiceDeck](https://skanga.github.io/VoiceDeck/) or start the local preview below. Choose **Add script**, paste an English script, then select **Done**.
2. Wait for **Offline ready**. Select **Start**, allow microphone access and read aloud. Matched words dim as the script scrolls. Click a word to change your place.
3. Use **Display settings** to change size, margins, brightness, reading line or mirroring. In **Fullscreen**, controls disappear after two seconds while listening. Move the pointer to reveal them. Escape exits fullscreen and keeps listening.
4. Select **Stop** to release the microphone. On the next visit, choose **Resume** or the restart arrow.

### Review slides and notes

Choose **Open presentation** on the welcome screen or stop listening and use **Display settings → Open presentation**. Pick or drop files together.

- **PPTX** shows a static preview and the original speaker notes. Fonts and diagrams can differ from PowerPoint. Animation, media playback and transitions are unavailable.
- **PDF** shows one slide per page. Use **Edit notes** to add a script.
- **PPTX and PDF** uses the PDF for visuals and PowerPoint for notes. Export slides only. Review each pairing, fix unmatched pages, exclude unwanted slides and acknowledge surplus pages before selecting **Confirm pairing**. Hidden slides start excluded. **Add PDF** or **Replace PDF** preserves local note edits.

Use thumbnails or arrow keys to navigate. Closing the review or changing presentations discards edits. Your saved plain-text script stays separate. Files stay in the browser. Open each format online first to cache its renderer. New PDFs may need additional font or character map assets.

### Rehearse with your notes

Select **Rehearse** after reviewing the slides. For a paired PDF, confirm the mapping first. Choose **Start** to allow microphone access and read the current note aloud. The underline follows the latest word, provisional matches appear in mint and confirmed words dim. Click a word to reposition. Use **Display** to adjust the prompt independently of the slide.

- **Space** pauses or resumes listening. The timer has separate controls.
- **Arrow keys** or **Page Up / Page Down** move one slide. **Slides** opens thumbnail navigation. **Restart** returns to the first included slide.
- **Fullscreen** hides controls while listening. Move the pointer to reveal them or press Escape to exit fullscreen.
- **Review** stops listening and returns to the editor. An empty note stops capture. Advance manually and resume when ready.

This is a single-window rehearsal. Anyone viewing this window can see your notes. Slide changes are manual.

Use standard unencrypted UTF-8 PowerPoint packages. Limits are 100 MiB input, 500 MiB declared expansion, 10,000 entries, 300 slides, 4 MiB per extracted XML part, 32 MiB total XML reads and a 20-second timeout. ZIP64, split archives, macro-enabled files and legacy .ppt files are unsupported. PDFs must be unencrypted and contain 1–300 pages. For a script-only build set VITE_DECK_IMPORT=false before building.

### Local setup

Use Node.js 22.12+ with npm, Python 3.12 in a virtual environment, and tar with bzip2 support. The first build needs internet access.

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

The installer verifies the upstream archives, converts the English Zipformer 20M INT8 networks to ORT format and packages the sherpa-onnx WASM runtime. For a rebuild with existing archives, use `npm run setup:offline -- runtime.tar.bz2 model.tar.bz2`. Generated binaries stay out of Git.

## Privacy and offline use

Speech recognition runs locally. Audio is not stored. On the first visit the browser loads about 53 MiB of recognition assets. Select the status indicator to verify both files were saved. Reopen the same URL in the same profile to work offline. Private browsing, eviction or clearing site data can remove cached files.

**Remember script** saves one script and its position in IndexedDB by default. Editing replaces that script. Anyone using this profile can read it. Turn the option off to remove the saved copy while keeping the current text on screen. **Clear saved script** removes both. Display preferences are saved separately. VoiceDeck uses its own storage keys. Keep a backup of important work.

## Check a change

After the production build, run the following from the repository root. The speech test uses [the JFK recording](https://github.com/ggml-org/whisper.cpp/raw/master/samples/jfk.wav) as audio input.

```sh
npm test
python -m pip install playwright
python -m playwright install firefox
python tests/persistence.py
python tests/pwa.py
python tests/startup.py build
python tests/offline.py path/to/jfk.wav firefox
```

The npm check validates TypeScript. The Firefox tests exercise stored state, offline startup, timings and speech-driven scrolling. Set `TEST_FULLSCREEN=1` to include fullscreen controls in the speech test.

See the [offline Firefox regression and benchmark guide](tests/decks/README.md) to test a local deck or regenerate the M0 fixtures.

## Where this is going

The proposed first release pairs a private, voice-following notes view with a clean window that can be shared in a meeting. The separate audience window and automatic slide advancement are planned. Native PowerPoint animations remain outside the first release.

## Credits and license

VoiceDeck starts from [Shiraz Kanga’s teleprompter fork](https://github.com/skanga/voice-activated-teleprompter), derived from [Julien Lecomte’s Voice-Activated Teleprompter](https://github.com/jlecomte/voice-activated-teleprompter). See the [MIT license](LICENSE). The speech runtime, [English model](https://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small) and other dependencies retain their own licenses. See [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [the pinned installer](setup-offline.mjs).
