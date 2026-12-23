"""Run against npm run build using Python Playwright and whisper.cpp samples/jfk.wav."""
import base64
import os
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(browser, url, audio):
    page = browser.new_page(viewport={"width": 1600, "height": 900})
    errors = []
    page.on("console", lambda m: print(m.text[:160]) if m.type == "error" or m.text.startswith("Final") else None)
    page.add_init_script("""
      window.results = []
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args)
          this.addEventListener("message", ({data}) => {
            if(data.text){window.results.push(data); if(data.final) console.log("Final",data.text)}
            if(data.ready) window.timings=data.report
          })
        }
      }
    """)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: (errors.append(dialog.message), dialog.dismiss()))
    page.add_init_script("window.wavURL = 'data:audio/wav;base64," + base64.b64encode(audio).decode() + "'")
    if browser.browser_type.name == "firefox":
        # Headless Firefox has no audio device here. Render real PCM through
        # the app's AudioWorklet, worker, recognizer and matcher offline.
        page.add_init_script("""
          window.AudioContext = class extends OfflineAudioContext {
            constructor() { super(1, 16000 * 16, 16000) }
            async resume() {}
            async close() {}
            createMediaStreamSource(mic) {
              const src = this.createBufferSource()
              const padded = this.createBuffer(1, this.length, this.sampleRate)
              padded.copyToChannel(mic.buffer.getChannelData(0), 0)
              src.buffer = padded
              src.start()
              setTimeout(() => this.startRendering(), 50)
              return src
            }
          }
          navigator.mediaDevices.getUserMedia = async () => {
            const ctx = new OfflineAudioContext(1,1,16000)
            const buffer = await ctx.decodeAudioData(await (await fetch(window.wavURL)).arrayBuffer())
            const track = {readyState:"live",stop(){this.readyState="ended"}}
            const mic = {buffer,getTracks:()=>[track],getAudioTracks:()=>[track]}
            window.fixture={mic}
            return mic
          }
        """)
    else:
        page.add_init_script("""
          navigator.mediaDevices.getUserMedia = async () => {
            const ctx = new AudioContext()
            await ctx.resume()
            const input = ctx.createBufferSource()
            input.buffer = await ctx.decodeAudioData(await (await fetch(window.wavURL)).arrayBuffer())
            const mic = ctx.createMediaStreamDestination()
            input.connect(mic)
            input.start(ctx.currentTime + 0.3)
            window.fixture = {ctx, input, mic}
            return mic.stream
          }
        """)
    page.goto(url,timeout=90000)
    assert page.get_by_label("Speech engine").count() == 0
    page.get_by_text("Offline ready", exact=True).wait_for(timeout=180000)
    print("Ready",page.evaluate("window.timings"),flush=True)
    assert page.evaluate("!window.fixture")
    assert len(page.workers) == 1
    model = page.workers[0]
    assert page.get_by_title("Select Language").count() == 0
    edit = page.get_by_title("Edit", exact=True)
    edit.click()
    page.locator("textarea").fill(
        "And so my fellow Americans ask not what your country can do for you "
        "ask what you can do for your country"
    )
    edit.click()
    page.locator("div.content").evaluate("el => el.style.width='420px'")
    assert page.locator("div.content").evaluate("el => el.scrollTop") == 0
    fullscreen = os.getenv("TEST_FULLSCREEN") == "1"
    if fullscreen:
        page.get_by_title("Fullscreen", exact=True).click()
        page.wait_for_function("!!document.fullscreenElement")
    page.locator('button[title="Start"], button[title="Resume"]').click()
    try:
        page.get_by_text("Listening offline", exact=False).wait_for(timeout=185000)
        print("Listening",flush=True)
        if fullscreen:
            hidden = "getComputedStyle(document.querySelector('header')).opacity === '0'"
            page.wait_for_function(hidden)
            page.mouse.move(200, 300)
            page.wait_for_function("getComputedStyle(document.querySelector('header')).opacity === '1'")
            page.wait_for_function(hidden)
            page.keyboard.press("Escape")
            page.wait_for_function("!document.fullscreenElement")
            page.get_by_title("Stop", exact=True).wait_for(timeout=5000)
            print("Fullscreen hide, pointer reveal, re-hide and Escape passed", flush=True)
        page.wait_for_function("document.querySelectorAll('.interim-transcript,.final-transcript').length >= 12", timeout=150000)
        page.wait_for_function("document.querySelectorAll('.final-transcript').length >= 41", timeout=150000)
        page.wait_for_function("document.querySelector('div.content').scrollTop > 0",timeout=10000)
        assert page.evaluate("results.some(r=>!r.final) && results.some(r=>r.final && r.text.toLowerCase().includes('your country'))")
        print("Scroll pixels",page.locator("div.content").evaluate("el => el.scrollTop"))
        page.get_by_title("Stop", exact=True).click()
        assert page.evaluate("(fixture.mic.stream || fixture.mic).getTracks()[0].readyState") == "ended"
        page.locator('button[title="Start"], button[title="Resume"]').click()
        page.get_by_text("Listening offline", exact=True).wait_for(timeout=5000)
        assert page.workers == [model]
        page.get_by_title("Stop", exact=True).click()
        assert not errors, errors
    finally:
        print(page.evaluate("results.filter(r=>r.final)"))
        print(browser.browser_type.name, errors, page.locator(".final-transcript").all_text_contents())
        browser.close()


if __name__ == "__main__":
    audio = Path(sys.argv[1]).read_bytes()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="build")) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as playwright:
            for name in sys.argv[2:] or ["chromium", "firefox"]:
                options = {"executable_path": os.getenv(name.upper() + "_BIN")}
                browser = getattr(playwright, name).launch(**options)
                check(browser, os.getenv("PROMPTER_URL", f"http://127.0.0.1:{server.server_port}"), audio)
