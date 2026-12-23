import collections.abc, sys, base64, io
from playwright.sync_api import sync_playwright
from pptx import Presentation
import fitz
from PIL import Image, ImageChops, ImageStat

url, a, d = sys.argv[1:]
notes = [
    s.notes_slide.notes_text_frame.text.replace("\v", "\n")
    for s in Presentation(a).slides
]
ref = []
for s in fitz.open(d):
    p = s.get_pixmap()
    ref.append(
        Image.frombytes("RGB", (p.width, p.height), p.samples).resize((320, 180))
    )
with sync_playwright() as pw:
    b = pw.firefox.launch()
    t = b.new_page(viewport=dict(width=1500, height=950))
    t.on("pageerror", lambda e: print(str(e)[:100]))
    t.on("console", lambda m: print(m.text[:160]) if m.type == "error" else None)
    t.goto(url)
    assert len(ref) == len(notes) >= 2
    for mode, files in enumerate([[a], [a, d], [d]]):
        t.get_by_text("Open presentation", exact=True).click()
        t.locator("input[type=file]").set_input_files(files)
        for i in range(len(notes)):
            t.locator(".deck-list button").nth(i).click(timeout=10000)
            assert t.locator(".deck-pages h3").inner_text() == f"Slide {i+1}"
            t.locator(".frame[data-state=ready]").wait_for(timeout=10000)
            im = (
                Image.open(
                    io.BytesIO(
                        base64.b64decode(
                            t.evaluate(
                                "document.querySelector('.frame canvas').toDataURL().split(',')[1]"
                            )
                        )
                    )
                )
                .convert("RGB")
                .resize((320, 180))
            )
            errors = [
                round(sum(ImageStat.Stat(ImageChops.difference(im, r)).mean) / 3, 2)
                for r in ref
            ]
            assert errors[i] == min(errors) and errors[i] < 20, (mode, i, errors)
            assert t.locator(".deck-notes").text_content() == (
                notes[i] if mode != 2 else ""
            ), i
            print(mode, i + 1, errors[i], flush=True)
        t.set_viewport_size(dict(width=980, height=760))
        t.locator(".deck-list button").evaluate_all(
            "buttons=>{for (const b of buttons.reverse()) b.click()}"
        )
        t.locator(".frame[data-state=ready]").wait_for()
        assert t.locator(".deck-pages h3").inner_text() == "Slide 1"
        if mode == 1:
            select = t.get_by_label("PDF page", exact=True)
            confirm = t.get_by_text("Confirm pairing", exact=True)
            select.select_option("1")
            assert confirm.is_disabled()
            select.select_option("-1")
            assert confirm.is_disabled()
            t.get_by_label("Skip PDF pages", exact=False).check()
            confirm.click()
            select.select_option("0")
            assert confirm.is_enabled()
            t.get_by_text("Edit notes", exact=True).click()
            t.get_by_label("Slide notes", exact=True).fill("Local change")
            t.locator("dialog[open]").get_by_text("Done", exact=True).click()
            with t.expect_file_chooser() as picker:
                t.get_by_text("Replace PDF", exact=True).click()
            picker.value.set_files(d)
            t.locator(".frame[data-state=ready]").wait_for()
            assert t.locator(".deck-notes").text_content() == "Local change"
        t.get_by_label("Close notes").click()
    b.close()
