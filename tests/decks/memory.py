"""Linux memory investigation for installed Chromium browsers and generated SmartArt."""

import argparse
import subprocess

import sys
import time
from pathlib import Path
import psutil
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("brand", choices=["chrome", "msedge"])
parser.add_argument(
    "mode",
    choices="native import control direct onefile reload cpu reset mock cleanup domcheck jsbuttons fileonly".split(),
)
parser.add_argument("--cycles", type=int, choices=range(1, 101), metavar="1..100")
args = parser.parse_args()
brand, mode = args.brand, args.mode
if not sys.platform.startswith("linux"):
    parser.error("PSS requires Linux")
if mode == "native":
    if args.cycles:
        parser.error("The standalone release gate always runs 100 cycles")
    browser = "google-chrome" if brand == "chrome" else "microsoft-edge"
    sys.exit(
        subprocess.call(
            [
                sys.executable,
                str(Path(__file__).with_name("standalone.py")),
                browser,
                "build",
            ]
        )
    )
cycles = args.cycles or (100 if mode == "direct" else 30)
deck = Path(__file__).parent / "generated/smartart.pptx"
url = "http://127.0.0.1:4173/"


def measure(label):
    total = 0
    parts = {}
    for proc in psutil.Process().children(recursive=True):
        try:
            mem = proc.memory_full_info().pss
            total += mem
            key = next(
                (x[7:] for x in proc.cmdline() if x.startswith("--type=")), proc.name()
            )
            parts[key] = parts.get(key, 0) + round(mem / 2**20)
        except psutil.NoSuchProcess:
            continue
    print("PARTS", label, parts)
    heap = cdp.send("Runtime.getHeapUsage")
    dom = cdp.send("Memory.getDOMCounters")
    print(
        "MEM",
        label,
        round(total / 2**20, 1),
        *[round(heap[k] / 2**20, 1) for k in ("usedSize", "backingStorageSize")],
        dom["documents"],
        dom["nodes"],
        dom["jsEventListeners"],
    )


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        channel=brand,
        args=(
            ["--disable-gpu", "--disable-accelerated-2d-canvas"]
            if mode == "cpu"
            else []
        ),
    )
    page = browser.new_page(
        viewport={"width": 1440, "height": 900},
    )
    page.set_default_timeout(90000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    cdp = page.context.new_cdp_session(page)
    print("BRAND", brand, browser.version, mode, deck.stat().st_size)
    print("MEM checkpoint PSS_MiB JS_MiB backing_MiB documents nodes listeners")
    page.goto(url)
    page.get_by_text("Offline ready", exact=True).wait_for()
    if mode == "control":
        page.evaluate("""() => {
          const el = document.createElement('input')
          el.type='file'
          el.id='control'
          document.body.append(el)
        }""")
    if mode in ("direct", "onefile"):
        page.evaluate("""() => {
          const el=document.createElement('input')
          el.type='file'
          el.id='source'
          document.body.append(el)
        }""")
        page.locator("#source").set_input_files(deck)
    if mode == "reset":
        page.evaluate("""() => {
          new MutationObserver(records=>{
            for(const m of records)for(const n of m.removedNodes){
              if(!n.querySelectorAll)continue
              for(const c of n.matches("canvas")?[n]:n.querySelectorAll("canvas"))c.width=c.height=0
            }
          }).observe(document.body,{subtree:true,childList:true})
        }""")
    if mode == "mock":
        page.add_init_script("""if(location.pathname.endsWith("pptx.html")){
          Object.defineProperty(window,"openSlides",{set(){},get(){return async()=>({count:12,dispose(){},async draw(index,width){
            const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*9/16)
            c.getContext("2d").fillRect(0,0,900,900);return c
          }})}})
        }""")
    measure("base")
    for i in range(1, cycles + 1):
        if mode == "reload" and i > 1:
            page.reload()
            page.get_by_text("Offline ready", exact=True).wait_for()
        if mode == "direct":
            page.evaluate("""async () => {
              const wait=ms=>new Promise(r=>setTimeout(r,ms))
              const until=async f=>{for(let n=0;n<600;n++){if(f())return;await wait(25)}throw Error("Timed out")}
              const q=s=>document.querySelector(s)
              ;[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Open presentation' && x.offsetWidth).click()
              const input=q("dialog input[type=file]")
              const transfer=new DataTransfer()
              transfer.items.add(q("#source").files[0])
              input.files=transfer.files
              input.dispatchEvent(new Event("change",{bubbles:true}))
              await until(()=>q(".frame[data-state=ready] canvas")?.width>500)
              await wait(450)
              q('[aria-label="Close notes"]').click()
              await until(()=>!q("dialog[open],iframe"))
              await wait(300)
            }""")
        elif mode == "control":
            picker = page.locator("#control")
            picker.set_input_files(deck)
            assert picker.evaluate("""async el => {
                const buf=await el.files[0].arrayBuffer()
                el.value=''
                return buf.byteLength
            }""") == deck.stat().st_size
            time.sleep(0.75)
        else:
            if mode in ("jsbuttons", "fileonly"):
                page.evaluate(
                    """[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Open presentation' && x.offsetWidth).click()"""
                )
            else:
                page.get_by_text("Open presentation", exact=True).click()
            if mode == "onefile":
                page.evaluate("""()=>{
                  const input=document.querySelector("dialog input[type=file]")
                  const transfer=new DataTransfer()
                  transfer.items.add(document.querySelector("#source").files[0])
                  input.files=transfer.files
                  input.dispatchEvent(new Event("change",{bubbles:true}))
                }""")
            else:
                page.locator("dialog input[type=file]").set_input_files(deck)
            if mode in ("domcheck", "fileonly"):
                page.wait_for_function(
                    'document.querySelector(".frame[data-state=ready] canvas")?.width>500'
                )
                time.sleep(0.45)
                assert page.evaluate(
                    'document.querySelector(".frame canvas").toDataURL().length>10000'
                )
            else:
                canvas = page.locator(".frame[data-state=ready] canvas")
                canvas.wait_for()
                time.sleep(0.45)
                assert canvas.evaluate(
                    "c=>c.width>500 && c.height>300 && c.toDataURL().length>10000"
                )
            assert page.locator("iframe").count() == 1
            if mode != "reload":
                if mode in ("fileonly", "jsbuttons"):
                    page.evaluate(
                        """document.querySelector('[aria-label="Close notes"]').click()"""
                    )
                else:
                    page.locator('[aria-label="Close notes"]').click()
                page.wait_for_function(
                    '!document.querySelector("dialog[open], iframe")'
                )
                time.sleep(0.3)
        assert not errors, errors
        if mode == "cleanup" and i % 5 == 0:
            cdp.send("HeapProfiler.collectGarbage")
            cdp.send("Memory.simulatePressureNotification", {"level": "critical"})
            time.sleep(1)
        measure(i)
    time.sleep(6)
    measure("settled")
    cdp.send("HeapProfiler.collectGarbage")
    time.sleep(2)
    measure("gc")
    cdp.send("Memory.simulatePressureNotification", {"level": "critical"})
    time.sleep(5)
    measure("pressure")
    page.goto("about:blank")
    time.sleep(3)
    measure("blank")
    browser.close()
