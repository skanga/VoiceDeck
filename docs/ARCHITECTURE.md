# VoiceDeck architecture

[User guide](../README.md) · [Requirements](PRD.md) · [Roadmap](ROADMAP.md) · [Release checks](RELEASE.md)

VoiceDeck is a static web app. The presenter tab owns the files, microphone, notes and navigation. A second window draws slide pixels. GitHub Pages serves the app and model assets. A presentation needs no backend session.

## From file to screen

| Stage | Owner | Responsibility |
| --- | --- | --- |
| Entry | [App](../src/App.tsx), [script view](../src/features/content/Content.tsx) | Keep the standalone teleprompter available independently of the deck editor. |
| Import | [Reader](../src/lib/decks/reader.ts), [import worker](../src/lib/decks/import.worker.ts), [package checks](../src/lib/decks/package.ts) | Bound the work on untrusted input. Follow relationships to associate notes with the correct PPTX slide. |
| Review | [DeckReview](../src/features/deck/DeckReview.tsx) | Edit notes, choose included slides and check page assignments when pairing PPTX notes with PDF visuals. |
| Rendering | [Frames](../src/lib/decks/frames.ts), [PDF adapter](../src/lib/decks/pdf.ts), [preview](../src/features/deck/Preview.tsx) | Render static frames, retain nearby full-size canvases and cache thumbnails separately. Dispose of the rendering engine when closing a deck. |
| Presentation | [Rehearsal](../src/features/deck/Rehearsal.tsx) | Coordinate the private prompt, microphone, timer, slide selection, next-frame readiness and audience connection. |

The PPTX renderer runs in a separate document. A static frame cannot reproduce PowerPoint builds, transitions or embedded playback. When fidelity matters, pair an exported slides-only PDF with the original PPTX. Check the mapping after excluding hidden slides. Anything drawn into the visual itself will be visible to the audience.

## Speech and navigation

1. [OfflineRecognizer](../src/lib/offline.ts) opens the microphone. The [AudioWorklet](../public/capture.js) batches samples. Session IDs separate the active capture from discarded audio.
2. The [decoder worker](../public/decode.js) runs streaming English sherpa-onnx in WebAssembly. It emits evolving hypotheses, finalized text and voice activity. With slide commands enabled, the worker keeps up to four seconds of audio in memory, clearing it after each final result, reset or stop. The [pause detector](../public/command-pauses.js) measures real microphone samples before and after a phrase. Added silence can finish decoder lookahead but cannot satisfy command isolation or the separate 700 ms slide-ending fallback. For an ambiguous two-word direction, the [English keyword spotter](../public/slide-keywords.js) checks that audio at up to three chunk alignments. The first alignment can start during quiet, one decoder step per packet until the worker has spent 100 ms. A changed clip onset, rolling window or sample rate invalidates that work. An audio correction requires a final transcript and two agreeing alignments. The result is a separate command hint. The reading matcher still gets the original text. The worker counts quiet samples after speech, so a stalled microphone cannot satisfy the 700 ms pause rule. See the [advance policy](PRD.md#m9-advance-policy). Model startup and microphone capture are separate operations.
3. The [voice command classifier](../src/lib/decks/commands.ts) checks for an explicit instruction before either reading path. It buffers potential commands until a final result, protects scripted mentions and leaves ordinary speech intact. [Tokenization](../src/lib/word-tokenizer.ts) maps note words to the prompt. With automatic advance off, [speech matching](../src/lib/speech-matcher.ts) follows the current note. With it on, [Evidence](../src/lib/decks/advance.ts) tracks ordered matches, confirmed progress and the boundary between notes.
4. The same last-word match that moves the underline starts a 600 ms cancellation window. Speaking into the next note leaves the timer running. Before committing, rehearsal rechecks the active microphone, next frame and audience synchronization when sharing. A warning alone cannot change slides.
5. An automatic move carries the opening of the next note forward in the same stream. Manual navigation resets the match. Pause releases capture. The final slide stays visible until the presenter acts.

The [M9 policy](PRD.md#m9-advance-policy) adds a second way to confirm a boundary. It can recover a skipped introduction from a matching phrase and recognize split words. It cannot infer arbitrary paraphrases from meaning. Recognition errors near the last words can still require manual navigation.

## Audience protocol and privacy

[AudienceLink](../src/features/deck/AudienceLink.ts) opens a blank [audience window](../src/audience.ts). The handshake checks the opener, origin and nonce before transferring a message port. A session identifier separates connections. Increasing sequence numbers reject stale frames.

- **Present** opens the popup in the original click and sends the selected slide once both the preview and audience are ready. **Rehearse** starts without a popup. Both request the microphone only for scripted slides. **Show slides** resumes output after blanking or reconnecting. Each frame contains the slide canvas dimensions and pixel buffer. Prompt text, transcript, timer and controls stay in the presenter. The receiver validates dimensions and byte length before drawing.
- **Live** follows a matching PAINTED response. This acknowledgment measures browser-side synchronization. A projector or meeting service may add delay.
- **Blank** clears the audience without ending rehearsal. **End presentation** releases the microphone, shuts down the connection and closes the audience window. Heartbeats run every two seconds. After about ten seconds without contact, the receiver blanks when its event loop runs. Browser suspension can delay this.
- Reconnect starts blank. Share only **VoiceDeck Audience** and check the remote view. Window separation cannot protect a shared desktop, a notes-page PDF or a compromised same-origin script.

## Storage and offline operation

| Data | Storage | Lifetime |
| --- | --- | --- |
| Script and position | IndexedDB via [script persistence](../src/app/persistence.ts) | Remembered by default. Display preferences use local storage separately. |
| One presentation | IndexedDB via [saved deck](../src/lib/decks/saved.ts) and [save hook](../src/features/deck/useSavedDeck.ts) | Opt-in. Source bytes, edits, mapping and reading state survive a restart. A transaction protects replacement and revision checks reject stale writes. |
| App and speech assets | [PWA build](../build-pwa.mjs), [service worker](../service-worker.js) and decoder cache | Prepare the presentation while online. A cached model alone does not establish that the renderer and deck are available offline. |
| Capture, live transcript and sharing | In-memory session | Never restored on reopening. VoiceDeck does not save microphone recordings. |

A browser profile is the storage boundary. Keep original files elsewhere. Clearing a saved deck and clearing a script are independent actions. See [recovery](RELEASE.md#recover) for a failed release and the [test guide](../tests/decks/README.md) for offline and two-window checks.
