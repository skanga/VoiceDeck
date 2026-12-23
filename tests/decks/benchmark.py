"""Isolated PptxViewJS baseline for generated decks. No app dependency."""

from pathlib import Path
import sys
import json
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from fixtures import OUT

modules = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT / "node_modules"
results = {}
with sync_playwright() as p:
    browser = p.firefox.launch()
    results["firefox"] = browser.version
    for name, height, count in [
        ("business", 540, 4),
        ("image", 720, 1),
        ("smartart", 720, 12),
    ]:
        path = OUT / (name + ".pptx")
        if not path.exists():
            continue
        page = browser.new_page(offline=True, viewport={"width": 960, "height": height})
        page.set_content(
            "<style>body{margin:0}canvas{display:block}</style><input type=file hidden><canvas></canvas>"
        )
        for dep in [
            "chart.js/dist/chart.umd.js",
            "jszip/dist/jszip.min.js",
            "pptxviewjs/dist/PptxViewJS.min.js",
        ]:
            page.add_script_tag(path=modules / dep)
        page.locator("input").set_input_files(path)
        runs = []
        for run in range(3):
            elapsed = page.evaluate("""async()=>{
              const file=document.querySelector("input").files[0]
              const data=await file.arrayBuffer()
              const start=performance.now()
              window.show=async i=>{
                const canvas=document.createElement('canvas')
                canvas.width=innerWidth;canvas.height=innerHeight
                document.querySelector('canvas').replaceWith(canvas)
                await viewer.renderSlide(i,canvas)
                await document.fonts.ready
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
              }
              window.viewer=new PptxViewJS.PPTXViewer({enableThumbnails:false})
              await viewer.loadFile(data)
              await show(0)
              return Math.round(performance.now()-start)
            }""")
            times = [elapsed]
            for i in range(1, count):
                times.append(
                    page.evaluate(
                        "async i=>{const t=performance.now();await show(i);return Math.round(performance.now()-t)}",
                        i,
                    )
                )
            runs.append(times)
        errors = []
        for i in range(count):
            page.evaluate("i=>show(i)", i)
            page.wait_for_timeout(400)
            image = OUT / f"{name}-{i+1}.png"
            page.screenshot(path=image)
            ref = OUT / "references" / image.name
            if ref.exists():
                actual = Image.open(image).convert("RGB")
                expected = Image.open(ref).convert("RGB").resize(actual.size)
                errors.append(
                    round(
                        sum(
                            ImageStat.Stat(ImageChops.difference(actual, expected)).mean
                        )
                        / 3,
                        2,
                    )
                )
        results[name] = {
            "first_then_switch_ms": runs,
            "mean_absolute_channel_error": errors,
        }
        print(name, runs, errors, flush=True)
        page.close()
    browser.close()
(OUT / "timings.json").write_text(json.dumps(results, indent=2))
