"""Check synchronized transitions against annotated audio in stock Firefox."""

import sys, time, base64, collections.abc, wave, os
from array import array
from selenium import webdriver
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from pptx import Presentation
from pathlib import Path

url, file, wav, *marks = sys.argv[1:]
file = str(Path(file).resolve())
restart = wav == "--restart"
recordings = marks if restart else [wav]
ends = [] if restart else list(map(float, marks))


def recording(path):
    speech_end = None
    with wave.open(path) as stream:
        assert stream.getframerate() == 16000 and stream.getnchannels() == 1
        assert stream.getsampwidth() == 2
        duration = stream.getnframes() / 16000
        if restart:
            # Clean speech clips only. Exclude trailing silence from the latency clock.
            pcm = array("h", stream.readframes(stream.getnframes()))
            if sys.byteorder != "little":
                pcm.byteswap()
            last = next(
                (i for i in reversed(range(len(pcm))) if abs(pcm[i]) > 160), None
            )
            assert last is not None, "Empty speech clip"
            speech_end = (last + 1) / 16
    return (
        "data:audio/wav;base64," + base64.b64encode(Path(path).read_bytes()).decode(),
        duration,
        speech_end,
    )


data, duration, _ = ("", 0, None) if restart else recording(wav)
notes = [s.notes_slide.notes_text_frame.text for s in Presentation(file).slides]
opts = webdriver.FirefoxOptions()
if restart:
    assert len(recordings) == len(notes)
else:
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

    until('document.querySelector("header .status")?.textContent === "Ready"')
    print("ready", js("return [...document.scripts].map(x=>x.src)"))
    click("Open slide deck")
    b.find_element(By.CSS_SELECTOR, "input[type=file]").send_keys(file)
    until('document.querySelector(".frame[data-state=ready]")')
    click("Present")
    main = b.current_window_handle
    click("Open audience window")
    click("Show slides")
    aud = next(x for x in b.window_handles if x != main)
    until('document.querySelector(".practice .bottom button[aria-pressed=true]")?.textContent === "Auto on"')
    js(code)
    js(
        """ window.times=[];window.moves=[];let previous=1;
 new MutationObserver(()=>{
 const n=parseInt(document.querySelector('[aria-label="Slide position"]')?.textContent)
 if(n && n!==previous){
   moves.push([n,performance.now()-window.begin])
   previous=n
 }
 if(n>1&&document.querySelector('.practice small[role=status]')?.textContent==='Live'&&!times[n])times[n]=Math.round(performance.now()-window.begin)
 }).observe(document.body,{subtree:true,childList:true,characterData:true})
 window.wav=arguments[0];window.seconds=arguments[1]""",
        data,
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
    delays = []
    if restart:
        # Each microphone session has its own audio clock.
        for i, path in enumerate(recordings):
            data, duration, speech_end = recording(path)
            js(
                "window.wav=arguments[0];window.seconds=arguments[1];window.results=[];window.begin=0",
                data,
                int(duration) + 6,
            )
            click("Resume" if i else "Start")
            until("window.begin>0")
            until(f"performance.now()-begin>{duration*1000+2500}")
            assert js("return results.some(r=>r.final)&&results.some(r=>!r.final)")
            if i + 1 < len(notes):
                stamp = js("return times[arguments[0]]", i + 2)
                assert stamp is not None, f"Missed advance after slide {i+1}"
                delays.append(stamp - speech_end)
                print(
                    "slide",
                    i + 2,
                    "synchronized after",
                    round(delays[-1]),
                    "ms",
                    flush=True,
                )
            verify(min(i + 1, len(notes) - 1))
            click("Pause")
            assert js(
                "return track.readyState==='ended' && starts===arguments[0] && resets===starts",
                i + 1,
            )
    else:
        click("Start")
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
    moves = js("return moves")
    assert [m[0] for m in moves] == list(range(2, len(notes) + 1)), moves
    if not restart:
        for (slide, at), end in zip(moves, ends):
            assert at >= end, f"Presenter advanced to slide {slide} early by {end-at} ms"
            print("slide", slide, "presenter after", round(at - end), "ms")
    click("End presentation")
    b.switch_to.window(aud)
    until('document.querySelector("canvas").width===1')
    print("Last slide held, audience blanked, capture lifecycle verified")
    assert all(0 <= delay < 2000 for delay in delays), delays
