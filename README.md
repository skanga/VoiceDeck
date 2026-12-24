# VoiceDeck

VoiceDeck is a voice-controlled teleprompter and slide presenter that runs in your browser. As you speak, it scrolls your script or speaker notes and can automatically advance your PowerPoint or PDF slides. Your audience sees only the slides in a separate window.

Speech recognition runs locally in English. After the initial setup, you can rehearse and present offline.

[Architecture](docs/ARCHITECTURE.md) · [Roadmap and open issues](docs/ROADMAP.md) · [Changelog](docs/CHANGELOG.md)

[Product requirements](docs/PRD.md) · [Implementation plan](docs/IMPLEMENTATION_PLAN.md) · [Source snapshot](https://github.com/skanga/voice-activated-teleprompter/tree/7214249174e085c6e00ba4cf96bebd639a3a3559)

## Try the current build

1. Open [VoiceDeck](https://skanga.github.io/VoiceDeck/) or start the local preview below. Choose **Add text script**, paste an English script, then select **Done**.
2. Wait for **Ready**. Select **Start**, allow microphone access and read aloud. Matched words dim as the script scrolls. Click a word to change your place.
3. Use **Display settings** to change size, margins, brightness, reading line or mirroring. In **Fullscreen**, controls disappear after two seconds while listening. Move the pointer to reveal them. Escape exits fullscreen and keeps listening.
4. Select **Stop** to release the microphone. On the next visit, choose **Resume** or the restart arrow.

### Review slides and notes

Choose **Open slide deck** on the welcome screen or stop listening and use **Display settings → Open slide deck**. Pick or drop files together.

- **PPTX** shows a static preview and the original speaker notes. Fonts and diagrams can differ from PowerPoint. The renderer skips embedded audio and video data. Saving a presentation keeps the original file intact. Animation, media playback and transitions are unavailable.
- **PDF** shows one slide per page. Use **Edit notes** to add a script.
- **PPTX and PDF** uses the PDF for visuals and PowerPoint for notes. Export slides only. Review each pairing, fix unmatched pages, exclude unwanted slides and acknowledge surplus pages before selecting **Confirm pairing**. Hidden slides start excluded. **Add PDF** or **Replace PDF** preserves local note edits.

Use thumbnails or arrow keys to navigate. Edits are temporary until you opt in to saving.

### Keep one presentation on this device

Choose **Save on this device** in review. This saves the source files, edited notes, page assignments, display settings, slide and reading position in the current browser profile. Other people with access to this profile can read the deck. A new import starts in session-only mode. Saving it asks before replacing the existing copy.

Select **Prepare offline** while online and wait for **Presentation ready offline**. This checks the saved deck, audience view, selected renderers and speech assets. After reopening **Open slide deck**, choose **Resume** or **Restart**, then **Rehearse**. The microphone, timer, audience window and automatic advancement start off. **Clear saved deck** removes the local copy independently of your plain-text script.

### Rehearse with your notes

Select **Rehearse** after reviewing the slides. For a paired PDF, confirm the mapping first. Choose **Start** to allow microphone access and read the current note aloud. The underline follows the latest word, provisional matches appear in light red and confirmed words dim. Click a word to reposition. Use **Display** to adjust the prompt independently of the slide.

- **Space** pauses or resumes listening. The timer has separate controls.
- **Arrow keys** or **Page Up / Page Down** move one slide. **Slides** opens thumbnail navigation. **Restart** returns to the first included slide.
- **Fullscreen** hides controls while listening. Move the pointer to reveal them or press Escape to exit fullscreen.
- **Review** stops listening and returns to the editor. An empty note stops capture. Advance manually and resume when ready.

### Try speech-driven slide changes

Select **Auto off** to turn automatic advancement on, then **Start**. Read straight through the notes. You can keep talking into the next slide. VoiceDeck waits for a finalized ending or a stable ending followed by words from the next note. It carries those words forward without restarting the microphone. The **Next slide** warning can appear before the move is confirmed. A finalized ending needs at least 80% of the words in order and the last four in sequence. If you skip or paraphrase part of a note, keep its last few words and start the next note clearly. VoiceDeck can recover with at least 55% coverage, seven matched words and the last three in sequence, but only with additional evidence from the next note. Silence alone cannot confirm this weaker match. You have at least 0.6 seconds to cancel while VoiceDeck checks the match. Click the warning to stay on the current slide. Pausing, seeking, unrelated speech after a finalized ending, manual navigation and losing the audience connection also cancel the change.

This experimental option leaves the last slide, notes shorter than eight words and uncertain endings for manual navigation. The target is under two seconds from your last word to the synchronized audience slide. Timing depends on browser speed and how clearly the next note starts. Use Page Down if recognition falls behind or misses technical terms. The prompt cursor alone cannot trigger a slide change.

### Present to an audience

1. In rehearsal, select **Open audience window**. Allow popups if prompted. The second window starts black.
2. Share **only the window titled VoiceDeck Audience**. Sharing the presenter window or an entire monitor can reveal notes. Check that your source slides or PDF pages contain no private content. Confirm the first slide and microphone are ready.
3. Return to the presenter and select **Show slides**. The audience follows both manual and voice-driven navigation. Microphone and timer controls are independent. **Blank** hides the visual while you navigate privately.
4. **End presentation** blanks the audience, stops listening and returns to review. Close the black window when finished.

A closed or disconnected audience leaves your place intact. Use **Retry audience**, check your sharing selection again and choose **Show slides**. A live audience blanks after about ten seconds without a heartbeat. Browser throttling and OS suspension can delay this safeguard. The audience receives rendered pixels and synchronization messages. It does not load the presenter application. This protects the shared view, not against other code running on the same origin.

Use standard unencrypted UTF-8 PowerPoint packages. Limits are 100 MiB input, 500 MiB declared expansion, 10,000 entries, 300 slides, 4 MiB per extracted XML part, 32 MiB total XML reads and a 20-second timeout. ZIP64, split archives, macro-enabled files and legacy .ppt files are unsupported. PDFs must be unencrypted and contain 1–300 pages. For a script-only build set VITE_DECK_IMPORT=false before building.

## M9 browser verification

The [live continuous speech test](docs/RELEASE.md#m9-browser-results) passed **24 of 24 transitions**. Each browser advanced through the same seven-slide deck with one conversational synthetic recording, no early moves and an audience acknowledgment under two seconds on every transition.

| Tested environment | Slowest audience acknowledgment |
| --- | ---: |
| Firefox ESR 153.8 on Linux | 1.806 s |
| Chrome 159 on Windows Server 2025 | 1.776 s |
| Edge 159 on Windows Server 2025 | 1.786 s |
| Safari 27.2 on an Intel Mac | 1.897 s |

**Apple silicon Safari is unverified for M9.** An earlier test on a virtual M1 stalled on the initial audience image. Verify the shared window before presenting. Physical microphones, varied human speakers and participant-side meeting capture still need [field testing](docs/ROADMAP.md).

## Local setup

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

Run [Cross-browser diagnostics](https://github.com/skanga/VoiceDeck/actions/workflows/diagnostics.yml) manually from **main**. The default smoke check uses generated slides on Firefox, Chrome, Edge and native Safari on Intel and Apple silicon. See the [diagnostic guide](tests/decks/README.md#manual-cross-browser-diagnostics) for private speech fixtures and individual targets. This workflow does not publish a release.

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

See the [offline Firefox regression and benchmark guide](tests/decks/README.md) to test a local deck or regenerate the M0 fixtures.

## Before a live presentation

Check fonts, clipping, charts and SmartArt in the preview. If anything differs from PowerPoint, export a slides-only PDF with one page per slide in the same order, then open it together with the PPTX. Never use a notes-page export as the audience visual. Animations, transitions, audio and video remain static. Test **Blank**, **Show slides** and Page Down in the sharing preview before admitting attendees.

See [presentation readiness and browser results](docs/RELEASE.md#presentation-readiness), [conversational speech results](docs/RELEASE.md#conversational-speech-regression), [release checks and rollback](docs/RELEASE.md) and the [distributed license notices](https://skanga.github.io/VoiceDeck/THIRD-PARTY.txt).

## Credits and license

VoiceDeck starts from [Shiraz Kanga’s teleprompter fork](https://github.com/skanga/voice-activated-teleprompter), derived from [Julien Lecomte’s Voice-Activated Teleprompter](https://github.com/jlecomte/voice-activated-teleprompter). See the [MIT license](LICENSE). The speech runtime, [English model](https://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small) and other dependencies retain their own licenses. See [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and [the pinned installer](setup-offline.mjs).
