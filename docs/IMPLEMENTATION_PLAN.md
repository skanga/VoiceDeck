# VoiceDeck implementation plan

[Product requirements](PRD.md) · [Current build](../README.md)

**Starting point** — React, TypeScript, Redux Toolkit, Vite, a classic recognition worker, an AudioWorklet, IndexedDB and a service worker. M0 through M6 are implemented. M7 release automation and recovery checks are in place. See the [release record](RELEASE.md) for results and outstanding field checks. Continuous advance remains opt-in. The broader spoken release corpus remains outstanding. See the [test guide](../tests/decks/README.md) for reproducible checks. M1 uses fflate and a namespace-aware XML parser in a dedicated worker. M2 loads PptxViewJS in a separate document and PDF.js with a local worker. M3 adds single-window rehearsal with per-slide recognition sessions and manual slide advance. M4 adds the separate audience canvas. Windows meeting-app recording checks remain outstanding.

## Delivery sequence

Keep every milestone independently testable. Protect unfinished presentation controls behind a build flag until the rehearsal milestone passes. Keep the original text flow available throughout.

| Milestone | Depends on | Reviewable outcome | PRD |
|---|---|---|---|
| M0 Baseline | Seed | Reproducible build, fixtures and benchmark harness | S4, gates |
| M1 Import | M0 | PPTX notes and manifest in correct order, local validation | I1–I3 |
| M2 Visuals | M0, M1 contract | PPTX, PDF and paired previews with explicit mapping | I3–I5 |
| M3 Rehearsal | M1, M2 | Editable notes, private prompt, manual navigation and timer | I6, P1–P5 |
| M4 Audience | M2, M3 | Separate synchronized window with privacy tests | A1–A4, P7 |
| M5 Resume | M3, M4 | Saved presentation, restart and network-off rehearsal | S1–S4 |
| M6 Automatic advance | M3, M4 | Optional, measured voice-driven slide changes | P5–P7 |
| M7 Release | M0–M6 | Verified Pages build and user guide | All gates |
| M8 Import memory | M7 | Smaller static previews and renderer cleanup | 30 large imports per engine |
| M9 Conversational speech | M6, M8 | Recover skipped openings, repeats, interruptions and partial paraphrases using the next note | Six consecutive synchronized advances in under two seconds each, none early |

M2 PDF work can start against a fixture manifest while M1 is underway. M5 and M6 can proceed independently after M4. A manual-only release is acceptable if the voice gate fails and automatic advance is unavailable and clearly documented.

## Architecture and ownership

| Proposed location | Responsibility |
|---|---|
| `src/features/deck/` | Serializable manifest, current slide, included order, mapping, import/review screens and note editor |
| `src/lib/decks/` | Package validation, relationship resolver, notes parser, PPTX and PDF render adapters, resource lifetime |
| `src/features/presenter/` | Stage, prompt overlay, countdown, timer, controls and keyboard routing |
| `src/features/audience/` | Minimal standalone audience entry, visual frame consumer and reconnect logic |
| `src/lib/session/` | Session protocol, manual navigation, speech event generation IDs, advance policy and clocks |
| `src/app/deckStorage.ts` | Versioned IndexedDB records, migration, write coordination and deletion |
| `tests/decks/` | Fixture builders, expected notes, visual references, offline and two-window tests |

Reuse `src/features/content/Content.tsx` for token rendering and scrolling. Extract keyboard routing from it before adding slide shortcuts. Reuse `src/lib/offline.ts`, `public/decode.js` and `public/capture.js` for speech. Keep one microphone owner in the presenter. Leave the original model, precision and runtime unchanged.

### Data boundaries

