from playwright.sync_api import sync_playwright
import sys

url, deck = sys.argv[1:]
with sync_playwright() as p:
    b = p.firefox.launch()
    c = b.new_context()
    c.set_default_timeout(13000)

    def start():
        t = c.new_page()
        t.goto(url)
        t.get_by_text("Open presentation", exact=True).click()
        return t

    def btn(t, text):
        return t.locator("dialog[open]").get_by_role("button", name=text, exact=True)

    def load(t):
        t.locator("input[type=file]").set_input_files(deck)
        t.locator(".frame[data-state=ready]").wait_for()

    t = start()
    load(t)
    btn(t, "Save on this device").click()
    btn(t, "Prepare offline").wait_for()
    u = start()
    btn(u, "Resume").click()
    u.locator(".frame[data-state=ready]").wait_for()
    btn(u, "Next slide").click()
    u.wait_for_timeout(600)
    btn(t, "Edit notes").click()
    t.get_by_label("Slide notes", exact=True).fill("stale draft")
    btn(t, "Done").click()
    t.locator(".save-message").wait_for()
    print("Rejected stale update")
    u.close()
    t.close()
    t = start()
    load(t)
    t.evaluate(
        """()=>{const put=IDBObjectStore.prototype.put; IDBObjectStore.prototype.put=function(...a){if(this.name==='deck')throw new DOMException('Full','QuotaExceededError');return put.call(this,...a)}}"""
    )
    t.once("dialog", lambda d: d.accept())
    btn(t, "Save on this device").click()
    t.locator(".save-message").wait_for()
    t.close()
    t = start()
    btn(t, "Resume").click()
    t.locator(".frame[data-state=ready]").wait_for()
    assert t.locator(".deck-pages h3").inner_text() == "Slide 2"
    print("Prior deck retained after quota abort")
    t.close()
    c.add_init_script(
        """const init=indexedDB.open.bind(indexedDB);indexedDB.open=(n,...a)=>{if(n==='voicedeck:presentations')throw Error();return init(n,...a)}"""
    )
    t = start()
    load(t)
    btn(t, "Rehearse").click()
    t.locator(".reading").wait_for()
    print("Session usable without presentation storage")
    b.close()
