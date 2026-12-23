"""Compare cold and cached worker startup for one or more built app directories."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright


def measure(browser, folder):
    handler = partial(SimpleHTTPRequestHandler, directory=folder)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        page = browser.new_page()
        # Serve an inert document so the app cannot start a second recognizer.
        page.route("**/benchmark.html", lambda route: route.fulfill(
            content_type="text/html", body="<title>Model benchmark</title>"))
        page.goto(f"http://127.0.0.1:{server.server_port}/benchmark.html")
        for run in ("first", "cached"):
            report = page.evaluate("""() => new Promise((resolve, reject) => {
              const worker = new Worker('./decode.js')
              const timeout = setTimeout(() => reject('Startup timed out'), 180000)
              worker.onerror = event => reject(event.message)
              worker.onmessage = ({data}) => {
                if (data.error) reject(data.error)
                if (data.ready) {
                  clearTimeout(timeout)
                  worker.terminate()
                  resolve(data.report)
                }
              }
            })""")
            print(folder, run, report, flush=True)
        page.close()
        server.shutdown()


if __name__ == "__main__":
    with sync_playwright() as p:
        firefox = p.firefox.launch()
        for directory in sys.argv[1:] or ["build"]:
            measure(firefox, directory)
        firefox.close()
