# Silence-aware voice command benchmark

This benchmark compares the original command handler with pause detection. The subsequent [Firefox optimization](FIREFOX_PERFORMANCE.md) preserved the decisions on all 587 clips. The [live release tests](../README.md#live-browser-tests) use a smaller, repeatable set of synthetic recordings.

Both versions recognized 16/16 isolated commands with the reference voice. Across both short-pause conditions inside narration, correct actions rose from 0/32 to 26/32. The human “next slide” recordings stayed at 2/9. Pauses helped separate speech. Recognition errors still mattered.

## Command accuracy

An action must occur once with the right direction or number. The 16-command total excludes the standalone “first page” alias and the human clips. Each command has 14 synthetic trials. No personal alternatives were active.

| Condition | Before | Pause-aware |
| --- | --- | --- |
| Reference voice, isolated | 16/16 | 16/16 |
| Four voices, normal speed | 33/64 | 33/64 |
| 300 ms before, 400 ms after | 0/16 | 13/16 |
| 550 ms before, 700 ms after | 0/16 | 13/16 |
| 1,200 ms on each side | 13/16 | 13/16 |
| Four faster voices, 450 / 500 ms | 3/64 | 36/64 |
| Steady fan and hum, 20 dB SNR | 12/16 | 12/16 |
| Six background voices, 12 dB SNR | 2/16 | 4/16 |
| Human “next slide” requests | 2/9 | 2/9 |
| Standalone “first page” | 0/1 | 1/1 |
| All 16 commands, synthetic | 79/224 | 140/224 |

The largest gains came when sherpa had been joining a command to surrounding speech. In the new tests, the four faster voices went from 3/64 to 36/64. The 300/400 ms, 550/700 ms and 1,200/1,200 ms conditions all missed Hold this slide, Auto advance on and Pause scrolling. The worker separated the phrases but heard variants of “hold the slide”, “or to advance on” and “paus scrolling”. Those remain unassigned.

## False activations

| Noncommand group | Before | Pause-aware |
| --- | --- | --- |
| “First page” inside a sentence | 0/3 | 0/3 |
| Similar words, negations and mentions | 0/136 | 0/136 |
| Uninterrupted narration | 0/32 | 0/32 |
| Only 120 ms after the command | 0/16 | 0/16 |
| Only 120 ms before the command | 0/16 | 0/16 |
| Additional similar phrases | 0/32 | 0/32 |
| Similar phrases with fan noise | 0/32 | 0/32 |
| Background sound alone | 0/8 | 0/8 |
| Human mentions in context | 0/14 | 0/14 |
| Short human noncommands | 1/64 | 0/64 |
| All noncommands | 1/353 | 0/353 |

The original worker heard a recorded “first line” as “first slight” and chose First slide. Requiring a matching audio check for “slight” rejected that example. This case informed the change. The additional 80 noncommands produced 0 unintended actions before and 0 after. A finite set cannot guarantee zero false activations in a room.

With “We are currently on the first page of the deck”, neither version moved. The new version recognized “first page” spoken separately. No trial produced two commands or selected an incorrect command on a positive clip.

## Response time

Across the 28 identical clips that both versions got right, Chromium median / p95 went from 1,135 / 1,337 ms to 504 / 927 ms. Of 48 attempts, 28 before and 41 after produced exactly one correct action within two seconds. Misses count against this deadline.

| Paced replays | Before · median / p95 (ms) | Pause-aware · median / p95 (ms) |
| --- | --- | --- |
| Chromium · Reference voice, isolated | 16/16 · 1,116 / 1,334 | 16/16 · 472 / 806 |
| Chromium · 550 ms before, 700 ms after | 0/16 · — / — | 13/16 · 391 / 777 |
| Chromium · Steady fan and hum, 20 dB SNR | 12/16 · 1,138 / 1,333 | 12/16 · 544 / 964 |
| Playwright Firefox · Reference voice, isolated | 4/4 · 3,000 / 3,822 | 4/4 · 3,248 / 5,051 |
| Playwright Firefox · Human “next slide” requests | 0/2 · — / — | 0/2 · — / — |

These Firefox numbers came from the Firefox 153 binary bundled with Playwright on Linux. They substantially overstated latency in Mozilla's builds on the same machine. The [Firefox follow-up](FIREFOX_PERFORMANCE.md) separates that browser difference from the effect of moving keyword work into the pause.

In the Playwright build, both versions recognized all four synthetic navigation clips, but every response exceeded two seconds. Neither recognized the two human clips in this subset. The table uses the repeat with browser runs separated. The first Firefox run overlapped other jobs and is retained separately.

The local Chromium presenter passed all 16 spoken actions, six personal alternatives and the five-command open-mic sequence. On the generated seven-slide deck, both paused and continuous narration produced six synchronized advances, none early. The slowest audience update was 1,527 ms paused and 1,938 ms continuous. One browser automation timeout during a machine-load spike required a repeat of the spoken suite.

## Each command

Each cell shows the count before → after. The column header gives the number of attempts per command. Pause columns use the leading gap in milliseconds.

| Command | All /14 | Quiet /1 | 4 voices /4 | 300 /1 | 550 /1 | 1,200 /1 | Fan /1 | Babble /1 | Fast /4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Next slide | 7 → 13 | 1 → 1 | 4 → 4 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 4 |
| Previous slide | 7 → 13 | 1 → 1 | 4 → 4 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 4 |
| Go to slide five | 5 → 8 | 1 → 1 | 2 → 2 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 1 |
| Go back two slides | 2 → 4 | 1 → 1 | 0 → 0 | 0 → 1 | 0 → 1 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 |
| Skip ahead three slides | 4 → 7 | 1 → 1 | 1 → 1 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 1 |
| Return to where we were | 6 → 12 | 1 → 1 | 3 → 3 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 4 |
| First slide | 6 → 11 | 1 → 1 | 3 → 3 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 3 |
| Last slide | 6 → 11 | 1 → 1 | 3 → 3 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 3 |
| Hold this slide | 1 → 2 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1 |
| Cancel advance | 6 → 10 | 1 → 1 | 2 → 2 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 1 | 1 → 2 |
| Auto advance off | 3 → 7 | 1 → 1 | 1 → 1 | 0 → 1 | 0 → 1 | 1 → 1 | 0 → 0 | 0 → 1 | 0 → 1 |
| Auto advance on | 3 → 4 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 1 | 0 → 0 | 0 → 1 |
| Pause scrolling | 1 → 2 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1 |
| Resume scrolling | 4 → 8 | 1 → 1 | 1 → 1 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 0 → 0 | 0 → 2 |
| Let's take some questions | 9 → 14 | 1 → 1 | 4 → 4 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 1 → 1 | 1 → 4 |
| Let's resume the presentation | 9 → 14 | 1 → 1 | 4 → 4 | 0 → 1 | 0 → 1 | 1 → 1 | 1 → 1 | 1 → 1 | 1 → 4 |

## Method

The baseline was skanga/VoiceDeck at f571fa2. Both builds used sherpa-onnx v2.0.4, the same 20M INT8 English streaming Zipformer and the bundled 3.3M GigaSpeech keyword spotter. All inference ran locally. No new model files were needed.

The 443 initial clips include 160 synthetic commands, nine human requests, one standalone “first page” alias and 273 controls. After fixing the settings, a separate 144 clips added 64 faster synthetic commands and 80 controls. The 224 command trials cover all 16 actions equally, 14 trials per action. Several conditions reuse the same underlying utterance. The results describe these stress tests. Generalization to presenters is uncertain.

Piper synthesized Lessac, Amy, Ryan and Northern English Male. The reference uses Lessac at length scale 1.12. The isolated four-voice group uses 1.0. The additional group uses 0.88 for commands and new same-voice narration on either side. The two shorter pause pairs and 1.2-second pauses use “The report is ready” and “The figures are clear” around the trimmed cue. The continuous mentions were synthesized as full sentences.

Human requests come from two speakers on one Earnings-22 call. The 14 human mentions and 64 short noncommands are also from Earnings-22. The noise mixes use deterministic low-pass noise plus a 90 Hz tone or six overlapping tracks built from 30 LibriSpeech test-clean passages. SNR is set against the trimmed command RMS, with background sound before and after. No recordings from the presenter were used.

The browser fed 48 kHz mono PCM in 2,048-sample packets to each build’s actual offline worker, with a fresh prepared stream per trial. The actual Natural classifier received final text, audio verification and any detected boundary. No personal mappings or script text were supplied. A pass requires exactly one correct action with its correct count. Any action on a negative clip is a false activation. Integration checks cover note protection, repeat commands, audience sync and transcript isolation separately.

Accuracy comes from unpaced replay. For timing, packets were paced in real time. The clock runs from the reference end of speech to the worker’s actionable final, including recognition and keyword checking. Loading, microphone startup, classifier and UI rendering are excluded. Medians and linearly interpolated p95 use successes only. A dash indicates no successes. The two browser engines ran headless on a shared Linux host. Timing varies with load and should be checked again on target devices.

The comparison used the [baseline revision](https://github.com/skanga/VoiceDeck/tree/f571fa2f6f330c371eaa4a1f4392c161715d6f5f). Public inputs include [Earnings-22](https://github.com/revdotcom/speech-datasets/tree/c05ab6fd8b4b627d123c922a22a39e993dd37635/earnings22) by Del Rio et al. (CC BY-SA 4.0), [LibriSpeech](https://www.openslr.org/12/) by Panayotov et al. (CC BY 4.0), and [Piper voices](https://huggingface.co/rhasspy/piper-voices/tree/main/en) under their individual terms.
