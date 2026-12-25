"""Run the same speech assertions against the isolated build, without secrets."""

import json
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
assert len(ends) == 6
with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="site")) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    verify.site = f"http://127.0.0.1:{server.server_port}/VoiceDeck/"
    _, bundle = verify.deployed(revision)
    with sync_playwright() as pw:
        for audio in ([], clips, [continuous]):
            verify.run(pw, browser, revision, bundle, deck, audio, ends=ends)
    server.shutdown()
