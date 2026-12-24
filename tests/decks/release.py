"""Exercise the installed shell and audience acknowledgements in a disposable profile."""

import sys
import statistics
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

url, deck = sys.argv[1:3]
with TemporaryDirectory() as profile, sync_playwright() as pw:
    for offline in (False, True):
        ctx = pw.firefox.launch_persistent_context(
            profile,
            offline=offline,
            viewport={"width": 1440, "height": 900},
            reduced_motion="reduce",
        )
        page = ctx.pages[0]
        page.set_default_timeout(30000)
        errors = []
        ctx.on("weberror", lambda err: errors.append(str(err.error)))
        calls = []
        ctx.on(
            "request",
            lambda r: (
                calls.append((r.method, r.url)) if r.url.startswith("http") else None
            ),
        )
        page.goto(url, timeout=90000)
        page.get_by_text("Ready", exact=True).wait_for(timeout=180000)
        page.wait_for_function("!!navigator.serviceWorker.controller")
        # No physical audio sink is required to reach the permission prompt.
        page.evaluate("""()=>{
            window.AudioContext=class extends OfflineAudioContext {
              constructor(){super(1,16000,16000)}
              async resume(){}
              async close(){}
            }
            window.heldDevices=navigator.mediaDevices;
            window.requests=0;
            Object.getPrototypeOf(heldDevices).getUserMedia=async()=>{
              window.requests++;
              throw new DOMException("Denied","NotAllowedError")
            }
        }""")
        print(page.evaluate("navigator.userAgent"), "offline", offline, flush=True)
        if not offline:
            assert not any(
                "/assets/pptx-" in u or "/assets/pdf-" in u or "/pdf-assets/" in u
                for _, u in calls
            )
            page.evaluate("localStorage.setItem('release-sentinel','keep')")
        page.get_by_text("Open slide deck", exact=True).click()
        dialog = page.locator("dialog[open]")

        def button(name):
            return dialog.get_by_role("button", name=name, exact=True)

        if offline:
            button("Resume").click()
        else:
            page.locator("input[type=file]").set_input_files(deck)
        dialog.locator(".frame[data-state=ready]").wait_for()
        if not offline:
            button("Save on this device").click()
            button("Prepare offline").click()
            dialog.get_by_text("Presentation ready offline").wait_for(timeout=120000)
        assert page.evaluate("requests===0")
        button("Rehearse").click()
        button("Retry").wait_for()
        assert len(ctx.pages) == 1
        assert page.evaluate("requests===1"), dialog.locator(".mic-error").all_text_contents()
        assert "NotAllowedError" in dialog.get_by_role("alert").inner_text()
        button("‹ Review").click()
        with page.expect_popup() as pop:
            button("Present").click()
        audience = pop.value
        button("Retry").wait_for()
        assert page.evaluate("requests===2")
        assert button("Auto on").get_attribute("aria-pressed") == "true"
        button("Auto on").click()
        assert button("Auto off").get_attribute("aria-pressed") == "false"
        button("Auto off").click()
        button("Auto on").wait_for()
        page.get_by_text("Live", exact=True).wait_for()
        assert page.evaluate(
            "!!document.activeElement.closest('.practice')"
        ), "Presenter lost keyboard focus after Present"
        if offline:
            page.evaluate("""()=>{
              window.cuts=[]
              addEventListener('keydown',e=>{
                if(e.key==='PageDown'||e.key==='PageUp')window.cutStart=performance.now()
              },true)
              new MutationObserver(()=>{
                if(window.cutStart&&document.querySelector('.practice small[role=status]')?.textContent==='Live'){
                  cuts.push(Math.round(performance.now()-cutStart));window.cutStart=0
                }
              }).observe(document.body,{subtree:true,characterData:true,childList:true})
            }""")
            refs = {}
            for i in range(100):
                target = 2 - i % 2
                page.keyboard.press("PageDown" if target == 2 else "PageUp")
                page.wait_for_function(
                    """([n,count])=>cuts.length===count && parseInt(document.querySelector('[aria-label="Slide position"]').textContent)===n && document.querySelector('.practice small[role=status]')?.textContent==='Live'""",
                    arg=[target, i + 1],
                )
                if target not in refs:
                    refs[target] = page.evaluate(
                        "document.querySelector('.practice .frame canvas').toDataURL()"
                    )
                assert (
                    audience.evaluate("document.querySelector('canvas').toDataURL()")
                    == refs[target]
                )
            assert refs[1] != refs[2]
            cuts = page.evaluate("cuts")
            print(
                "100 cuts ms",
                cuts,
                "p95",
                sorted(cuts)[94],
                "median",
                statistics.median(cuts),
                flush=True,
            )
        with audience.expect_event("close"):
            button("End presentation").click()
        if offline:
            page.once("dialog", lambda d: d.accept())
            button("Clear saved deck").click()
            button("Save on this device").wait_for()
            assert page.evaluate("localStorage.getItem('release-sentinel')==='keep'")
            assert page.evaluate("""()=>new Promise((resolve,reject)=>{
              const db=indexedDB.open('voicedeck:presentations')
              db.onsuccess=()=>{const r=db.result.transaction('deck').objectStore('deck').count()
                r.onsuccess=()=>resolve(r.result===0);r.onerror=reject;db.result.close()}
              db.onerror=reject
            })""")
            # Launch on a different slide with no notes and a blocked popup.
            button("Next slide").click()
            button("Edit notes").click()
            dialog.get_by_label("Slide notes", exact=True).fill("")
            button("Done").click()
            page.evaluate("window.realOpen=window.open;window.open=()=>null")
            button("Present").click()
            button("Retry audience").wait_for()
            dialog.locator(".hold").wait_for()
            assert button("Start").is_disabled()
            assert page.evaluate("requests===2")
            page.evaluate("()=>{window.open=window.realOpen}")
            with page.expect_popup() as retry:
                button("Retry audience").click()
            button("Show slides").wait_for()
            retry.value.locator('canvas[width="1"]').wait_for()
            button("Show slides").click()
            page.get_by_text("Live", exact=True).wait_for()
            assert retry.value.evaluate("document.querySelector('canvas').toDataURL()") == refs[2]
            with retry.value.expect_event("close"):
                button("End presentation").click()
            assert page.evaluate("requests===2")
        assert all(m == "GET" and u.startswith(url.split("?")[0]) for m, u in calls)
        assert not errors, errors
        ctx.close()
        print("Release check passed", flush=True)
