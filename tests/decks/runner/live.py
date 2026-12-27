"""Check the deployed build with generated audio. Never read private fixtures."""

from contextlib import nullcontext
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright
from verify import deployed, run, site


def published(revision, digest):
    for attempt in range(24):
        try:
            _, bundle = deployed(revision)
            with urlopen(site + "sherpa/sherpa-onnx-asr.js", timeout=30) as response:
                wrapper = response.read()
            if sha256(wrapper).hexdigest() != digest:
                raise ValueError("The speech wrapper does not match the Pages build")
            info = json.loads(wrapper.split(b";", 1)[0].split(b" = ", 1)[1])
            return bundle, info.get("version", "legacy")
        except (ValueError, OSError):
            if attempt == 23:
                raise
            time.sleep(10)


def check_recovery(pw, browser, revision, bundle):
    """Deck controls are deliberately disabled in script-only recovery builds."""
    url = site + "?v=" + revision
    if pw is None:
        from native import Native
        from selenium.webdriver.support.ui import WebDriverWait

        page = Native(browser)
        try:
            page.driver.get(url)
            WebDriverWait(page.driver, 180).until(
                lambda _: page.js("return document.querySelector('header .status')?.textContent === 'Ready'")
            )
            assert page.js("return [...document.scripts].some(s=>s.src.endsWith(arguments[0]))", bundle)
            text = page.js("return document.body.innerText")
        finally:
            page.close()
    else:
        with pw.chromium.launch(channel=browser) as app:
            page = app.new_page()
            page.goto(url, timeout=90000)
            page.get_by_text("Ready", exact=True).wait_for(timeout=180000)
            assert page.evaluate("b=>[...document.scripts].some(s=>s.src.endsWith(b))", bundle)
            text = page.locator("body").inner_text()
    assert "Add text script" in text and "Open slide deck" not in text
    print("Script-only recovery ready. Slide timing is unavailable.")


def main():
    if not __debug__:
        sys.exit("Assertions are required")
    browser, name = sys.argv[1:]
    revision = os.environ["RELEASE"]
    digest = os.environ["WRAPPER_SHA"]
    bundle, version = published(revision, digest)
    print(site, revision, bundle, version, digest)
    results = dict(revision=revision, engine=version, wrapper=digest, target=name)
    failures = []
    driver = nullcontext() if browser in ("firefox", "safari") else sync_playwright()
    with driver as pw:
        if os.environ.get("SCRIPT_ONLY") == "true":
            check_recovery(pw, browser, revision, bundle)
            assert deployed(revision) == (revision, bundle)
            return
        folder = Path("speech")
        deck = (folder / "test.pptx").read_bytes()
        clips = [(folder / f"{i}.wav").read_bytes() for i in range(7)]
        continuous = (folder / "continuous.wav").read_bytes()
        ends = json.loads((folder / "ends.json").read_text())
        assert len(ends) == 6 and all(a < b for a, b in zip([0] + ends, ends))
        import spoken
        results["command_final_ms"] = run(
            pw, browser, revision, bundle, deck, spoken.clips(folder), spoken=True
        )
        run(pw, browser, revision, bundle, deck, [(folder / "command.wav").read_bytes()], commands=True)
        results["spoken"] = [phrase for phrase, *_ in spoken.CASES]
        results["contrasts"] = spoken.CONTRASTS
        for mode, audio in (("paused", clips), ("continuous", [continuous])):
            print("START", mode)
            try:
                results[mode] = run(pw, browser, revision, bundle, deck, audio, ends=ends)
                assert len(results[mode]) == 6
                assert deployed(revision) == (revision, bundle)
                print("PASS", mode, "6 synchronized advances, zero early, all under 2000 ms")
            except Exception as exc:
                failures.append(exc)
    if failures:
        raise ExceptionGroup("Live speech failure", failures)
    Path(name + ".json").write_text(json.dumps(results) + "\n")


if __name__ == "__main__":
    main()
