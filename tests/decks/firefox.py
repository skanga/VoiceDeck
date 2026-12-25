"""Compare visible VoiceDeck notes to an independent oracle after an offline restart."""

import argparse
import json
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from pptx import Presentation


def reference(path):
    result = []
    for slide in Presentation(path).slides:
        frame = slide.notes_slide.notes_text_frame if slide.has_notes_slide else None
        result.append(frame.text.replace("\v", "\n") if frame is not None else "")
    return result


def verify(page, deck, expected):
    start = time.perf_counter()
    page.locator("input[type=file]").set_input_files(deck)
    page.wait_for_function(
        """() => document.querySelector('.deck-error') ||
        (document.querySelector('.deck-notes') && !document.querySelector('.deck-drop'))"""
    )
    if page.locator(".deck-error").count():
        raise AssertionError(page.locator(".deck-error").inner_text())
    elapsed = round(1000 * (time.perf_counter() - start))
    # Attaching the renderer inserts thumbnails and changes each button's
    # height. Wait for that layout before targeting the first slide.
    page.get_by_text("Loading slides…", exact=True).wait_for(state="hidden")
    slides = page.locator(".deck-list button")
    assert slides.count() == len(expected)
    for i, note in enumerate(expected):
        slides.nth(i).click()
        expect(page.locator(".deck-pages h3")).to_have_text(f"Slide {i+1}")
        if page.locator(".deck-notes").text_content() != note:
            raise AssertionError(f"Notes mismatch at slide {i+1}")
    print(
        f"{len(expected)} exact matches, {sum(bool(n) for n in expected)} nonempty, {elapsed} ms to first notes view",
        flush=True,
    )


def check_last_word(page, deck):
    """Drive the actual presenter with deterministic results at the worker boundary."""
    page.evaluate("""() => {
        window.AudioContext = class extends OfflineAudioContext {
          constructor(){super(1,16000,16000)}
          async resume(){}
          async close(){}
          createMediaStreamSource(){return this.createBufferSource()}
        }
        const devices = window.devices = navigator.mediaDevices
        Object.getPrototypeOf(devices).getUserMedia = async () => {
          const track = {stop(){}}
          return {getTracks:()=>[track],getAudioTracks:()=>[track]}
        }
    }""")
    page.get_by_text("Open slide deck", exact=True).click()
    page.locator("input[type=file]").set_input_files(deck)
    page.locator(".frame[data-state=ready]").wait_for()
    page.get_by_text("Edit notes", exact=True).click()
    page.get_by_label("Slide notes", exact=True).fill(
        "Morning waves break softly along this distant shore while birds gather near."
    )
    page.locator("dialog[open]").get_by_text("Done", exact=True).click()
    page.get_by_text("Rehearse", exact=True).click()
    stage = page.locator(".practice")
    stage.get_by_role("button", name="Pause", exact=True).wait_for()
    position = stage.get_by_label("Slide position")
    cancel = stage.get_by_role("button", name="Cancel advance", exact=True)

    def speak(text):
        page.evaluate("""text => window.decoder.dispatchEvent(new MessageEvent(
            'message', {data:{text,session:window.captureSession,final:true}}
        ))""", text)

    # Only 7/12 words, no wait for silence or the next opening.
    speak("Morning waves along distant shore while near")
    cancel.wait_for(timeout=4000)
    stage.get_by_text("2 / 4", exact=True).wait_for(timeout=4000)
    stage.locator(".reading").wait_for()
    speak("Slide two explain revenue")
    cancel.click(timeout=4000)
    page.wait_for_timeout(850)
    assert position.inner_text() == "2 / 4"
    stage.get_by_role("button", name="Next slide", exact=True).click()
    assert position.inner_text() == "3 / 4"
    print("Last word advanced, cancel held, and Next moved once", flush=True)


