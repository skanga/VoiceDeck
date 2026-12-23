"""Measure local time from file selection to a painted static preview."""

from tempfile import TemporaryDirectory
import statistics
import sys
from playwright.sync_api import sync_playwright

url, path = sys.argv[1:]
samples = []
with TemporaryDirectory() as profile, sync_playwright() as p:
    for run in range(10):
        context = p.firefox.launch_persistent_context(
            profile, viewport={"width": 1440, "height": 900}
        )
        page = context.pages[0]
        page.goto(url)
        page.get_by_text("Offline ready", exact=True).wait_for(timeout=120000)
        page.get_by_text("Open presentation", exact=True).click()
        picker = page.locator("input[type=file]")
        picker.evaluate("""input=>input.addEventListener("change",()=>{
            window.started=performance.now()
            function poll(){
                if(!document.querySelector(".frame[data-state=ready] canvas"))requestAnimationFrame(poll)
                else requestAnimationFrame(()=>window.elapsed=Math.round(performance.now()-started))
            }
            requestAnimationFrame(poll)
        },{once:true})""")
        picker.set_input_files(path)
        page.wait_for_function("window.elapsed>0")
        samples.append(page.evaluate("elapsed"))
        context.close()
        print(run + 1, samples[-1], flush=True)
    print("preview ms", samples, "median", statistics.median(samples))
