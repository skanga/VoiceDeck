# VoiceDeck release and recovery

[M9 browser results](#m9-browser-results) · [Open issues](ROADMAP.md) · [Changelog](CHANGELOG.md)

## December 27, 2026 · Pause-aware commands

[Release d7cdcd8](https://github.com/skanga/VoiceDeck/commit/d7cdcd80e46bca1948d221a300db5bbc09998fa2) shipped with sherpa-onnx v2.0.4. The [Windows Firefox preflight](https://github.com/skanga/VoiceDeck/actions/runs/52083972456) tested the same source tree on a separate branch. The regular Pages workflow checks the production build in Firefox and runs 100 large imports each in Chrome and Edge before publishing.

The [live run](https://github.com/skanga/VoiceDeck/actions/runs/52085643969) passed on seven targets across Firefox, Chrome, Edge and Safari. All 84 automatic advances were synchronized with zero early moves. The slowest audience update took 1,143.5 ms. All 112 individual spoken commands passed. The longest recognition delay was 530 ms. A cancelled macOS 15 Apple silicon job passed on retry.

See the [latest passing results](../README.md#live-browser-tests), [Firefox timings](FIREFOX_PERFORMANCE.md) and [separate human and synthetic speech benchmark](COMMAND_PAUSE_BENCHMARK.md). The milestone tables below describe earlier builds.

## Automatic live checks

Once Pages serves the selected revision, the [deployment workflow](../.github/workflows/pages.yml) calls [live browser tests](../.github/workflows/live-speech.yml). The tests compare the published revision, entry bundle and speech wrapper with the selected build. They use the production URL, including on a rollback. Script-only recovery disables slide controls, so each browser checks speech readiness and the script interface instead. Recovery does not replace the slide timings.

Each full run generates a new seven-slide deck and synthetic audio, using the same fixture generator as the upgrade checks. Each browser tests microphone pause and resume, then continuous playback. The test checks the presenter’s current slide, the audience acknowledgment, matching slide pixels, private notes and session shutdown. Six advances must arrive in order in each mode. Neither window may advance early or take 2,000 ms or longer.

A failed check leaves the published site in place. Inspect the browser job logs and rerun failed jobs for a canceled runner or transient infrastructure failure. If the application regressed, use the recovery steps below. The Pages tag records publication. The README records the last fully passing slide run.

Each timing artifact contains six pairs of presenter and audience delays per reading mode. The `command_final_ms` map records each of the 16 delays from the end of a recording to the final recognition result. The README shows the maximum in each category in milliseconds. The two-second limit applies to automatic advances. Only the results job writes the README. It validates every target and the published revision, then updates the marked section on main. A conflicting README edit stops the update. The automated commit does not request another deployment.

## On-demand verification

Use the [manual diagnostics](../tests/decks/README.md#manual-cross-browser-diagnostics) on main to test the live deployment separately from publication. Pin the expected Pages revision when checking a release. Record each browser and architecture, fixture mode and run link. A smoke pass covers manual navigation and audience privacy only. Keep speech timings separate from smoke and memory results.

## Speech engine upgrades

[Sherpa upgrade](../.github/workflows/sherpa.yml) checks upstream every Monday at 08:17 UTC. You can also run it manually from Actions on main. Use `node sherpa.mjs` to inspect the candidate locally without editing the pin. The checker compares numeric release tags, ignoring drafts, prereleases, nightly builds and model collections.

The [pin](../sherpa.json) records the version, archive kind and SHA-256. The workflow builds the tagged source because the stock ASR binary lacks the keyword spotting exports. It compiles one runtime with the streaming English model and a checksum-verified GigaSpeech 3.3M keyword model. See [local setup](SELF_HOSTING.md#local-setup) for building from existing archives. The installer verifies the archive again and derives both worker cache keys from the version and the actual model and WASM bytes.

The workflow tests one candidate build before changing main. It runs the type, static, advancement, Firefox, persistence, offline and release checks, plus 100 repeated imports each in Chrome and Edge. The browser matrix runs manual navigation, restarted speech and continuous speech on Firefox, Windows Chrome and Edge, and Safari on Intel and Apple silicon. Seven generated slides use a checksum-verified Piper Lessac voice. The command tests add three other voices and check similar phrases for false activations. The assertions require six synchronized transitions in order, no early advances and less than two seconds of delay. These public tests use no private decks or credentials. Keep the separate M9 recording checks for live diagnostics.

Only the final job can write to main. It commits just the tested pin after every required job passes. A concurrent main update rejects the push. Inspect failed jobs before retrying. Publication remains a separate release action.

### December 25, 2026 · sherpa-onnx v2.0.4

The [candidate run](https://github.com/skanga/VoiceDeck/actions/runs/51833692672) compiled the tagged source with the original English INT8 ONNX graphs. The earlier ORT-format candidate could not initialize. The working build contains 43,649,301 bytes of model data and 14,747,639 bytes of WASM. Firefox offline checks and 100 consecutive imports each on Chrome and Edge passed.

GitHub canceled the queued macOS 26 job, so the parent run shows a cancellation. The [separate ARM64 job](https://github.com/skanga/VoiceDeck/actions/runs/51836151568) asserted macOS 26 and arm64 before testing the exact same artifact. The pin was committed after verifying both runs. These are pre-publication checks with synthetic audio. Each row passed six transitions per speech mode, with no early advances and matching audience images. The table gives maximum audience delay in milliseconds.

| Browser | Restarted microphone | Continuous |
| --- | ---: | ---: |
| Firefox 161 on Linux | 1278 | 1312 |
| Chrome 159 on Windows | 1245 | 1293 |
| Edge 159 on Windows | 1236 | 1285 |
| Safari 27.2 on Intel macOS 15 | 1283 | 1335 |
| Safari 27.2 on ARM64 macOS 26 | 1259 | 1295 |

Timing varies with the host. During troubleshooting, local Firefox trials with a manually repackaged runtime exceeded two seconds. Stock Firefox 162.0.2 passed with the final downloaded candidate artifact, with a maximum continuous audience delay of 1,636 ms.

## Publish

Use [Deploy VoiceDeck to Pages](https://github.com/skanga/VoiceDeck/actions/workflows/pages.yml) on main. Choose **Run workflow**, leave the rollback field empty and keep script-only mode off. An explicitly requested release can also use a main commit whose subject starts with `[release] `. Ordinary commits run checks without changing Pages.

For a full release, CI builds the pinned speech package, checks types and advancement, imports generated fixtures and tests the production subpath online and offline. The release test exercises 100 keyboard changes across two distinct slides. The build rejects presentation and audio files in its output. Routine CI uses generated fixtures. Private verification runs require separate authorization and an isolated, encrypted transfer.

Check [revision.txt](https://skanga.github.io/VoiceDeck/revision.txt) against the intended commit. A successful publication check records a lightweight `pages-<full SHA>` tag. A matching revision confirms deployment only. Check the live browser jobs, then use the [test guide](../tests/decks/README.md) for manual microphone and returning-profile checks. Verify the audience output in the actual meeting app before presenting.

## Recover

1. End active presentations. Keep the originals of your slides and notes. Avoid clearing the site's data.
2. Run the workflow on main with **script_only** selected to keep text prompting available while disabling the presentation entry point. The build leaves the presentation database alone.
3. For a previous compatible shell, copy the full commit SHA from a verified Pages tag into **rollback**. Use only a revision on main that supports the current storage schema and build environment. For the first release the preceding compatible revision is `06404883c8cd18c913bea02455c1fdf94d687736`. If storage has changed, deploy a forward fix instead of downgrading the database.
4. Reopen online, close all VoiceDeck windows to let a waiting service worker activate, then reopen again. Verify text mode and storage. On the full build, resume the saved presentation, prepare offline and repeat the offline check. A rollback or script-only deployment does not create a new release tag.

## M7 test record

Linux x86-64, headless Firefox 153, Node 24.24, Python 3.12.16. Local production build under `/VoiceDeck/` with the pinned 44,275,704-byte English model. These observations cover the test host only.

- Seven-slide private deck. All seven speaker notes matched python-pptx. Native previews and a LibreOffice slides-only PDF ranked the correct page first for every slide. Audience pixels and screenshots matched on all seven. Microphone denial, simulated disconnect, blanking, popup failure, reconnect, heartbeat loss and End passed.
- In a returning offline profile at 1440 × 900 with reduced motion, 100 Page Up and Page Down changes gave a median 48.5 ms and p95 81 ms from keydown to Live. Focus now stays in rehearsal when a sharing button disappears.
- The 21 MB SmartArt fixture measured 1,409, 1,179, 1,379, 773, 1,253, 877, 1,591, 859, 946 and 921 ms from selection through preview paint across Firefox launches. Median 1,062.5 ms. Cached worker starts measured 1,526, 1,390, 2,042, 1,762, 1,380, 2,246, 1,639, 1,747, 1,531 and 1,756 ms. Median 1,693 ms.
- Offline restart passed in PPTX, PDF and paired modes. A stale edit and a simulated full store preserved the prior deck. A full → script-only → full rehearsal restored slide 2. Clearing a saved deck removed both its active record and source bytes while preserving an unrelated storage marker.
- Playwright Firefox crashed during repeated large-deck reloads and one multi-clip test under concurrent load. Stock Firefox 153.8 completed ten consecutive reloads of the 21 MB fixture in one tab. Keep stress results separate from stock Firefox latency measurements. Use a clean profile for confidential tests, and keep decks and recordings outside the web root.
- See the [current verification record](#presentation-readiness) for follow-up tests. Automatic advancement starts on in presenter view. Present and Rehearse request microphone access for scripted slides.

## M8 import memory

The 12-slide SmartArt fixture is 21,599,261 bytes. Its static renderer input is 1,146,765 bytes. An independent ZIP comparison found only two changed parts, the MP3 and MP4 payloads. The original file remains the source for saving and notes. Images, including video posters, still consume memory.

Under M7 a stock Firefox run grew from 969 to 2,945 MiB by reload 18. The growth also appeared in a renderer-only test. Removing the media payloads sharply reduced it. This implicates processing those payloads during static rendering. The measurements do not establish which library or browser allocator retained them.

M8 Linux browser-tree PSS in MiB, including automation processes, sampled after each preview in the same tab with the speech engine ready. The maximum covers the first 30 checkpoints. Values vary with host load, browser caching and garbage collection.

| Browser engine | First | Highest | Import 30 |
| --- | ---: | ---: | ---: |
| Firefox 153.8, geckodriver | 916 | 1,306 | 1,112 |
| WebKit 2336, Playwright | 947 | 1,278 | 1,239 |
| Chromium headless 158, Playwright | 755 | 1,204 | 1,202 |

Firefox continued through import 45 and settled at 1,049 MiB. A separate 30-cycle Firefox close/reopen test left zero renderer iframes after each close and settled at 989 MiB. Chromium and WebKit settled at 1,187 and 1,169 MiB after 30 reloads. Chromium still showed an upward trend. Avoid running multiple heavy Chromium jobs together on constrained machines. Two concurrent Chromium targets crashed during testing. These are engine checks, without coverage of branded Safari, Chrome or Edge.

Continuous synthesized speech drove all six advances in Chromium and WebKit. The audience image matched the presenter slide at each step and cleared on End. See the [test guide](../tests/decks/README.md) for reproduction.

### Large-deck release gate

After Firefox verification, full releases test the uploaded artifact in standalone Chrome and Edge. Both must complete 100 same-tab import and close cycles with the pinned SmartArt sample and pass the [memory and cleanup checks](../tests/decks/README.md#standalone-chrome-and-edge-release-checks) before publication. A failed check leaves the previously published site in place. Rollback and script-only recovery remain available.

## Presentation readiness

This table covers the **pre-M9 microphone restart tests** on [the earlier build](https://github.com/skanga/VoiceDeck/commit/65fc9e2070766222f0facf580da8adef5b0a6acd). Each restart test played synthesized English speech through the microphone input, checked seven capture cycles, compared the audience canvas with the presenter slide and checked that ending the session cleared the audience. Times measure the end of speech to the presenter's Live acknowledgment. They exclude meeting software and display latency.

| Environment | Browser | Advances | Slowest successful advance |
| --- | --- | --- | --- |
| [Linux](https://github.com/skanga/VoiceDeck/actions/runs/51435933990) | Chrome 158 / Edge 158 | 6/6 each | 1.460 s / 1.465 s |
| [Windows Server 2025](https://github.com/skanga/VoiceDeck/actions/runs/51437282362) | Chrome 159 / Edge 159 | 6/6 each | 1.459 s / 1.460 s |
| [Intel Mac](https://github.com/skanga/VoiceDeck/actions/runs/51440934142) | Safari 27.2 / Chrome 159 | 6/6 each | 1.535 s / 1.528 s |
| [Virtual Apple M1](https://github.com/skanga/VoiceDeck/actions/runs/51444860479) | Chrome 159 | 6/6 | 1.503 s |
| [Virtual Apple M1](https://github.com/skanga/VoiceDeck/actions/runs/51462446067) | Safari 27.2 | Blocked before speech | No timing |

**Safari on Apple silicon** received the Show slides click with the presenter focused. The audience canvas was still one pixel wide when the check timed out. The cause is unresolved. Use Chrome on this configuration and verify the audience preview before sharing.

A [separate smoke test](https://github.com/skanga/VoiceDeck/actions/runs/51516884572) using generated slides on a virtual M1 recorded `InvalidStateError` before the first audience frame and then `BLANK`. This narrows the investigation to the initial frame capture path. It does not establish the root cause or measure speech latency.

### Field checks still needed

See the [roadmap](ROADMAP.md) for priorities and completion criteria.

- Record consenting speakers with different accents, speeds and background noise. Measure early, late and missed advances separately, including unscripted endings. Check for false advances during unrelated speech.
- Rehearse on Windows 11 with a physical microphone and clicker. Unplug and reconnect the microphone. Confirm manual navigation and recovery without losing the current slide.
- Use extended displays and inspect the remote participant view in Zoom, Teams and Google Meet. Share only the audience window. Verify Blank, reconnect and End, including when the presenter loses focus.
- Check keyboard navigation, screen reader labels, focus and 200% zoom. Confirm that the microphone, Blank and exit controls remain reachable.
- Repeat large imports on low-memory hardware. Record peak usage and memory after closing the deck. Passing the hosted import checks does not establish a minimum device specification.

### Before presenting

Check microphone access and recognition, open the audience window, confirm Live and compare slide one on both displays. Rehearse a transition and test Blank. Keep Page Down available for uncertain endings and short notes. A future readiness check could automate these steps.

Speech recognition currently supports English. Auto-advance is experimental and requires a nonempty note. [Short cues and paused endings](PRD.md#m9-advance-policy) have separate safeguards. Slides are static. Review fonts, SmartArt and charts before presenting. Pair a slides-only PDF with the PPTX if layout fidelity matters. Animations, transitions and embedded media do not play.

## Conversational speech regression

**Baseline before M9 (65fc9e2).** The six-advance acceptance test failed. Stock Firefox ESR 153.8.0 on Linux ran the live build with a private seven-slide PPTX. A single conversational synthetic voice supplied 16 kHz mono audio through the microphone test adapter. The application ran its normal audio worklet, local recognizer and matching policy. This test covers a self-interruption, not a second person talking over the presenter.

In a single uninterrupted run with roughly 0.4 seconds between notes, stock Firefox stayed on slide one through the entire recording. The audience matched the first slide at the beginning and end and blanked on exit. No transition succeeded. The later boundaries were never reached in that run.

For diagnosis, start a fresh capture for each slide. Allow at least 2.5 seconds after the clip, then recover a missed advance manually. Measure from the last audible sample to Live. Require exactly one automatic advance per boundary in under two seconds and reject any early advance. Treat manual recovery as a miss.

| Transition | Spoken variation | Automatic result |
| --- | --- | --- |
| 1 → 2 | Introductory filler and repeated word | 1.313 s |
| 2 → 3 | Omitted the entire first sentence | Held |
| 3 → 4 | Technical wording, including a UI command | Held |
| 4 → 5 | Mid-sentence aside and a pause of about two seconds | 1.341 s |
| 5 → 6 | Rephrased the ending | Held |
| 6 → 7 | Spelled acronym and technical terms | Held |

Two of six transitions passed. The audience image matched the slide canvas on all seven slides, including the four manual recoveries. The audience contained only the slide canvas. Presenter notes matched the source, the last slide held and End blanked the audience.

A separate control with the earlier scripted synthetic recordings passed all six transitions in 1.214, 1.349, 1.531, 1.375, 1.152 and 1.206 seconds. The control used a different voice, so it establishes that the test setup can pass without isolating which speech changes caused the misses.

The original advance policy required 80% confirmed coverage and a four-word ending match. On slide two, only 12 of 17 words remained after the omission. Even perfect recognition of those words cannot reach the 14 required. On slides three and six the decoder also missed or substituted technical terms. The test cannot isolate the effect of delivery from recognition errors.

For follow-up, compare the same speaker reading verbatim and conversationally. Include a negative test where unrelated speech resembles the next slide. Measure false advances before changing coverage or ending requirements. Keep the deck, speech and transcripts private.

### M9 continuous recovery

The original M9 tests used a strict ending rule when the speaker stopped. For current last-word and silence behavior, see the [advance policy](PRD.md#m9-advance-policy). During continuous speech it can also use a matching next opening to confirm a partial paraphrase or skipped passage. Recovery needs at least seven matched words, 55% ordered coverage and the last three words in sequence. It can recognize an opening split across decoder tokens, a distinctive word completing across successive hypotheses, or a phrase after a skipped introduction. These are word matches. Fully rewording the ending can still leave the presenter on the same slide.

Run the [stock Firefox latency check](../tests/decks/latency.py) with one continuous recording and an independent millisecond timestamp for each note ending. The private seven-slide regression uses 8442, 14649, 23646, 36009, 44211 and 53430 ms. Reuse those values only with the original short-gap recording. The test rejects any presenter move before its corresponding ending, an unexpected slide order, an audience delay of two seconds or more, mismatched slide pixels, audience text or failure to blank on End. Always include negative cases in the [policy tests](../tests/decks/advance.mjs). A single synthetic speaker cannot establish a false-advance rate for live presentations.

## M9 browser results

[Deployed revision 0278da2](https://github.com/skanga/VoiceDeck/commit/0278da2814d5f29cae4be0a69e59d6b83e9c97e3) passed **24 of 24 automatic advances with zero premature presenter moves**. Each configuration played the same short-gap conversational recording through one continuous capture on the live site. The recording includes repetition, an omitted opening sentence, technical terms, an interruption and a rephrased ending. The earlier run with this recording stalled on slide one.

| Environment | Browser | Advances | Mean audience delay | Maximum | Evidence |
| --- | --- | ---: | ---: | ---: | --- |
| Linux | Firefox ESR 153.8 | 6/6 | 1.544 s | 1.806 s | [Local stock Firefox run against Pages](https://github.com/skanga/VoiceDeck/commit/4af055f32cf0969a9de75f40eae382d15c3dc4e3) |
| Windows Server 2025 | Chrome 159 | 6/6 | 1.505 s | 1.776 s | [Windows job](https://github.com/skanga/VoiceDeck/actions/runs/51477904682) |
| Windows Server 2025 | Edge 159 | 6/6 | 1.509 s | 1.786 s | [Windows job](https://github.com/skanga/VoiceDeck/actions/runs/51477904682) |
| macOS on Intel | Safari 27.2 | 6/6 | 1.612 s | 1.897 s | [Native Safari job](https://github.com/skanga/VoiceDeck/actions/runs/51477911149) |

Each cell below gives **presenter change / audience acknowledgment**, in milliseconds from the annotated end of speech. A negative first value would indicate a premature move even if the audience saw it later. An audience delay of 2,000 ms or more fails the target.

| Transition | Firefox | Chrome | Edge | Safari |
| --- | ---: | ---: | ---: | ---: |
| 1 → 2 | 1322 / 1354 | 1312 / 1321 | 1315 / 1324 | 1335 / 1368 |
| 2 → 3 | 1514 / 1542 | 1513 / 1522 | 1507 / 1516 | 1522 / 1589 |
| 3 → 4 | 1498 / 1541 | 1470 / 1478 | 1477 / 1485 | 1494 / 1533 |
| 4 → 5 | 1535 / 1580 | 1526 / 1534 | 1534 / 1542 | 1592 / 1837 |
| 5 → 6 | 1390 / 1443 | 1388 / 1397 | 1393 / 1401 | 1394 / 1445 |
| 6 → 7 | 1775 / 1806 | 1767 / 1776 | 1778 / 1786 | 1787 / 1897 |

All four runs matched the presenter and audience slide images on all seven slides. The audience contained only the slide canvas. The last slide held and End cleared the audience. The separate local Firefox microphone restart regression passed all six advances with a maximum of 1,509 ms.

**Limits.** These checks used one synthetic voice and a virtual microphone input. They do not establish reliability with human speakers, physical devices or meeting software. The Safari result covers Intel only. For subsequent Apple silicon results see [Safari canvas follow-up](#safari-canvas-follow-up). See the [test protocol](../tests/decks/README.md#m9-conversational-regression) and [deployment run](https://github.com/skanga/VoiceDeck/actions/runs/51474985758).

## Safari canvas follow-up

The [presenter change](https://github.com/skanga/VoiceDeck/actions/runs/51522340545) restored FRAME and PAINTED on a virtual M1 with Safari 27.2. All 1,920,000 pixels differed in alpha on the generated first slide. An acknowledgement alone cannot prove image fidelity.

[Release 71e01ac](https://github.com/skanga/VoiceDeck/actions/runs/51524082180) requests readback-friendly surfaces in both windows. Presenter readback retries InvalidStateError once on a detached surface. Native verification checks the audience DOM and compares RGBA values, rejecting a fully transparent presenter image. GitHub cancelled the [Apple silicon retry](https://github.com/skanga/VoiceDeck/actions/runs/51528930782) in the queue. Safari image fidelity and speech timing remain unverified for this release.

The [Firefox 161 control](https://github.com/skanga/VoiceDeck/actions/runs/51527988741) on live Pages used the seven-slide AI engineering deck and one continuous synthetic recording through a simulated microphone. All six advances matched in order, zero were early and the audience matched on all seven slides. Presenter delays were 1257, 1257, 1334, 1664, 1912 and 1439 ms. Audience delays were 1287, 1290, 1364, 1694, 1942 and 1469 ms. End blanked the audience.

This is a separate recording edit from the original M9 benchmark. It retains the interruption within slide four and shortens six inter-slide silences to 200 ms. End marks in milliseconds are 8499, 14516, 23398, 35612, 43684 and 52733, valid only for WAV SHA-256 `d5a0f485b0286e03914aa55dda7b3dca92aa25ba9e00c184d7da814594821e32`. The manual continuous workflow still requires the original M9 fixture.

### Present on Apple silicon after the PPTX correction

The [live baseline](https://github.com/skanga/VoiceDeck/actions/runs/51645262433) acknowledged all six moves on time but returned transparent pixels for both windows on every slide. [Release 35b79ac](https://github.com/skanga/VoiceDeck/actions/runs/51647252976) requests a readable PPTX canvas before rendering and snapshots full-size pixels before releasing the source iframe canvas. The test reads each window directly.

[Safari 27.2 on a virtual M1](https://github.com/skanga/VoiceDeck/actions/runs/51647368951) ran Present on live Pages with `ai_engineering_deck.pptx` and the same continuous 200 ms gap recording described above. All six moves occurred in order with zero early moves. All seven 1600 × 900 images were distinct, nonblank and identical between windows byte for byte. The audience contained only a canvas. The last slide held and End closed the window.

| Destination | Presenter delay (ms) | Audience delay (ms) |
| --- | ---: | ---: |
| 2 | 1267 | 1298 |
| 3 | 1255 | 1263 |
| 4 | 1338 | 1350 |
| 5 | 1699 | 1720 |
| 6 | 1936 | 1944 |
| 7 | 1487 | 1497 |

A [second virtual M1 on macOS 15](https://github.com/skanga/VoiceDeck/actions/runs/51647409245) matched all seven images and recorded zero premature advances. Slide 6 reached the presenter at 1958 ms and the audience at 2087 ms, failing the strict timing limit.

### Present with preloaded slide pixels

[Release b492d93](https://github.com/skanga/VoiceDeck/actions/runs/51648728349) uses the preloaded PPTX snapshot for both the presenter and audience when available. It avoids resizing unchanged canvases and preserves the 600 ms cancellation window and speech evidence requirements.

[macOS 15.8.3, Safari 27.2, virtual M1](https://github.com/skanga/VoiceDeck/actions/runs/51648798541) passed on live Pages with the same deck and continuous speech. Presenter delays were 1257, 1254, 1347, 1686, 1914 and 1458 ms. Audience delays were 1264, 1307, 1356, 1691, 1923 and 1464 ms. All six moves matched, zero were premature and the seven distinct slides matched pixel for pixel. The final slide held until End closed the audience window.

GitHub cancelled the [macOS 26 repeat](https://github.com/skanga/VoiceDeck/actions/runs/51648823301) in the queue. The macOS 26 pass above applies to 35b79ac.
