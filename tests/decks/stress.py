"""Measure Linux browser-tree PSS after consecutive imports in the same tab."""

import argparse
import contextlib
import os
import time
from pathlib import Path
import psutil
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("engine", choices=["firefox", "chromium", "webkit"])
parser.add_argument("url")
parser.add_argument("file", type=Path)
parser.add_argument("--cycles", type=int, default=30)
parser.add_argument(
    "--reuse",
    action="store_true",
    help="Close notes between imports instead of reloading",
)
args = parser.parse_args()
file = str(args.file.resolve(strict=True))


def sample():
    total = 0
    for process in psutil.Process().children(recursive=True):
        try:
            total += process.memory_full_info().pss
        except psutil.NoSuchProcess:
            continue
    assert total
    return round(total / 2**20)


with contextlib.ExitStack() as stack:
    executable = os.environ.get(args.engine.upper() + "_BIN")
    errors = []
    if args.engine == "firefox":
        from selenium import webdriver
        from selenium.webdriver.firefox.service import Service
        from selenium.webdriver.common.by import By
        from selenium.webdriver.support.ui import WebDriverWait

        opts = webdriver.FirefoxOptions()
        if executable:
            opts.binary_location = executable
        opts.add_argument("-headless")
        browser = stack.enter_context(
            webdriver.Firefox(
                service=Service(os.environ.get("GECKODRIVER")), options=opts
            )
        )
        browser.set_window_size(1440, 1000)

        def js(expr):
            return browser.execute_script("return " + expr)

        def until(expr):
            WebDriverWait(browser, 90, poll_frequency=0.05).until(lambda _: js(expr))

        def load(i):
            if i:
                browser.refresh()
            else:
                browser.get(args.url)

        def upload():
            browser.find_element(By.CSS_SELECTOR, "input[type=file]").send_keys(file)

    else:
        pw = stack.enter_context(sync_playwright())
        browser = getattr(pw, args.engine).launch(executable_path=executable)
        stack.callback(browser.close)
        page = browser.new_page(viewport=dict(width=1440, height=900))
        page.set_default_timeout(90000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        js = page.evaluate
        until = page.wait_for_function

        def load(i):
            if i:
                page.reload()
            else:
                page.goto(args.url)

        def upload():
            page.locator("input[type=file]").set_input_files(file)

    samples = []
    for i in range(args.cycles):
        if not i or not args.reuse:
            load(i)
            until('document.querySelector("header .status")?.textContent === "Ready"')
        if not i:
            print(js("navigator.userAgent"))
        js("""[...document.querySelectorAll("button")].find(
            x=>x.innerText.trim()==="Open presentation" && x.offsetWidth).click()""")
        upload()
        until('!!document.querySelector(".frame[data-state=ready] canvas")')
        time.sleep(0.45)
        assert js("""(()=>{
            const c=document.querySelector(".frame[data-state=ready] canvas")
            return c.width>500 && c.height>300 && c.toDataURL().length>10000
        })()""")
        assert js('document.querySelectorAll("iframe").length') == 1
        if args.reuse:
            js("""document.querySelector('[aria-label="Close notes"]').click()""")
            until('!document.querySelector("dialog[open], iframe")')
            time.sleep(0.3)
        assert not errors, errors
        samples.append(sample())
        print(i + 1, samples[-1], "MiB", flush=True)
    time.sleep(6)
    print(
        "Max checkpoint increase",
        max(samples) - samples[0],
        "MiB, settled change",
        sample() - samples[0],
        "MiB",
    )
    assert not errors, errors
