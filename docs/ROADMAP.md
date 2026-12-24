# VoiceDeck roadmap

[Milestone history](CHANGELOG.md) · [Implementation plan](IMPLEMENTATION_PLAN.md) · [Browser results](RELEASE.md#m9-browser-results)

## Current position

M0 through M9 shipped. Static PPTX and PDF presentation, private notes, offline English recognition and a separate audience window are available. Automatic advance is experimental and starts on by default. The M9 regression passed 24 of 24 transitions across four browser configurations with one synthetic voice. Human delivery and Apple silicon Safari remain open.

## Priorities after M9

These are proposed priorities. Each row describes the evidence needed to close the item.

| Priority | Work | Completion check |
| --- | --- | --- |
| High | Diagnose Safari on Apple silicon | Trace FRAME and PAINTED on a physical Apple silicon Mac or an ARM64 runner. Verify the initial image, all six moves under two seconds, no early cuts, image equality and blanking. Compare with the Intel Mac run. |
| High | Validate human speech | Use consenting speakers with varied accents, pacing, noise and microphones. Compare verbatim and improvised delivery by the same speaker. Report misses, early moves and delays separately against the [release gates](PRD.md#proposed-release-gates). Include unrelated talk and another speaker interrupting. |
| High | Test physical presentation recovery | On Windows 11, unplug and reconnect a microphone mid-note. Confirm clicker navigation, successful retry and no stale advances. Verify extended displays and participant-side Zoom, Teams and Google Meet recordings during reconnect, Blank and End. |
| Medium | Improve accessibility | Complete a rehearsal by keyboard at 200% zoom, with reduced motion and a screen reader. Verify focus after controls hide or change, and ensure the cancellation warning is usable. |
| Medium | Characterize memory on constrained devices | Measure repeated imports, close and replacement on lower-memory machines. Record peak and settled browser memory, renderer cleanup and crashes alongside the existing 100-import checks. |
| Medium | Add a preflight check | Before sharing, surface microphone access, recognition readiness, preview failures, cached assets and audience state privately. Allow manual presentation when speech is unavailable. |

## Interim guidance

The [Apple silicon Safari failure](https://github.com/skanga/VoiceDeck/actions/runs/51462446067) occurred before speech playback. The click arrived, but the initial audience image was blank at timeout. Its cause remains unresolved. Intel Safari passed M9. Chrome on Apple silicon passed an earlier restart test only. Rehearse on the intended device and verify the audience view before relying on it.

The [generated-deck smoke test](https://github.com/skanga/VoiceDeck/actions/runs/51516884572) reproduced this on a virtual M1 without speech. The trace showed `InvalidStateError` before any frame was sent, followed by `BLANK`. [Both canvas settings have since changed](RELEASE.md#safari-canvas-follow-up). Verify exact RGBA equality on Apple silicon before running continuous speech. A painted acknowledgement alone was insufficient.

Use Page Down for an uncertain ending. Keep original files and a slides-only PDF available. Static rendering can change fonts, charts or SmartArt. English-only recognition, one saved presentation per browser profile and the absence of native PowerPoint animation or embedded media playback are current scope limits. No delivery date is committed for expanding them.
