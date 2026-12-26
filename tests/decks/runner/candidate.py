"""Run the same speech assertions against the isolated build, without secrets."""

import json
from contextlib import nullcontext
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from threading import Thread

import verify
from playwright.sync_api import sync_playwright

browser, revision = sys.argv[1:]
folder = Path("speech")
deck = (folder / "test.pptx").read_bytes()
clips = [(folder / f"{n}.wav").read_bytes() for n in range(7)]
continuous = (folder / "continuous.wav").read_bytes()
ends = json.loads((folder / "ends.json").read_text())
if not __debug__:
    sys.exit("Assertions are required")
assert len(ends) == 6
with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="site")) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    verify.site = f"http://127.0.0.1:{server.server_port}/VoiceDeck/"
    _, bundle = verify.deployed(revision)
    failures = []
    driver = nullcontext() if browser in ("firefox", "safari") else sync_playwright()
    with driver as pw:
        import spoken
        verify.run(pw, browser, revision, bundle, deck, spoken.clips(folder), spoken=True)
        verify.run(pw, browser, revision, bundle, deck, [(folder / "command.wav").read_bytes()], commands=True)
        for audio in ([], clips, [continuous]):
            try:
                verify.run(pw, browser, revision, bundle, deck, audio, ends=ends)
            except Exception as error:
                failures.append(error)
                print("Failed with", len(audio), "audio files", flush=True)
    server.shutdown()
    if failures:
        raise ExceptionGroup("Candidate browser checks failed", failures)
