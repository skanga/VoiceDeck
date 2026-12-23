"""Switch full → script-only → full, keeping the origin and Firefox profile."""

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import Thread
from playwright.sync_api import sync_playwright


class ReleaseHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        # A restored build has older mtimes. Serve its real bytes like a new
        # deployment instead of returning a false 304 from the loopback server.
        del self.headers["If-Modified-Since"]
        super().do_GET()


full, emergency, deck = sys.argv[1:]
with ThreadingHTTPServer(
    ("127.0.0.1", 0), SimpleHTTPRequestHandler
) as server, TemporaryDirectory() as profile, sync_playwright() as pw:
    url = f"http://127.0.0.1:{server.server_port}/"
    Thread(target=server.serve_forever, daemon=True).start()
    for i, folder in enumerate([full, emergency, full]):
        server.RequestHandlerClass = partial(ReleaseHandler, directory=folder)
        ctx = pw.firefox.launch_persistent_context(
            profile, viewport={"width": 1440, "height": 900}
        )
        t = ctx.pages[0]

        def ready():
            t.goto(url)
            t.get_by_text("Offline ready", exact=True).wait_for(timeout=120000)
            t.wait_for_function("!!navigator.serviceWorker.controller")

        ready()
        if i:
            t.evaluate(
                "async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()}"
            )
            t.wait_for_function(
                "async()=>!!(await navigator.serviceWorker.ready).waiting"
            )
            previous = t
            t = ctx.new_page()
            previous.close()
            t.wait_for_timeout(800)
            ready()
        if i == 1:
            assert not t.get_by_text("Open presentation", exact=True).count()
            t.get_by_text("Add script", exact=True).wait_for()
        else:
            t.get_by_text("Open presentation", exact=True).click()
            dialog = t.locator("dialog[open]")
            if not i:
                t.locator("input[type=file]").set_input_files(deck)
                dialog.locator(".frame[data-state=ready]").wait_for()
                dialog.get_by_role("button", name="Next slide", exact=True).click()
                dialog.get_by_text("Save on this device", exact=True).click()
                dialog.get_by_text("Prepare offline", exact=True).click()
                dialog.get_by_text("Presentation ready offline").wait_for(timeout=90000)
            else:
                dialog.get_by_role("button", name="Resume", exact=True).click()
                dialog.locator(".frame[data-state=ready]").wait_for()
                assert dialog.locator(".deck-pages h3").inner_text() == "Slide 2"
        ctx.close()
        print("Passed release stage", i, flush=True)
    server.shutdown()
