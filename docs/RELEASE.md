# VoiceDeck release and recovery

## Publish

Use [Deploy VoiceDeck to Pages](https://github.com/skanga/VoiceDeck/actions/workflows/pages.yml) on main. Choose **Run workflow**, leave the rollback field empty and keep script-only mode off. An explicitly requested release can also use a main commit whose subject starts with `[release] `. Ordinary commits run checks without changing Pages.

For a full release, CI builds the pinned speech package, checks types and advancement, imports generated fixtures and tests the production subpath online and offline. The release test exercises 100 keyboard changes across two distinct slides. The build rejects presentation and audio files in its output. Only generated fixtures belong in CI.

Check [revision.txt](https://skanga.github.io/VoiceDeck/revision.txt) against the intended commit. A successful publication check records a lightweight `pages-<full SHA>` tag. A matching revision confirms deployment only. Follow up with both continuous speech tests and a fresh and returning profile using the [test guide](../tests/decks/README.md). Verify the audience output in the actual meeting app before presenting.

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
- Remaining field checks include Windows 11, a physical microphone and clicker, extended desktop, meeting-window capture, 200% zoom, separate Chromium verification and the broader human speech corpus. Automatic advancement remains opt-in.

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
