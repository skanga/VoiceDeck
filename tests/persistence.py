"""Run against a production build. Set PROMPTER_URL for Pages."""
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def check(firefox, profile, url):
    script = "A new script about the ocean. " * 30
    values = ["55", "90", "70", "140"]

    def launch(offline=False):
        ctx = firefox.launch_persistent_context(profile, offline=offline,
            viewport={"width": 1200, "height": 800})
        page = ctx.new_page()
        page.add_init_script("""window.micCalls=0;
            navigator.mediaDevices.getUserMedia=()=>{window.micCalls++; return Promise.reject()}""")
        page.goto(url, timeout=90000)
        page.get_by_title("Display settings").wait_for(timeout=60000)
        assert page.evaluate("!document.fullscreenElement && !window.micCalls")
        return page

    def settings(page):
        page.get_by_title("Display settings").click()
        return page.locator('input[type="range"]')

    def done(page):
        page.locator("dialog[open] .primary, nav [title=Edit]").filter(has_text="Done").click()

    def saved(page, text):
        page.wait_for_function("""text => new Promise(resolve=>{
          const open=indexedDB.open("voicedeck:script")
          open.onsuccess=()=>{
            const db=open.result
            const get=db.transaction("scripts").objectStore("scripts").get("current")
            get.onsuccess=()=>{db.close();resolve((get.result?.text??"")===text)}
          }
        })""", arg=text)

    page = launch()
    fields = settings(page)
    defaults = fields.evaluate_all("els=>els.map(e=>e.value)")
    for i, value in enumerate(values):
        fields.nth(i).fill(value)
    for axis in "XY":
        page.get_by_text("Flip "+axis).click()
    done(page)
    page.get_by_title("Edit", exact=True).click()
    page.locator("textarea").fill(script)
    saved(page, script)
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=90000)
    page.get_by_text("Ready", exact=True).wait_for(timeout=180000)
    page.context.close()
    print("Draft saved while editing", flush=True)

    page = launch(True)
    assert page.locator("div.content").text_content() == script
    fields = settings(page)
    assert fields.evaluate_all("els=>els.map(e=>e.value)") == values
    assert page.locator('[aria-pressed=true]').count() == 2
    done(page)
    page.locator("div.content span").nth(90).click()
    page.get_by_role("button", name="Resume").wait_for()
    count = page.locator(".final-transcript").count()
    assert count > 0
    page.wait_for_timeout(500)
    page.context.close()
    print("Offline draft and all six display preferences restored", flush=True)

    page = launch(True)
    page.get_by_role("button", name="Resume").wait_for()
    assert page.locator(".final-transcript").count() == count
    assert page.locator("div.content").evaluate("el=>el.scrollTop") > 0
    page.get_by_title("Restart from the beginning").click()
    page.get_by_role("button", name="Start", exact=True).wait_for()
    settings(page)
    page.get_by_text("Reset display").click()
    done(page)
    page.wait_for_timeout(500)
    page.context.close()
    print("Position restored and restarted", flush=True)

    page = launch(True)
    assert page.locator(".final-transcript").count() == 0
    fields = settings(page)
    assert fields.evaluate_all("els=>els.map(e=>e.value)") == defaults
    assert page.locator('[aria-pressed=true]').count() == 0
    page.get_by_label("Remember script").uncheck()
    saved(page, "")
    done(page)
    assert page.locator("div.content").text_content() == script
    page.context.close()

    page = launch(True)
    page.get_by_text("Add text script").wait_for()
    settings(page)
    assert not page.get_by_label("Remember script").is_checked()
    page.get_by_label("Remember script").check()
    done(page)
    page.get_by_title("Edit", exact=True).click()
    page.locator("textarea").fill("Another script")
    done(page)
    saved(page, "Another script")
    settings(page)
    page.once("dialog", lambda d: d.accept())
    page.get_by_text("Clear saved script").click()
    saved(page, "")
    page.context.close()

    page = launch(True)
    page.get_by_text("Add text script").wait_for()
    settings(page)
    assert page.get_by_label("Remember script").is_checked()
    page.context.close()
    print("Reset, opt-out, re-enable and clear verified across Firefox launches", flush=True)


if __name__ == "__main__":
    with TemporaryDirectory() as profile, sync_playwright() as p, ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="build")
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        check(p.firefox, profile, os.getenv("PROMPTER_URL", f"http://127.0.0.1:{server.server_port}/"))
