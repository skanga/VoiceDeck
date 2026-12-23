"""Release gate for installed Chrome and Edge on Linux, without Playwright."""

import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
import shutil
import subprocess
from tempfile import TemporaryDirectory
import threading
import time
from urllib.parse import unquote

import psutil

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("browser", choices=["google-chrome", "microsoft-edge"])
parser.add_argument("build", type=Path)
args = parser.parse_args()
reports = Queue()


class Site(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith("/checkpoint/"):
            return super().do_GET()
        reports.put(unquote(self.path.split("/", 2)[2]))
        self.send_response(204)
        self.end_headers()


def memory(browser):
    if browser.poll() is not None:
        raise RuntimeError(f"Browser exited with {browser.returncode}")
    root = psutil.Process(browser.pid)
    total = 0
    protected = []
    for proc in [root, *root.children(recursive=True)]:
        try:
            total += proc.memory_full_info().pss
        except psutil.NoSuchProcess:
            continue
        except psutil.AccessDenied:
            if os.environ.get("GITHUB_ACTIONS") != "true":
                raise
            protected.append(proc)
    # Edge's setuid sandbox restricts smaps reads. Keep the browser and
    # harness unprivileged. Read only aggregate PSS for protected children.
    for proc in protected:
        result = subprocess.run(
            [
                "sudo",
                "-n",
                "/usr/bin/awk",
                "/^Pss:/ {print $2}",
                f"/proc/{proc.pid}/smaps_rollup",
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode == 0 and result.stdout.strip():
            total += int(result.stdout) * 1024
        elif proc.is_running():
            try:
                if proc.status() != psutil.STATUS_ZOMBIE:
                    raise RuntimeError(f"Missing PSS for {proc.pid}: {result.stderr}")
            except psutil.NoSuchProcess:
                continue
    return round(total / 2**20, 1)


def run(url, profile):
    subprocess.run([args.browser, "--version"], check=True)
    flags = [
        "--headless=new",
        "--disable-background-networking",
        "--disable-extensions",
        "--disable-sync",
        "--disable-dev-shm-usage",
        "--disable-component-update",
        "--disable-features=msEdgeFirstRunExperience,msEdgeWelcomePage",
        "--no-service-autorun",
        "--enable-automation",
        "--no-first-run",
        "--no-default-browser-check",
        f"--user-data-dir={profile}",
    ]
    browser = subprocess.Popen([args.browser, *flags, url])
    samples = {}
    try:
        for expected in ["base", *range(1, 101), "settled"]:
            deadline = time.monotonic() + 150
            while True:
                if browser.poll() is not None:
                    raise RuntimeError(
                        f"Browser exited with {browser.returncode} before {expected}"
                    )
                try:
                    actual = reports.get(timeout=1)
                    break
                except Empty:
                    if time.monotonic() >= deadline:
                        raise TimeoutError(f"Missing browser checkpoint {expected}")
            if actual != str(expected):
                raise RuntimeError(f"Expected {expected}, received {actual}")
            samples[expected] = memory(browser)
            print("PSS MiB", expected, samples[expected], flush=True)
    finally:
        browser.terminate()
        try:
            browser.wait(timeout=15)
        except subprocess.TimeoutExpired:
            browser.kill()
            browser.wait()
    print("Peak checkpoint", max(samples.values()), "MiB")
    # Compare after warmup to allow for model, font and graphics caches.
    growth = samples["settled"] - samples[25]
    print("Settled change since import 25", round(growth, 1), "MiB")
    if growth > 500:
        raise RuntimeError("More than 500 MiB retained above the warm baseline")


with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    # Modify only this disposable copy. The Pages artifact stays pristine.
    site = Path(tmp) / "site"
    shutil.copytree(args.build, site)
    source = Path(__file__).parent
    shutil.copy(source / "generated/smartart.pptx", site / "sample.pptx")
    shutil.copy(source / "import-probe.js", site)
    index = site / "index.html"
    index.write_text(
        index.read_text().replace(
            "</body>", '<script src="/import-probe.js"></script></body>'
        )
    )
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Site, directory=str(site))
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            run(f"http://127.0.0.1:{server.server_port}/", Path(tmp) / "profile")
        finally:
            server.shutdown()
