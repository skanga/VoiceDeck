# Firefox voice command performance

Navigation took **521 ms at the median**, down from 583 ms on the same Firefox build. The 95th percentile fell from 786 to 647 ms. Across the 16 reference commands, median latency was almost unchanged. The speech model, pause thresholds and allowed phrases are unchanged.

The comparison above used Mozilla Firefox 162.0.2 on Linux. The Windows tests below measured the release separately.

## Windows and GitHub Pages · December 27, 2026

Firefox 162 on a hosted Windows runner passed all 16 commands and all 12 synchronized advances in both tests. Each row reports command recognition and the slowest audience update in each reading mode, in milliseconds.

| Run | Median command | Slowest command | Paused | Continuous |
| --- | ---: | ---: | ---: | ---: |
| [Before deployment](https://github.com/skanga/VoiceDeck/actions/runs/52083972456) | 380.5 | 488 | 1,067.5 | 1,025 |
| [Live release d7cdcd8](https://github.com/skanga/VoiceDeck/actions/runs/52085643969/job/161056228163) | 376.5 | 478 | 1,071.5 | 1,040.8 |

On the live site, Next took 347 ms, Previous 378 ms, First 471 ms and Last 478 ms. Both tests used the optimized code and synthesized speech through a virtual microphone. They do not measure a particular Windows 11 laptop, microphone or accent. See [all live targets](../README.md#live-browser-tests).

## What caused the multi-second delays?

The [earlier benchmark](COMMAND_PAUSE_BENCHMARK.md) used the Firefox binary packaged with Playwright. The worker spent most of its time executing the two WebAssembly speech models. In a direct launch of that same binary, the streaming recognizer spent about 440 ms processing a 320 ms chunk. The additional audio check for “first slide” took 2,920 ms. The worker could fall behind the microphone even without a browser automation driver.

Before changing any code, we repeated the same four navigation clips with Mozilla builds. All used the existing worker at [d25f317](https://github.com/skanga/VoiceDeck/commit/d25f3177f3633a22071c6a04486b620de2d22a08).

| Linux browser | Correct within 2 seconds | Median | Slowest |
| --- | ---: | ---: | ---: |
| Playwright Firefox 153 | 0/4 | 3,248 ms | 5,282 ms |
| Mozilla Firefox 153.0 | 4/4 | 1,148 ms | 1,714 ms |
| Mozilla Firefox 162.0.2 | 4/4 | 1,038 ms | 1,474 ms |

Browser builds and host load differed across those runs. We could reproduce the slowdown with the bundled binary launched directly. We did not isolate a particular compiler or browser setting. The following paired comparison measures the code change separately.

## Same-browser comparison

The worker uses the first quiet microphone packets after a possible Next, Previous, First or Last to start one alignment of the existing keyword check. It starts at most one decoder step per packet and stops scheduling speculative work once it has spent 100 ms. A step already running can finish. The final verification has no time limit.

A final transcript is still required. Exact commands bypass final keyword verification. If the text needs audio correction, two alignments must agree, with a third possible tie-breaker. A changed onset, rolling audio window or sample rate invalidates the prepared stream. Stopping the microphone or finishing a segment releases it. Only real microphone samples count toward the pause.

| Paired trials in Mozilla Firefox 162.0.2 | Median before | Median after | p95 before | p95 after |
| --- | ---: | ---: | ---: | ---: |
| Navigation, two voices, both orders (16) | 583 ms | **521 ms** | 786 ms | **647 ms** |
| Requiring audio correction (12 of 16) | 593 ms | 542 ms | 789 ms | 686 ms |
| Exact text (4 of 16) | 396 ms | 398 ms | 424 ms | 444 ms |
| All 16 reference commands, one pass | 388 ms | 393 ms | 581 ms | 552 ms |

Each pair used identical 48 kHz audio paced in 2,048-sample packets. The two workers ran serially in the same browser process. We alternated which went first, then reversed the order on a second pass over the eight navigation clips. Navigation medians went from 583 to 530 ms on the first pass and 581 to 512 ms on the second. The four reference navigation clips also appear in the 16-command set. The small samples and varying CPU load limit the precision of these differences, especially p95.

Latency runs from the end of each clip until the worker emits the final result. It excludes model loading, microphone warmup and rendering. Preparing a partial hypothesis can spend CPU on a phrase that finishes as an exact command. The exact-text subset saw no speedup.

## Local Linux presenter and audience

The production build ran on loopback under stock Firefox 162.0.2 and WebDriver. The test passed synthesized WAVs through the microphone and offline recognizer. All 16 reference commands performed the intended action with a median final result time of 403 ms. “Last slide” was slowest at 742 ms.

| Narration on a seven-slide deck | Advances | Early | Slowest presenter | Slowest audience |
| --- | ---: | ---: | ---: | ---: |
| Paused | 6/6 | 0 | 1,068 ms | 1,123 ms |
| Continuous | 6/6 | 0 | 1,029 ms | 1,072 ms |

Both modes checked the audience canvas against the presenter on every slide. Timing for these advances starts at the final spoken word of each slide and includes rendering.

The 48 kHz open-mic sequence moved to slides 2, 3, 4, 1 and 7 exactly once each. The presenter delays were 384, 524, 544, 453 and 364 ms. Three additional voices correctly moved to the next slide. None of 18 similar phrases moved a slide. All six personal alternatives worked after explicit opt-in. Separate controls checked Q&A, duplicate advances and isolation from the reading cursor.

## Recognition limits

Both Firefox workers recognized **2 of 9** recorded human “next slide” requests. Both heard “next night” on the same missed request. Personal alternatives were disabled. Faster verification cannot recover missing words or safely treat every similar phrase as a command.

A separate unpaced Chromium replay compared the 587 clips in the [pause benchmark](COMMAND_PAUSE_BENCHMARK.md). It checked transcripts, keyword corrections, isolation decisions, sample offsets and actions. Every output matched. Both versions had **0 false activations in 353 noncommands** and no double actions. Both correctly executed 140/224 synthetic command trials, the standalone “first page” alias and 2/9 human requests. This set covers different voices and speeds, narration, short pauses, background noise and similar phrases.

## Keep measuring

The deployment suite now saves each of the 16 command delays in `command_final_ms` in the browser's result JSON. They use the worker result event and the microphone playback clock. The wait for duplicate commands is outside this measurement. The generated README table reports the slowest command separately from the paused and continuous audience timings. Compare Firefox on Windows and Linux in the same successful deployment before drawing conclusions about a particular Windows machine.
