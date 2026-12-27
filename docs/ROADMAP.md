# VoiceDeck roadmap

[Milestone history](CHANGELOG.md) · [Implementation plan](IMPLEMENTATION_PLAN.md) · [Browser results](RELEASE.md#m9-browser-results)

## Current position

M0 through M9 shipped. Static PPTX and PDF presentation, private notes, offline English recognition and a separate audience window are available. Automatic advance is experimental and starts on by default. The [December 27 release](RELEASE.md) added pause-aware commands and passed 84/84 automatic advances across seven browser configurations. The [live suite](../README.md#live-browser-tests) uses synthetic speech. Human delivery and physical Mac testing remain open.

## Priorities after M9

These are proposed priorities. Each row describes the evidence needed to close the item.

| Priority | Work | Completion check |
| --- | --- | --- |
| High | Check Safari on a physical Apple silicon Mac | Repeat the hosted Safari tests with a physical display and microphone. Verify the initial image, all six moves under two seconds, no early cuts, image equality and blanking. Compare with the Intel Mac run. |
| High | Improve recognition of short directions | Both versions recognized only 2 of 9 [recorded “next slide” requests](COMMAND_PAUSE_BENCHMARK.md). Compare new recordings across accents and microphones, preserving rejection of similar phrases and scripted mentions. |
| High | Validate human speech | Use consenting speakers with varied accents, pacing, noise and microphones. Compare verbatim and improvised delivery by the same speaker. Report misses, early moves and delays separately against the [release gates](PRD.md#proposed-release-gates). Include unrelated talk and another speaker interrupting. |
| High | Test physical presentation recovery | On Windows 11, unplug and reconnect a microphone mid-note. Confirm clicker navigation, successful retry and no stale advances. Verify extended displays and participant-side Zoom, Teams and Google Meet recordings during reconnect, Blank and End. |
| Medium | Improve accessibility | Complete a rehearsal by keyboard at 200% zoom, with reduced motion and a screen reader. Verify focus after controls hide or change, and ensure the cancellation warning is usable. |
| Medium | Characterize memory on constrained devices | Measure repeated imports, close and replacement on lower-memory machines. Record peak and settled browser memory, renderer cleanup and crashes alongside the existing 100-import checks. |
| Medium | Add a preflight check | Before sharing, surface microphone access, recognition readiness, preview failures, cached assets and audience state privately. Allow manual presentation when speech is unavailable. |

## Interim guidance

[Safari on a virtual M1](RELEASE.md#safari-canvas-follow-up) passed Present with seven distinct, matching images. Check the shared image on the intended device before presenting.

Use Page Down for an uncertain ending. Keep original files and a slides-only PDF available. Static rendering can change fonts, charts or SmartArt. English-only recognition, one saved presentation per browser profile and the absence of native PowerPoint animation or embedded media playback are current scope limits. No delivery date is committed for expanding them.
