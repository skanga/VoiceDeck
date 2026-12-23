"""Run after npm run build with Python Playwright and its Firefox installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import Thread
from playwright.sync_api import sync_playwright

with TemporaryDirectory() as profile, sync_playwright() as p:
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="build"))
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    for cold in [True, False]:
        context = p.firefox.launch_persistent_context(profile, headless=True)
        page = context.new_page()
        page.on("pageerror", lambda e: print(e))
        page.on("console", lambda m: print(m.text[:140]) if m.type == "error" else None)
        page.goto(url)
        if cold:
            page.wait_for_function("navigator.serviceWorker.controller !== null")
        page.get_by_text("Offline ready", exact=True).wait_for(timeout=240000)
        page.get_by_role("button", name="Startup").click()
        stats = page.locator("dialog[open]").inner_text()
        print(stats, flush=True)
        assert stats.count("Network · saved" if cold else "Browser storage") == 2
        assert "Model initialization ms" in stats
        context.close()
        if cold:
            server.shutdown()
            server.server_close()
            print("Server stopped", flush=True)