def run(profile, pw, paths, suite):
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="build")
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/"
        ctx = pw.firefox.launch_persistent_context(profile, headless=True)
        page = ctx.new_page()
        if suite:
            page.add_init_script("""
                window.Worker = class extends Worker {
                  constructor(...args){
                    super(...args)
                    if(String(args[0]).includes("decode.js")) window.decoder=this
                  }
                }
                window.AudioWorkletNode = class extends AudioWorkletNode {
                  constructor(context,name,options) {
                    super(context,name,options)
                    window.captureSession=options.processorOptions.session
                  }
                }
            """)
        page.goto(url)
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=60000)
        page.get_by_text("Ready", exact=True).wait_for(timeout=180000)
        print(page.evaluate("navigator.userAgent"))
        if suite:
            check_last_word(page, suite / "business.pptx")
        ctx.close()
        server.shutdown()
    with pw.firefox.launch_persistent_context(
        profile, offline=True, headless=True
    ) as ctx:
        page = ctx.new_page()
        page.goto(url)
        welcome = page.locator(".welcome")
        welcome.get_by_role("button", name="Add text script").wait_for()
        welcome.get_by_text("Open PowerPoint (.pptx) or PDF files.").wait_for()
        welcome.get_by_text(
            "Your files and text never leave your browser.", exact=True
        ).wait_for()
        deck_button = welcome.get_by_role("button", name="Open slide deck")
        deck_button.wait_for()
        original = page.viewport_size
        for width, height in [(320, 568), (390, 844), (1280, 720)]:
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("document.fonts.ready")
            assert welcome.evaluate("""el => {
                const [script, deck] = [...el.querySelectorAll('button')]
                    .map(button => button.getBoundingClientRect())
                const note = el.querySelector('small').getBoundingClientRect()
                return el.scrollWidth <= el.clientWidth && note.bottom <= innerHeight &&
                    (innerWidth <= 520 ? script.bottom < deck.top : script.right < deck.left)
            }"""), width
        page.set_viewport_size(original)
        deck_button.click()
        for path in paths:
            verify(page, path, reference(path))
        if suite:
            exercise(page, suite)


def exercise(page, folder):
    for name in ("image", "business"):
        path = folder / (name + ".pptx")
        verify(page, path, reference(path))
    page.locator(".deck-list button").first.click()
    assert "Animation" in page.locator(".deck-pages small").inner_text()
    assert "Transition" in page.locator(".deck-pages small").inner_text()
    if (folder / "smartart.pptx").exists():
        verify(page, folder / "smartart.pptx", [""] * 12)
        page.locator(".deck-list button").nth(10).click()
        assert "SmartArt" in page.locator(".deck-pages small").inner_text()
    expected = json.loads((folder / "order.json").read_text())
    verify(page, folder / "order.pptx", expected)
    assert "1 hidden" in page.locator(".deck-count").inner_text()
    assert "1 without notes" in page.locator(".deck-count").inner_text()
    page.locator(".deck-list button").first.click()
    assert not page.locator(".deck-notes script").count()
    # A dropped file uses the same controller. A failed drop preserves the selection.
    page.evaluate("""() => {
        const transfer=new DataTransfer()
        transfer.items.add(new File([new Uint8Array(20)],"cancel.pptx"))
        document.querySelector("dialog[open]").dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:transfer}))
    }""")
    page.locator(".deck-error").wait_for()
    assert page.locator(".deck-notes").text_content() == expected[0]
    verify(page, folder / "broken-notes.pptx", [expected[0], "", ""])
    assert "Notes unavailable" in page.locator(".deck-pages small").inner_text()
    assert "1 unreadable" in page.locator(".deck-count").inner_text()
    for name in (
        "duplicate",
        "macro",
        "oversized",
        "escape",
        "declaration",
        "malformed",
        "external",
        "invalid",
        "missing",
    ):
        page.locator("input[type=file]").set_input_files(folder / (name + ".pptx"))
        page.locator(".deck-error").wait_for(timeout=5000)
        assert page.locator(".deck-list button").count() == 3
        print("Rejected", name)
    # Cancel before the worker can reply. Previous deck remains available.
    page.evaluate("""() => {
        const transfer=new DataTransfer()
        transfer.items.add(new File([new Uint8Array(16)],"cancel.pptx"))
        const dialog=document.querySelector("dialog[open]")
        return new Promise(resolve=>{
            const observer=new MutationObserver(()=>{
                const cancel=dialog.querySelector(".deck-drop button")
                if(!cancel)return
                observer.disconnect()
                cancel.click()
                resolve()
            })
            observer.observe(dialog,{subtree:true,childList:true})
            dialog.dispatchEvent(new DragEvent("drop",{bubbles:true,dataTransfer:transfer}))
        })
    }""")
    page.locator(".deck-notes").wait_for(state="attached")
    assert page.locator(".deck-error").count() == 0
    page.get_by_label("Close notes").click()
    page.get_by_text("Add text script", exact=True).click()
    page.locator("textarea").fill("Keep this script.")
    page.get_by_title("Edit", exact=True).click()
    page.get_by_title("Display settings").click()
    page.get_by_text("Open slide deck", exact=True).click()
    verify(page, folder / "order.pptx", expected)
    page.keyboard.press("Escape")
    assert page.locator("div.content").text_content() == "Keep this script."
    print("Script preserved")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("files", type=Path, nargs="*")
    parser.add_argument("--suite", type=Path)
    args = parser.parse_args()
    if not (args.files or args.suite):
        parser.error("Provide a .pptx path or --suite directory")
    with TemporaryDirectory() as profile, sync_playwright() as pw:
        run(profile, pw, args.files, args.suite)
