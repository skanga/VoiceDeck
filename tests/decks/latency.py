"""Check synchronized transitions against annotated audio in stock Firefox."""

import sys, time, base64, collections.abc, wave, os
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from pptx import Presentation
from pathlib import Path

url, file, wav, *marks = sys.argv[1:]
file = str(Path(file).resolve())
with wave.open(wav) as stream:
    assert stream.getframerate() == 16000 and stream.getnchannels() == 1
    duration = stream.getnframes() / 16000
ends = list(map(float, marks))

notes = [s.notes_slide.notes_text_frame.text for s in Presentation(file).slides]
opts = webdriver.FirefoxOptions()
assert len(ends) == len(notes) - 1
if os.getenv("FIREFOX_BIN"):
    opts.binary_location = os.environ["FIREFOX_BIN"]
opts.add_argument("-headless")
opts.set_preference("dom.disable_open_during_load", False)

code = Path(__file__).with_name("playback.js").read_text()
with webdriver.Firefox(service=Service(os.getenv("GECKODRIVER")), options=opts) as b:
    b.set_window_size(1370, 900)
    b.get(url)
    print(b.capabilities["browserVersion"], b.current_url)
    js = b.execute_script
    wait = WebDriverWait(b, 70, poll_frequency=0.03)

    def until(test):
        return wait.until(lambda d: js("return " + test))

    def click(name):
        elem = wait.until(
            lambda d: next(
                (
                    n
                    for n in d.find_elements(By.TAG_NAME, "button")
                    if n.text.strip() == name and n.is_enabled()
                ),
                None,
            )
        )
        elem.click()

    until('document.body.innerText.includes("Offline ready")')
    print("ready", js("return [...document.scripts].map(x=>x.src)"))
    click("Open presentation")
    b.find_element(By.CSS_SELECTOR, "input[type=file]").send_keys(file)
    until('document.querySelector(".frame[data-state=ready]")')
    click("Rehearse")
    main = b.current_window_handle
    click("Open audience window")
    click("Show slides")
    aud = next(x for x in b.window_handles if x != main)
    click("Auto off")
    js(code)
    js(
        """ window.times=[];
 new MutationObserver(()=>{
 const n=parseInt(document.querySelector('[aria-label="Slide position"]')?.textContent)
 if(n>1&&document.querySelector('.practice small[role=status]')?.textContent==='Live'&&!times[n])times[n]=Math.round(performance.now()-window.begin)
 }).observe(document.body,{subtree:true,childList:true,characterData:true})
 window.wav=arguments[0];window.seconds=arguments[1]""",
        "data:audio/wav;base64," + base64.b64encode(Path(wav).read_bytes()).decode(),
        int(duration) + 7,
    )

    def verify(i):
        until(
            'document.querySelector(".practice small[role=status]")?.textContent==="Live"'
        )
        assert js('return document.querySelector(".reading").textContent') == notes[i]

        def canvas(sel):
            return js("return document.querySelector(arguments[0]).toDataURL()", sel)

        pixels = canvas(".practice .frame canvas")
        b.switch_to.window(aud)
        assert js(
            "return document.body.children.length===1&&!document.body.textContent.trim()"
        )
        assert pixels == canvas("canvas")
        b.switch_to.window(main)

    verify(0)
    print("synced 1")
    click("Start")
    delays = []
    for n, end in enumerate(ends, 2):
        stamp = until("times[" + str(n) + "]")
        verify(n - 1)
        delays.append(stamp - end)
        print("slide", n, "synchronized after", delays[-1], "ms", flush=True)
    until(f"results.some(r=>r.final&&r.at-begin>{duration*1000})")
    time.sleep(1.7)
    verify(len(notes) - 1)
    assert js(
        "return starts===1&&resets===0&&track.readyState==='live'&&results.some(r=>!r.final)"
    )
    click("End presentation")
    b.switch_to.window(aud)
    until('document.querySelector("canvas").width===1')
    print("Last slide held, audience blanked, no audio restarts")
    assert all(0 <= delay < 2000 for delay in delays), delays
