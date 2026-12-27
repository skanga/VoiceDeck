# VoiceDeck changelog

[User guide](../README.md) · [Release record](RELEASE.md) · [Open work](ROADMAP.md)

Milestones are listed newest first. They describe capability changes. The release record tracks the specific environments in which they were tested.

## December 27, 2026 · Voice commands and Firefox performance

Present and Rehearse support [16 spoken controls](VOICE_COMMANDS.md), including Q&A with a return bookmark. Natural mode uses quiet before and after a phrase to distinguish commands from narration. “First page” is an alternative for First slide. The private test, live feedback and optional saved phrases help with repeated recognition errors.

The worker can start checking ambiguous directions during a pause. Only a final result can trigger an action. The [live browser tests](../README.md#live-browser-tests) now report the slowest command separately from slide timings. See the [release record](RELEASE.md) for the tested environments.

## Hands-free slide endings

With Auto on, reaching the final word starts a 600 ms countdown. **Cancel advance** keeps the current slide. Speakers can pause or continue without waiting for the previous coverage and next-note checks.

## Short cues during continuous speech

Opening cues of one to five words now warm the decoder before capture. VoiceDeck handles split compounds, carries unconsumed words into the next cue and can recover when the presenter speaks during the warning. Clicking the warning still cancels the move.

## Automatic advance after a pause

Auto now supports exact short cues and can use a quiet microphone to confirm an ending. A pause alone cannot trigger a move. The 600 ms cancellation window still applies.

## Presenter defaults

Choose **Present** to practice privately or share slides. **Auto on** is the default for new and resumed presentations. Present opens and shows the audience slide. Rehearse keeps it private. Both start listening when notes are available.

## Safari canvas capture

Updated both slide canvases for readback, added a synchronous retry for InvalidStateError and switched native diagnostics to decoded pixel comparisons. Full-size PPTX frames now copy pixels before releasing the renderer canvas. [Safari on a virtual M1](RELEASE.md#safari-canvas-follow-up) passed all six advances and seven image comparisons.

## Diagnostics after M9

Consolidated browser verification and memory experiments under [tests/decks](../tests/decks/README.md). Added a read-only manual workflow for generated slide checks, continuous speech and microphone restart tests. Native Safari has separate Intel and Apple silicon targets with architecture checks and frame diagnostics.

## M9 · Conversational slide advancement

- Added recovery for skipped introductions, repetitions, brief interruptions and partial paraphrases when the next note supplies supporting evidence. The stricter rule remains in place when speech stops.
- Added separate checks for an early presenter move and late audience acknowledgment. The previously stalled continuous recording reached slide seven without manual intervention on four browser configurations.
- [Implementation](https://github.com/skanga/VoiceDeck/commit/0278da2814d5f29cae4be0a69e59d6b83e9c97e3) · [Timing results and limitations](RELEASE.md#m9-browser-results)

## M8 · Import memory and microphone recovery

- Released preview resources and reduced unnecessary static rendering work. Added 100 consecutive import checks for standalone Chrome and Edge to the full Pages release workflow.
- Improved recognition alignment after stopping and resuming capture. [Restart results](RELEASE.md#presentation-readiness) are separate from continuous speech measurements.

## M7 · Release and recovery

Added release verification, revision tracking, rollback and a script-only recovery path. Documented offline restart, privacy, failure recovery and repeated navigation checks.

## M6 · Optional automatic advancement

Added a cancellable warning, ending confirmation and continuous capture across slide boundaries. Manual navigation was the default at this milestone.

## M5 · Saved presentations

Added opt-in local storage for one presentation, including its files, edits, page mapping and reading position. Added offline preparation, resume, restart and independent clearing.

## M4 · Audience window

Separated slide output from the presenter view. Added blanking, synchronized frames, disconnect handling and reconnection.

## M3 · Rehearsal

Added per-slide editable notes, speech-following prompts, display controls, manual navigation and an independent timer.

## M2 · Static previews

Added PPTX and PDF rendering and paired presentation review for using PDF pages with PPTX notes.

## M1 · PowerPoint import

Added local package validation, relationship-based slide ordering and speaker-note extraction.

## M0 · Foundation

Established the standalone VoiceDeck project, preserving the English teleprompter, local recognition, script persistence and offline startup. Added baseline checks and fixtures.