- **Deck manifest** — schema version, random deck ID, source kind, source fingerprints, dimensions, included slide IDs in order, and per-slide warnings. Use stable source part identifiers or PDF page IDs. Array position is not identity.
- **Slide record** — stable ID, original ordinal, hidden flag, visual reference, source notes, optional edited notes, revision and confirmed token offset. An empty override is intentional. Use null for an untouched note.
- **Live session** — deck ID, active slide ID, generation, sequence, display options, elapsed time, listening state, current match, audience state and pending transition. Never serialize live handles.
- **Resource registry** — file blobs, parsed documents, canvases, workers, abort controllers and object URLs stay out of Redux. Own them per import and dispose on cancel, replacement and close.
- **Render interface** — each adapter exposes open, page count, dimensions, render(page, bounds, signal) and dispose. Return a completed static frame plus warnings. A generation check discards late promises even if the library cannot cancel them.

## M0 · Build a trustworthy baseline

1. Run the README setup in a fresh checkout. Record TypeScript, build, persistence, PWA, startup, fullscreen and speech results. Add CI for type checks and fixture tests with read-only permissions. Keep deployment manual.
2. Add deterministic generators for an English text talk, a widescreen business deck, a 4:3 image deck, a reordered deck with hidden and missing notes, and matching/mismatched PDFs. Include native SmartArt and a diagram made of ordinary shapes as separate cases. Include fade and wipe transitions, click builds, charts, merged cells, cropped images, Unicode and line breaks.
3. Record provenance and hashes. Use redistributable fixtures only. Keep personal talks, recordings and rendered private slides out of version control, console logs and CI artifacts.
4. Pin evaluated renderer versions in the experiment. Recheck licensing, dependency health, fonts and external requests before adopting them. Record first-frame times, switch latency and per-slide defects. Compare to slides-only PowerPoint PDFs where available. A pixel score alone can miss a thin connector.

**Exit** — A clean baseline is repeatable, and changing one expected note or deliberately removing one connector makes the appropriate check fail.

## M1 · Parse without rendering

1. Add a file picker and drop target sharing a single import controller. Validate magic bytes, required parts and supported types. Reject encrypted, legacy or macro-containing inputs. Use a worker for ZIP inflation and enforce resource limits before and during extraction. Start with 100 MiB input, 500 MiB expanded, 10,000 entries and 300 slides. Treat these as configurable trial limits. Cap individual image dimensions and processing time. Terminate the worker on timeout.
2. Start with selective decompression via fflate. Normalize internal paths relative to their owning package part. Reject duplicate or escaping paths and external targets. Never resolve linked assets over the network. Use namespace-aware XML parsing, disallow document type declarations and surface parse errors. DOMParser runs on the main thread if unavailable in the worker. Send only bounded XML parts across that boundary.
3. Resolve the presentation part, read its slide ID list, map relationship IDs to slide parts, then follow each slide’s notes relationship. Collect only body-placeholder paragraphs. Join runs without added spaces and preserve breaks, tabs, punctuation and Unicode. Treat notes as untrusted plain text. Do not infer association from numbered filenames.
4. Keep empty entries. Distinguish absent notes from invalid relationships. Detect hidden slides, diagram parts, timing, transitions and media. Return typed warnings and a draft manifest. Import remains reversible until confirmation.

**Exit** — Tests cover shuffled filenames, split runs, XML entities, dates, footer text, empty notes, hidden slides, missing parts and resource-limit violations. Confirm no network access with browser request interception.

## M2 · Render and pair

1. Lazy-import PptxViewJS behind the adapter. Start with the evaluated 1.2.0 API and compatible locally bundled Chart.js and JSZip dependencies. Render offscreen into a fresh canvas sized to the actual slide ratio. Wait for local fonts, images and chart completion. Swap the displayed frame only after successful completion. Exercise repeated chart-to-text navigation to catch stale layers.
2. Lazy-import PDF.js with a same-origin, version-matched worker, required local fonts and character maps. Render page content only. Disable scripting, external actions and interactive form controls. Cancel superseded render tasks and destroy the document on replacement.
3. Implement a bounded cache for the current, previous and next full frames. Generate small thumbnails on demand and virtualize long lists. Release decoded images and revoke URLs on eviction. Start with a 96 MiB decoded-frame budget and reduce resolution before exhausting it. Do not retain a full-resolution bitmap for every slide.
4. Build a mapping editor with source number, visual thumbnail, note excerpt, include/exclude and visible mismatch indicators. Suggest matches by included order. Require explicit review, unique assignments and a decision on surplus pages. Changing a visual cannot erase notes. Flag PDFs that may contain notes pages for manual review.
5. Disable live use of unresolved slides. Permit a replacement PDF, a corrected mapping or explicit exclusion. Generic crossfades are optional. Never imply that build steps or multimedia will play.

