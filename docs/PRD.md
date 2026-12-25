# VoiceDeck product requirements

**Status** — M9 implemented, field validation open · **Primary environment** — Desktop Firefox on Windows 11 · [Implementation plan](IMPLEMENTATION_PLAN.md)

## Product decision

A speaker should be able to open a local presentation, rehearse from its notes, and deliver it without showing the audience a script. VoiceDeck owns the slideshow in the browser. This allows a translucent prompt over a slide in the presenter window and a second, clean window for sharing. It does not place a transparent Firefox window over desktop PowerPoint.

The current build supports standalone scripts, static PPTX and PDF slides, paired visual and note sources, editable notes, rehearsal, audience sharing, local resume and automatic advancement enabled by default. The [architecture](ARCHITECTURE.md) describes current behavior. The [roadmap](ROADMAP.md) separates unresolved issues and future work from the requirements below.

## Who this serves

| User and situation | What success looks like |
|---|---|
| Instructor rehearsing a technical talk | Open a PPTX, review diagrams, edit notes and resume tomorrow on the same slide. |
| Presenter in a video meeting | Share one window with slides while privately reading near the camera. Advance with a clicker, even if the microphone fails. |
| Speaker at an offline venue | Reopen a prepared talk after restarting Firefox, connect a projector and present without network access. |
| Existing script reader | Paste text and start speaking without downloading a presentation renderer on the initial script path. |

## Boundaries and evidence

V1 targets static slides and English speech. Native PowerPoint animation sequences, original transitions, embedded media playback, macros, editing slide artwork, PPTX round-trip export, shared accounts, cloud sync, remote devices and control of another desktop application are excluded. A slide with overlapping builds can be unreadable when all objects appear together. Recommend a flattened deck with a page per build for those talks.

In exploratory headless Firefox 153 tests, PptxViewJS 1.2.0 rendered all seven slides of an engineering talk, including shape-based diagrams. A separate XML reader matched all seven notes. A native SmartArt sample lost a connector ring. Native click effects and transitions did not play. The renderer sometimes left chart content on a reused canvas. Visual checks used LibreOffice PDF exports, not PowerPoint as a definitive reference. A 21 MB example reached its first slide in a median 463 ms across three runs after file bytes and libraries were loaded. Treat these as selection evidence, not release guarantees. Do not commit private decks or notes as fixtures.

## Main journey

