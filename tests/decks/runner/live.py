"""Verify the exact live deployment, using only the previously generated speech fixtures."""
from contextlib import nullcontext
import json
from pathlib import Path
import sys
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from verify import deployed, run, site

if not __debug__:
    sys.exit("Run with assertions enabled")
browser, expected = sys.argv[1:]
folder = Path("fixtures/speech")
deck = (folder / "test.pptx").read_bytes()
clips = [(folder / f"{i}.wav").read_bytes() for i in range(7)]
continuous = (folder / "continuous.wav").read_bytes()
ends = json.loads((folder / "ends.json").read_text())
assert len(ends) == 6
for attempt in range(24):
    try:
        revision, bundle = deployed(expected)
        with urlopen(site + "sherpa/sherpa-onnx-asr.js", timeout=30) as r:
            info = json.loads(r.readline().decode().split(" = ", 1)[1].split(";")[0])
        assert info['version'] == 'v2.0.4'
        break
    except (ValueError, AssertionError, OSError):
        if attempt == 23:
            raise
        time.sleep(10)
print(site, revision, bundle, info)
failures = []
with (nullcontext() if browser in ("safari", "firefox") else sync_playwright()) as pw:
    for mode, audio in (("paused", clips), ("continuous", [continuous])):
        print("START", mode)
        try:
            run(pw, browser, revision, bundle, deck, audio, ends=ends)
            assert deployed(expected) == (revision, bundle)
            print("PASS", mode, "6 synchronized advances, zero early, all under 2000 ms")
        except Exception as exc:
            failures.append(exc)
if failures:
    raise ExceptionGroup("Live speech failure", failures)