**Exit** — Import all three source modes, cancel and replace during rendering, resize, navigate quickly and inspect warnings. No obsolete frame appears. A 10-slide PPTX with two hidden slides pairs with eight PDF pages only after review.

## M3 · Deliver a single-window rehearsal

1. Add separate text/deck modes. Keep draft deck edits isolated from the saved plain-text script. Feed the active note to the existing tokenizer through a selector or dedicated session store. Never dispatch deck text through the autosaving text path.
2. Extract the prompt viewport and controls. Stack a fitted slide, adjustable contrast layer and prompt. Apply mirroring only to the prompt. Keep the reading line stable when controls reappear. Preserve touch and keyboard access.
3. Route navigation through one command handler. Ignore shortcuts inside inputs, dialogs and editable regions. Suppress key repeat for single-step actions. Deck arrows and clicker keys select slides. Text-mode shortcuts retain their existing behavior.
4. On navigation or note revision, increment the generation, cancel pending advances, discard prior interim tokens, reset the recognition stream and tag incoming frames/results with the generation. Keep the loaded model and authorized capture active when appropriate. Ignore results from prior generations. Empty notes enter manual hold.
5. Use a monotonic clock for elapsed time. Pause separately from audio. On microphone rejection or device removal, expose retry privately and leave manual movement functional.

**Exit** — Rehearse a mixed deck with recorded PCM through the actual AudioWorklet and recognizer. Verify forward, back, seek, pause, unscripted slides and late results. No step modifies the saved standalone script.

## M4 · Separate audience output

1. Build an independent `audience.html` entry via Vite. Do not initialize the presenter store, import parser, speech worker or persistence in that entry. Set a neutral window title. Default to a blank holding view.
2. Open the window from a user gesture. Prefer a dedicated MessageChannel negotiated through a same-origin window handshake. Verify exact origin, expected window reference and a fresh random session nonce. Never include deck identity or notes in URLs. If the popup is blocked, stay in rehearsal and offer retry.
3. Use an allowlisted protocol. Presenter sends READY acknowledgment, FRAME, BLANK, HEARTBEAT and END. Audience returns HELLO, PAINTED and ERROR. Each visual update carries session ID and monotonic sequence. Transfer only rendered image data and dimensions. Never clone the presenter store. Keep prior content until decoding completes. Drop old or duplicate sequence numbers before and after asynchronous decode.
4. Send a heartbeat every two seconds and blank after ten seconds without a valid heartbeat. Test background timer throttling. Treat this as a best-effort failsafe, not a guarantee during OS suspension. Blank invalidates all queued frames. Reconnection requires a fresh handshake and explicit Show slides.
5. Report disconnects privately. When the audience closes, retain the presenter’s position. On End, invalidate the generation, send BLANK and END, release the microphone and dispose of ports and frames.

**Exit** — Two-window tests inject a private sentinel into notes, filenames and transcripts. Assert its absence in audience messages, title, DOM and screenshots. Exercise blocked popups, resize, stale frames, abrupt closure and reconnect. Manually verify that a Teams or Zoom recording of the shared audience window contains slides only.

## M5 · Persist and prepare for offline work

