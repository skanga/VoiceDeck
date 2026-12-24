"""Run with a local PPTX and its matching PDF (two or more slides)."""

import sys, threading, tempfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright

pptx, pdf = sys.argv[1:]
with sync_playwright() as pw:
    for mode, files in enumerate([[pptx], [pdf], [pptx, pdf]]):
        with tempfile.TemporaryDirectory() as profile:
            server = ThreadingHTTPServer(
                ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="build")
            )
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_port}/"
            for offline in [False, True]:
                ctx = pw.firefox.launch_persistent_context(
                    profile, offline=offline, viewport=dict(width=1440, height=940)
                )
                t = ctx.pages[0] if ctx.pages else ctx.new_page()
                t.set_default_timeout(15000)
                t.on("pageerror", lambda e: print(str(e)[:120]))
                t.add_init_script(
                    "navigator.mediaDevices.getUserMedia=()=>{window.requested=true;throw Error()}"
                )
                t.goto(url)
                t.get_by_text("Ready", exact=True).wait_for(timeout=90000)
                t.get_by_text("Open slide deck", exact=True).click()
                dialog = t.locator("dialog[open]")
                btn = lambda name: dialog.get_by_role("button", name=name, exact=True)
                if not offline:
                    t.locator("input[type=file]").set_input_files(files)
                    dialog.locator(".frame[data-state=ready]").wait_for()
                    if mode == 2:
                        t.get_by_label("PDF page", exact=True).select_option("1")
                        btn("Next slide").click()
                        t.get_by_label("PDF page", exact=True).select_option("0")
                        btn("Confirm pairing").click()
                    else:
                        btn("Next slide").click()
                    btn("Save on this device").click()
                    btn("Prepare offline").click()
                    dialog.get_by_text("Presentation ready offline").wait_for(
                        timeout=120000
                    )
                    btn("Edit notes").click()
                    t.get_by_label("Slide notes", exact=True).fill(
                        "One two three four five six seven eight nine ten"
                    )
                    btn("Done").click()
                else:
                    btn("Resume").click()
                    dialog.locator(".frame[data-state=ready]").wait_for()
                    assert dialog.locator(".deck-pages h3").inner_text() == "Slide 2"
                    if mode == 2:
                        assert (
                            t.get_by_label("PDF page", exact=True).input_value() == "0"
                        )
                    assert (
                        dialog.locator(".deck-notes")
                        .text_content()
                        .startswith("One two three")
                    )
                assert not t.evaluate("!!window.requested")
                btn("Rehearse").click()
                btn("Retry").wait_for()
                dialog.locator(".reading").wait_for()
                if not offline:
                    dialog.locator("[data-word]").nth(4).click()
                    btn("Display").click()
                    t.get_by_label("Mirror notes").check()
                    t.wait_for_timeout(700)
                else:
                    assert dialog.locator(".spoken").count() == 4
                    assert dialog.locator(".reading").evaluate(
                        "e=>e.style.transform==='scaleX(-1)'"
                    )
                    assert (
                        t.evaluate("!!window.requested")
                        and len(ctx.pages) == 1
                        and dialog.locator("output").inner_text() == "0:00"
                    )
                    btn("‹ Review").click()
                    t.once("dialog", lambda d: d.accept())
                    btn("Clear saved deck").click()
                    btn("Save on this device").wait_for()
                    print(mode, "offline resume and clear passed", flush=True)
                ctx.close()
                if not offline:
                    server.shutdown()
                    server.server_close()