1. Choose **Add text script** or **Open slide deck**. Drop a PPTX, a PDF, or both. Show a local processing indicator with Cancel. Leave the previous session intact until the new import is accepted.
2. Review slide thumbnails alongside editable notes. See the counts of missing notes, hidden slides and potential rendering issues. Inspect a full-sized preview. Choose which slides to include.
3. For a pair, verify the proposed mapping. Confirm the first, middle and final pairings and review any changes. Import only after every included slide has one visual.
4. Choose **Present** to open the audience and show the selected slide, or **Rehearse** to practice privately. Both start listening on slides with notes. Check the selected window, microphone and offline status using the [preflight guidance](RELEASE.md#before-presenting). An automated checklist is proposed.
5. Share only the window titled **VoiceDeck Audience**. If microphone access fails, keep manual controls available. Read, pause, navigate and correct position as necessary.
6. **End presentation** closes the audience window, stops the timer, releases audio, and returns to review. The user can resume a saved talk, restart it, replace it, or clear local content.

## Release requirements

These are acceptance criteria. See the [release record](RELEASE.md) for measured coverage and outstanding checks.

### Import and editing

| ID | Requirement | Acceptance example |
|---|---|---|
| I1 | Accept local, unencrypted PPTX and PDF. Check structure and content type. Reject legacy PPT, macro-enabled packages, encrypted, malformed and oversized files with an actionable reason. | Renaming a ZIP to .pptx cannot replace a good session. Cancel releases temporary resources. |
| I2 | Follow the PPTX slide list and its relationships, including reordered slides. Read the notes body as plain text. Preserve paragraph breaks, Unicode, punctuation, and empty slots. Exclude slide numbers, dates, headers and footers. | Reordering slides 3, 1, 2 with no notes on slide 1 produces notes C, empty, B. No text shifts to another slide. |
| I3 | Offer PPTX static preview and a fidelity warning. Flag detected timing, media and SmartArt. Allow PDF replacement of visuals without losing edited notes. | A broken slide shows its number and retry, replace or exclude actions. No unattended blank slide reaches the audience. |
| I4 | One PDF page corresponds to one visual. PDF-only opens with empty note editors. Paired mode uses PPTX notes and PDF visuals. | A PDF exported as notes pages would expose private content. Show a warning and require a slides-only preview check before sharing. |
| I5 | Default to excluding hidden PPTX slides. Show source numbers and included ordinals. Offer manual mapping when counts differ or order differs. Never silently zip unmatched arrays. | With 10 slides, two hidden and eight PDF pages, show the eight proposed matches. An extra page requires explicit exclusion or remapping. |
| I6 | Edit text per slide without altering source files. Explicitly distinguish unscripted slides from failed note extraction. | Clearing one note resets its word position only. A slide with no notes is held for manual advance. |

### Presenting and voice tracking

| ID | Requirement | Acceptance example |
|---|---|---|
| P1 | Fit the whole slide with letterboxing. Preserve aspect ratio on resize, display changes and fullscreen. Keep the prompt as a separate layer. | 4:3 and 16:9 slides remain uncropped. Mirroring, margins and brightness affect only notes. |
| P2 | Provide prompt position, width, text size, line position, contrast shadow and adjustable backdrop opacity. Retain fullscreen auto-hide and pointer reveal. | At zero backdrop opacity the underlying slide remains visible. Revealing controls does not change the reading line. |
| P3 | Show slide count, elapsed time, listening state, audience connection and advance mode privately. Support timer start, pause and reset separately from microphone state. | A discussion pause or microphone retry need not reset the talk timer. |
| P4 | Next, Previous, jump by thumbnail and Restart work without audio. In deck mode use arrows and Page Up/Down for slides, Space for listening and Escape to leave fullscreen. Avoid shortcuts in editors and dialogs. | A clicker sending Page Down advances exactly one slide. Going back resets tracking on the selected slide. No wrap at the ends. |
| P5 | English speech follows only the current slide. Distinguish provisional from confirmed matches. Support manual word selection and pause. | A late recognition result from slide 4 cannot highlight slide 5. Microphone denial leaves manual presentation available. |
| P6 | Automatic advance starts on. Speakers can turn it off. Each automatic move requires a confirmed ending, a visible cancellable delay and a ready next slide. | Interim speech, silence, an aside, a repeated phrase, a short or empty note and the final slide never advance by themselves. |
| P7 | Keep current visuals until the next slide renders. Offer a plain cut by default. A short crossfade is optional and respects reduced motion. | A slow next page cannot flash a blank frame or expose stale canvas contents. |

### M9 advance policy

P6 applies only when automatic advance is enabled, the current note has at least one token and another included slide exists. Count each matched reference word once in script order. Repetition and manual seeking cannot manufacture coverage.

| Evidence | Required before a move |
| --- | --- |
| Short note (1–7 words) | Match the full cue ignoring word breaks. One or two words need a final result or next opening, three or more can use a pause. Six or seven words may recover two opening errors with a literal remaining phrase containing a word of five or more letters, plus a pause or next opening. |
| Pause (8+ words) | At least 700 ms of captured quiet after speech, more than two-thirds coverage, at least seven matches, an exact anchor and the final three tokens in sequence. Reject trailing speech. |
| Finalized ending (8+ words) | At least 80% coverage and the final four tokens in sequence, with the finalized utterance ending at the match. |
| Possible final-word recognition error | After the same pause, require 85% coverage before the last word and four consecutive matches leading into it. Require one remaining spoken token with the same first three letters and length as the expected word (at least five letters). |
| Continuous speech | A confirmed ending and evidence from the next note. A strong ending can be followed by a distinctive phrase after a skipped introduction. |
| Conversational recovery | At least 55% coverage rounded up, at least seven matches, the last three tokens in sequence and a substantial exact match. Require corroboration from the next opening. Silence alone is insufficient. |

Allow word splits and a distinctive opening word that develops across consecutive hypotheses. Preserve consumed and unconsumed words separately so the next note begins at the correct position. Provide a cancellable warning for at least 600 ms, overlapping confirmation. Recheck evidence, current session, rendering readiness and audience synchronization before committing. Cancel on pause, manual navigation, loss of evidence or audience connection, or a new utterance after a finalized ending. In the last case, withdraw the pending move but allow a matching next opening to confirm the crossing. Explicit cancellation remains binding. Hold if uncertain. Partial paraphrases can pass when enough words remain. Arbitrary semantic equivalence is outside the matcher’s scope.

**Acceptance test.** Play one continuous recording with a repeated word, a skipped sentence, a self-interruption and a paraphrased ending. Require six correct moves, no presenter change before the corresponding spoken ending, audience acknowledgment in under two seconds each, matching slide pixels, a stable last slide and blanking on End. The [M9 results](RELEASE.md#m9-browser-results) cover four configurations and one synthetic speaker. The broader field gates below remain separate.

### Audience privacy and recovery

- **A1** — One presenter controls one audience window on the same browser profile and origin. A user gesture opens it. If blocked, show Retry and continue in rehearsal. Reopening rejoins the current session.
- **A2** — Only rendered visuals and neutral holding/blank frames appear in the audience. Never transmit scripts, notes, transcripts, source files, filenames, microphone events, diagnostics, timers or presenter UI. The audience route must never mount the editor or request microphone access. This separation protects the shared view. It is not a security boundary against other code on the same origin.
- **A3** — Blank immediately on presenter command. A disconnected audience blanks after a heartbeat timeout. A reconnect starts blank and accepts only the current session. A disconnected presenter sees a warning and retains manual control. Never restore sharing or audio automatically.
- **A4** — Users control the meeting app’s sharing selection. Warn that sharing an entire monitor may expose notes. Test window sharing separately on Windows with Teams and Zoom before advertising compatibility.

### Storage and reliability

- **S1** — Preserve the current text script separately from one optional saved presentation. Saving a deck is opt-in. Ask before replacing a saved deck. Keep source bytes, note edits, mapping, display settings and last confirmed position together. Never store microphone audio or live transcripts.
- **S2** — Show **Resume** or **Restart** for a partial talk. Resume restores the included slide and confirmed word with the timer paused. Restart returns to the first included slide. Clearing the deck removes its bytes, notes and progress without clearing the text script, app shell or model.
- **S3** — Distinguish temporary access, saved deck and offline readiness. Offline ready requires shell, lazy renderer chunks, PDF worker and assets for the selected mode, model and saved deck. Test with the network disabled after a full restart. On quota failure, offer session-only use and keep the previous saved deck intact.
- **S4** — No uploads, analytics or external font/media requests during import and presentation. Use local assets. Keep slide text out of logs and URLs. Scope local storage and service-worker cleanup to VoiceDeck.

## Proposed release gates

Measure on a recorded Windows 11 laptop configuration using current stable Firefox, a clean profile and a warmed profile. Record browser build, CPU, RAM, viewport, input, cache state and raw samples. Verify Chromium separately. The targets below are product goals.

| Measure | Target and method |
|---|---|
| Existing text mode | No renderer or PDF worker requests before deck use. All inherited tests pass. Cached speech startup median within 10% of the same-machine baseline over 10 starts. |
| Preview | 20 MB static reference deck, local bytes to visible first slide including lazy module startup, median ≤2 s over 10 trials. Report cold downloads separately. |
| Slide change | Preloaded slide to audience paint acknowledgment, p95 ≤250 ms over 100 cuts on the same device. No wrong-order frames. |
| Notes | Exact expected text and slide associations on all controlled fixtures after line-ending normalization. No placeholder leakage. |
| Automatic advance | At least 95 of 100 eligible scripted endings advance once. Zero unintended advances in 100 negative trials. Keep the feature disabled if either gate fails. |
| Privacy and resilience | No private marker in audience payloads, DOM or rendered content on clean fixtures. Pass offline restart, tab closure, stale message, missing microphone and failed storage tests. |
| Accessibility | Every primary action keyboard operable, visible focus, named controls, no color-only status. Test 200% zoom and reduced motion. |

## Decisions before general release

Validate the advance thresholds with multiple accents and speaking speeds. Establish supported deck size limits on lower-memory hardware. Decide whether native builds are important enough to justify a separate PowerPoint integration. Until then, describe VoiceDeck as a static presentation tool.
