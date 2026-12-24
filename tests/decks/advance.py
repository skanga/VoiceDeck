"""Firefox speech and audience test. Supply URL, PPTX, then one 16 kHz WAV per slide (under 13 seconds)."""

import base64
import collections.abc
import sys
from pathlib import Path
from pptx import Presentation
from playwright.sync_api import sync_playwright

url, deck = sys.argv[1:3]
assert len(sys.argv[3:]) == len(Presentation(deck).slides)
notes = [s.notes_slide.notes_text_frame.text for s in Presentation(deck).slides]


def speech(i):
    return (
        "data:audio/wav;base64,"
        + base64.b64encode(Path(sys.argv[3 + i]).read_bytes()).decode()
    )


with sync_playwright() as pw:
    b = pw.firefox.launch()
    t = b.new_page(viewport=dict(width=1152, height=768))
    t.set_default_timeout(30000)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.add_init_script("""(()=>{
 if(window.opener)return;window.results=[]
 window.Worker=class extends Worker{
 constructor(...args){
 super(...args)
 if(String(args[0]).includes('decode.js'))window.decoder=this
 this.addEventListener('message',({data})=>{if(data.text)results.push(data)})
 }
 }
 window.AudioContext=class extends OfflineAudioContext{
 constructor(){super(1,16000*16,16000)}
 async resume(){}
 async close(){}
 createMediaStreamSource(mic){
 const src=this.createBufferSource()
 const padded=this.createBuffer(1,this.length,this.sampleRate)
 padded.copyToChannel(mic.buffer.getChannelData(0),0)
 src.buffer=padded
 src.start()
 setTimeout(()=>this.startRendering(),100)
 return src
 }
 }
 navigator.mediaDevices.getUserMedia=async()=>{
 if(window.deny)throw Error("Denied")
 const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(await(await fetch(window.wav)).arrayBuffer())
 const track=window.track={readyState:"live",stop(){this.readyState="ended"}}
 return {buffer,getTracks:()=>[track],getAudioTracks:()=>[track]}
 }
 })()""")
    t.goto(url, timeout=90000)
    print(t.evaluate("navigator.userAgent"))
    t.get_by_text("Ready", exact=True).wait_for(timeout=180000)
    t.get_by_text("Open slide deck", exact=True).click()
    t.locator("input[type=file]").set_input_files(deck)
    t.locator(".frame[data-state=ready]").wait_for()
    t.get_by_text("Present", exact=True).click()
    stage = t.locator(".practice")
    button = lambda name: stage.get_by_role("button", name=name, exact=True)
    box = stage.locator(".reading")
    box.wait_for()

    with t.expect_popup() as popup:
        button("Open audience window").click()
    a = popup.value
    button("Show slides").click()
    assert button("Auto on").get_attribute("aria-pressed") == "true"

    def verify(i):
        stage.get_by_text("Live", exact=True).wait_for()
        assert box.text_content() == notes[i]
        assert t.evaluate(
            "document.querySelector('.practice .frame canvas').toDataURL()"
        ) == a.evaluate("document.querySelector('canvas').toDataURL()")
        assert a.evaluate(
            "document.body.children.length===1 && !document.body.textContent.trim()"
        )

    verify(0)
    advances = 0
    for i, note in enumerate(notes):
        t.evaluate("url=>{window.wav=url;results.length=0}", speech(i))
        t.keyboard.press("Space")
        button("Pause").wait_for()
        t.wait_for_function("results.some(r=>r.final)", timeout=120000)
        assert t.evaluate("results.some(r=>!r.final)")
        t.wait_for_timeout(2250)
        next_index = (
            int(
                stage.locator("[aria-label='Slide position']")
                .inner_text()
                .split("/")[0]
            )
            - 1
        )
        assert next_index in [i, i + 1] and next_index < len(notes)
        button("Pause").click()
        verify(next_index)
        print(
            i + 1, "advance" if next_index != i else "hold", "synchronized", flush=True
        )
        if next_index != i:
            advances += 1
        elif i + 1 < len(notes):
            button("Next slide").click()
            verify(i + 1)
    print(advances, "automatic changes of", len(notes) - 1)
    button("End presentation").click()
    a.locator('canvas[width="1"]').wait_for()
    assert not errors, errors
    b.close()
    assert advances == len(notes) - 1, "Missed one or more slide endings"
