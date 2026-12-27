# VoiceDeck presentation tests

[Run diagnostics](#manual-cross-browser-diagnostics) · [M9 regression](#m9-conversational-regression) · [Measured results](../../docs/RELEASE.md#m9-browser-results) · [Open field checks](../../docs/ROADMAP.md)

## Voice commands

Run `node --experimental-strip-types tests/decks/commands.mjs` for grammar and mode checks. The candidate and live browser runners play 16 individual Piper recordings through the virtual microphone, AudioWorklet and sherpa-onnx. Each clip starts a fresh capture, with the deck and presenter state preserved. The test checks the final recognition, a single action, the expected UI change and a synchronized audience image. It also watches for transient cursor movement. Only generated public command fixtures log recognized text.

Three additional Piper voices repeat “next slide”. The test requires at least one recovery by the keyword model, no double moves and no cursor motion. It also plays 18 similar phrases and mentions, including “next day”, “next lane” and “next light”. Each must produce a final result with no slide change. Run `bash tests/decks/runner/fixtures.sh` to generate the public recordings in a disposable working directory with the repository checked out.

The open microphone test plays five commands at 48 kHz, including two consecutive “next slide” requests. Expect slide numbers 2, 3, 4, 1 and 7. Six personal phrases must move exactly once each after opt-in. Firefox also tests “next slide” after silence and after narration with two different gaps.

For [live tests](../../README.md#live-browser-tests), inspect `timing-<target>` in the Pages workflow artifacts. Each JSON file includes `command_final_ms` by phrase and six presenter/audience pairs each under `paused` and `continuous`. The open microphone presenter delays appear in the job log. Run `python tests/decks/runner/test_report.py` to check the README generator.

A separate suite feeds controlled partial and final decoder results for all 16 actions, including stale events and races with Auto. The assertions check the exact slide history, word cursor, confirmed words, Q&A restoration and private audience pixels. The paused and continuous audio runs use fresh browser sessions.

## Manual cross-browser diagnostics

The runner clicks **Present** once and checks automatic listening, display and audience closure. Add `--rehearse` to the local runner command to verify the same notes privately with a single browser window. In that mode the second timing measures note readiness instead of audience acknowledgment. The smoke fixture simulates denied microphone permission and checks manual navigation.


Open [Cross-browser diagnostics](https://github.com/skanga/VoiceDeck/actions/workflows/diagnostics.yml), choose **Run workflow**, select **main**, then choose a target and mode. Leave the revision empty to pin the current deployed Pages commit, or paste its full SHA from [revision.txt](https://skanga.github.io/VoiceDeck/revision.txt). The [workflow](../../.github/workflows/diagnostics.yml) has read-only repository access and never deploys. Selecting a different branch skips the plan.

| Target | Test host |
| --- | --- |
| `firefox` | Stock Firefox via Selenium on Ubuntu |
| `chrome`, `edge` | Installed branded browsers via Playwright on Windows Server 2025 |
| `safari-intel` | Native SafariDriver on macOS 15, verified x86_64 |
| `safari-arm` | Native SafariDriver on macOS 26, verified arm64 hardware support |
| `all` | Five independent jobs. A failure on one platform does not cancel the others. |

**Start with smoke.** This generates seven numbered slides and private note markers in memory. It opens the actual live app, waits for the offline engine, imports the deck, checks the audience image and private notes for each manual move, and confirms End closes the audience window. It requires no secrets and makes no speech timing claims.

For Safari, check the architecture line and initial audience trace. FRAME records the frame number and dimensions. PAINTED confirms the audience reply. A one-pixel canvas is blank. On timeout, compare visibility, retry controls and the frame trace with the Intel run. A job that never starts supplies no compatibility evidence.

### Private speech modes

Use trusted inputs with seven included slides and notes. Choose **continuous** for the original M9 short-gap WAV or **restart** for seven ordered WAVs, one per slide. The first mode checks the recording checksum against its fixed end marks. The second measures the last audible sample of each clip and verifies that Pause stops each track. Both require six synchronized advances under two seconds. See [the M9 protocol](#m9-conversational-regression) for acceptance criteria.

For a local run, install the selected browser, its driver where required, and the [runner dependencies](runner/requirements.txt). From the repository root run

```sh
python -m pip install -r tests/decks/runner/requirements.txt
python tests/decks/runner/test_inputs.py
python tests/decks/runner/verify.py firefox smoke
python tests/decks/runner/verify.py chrome continuous /private/deck.pptx /private/short.wav
```

The local browser names are `firefox`, `chrome`, `msedge` and `safari`. Run Safari on the intended Mac with remote automation enabled. Use the Firefox latency script below for a different continuous recording with its own timestamps.

For authorized GitHub-hosted speech tests, use a private directory outside the checkout. The [packing tool](runner/inputs.py) creates a new directory and key for each package. Choose one command. The combined limit is 48 MiB.

```sh
python tests/decks/runner/inputs.py continuous /private/m9-run /private/deck.pptx /private/short.wav
python tests/decks/runner/inputs.py restart /private/restart-run /private/deck.pptx /private/1.wav /private/2.wav /private/3.wav /private/4.wav /private/5.wav /private/6.wav /private/7.wav
```

1. Put only `fixture.enc` in private storage. Generate a short-lived direct HTTPS download URL that permits one download per selected runner. Allow time for the macOS queue.
2. Under **Settings → Secrets and variables → Actions**, set repository secrets `VD_FIXTURE_URL` to that URL and `VD_FIXTURE_KEY` to the contents of the separate `key` file. Never paste either into workflow inputs or commit them. Grant access only if the repository and its workflows are trusted.
3. Dispatch the matching mode. Each runner authenticates the package before opening it in memory. Do not rotate the pair until all jobs finish. Missing credentials, a mode mismatch or a changed deployment should fail the check.
4. Remove both secrets, revoke the URL and remove the temporary package and key after testing. Do not publish decks, recordings, screenshots, transcripts or browser profiles.

## Repeat the offline Firefox test

From the repository root, follow the [setup guide](../../README.md) through the production build. Use a Python 3.12 virtual environment.

```sh
python -m pip install -r tests/decks/requirements.txt
python -m playwright install firefox
python tests/decks/fixtures.py
python tests/decks/firefox.py --suite tests/decks/generated
```

To test your own deck, pass the path to the same command, with or without the suite. Use trusted local decks for the independent Python comparison.

```sh
python tests/decks/firefox.py "/path/to/talk.pptx"
```

The test serves the built application on loopback, waits for the service worker and model, closes Firefox and stops the HTTP server. It restarts the same profile offline, imports the file through the real picker and walks every slide button. The oracle is python-pptx reading the original file separately. The only normalization is a soft line break to LF. The comparison uses the actual note element's textContent. Output includes counts, timing and the first mismatch index, never note text. The temporary profile is removed. A custom deck is never copied into the server root or committed by this test.

The generated order fixture also has an independent, hand-specified answer. It exercises 3 → 1 → 2 ordering, split runs, an explicit line break, tabs, Unicode, markup as text, a hidden slide and a missing notes part. A second case deliberately breaks a relationship target. Negative cases cover unsafe paths, an external relationship, malformed XML, declarations, duplicates, a missing slide, a macro marker, oversized XML and invalid ZIP input. The suite also checks cancellation, replacement failure, drop handling and script isolation.

## Optional visual and timing baseline

These isolated M2 benchmarks supplement the application tests. The full app uses PptxViewJS and PDF.js for static previews. Routine CI requires no personal deck.

1. Run the fixture builder above. It creates a short script, a widescreen chart/table deck with a merged cell, click animation, fade, wipe and ordinary shape diagram, a 4:3 cropped image and notes test cases. The generated hashes describe the local inputs. ZIP and workbook timestamps are normalized. For byte comparisons use identical Python, python-pptx, lxml, XlsxWriter, Pillow and zlib versions.
2. Optionally run `python tests/decks/sample.py` to fetch the pinned 21 MB [PPTXjs fixture](https://github.com/meshesha/PPTXjs/blob/1a46ed139b2f7f4419b5ba4cb85149568875efa6/test/fixtures/Sample_12.pptx) from meshesha ([MIT](https://github.com/meshesha/PPTXjs/blob/1a46ed139b2f7f4419b5ba4cb85149568875efa6/LICENSE)). An existing copy can be provided as the first argument. The SHA-256 is checked. Rerun the Firefox suite to include its native SmartArt example.
3. With LibreOffice's soffice on PATH, install PyMuPDF in the test environment and run `python tests/decks/visuals.py`. This writes matching PDFs, a deliberately shortened PDF, 960-pixel references and image hashes. The PDF geometry check requires both diagram connectors and rejects a blank control. For actual fidelity sign-off, use a PowerPoint slides-only PDF and inspect fonts, clipping, labels and thin connectors manually.
4. Run the following in a clean generated directory after fixture generation. All renderer packages stay under the ignored test directory.

```sh
npm install --prefix tests/decks/generated --ignore-scripts --no-audit --no-fund --no-save pptxviewjs@1.2.0 chart.js@4.6.3 jszip@3.10.2
python tests/decks/benchmark.py
```

The isolated harness loads pinned scripts and local bytes in offline Firefox. It measures three passes using fresh canvases at 960 px width. Each row of timings.json starts with load-to-first-frame time followed by subsequent slide times, in milliseconds. This excludes file I/O, bundle loading and the separate screenshot settling delay. Mean absolute RGB channel error is a diagnostic only. Inspect differences visually. No animation playback is claimed. The optional renderer and its dependencies need a fresh license, font and external-request review before shipping in M2.

## Initial observations

Headless Firefox 153 on Linux, source baseline 245a751. The text worker reported 2,258 ms first start and 1,148 ms cached in one local run. Offline restart, six-launch persistence, fullscreen and recorded audio scrolling passed. These observations are not the Windows release performance gates.

| Isolated static fixture | First slide in three passes (ms) | Median (ms) |
|---|---|---|
| Widescreen business | 143, 95, 104 | 104 |
| Cropped 4:3 image | 200, 98, 114 | 114 |
| 12-slide SmartArt sample | 449, 432, 418 | 432 |

The independent seven-slide private regression deck matched all seven notes in Firefox after an offline restart. This is a manual regression case. Routine release checks use generated fixtures. Never add personal decks, screenshots, notes or profiles to the repository.

### Firefox slide comparison

Install the test requirements, Playwright Firefox and PyMuPDF. Start the production preview, then supply a deck with at least two visually distinct slides and its matching slide-only PDF export in the same order, including all slides.

```sh
python -m pip install PyMuPDF
python tests/decks/preview.py http://localhost:4173/ deck.pptx deck.pdf
```

The test compares the Firefox canvas with every PDF page at 320 × 180. The expected page must rank first with mean absolute RGB error below 20 on a 0–255 scale. It checks exact notes against python-pptx, rapid navigation, duplicate assignments, surplus pages and edits across PDF replacement. Inspect complex artwork separately. Pixel averages can miss small text differences.

### Speech-driven rehearsal in Firefox

With the production preview running, use a local English deck with at least two included slides, one paragraph per slide, and notes long enough to wrap across lines. The test uses FFmpeg with the Flite filter to speak each note. Each clip must fit within 16 seconds including trailing silence.

```sh
python tests/decks/rehearsal.py http://localhost:4173/ path/to/your.pptx
```

The headless test substitutes PCM for the physical microphone. The production AudioWorklet, Sherpa-ONNX worker, token matcher and scroll viewport remain active. It checks interim and final results, scroll deltas, navigation, stale-result rejection, microphone denial and disconnect, empty notes, timer controls and fullscreen.

### Two-window Firefox regression

Run against a production preview with a deck of at least two visible slides and regular text notes.

```sh
python tests/decks/audience.py http://localhost:4173/ path/to/your.pptx
```

The test loads a private marker into the local filename, first note and a simulated recognizer result. It checks the message fields, neutral title, canvas-only body and absence of audience microphone requests or workers. It compares the entire audience screenshot at native slide size with the clean presenter canvas on each slide. It also checks blocked popups, stale frames, resize, blanking, reconnect, heartbeat loss and microphone release on End. Test the meeting application's actual window capture separately.

### Saved presentation and voice advancement

After a production build, run the following with a matching local PPTX and PDF. Use a deck with visible slides and at least two pages. The persistence test runs its own server and stops it before restarting Firefox in each mode.

```sh
python tests/decks/saved.py deck.pptx slides.pdf
node --experimental-strip-types tests/decks/advance.mjs
```

The Node test covers 100 positive and 100 negative synthetic transcript cases. For actual recognition, start the production preview and provide one mono 16 kHz WAV per slide, in order, including the last slide. Keep each under 13 seconds. For example, for a three-slide deck use

```sh
python tests/decks/advance.py http://localhost:4173/ deck.pptx one.wav two.wav three.wav
```

This test substitutes audio files for microphone input and runs the real AudioWorklet, WASM decoder and matcher. It pauses capture between clips. It reports holds separately, moves manually after a missed ending to test the remaining clips and compares presenter and audience canvas pixels. Any missed transition fails the run. Transcript simulations do not establish spoken recognition accuracy.

### Continuous speech

Use one mono 16 kHz WAV reading the full deck in order without inserted pauses. Choose a fixture with eligible notes and no manual holds.

```sh
python tests/decks/continuous.py http://localhost:4173/ deck.pptx continuous.wav
```

Firefox feeds the worklet audio to the decoder at playback speed. Each automatic move must match the expected notes and audience pixels. The test checks for a single capture, no stream resets, last-slide hold and window closure on End. Times are milliseconds from the first audio buffer. Compare them with recorded slide boundaries to measure lag.

### Stock Firefox latency

Install Selenium 4 and geckodriver with Firefox. Optionally set `FIREFOX_BIN` and `GECKODRIVER` to their executable paths. Provide the same continuous WAV and the end time in milliseconds of each slide’s final spoken word except the last slide. For a three-slide fixture you might run

```sh
python tests/decks/latency.py http://localhost:4173/ deck.pptx continuous.wav 8044 14428
```

The test paces buffers at their end timestamps and records the first **Live** acknowledgement for each new slide in the presenter window. It compares both canvases and checks that every measured delay is nonnegative and under 2,000 ms. Use stock Firefox for timing. The Playwright build can have substantially different WebAssembly throughput. Use multiple voices and negative trials before generalizing results.

### M9 conversational regression

Use the [advance policy](../../docs/PRD.md#m9-advance-policy) and [measured results](../../docs/RELEASE.md#m9-browser-results) together. The policy test runs without audio. For the end-to-end check, use a trusted local PPTX and an independently annotated 16-bit mono 16 kHz WAV. The original private inputs are excluded from the repository.

From the repository root, use Node 22.12 or later, the Python environment above, stock Firefox and geckodriver. Run the following example only with the original short-gap recording. Replace the paths with local filenames. For another recording, replace all six times with its own end-of-speech marks in milliseconds.

```sh
node --experimental-strip-types tests/decks/advance.mjs
python -m pip install "selenium>=4,<5"
python tests/decks/latency.py https://skanga.github.io/VoiceDeck/ \
  /private/deck.pptx /private/continuous.wav \
  8442 14649 23646 36009 44211 53430
```

1. Check [revision.txt](https://skanga.github.io/VoiceDeck/revision.txt) and the loaded script bundle against the intended deployment. Use a fresh profile. Keep the deck and recording outside the web root.
2. Play once without restarting capture. Preserve the repeated word, skipped sentence, interruption, paraphrase and technical terms. Do not insert extra pauses or use manual navigation to rescue a scored run.
3. Track every presenter move and the matching Live acknowledgment. Require slides 2 through 7 exactly once, in order. Reject a presenter change before the annotated ending and any audience delay below zero or at least 2,000 ms.
4. Compare each presenter slide canvas with the audience canvas, including slide one. Check the presenter notes against the original PPTX. Confirm the audience contains only the canvas, slide seven holds, and End closes it.
5. Report the full run even if a slide stalls. Use separate per-slide trials to diagnose missed boundaries. Count manual recoveries separately. Test unrelated speech, weak endings, lost readiness and revised hypotheses with the policy suite.

**Other browsers.** The command above drives stock Firefox only. The [Windows diagnostics](https://github.com/skanga/VoiceDeck/actions/runs/51477904682) used Playwright with installed Chrome and Edge channels. The [Intel Mac diagnostics](https://github.com/skanga/VoiceDeck/actions/runs/51477911149) used SafariDriver with native Safari. Those runs predate the shared [manual workflow](#manual-cross-browser-diagnostics). For a new authorized run, stage the same inputs securely, verify the audio checksum and deployed revision, and apply the same timing and privacy assertions. Do not reuse old keys, publish private inputs or log transcripts. Record OS, CPU architecture, browser version and whether the microphone was simulated. Report Intel and Apple silicon separately.

### Microphone restart latency

Use a separate clean 16 kHz mono, 16-bit PCM WAV for every slide, including the last. Use one recording per note with no unrelated sounds after speech. For example, for three slides run

```sh
python tests/decks/latency.py http://localhost:4173/ deck.pptx --restart one.wav two.wav three.wav
```

This checks Present, Pause and Resume at real-time playback speed in stock Firefox. It discards pending test audio from a previous session, checks that the track ends on every pause and requires a fresh microphone request on every resume. It measures from the last sample above magnitude 160 (about −46 dBFS) in each clean clip through the audience Live acknowledgement. No manual slide changes are allowed. Each transition must take less than two seconds and the last slide must hold. For continuous speech, keep using the annotated boundaries above.

### M7 release checks

Run from the repository root after building. Use a disposable browser profile and a deck with two distinct, visible, scripted opening slides. The release check creates a fresh profile, prepares the presentation, closes Firefox, restarts offline and compares 100 audience frames. The storage test exercises concurrent editors, a simulated quota error and unavailable IndexedDB. The preview timing test uses ten launches of one temporary profile.

```sh
python tests/decks/release.py http://localhost:4173/ deck.pptx
python tests/decks/storage-errors.py http://localhost:4173/ deck.pptx
python tests/decks/timing.py http://localhost:4173/ tests/decks/generated/smartart.pptx
```

Build a second checkout with `VITE_DECK_IMPORT=false` and provide both build directories to test a real service worker switch on the same local origin.

```sh
python tests/decks/rollback.py build ../script-only/build deck.pptx
```

See the [release record](../../docs/RELEASE.md) for platform limits and rollback instructions.

## M8 repeated imports

On Linux, build the app, generate fixtures and serve the build locally. In addition to the usual test dependencies install Selenium and psutil. Use stock Firefox with geckodriver on PATH or set FIREFOX_BIN and GECKODRIVER. Install Playwright Chromium and WebKit or set CHROMIUM_BIN for a specific Chromium executable.

```sh
python tests/decks/static.py
python -m pip install selenium psutil
python -m playwright install --with-deps chromium webkit
for engine in firefox chromium webkit; do
  python tests/decks/stress.py "$engine" http://localhost:4173/ tests/decks/generated/smartart.pptx || exit 1
done
```

Each run uses a fresh profile and reloads the same tab for 30 imports. Pass `--reuse` to close the review between imports without reloading. The test waits for speech readiness and a rendered slide, checks canvas size and counts renderer frames. It samples proportional set size (PSS) across child processes including the driver. Compare the first, highest and final checkpoints, then the sample six seconds later. These measurements include browser caches and exclude transient peaks between samples. Keep the browser build, fixture and host load consistent when comparing revisions.

For the continuous speech test, set `BROWSER=chromium` or `BROWSER=webkit` before running continuous.py. The default is Playwright Firefox. Use latency.py for stock Firefox timing.

### Memory investigation controls

Use [memory.py](memory.py) on Linux with installed Chrome or Edge, psutil and Playwright. Generate the pinned sample with `python tests/decks/sample.py`. Serve the local production build at `http://127.0.0.1:4173/` with `python -m http.server 4173 --bind 127.0.0.1 --directory build`. Run each experiment separately.

```sh
python tests/decks/memory.py chrome control --cycles 30
python tests/decks/memory.py chrome import --cycles 30
python tests/decks/memory.py msedge direct --cycles 30
```

Compare the file-read control with repeated imports and the direct reuse of a single File. Inspect PSS, JS heap, backing storage and DOM counts at the same checkpoints. Use `--help` for renderer, reload and cleanup variants. Measurements after forced garbage collection or simulated pressure are diagnostic only. The `native` mode delegates to the standalone release check below using a temporary copy of the build. It runs 100 cycles with its own server.

## Standalone Chrome and Edge release checks

A full Pages release runs these tests on Linux with the candidate Pages artifact. The script-only and rollback paths skip them. For a local run, install both browsers and the Python deck test requirements, then run from the repository root after building.

```sh
python -m pip install psutil==7.0.0
python tests/decks/sample.py
python tests/decks/standalone.py google-chrome build
python tests/decks/standalone.py microsoft-edge build
```

The harness serves a temporary copy of the site, checks the pinned public SmartArt deck and performs 100 same-tab imports using the same File object. It checks for a rendered preview and one renderer iframe on every import. After closing, the iframe must disappear and the preview must release its backing store. All canvas reads happen in the page. Avoid passing canvas objects to Playwright or using locator-based pixel reads in loops, since those observations can affect retention.

Each checkpoint reports browser process-tree proportional set size in MiB. The gate fails if the sample ten seconds after close 100 exceeds the warm sample at close 25 by more than 500 MiB. Initial model and graphics allocations can inflate early growth. No forced garbage collection or simulated memory pressure is used. Test-only files stay outside the published artifact.
