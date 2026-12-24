"""Two-window Firefox regression for an unhidden deck with speaker notes."""

import base64, collections.abc, io, sys
from pathlib import Path
from PIL import Image, ImageChops
from pptx import Presentation
from playwright.sync_api import sync_playwright

url, deck = sys.argv[1:]
marker = "PRIVATE_SENTINEL_82561"
notes = [
    s.notes_slide.notes_text_frame.text.replace("\v", "\n")
    for s in Presentation(deck).slides
]
assert len(notes) >= 2


def canvas(page, selector):
    return Image.open(
        io.BytesIO(
            base64.b64decode(
                page.evaluate(
                    "s=>document.querySelector(s).toDataURL().split(',')[1]", selector
                )
            )
        )
    ).convert("RGB")


def blank(a):
    a.locator('canvas[width="1"]').wait_for(timeout=15000)
    assert not Image.open(io.BytesIO(a.screenshot())).convert("RGB").getbbox()


def private(a):
    assert a.title() == "VoiceDeck Audience" and a.url.endswith("/audience.html")
    assert not a.workers and not a.evaluate("window.micRequested || false")
    assert a.evaluate(
        "document.body.children.length===1 && document.body.firstElementChild.tagName==='CANVAS' && !document.body.textContent.trim()"
    )
    assert marker not in a.content()
    assert not a.evaluate("window.leak")


def compare(a):
    t.locator(".practice .frame[data-state=ready]").wait_for()
    t.get_by_text("Live", exact=True).wait_for()
    clean = canvas(t, ".practice .frame canvas")
    actual = canvas(a, "canvas")
    assert (
        actual.size == clean.size and not ImageChops.difference(clean, actual).getbbox()
    )
    if a.viewport_size != dict(width=clean.width, height=clean.height):
        a.set_viewport_size(dict(width=clean.width, height=clean.height))
    shot = Image.open(io.BytesIO(a.screenshot())).convert("RGB")
    assert shot.size == clean.size and not ImageChops.difference(clean, shot).getbbox()
    private(a)


def popup(label):
    with t.expect_popup() as event:
        button(label).click()
    a = event.value
    t.get_by_text("Show slides", exact=True).wait_for()
    blank(a)
    private(a)
    return a


with sync_playwright() as pw:
    b = pw.firefox.launch()
    ctx = b.new_context(viewport=dict(width=1500, height=950))
    ctx.set_default_timeout(14000)
    errors = []
    ctx.on("weberror", lambda e: errors.append(str(e.error)))
    ctx.add_init_script("""
 window.leak=false
 if(location.pathname.endsWith('/audience.html')){
 navigator.mediaDevices.getUserMedia=async()=>{window.micRequested=true;throw Error()}
 const allowed={READY:'nonce session type',HEARTBEAT:'session type',FRAME:'height pixels sequence session type width',BLANK:'sequence session type',END:'sequence session type'}
 const check=({data,ports})=>{
 if(!allowed[data.type]||Object.keys(data).sort().join(" ")!==allowed[data.type]||JSON.stringify(data).includes("PRIVATE_SENTINEL_82561"))window.leak=true
 if(ports[0])ports[0].addEventListener('message',check)
 }
 addEventListener('message',check)
 }else{
 window.AudioContext=class extends OfflineAudioContext{
 constructor(){super(1,16000,16000)}
 async resume(){}
 async close(){}
 createMediaStreamSource(){return this.createBufferSource()}
 }
 navigator.mediaDevices.getUserMedia=async()=>{
 const track=window.track={readyState:"live",stop(){this.readyState="ended"}}
 return {getAudioTracks:()=>[track],getTracks:()=>[track]}
 }
 const send=MessagePort.prototype.postMessage
 MessagePort.prototype.postMessage=function(data,...rest){
 if(data?.type==='FRAME'){window.link=this;window.oldFrame=structuredClone(data)}
 if(data?.type==='HEARTBEAT'&&window.silent)return
 return send.call(this,data,...rest)
 }
 window.Worker=class extends Worker{constructor(...args){super(...args);if(String(args[0]).includes('decode.js'))window.decoder=this}}
 }
 """)
    t = ctx.new_page()
    t.goto(url, timeout=90000)
    print(t.evaluate("navigator.userAgent"))
    t.get_by_text("Open presentation", exact=True).click()
    t.locator("input[type=file]").set_input_files(
        dict(
            name=marker + ".pptx",
            mimeType="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            buffer=Path(deck).read_bytes(),
        )
    )
    t.locator(".frame[data-state=ready]").wait_for()
    t.get_by_text("Edit notes", exact=True).click()
    t.get_by_label("Slide notes", exact=True).fill(marker + " " + notes[0])
    t.locator("dialog[open]").get_by_text("Done", exact=True).click()
    t.get_by_text("Rehearse", exact=True).click()
    button = lambda name: t.locator(".practice").get_by_role(
        "button", name=name, exact=True
    )
    t.locator(".reading").wait_for()
    t.evaluate("window.nativeOpen=window.open;window.open=()=>null")
    button("Open audience window").click()
    button("Retry audience").wait_for()
    t.evaluate("()=>{window.open=nativeOpen}")
    a = popup("Retry audience")
    print("Blocked popup and blank start passed")
    t.evaluate("""()=>{
      const ctx=document.querySelector('.practice .frame canvas').getContext('2d')
      window.captureRetries=0
      ctx.getImageData=()=>{
        delete ctx.getImageData
        window.captureRetries++
        throw new DOMException("Readback unavailable","InvalidStateError")
      }
    }""")
    button("Show slides").click()
    assert t.evaluate("captureRetries===1")
    button("Start").click()
    button("Pause").wait_for(timeout=180000)
    t.evaluate(
        "decoder.dispatchEvent(new MessageEvent('message',{data:{text:'PRIVATE_SENTINEL_82561',session:1,final:true}}))"
    )
    t.locator(".spoken").first.wait_for()
    for i, note in enumerate(notes):
        if i:
            button("Next slide").click()
        t.locator(".reading").wait_for()
        assert (
            t.locator(".reading").text_content()
            == (marker + " " if not i else "") + note
        )
        compare(a)
        print("Slide", i + 1, "exact canvas and screenshot", flush=True)
    button("Blank").click()
    blank(a)
    t.evaluate("link.postMessage(oldFrame)")
    button("Previous slide").click()
    t.locator(".reading").wait_for()
    blank(a)
    button("Show slides").click()
    compare(a)
    a.set_viewport_size(dict(width=800, height=800))
    assert a.evaluate(
        """()=>{const e=document.querySelector("canvas");return getComputedStyle(e).objectFit==='contain' && e.clientWidth===800 && e.clientHeight===800}"""
    )
    button("Restart").click()
    compare(a)
    a.reload()
    button("Show slides").wait_for()
    blank(a)
    button("Show slides").click()
    compare(a)
    print("Blank, stale frame, resize, restart and reload passed")
    a.close()
    button("Retry audience").wait_for()
    assert marker in t.locator(".reading").text_content()
    a = popup("Retry audience")
    button("Show slides").click()
    compare(a)
    t.evaluate("window.silent=true")
    blank(a)
    button("Retry audience").wait_for()
    t.evaluate("window.silent=false")
    a = popup("Retry audience")
    button("Show slides").click()
    compare(a)
    button("End presentation").click()
    blank(a)
    private(a)
    t.locator(".deck-notes").wait_for()
    assert t.evaluate("track.readyState==='ended'")
    assert not errors, errors
    print("Close, heartbeat timeout, reconnect and end passed")
    b.close()