1. Use a VoiceDeck-specific database separate from the inherited script store. Stage a replacement under a new ID, validate it, and atomically switch the active pointer. Clean abandoned staging records on next boot. Never discard the prior deck on a quota error.
2. Save only when enabled. Debounce text edits by 500 ms and flush on Done, slide switch and visibility loss. Persist confirmed position independently of interim speech. Invalidate offsets on note revision. Reject stale writes using a revision check across tabs.
3. Extend `build-pwa.mjs` and `service-worker.js` to distinguish core assets from optional presentation chunks. The current build enumerates all JS files. Exclude lazy deck modules from initial precaching or script-only startup will still download them. Include the audience entry, PDF worker and local fonts in an explicit offline preparation step. Never put user files in the app shell cache.
4. Check each required asset and record before declaring offline readiness. Preserve usable caches during failed upgrades. Test storage denial, quota exhaustion, opt-out, clearing, schema migration and browser eviction.

**Exit** — Close Firefox, stop the origin server, restart the same profile and resume each supported mode. Verify notes, mapping, slide, position and display options. Ensure no microphone request, running timer or shared window is restored.

## M6 · Gate voice advancement

Use a pure state machine with a fake clock for tests. Manual mode bypasses all automatic navigation.

| State | Event | Result |
|---|---|---|
| Tracking | Confirmed ordered matches | Update coverage for the current generation only. |
| Tracking | Likely ending and next frame ready | Start a cancellable 600 ms preview while waiting for confirmation. |
| Preview | Confirmed ending or confirmed crossing | Arm one move for the remaining preview time. A preview alone cannot advance. |
| Armed | Unconfirmed new utterance, pause, seek, edit, manual move, disconnect or error | Cancel and invalidate the pending timer. |
| Armed | Timer expires | Recheck generation, eligibility, audience readiness if sharing, and target. Commit exactly one move. |
| Moving | New frame committed | Retire the matched ending and preserve the next opening across automatic moves. Manual moves reset the stream. Enter tracking or manual hold for empty or short notes. |
| Last slide | Eligible ending | Stay on the slide. Only the presenter can end the talk. |

Implement the thresholds in P6 as named configuration. The current matcher returns a position. Extend it to report actual aligned token evidence so a jump near the end does not imply full coverage. Replay silence, interruptions, repeated endings, paraphrases, skipped lines and recognition errors. Log only aggregate timing and counts in the test harness. Keep the setting off until the PRD gates pass.

## M7 · Release and rollback

- Run inherited tests plus import, visual, two-window, speech and restart suites from a fresh checkout. Validate the production base path under `/VoiceDeck/`. Record release measurements, defects and platform versions.
- Exercise a real microphone, a clicker, an extended desktop, Firefox window sharing and a disconnected rehearsal. Confirm recovery from closing the audience and unplugging the microphone.
- Review dependency licenses, offline assets and storage deletion. Document static rendering limitations and the paired PDF fallback in the README.
- Tag a known-good build. Deploy only on explicit request via manual dispatch or a marked release commit. Check the actual published URL with a fresh profile, then a returning profile.
- If presentation mode regresses, disable it and redeploy the last compatible shell. Keep saved deck records intact. Never downgrade a database in place or clear unrelated same-origin storage. Preserve the text-only path throughout.

## M8 · Repeated large presentations

- Keep the original file for notes and local storage. Skip audio and video payloads in the static renderer while retaining posters, images, relationships and slide order.
- Release scratch canvases, cached frames and temporary URLs. Prevent redraws after the static snapshot.
- Run 30 consecutive imports in Firefox, Chromium and WebKit. Track process memory and investigate sustained growth. Check the rendered frames against the prior release and repeat continuous speech and audience checks.

## First implementation ticket

Start with M0 and M1. Deliver an import-only branch with generated fixtures, a pure relationship resolver, an ordered notes reader, resource limits and automated tests. Demo a reordered deck with one blank note in Firefox with networking disabled. A reviewer should be able to verify exact note text and source numbers before any renderer is added.
