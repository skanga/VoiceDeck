"""Firefox rehearsal test. Requires ffmpeg with the flite filter and an English PPTX."""

import base64
import collections.abc
import subprocess
import sys
import tempfile
from pathlib import Path
from pptx import Presentation
from playwright.sync_api import sync_playwright

url, deck = sys.argv[1:]
notes = [s.notes_slide.notes_text_frame.text for s in Presentation(deck).slides]


def speech(text):
    with tempfile.TemporaryDirectory() as folder:
        Path(folder, "note.txt").write_text(text, encoding="utf8")
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "flite=textfile=note.txt:voice=slt",
                "-ar",
                "16000",
                "audio.wav",
            ],
            cwd=folder,
            check=True,
        )
        return (
            "data:audio/wav;base64,"
            + base64.b64encode(Path(folder, "audio.wav").read_bytes()).decode()
        )


with sync_playwright() as pw:
    b = pw.firefox.launch()
    t = b.new_page(viewport=dict(width=1152, height=768))
    t.set_default_timeout(15000)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.add_init_script("""
 window.results=[]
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
 """)
    t.goto(url, timeout=90000)
    print(t.evaluate("navigator.userAgent"))
    t.get_by_text("Ready", exact=True).wait_for(timeout=180000)
    # Seed a standalone script after startup so the welcome screen stays open.
    record = """async seed=>new Promise((resolve,reject)=>{
 const req=indexedDB.open('voicedeck:script')
 req.onsuccess=()=>{
 const db=req.result
 const store=db.transaction('scripts','readwrite').objectStore('scripts')
 if(seed)store.put({text:'Standalone marker',position:5},'current')
 const read=store.get('current')
 read.onsuccess=()=>{db.close();resolve(read.result)}
 read.onerror=reject
 }
 })"""
    original = t.evaluate(record, True)
    saved = t.evaluate("JSON.stringify(localStorage)")
    t.get_by_text("Open slide deck", exact=True).click()
    t.locator("input[type=file]").set_input_files(deck)
    t.locator(".frame[data-state=ready]").wait_for()
    t.evaluate("url=>{window.wav=url}", speech(notes[0]))
    t.get_by_text("Rehearse", exact=True).click()
    stage = t.locator(".practice")
    button = lambda name: stage.get_by_role("button", name=name, exact=True)
    box = stage.locator(".reading")
    box.wait_for()
    button("Auto on").click()
    button("Auto off").wait_for()
    button("Start timer").click()
    for i, text in enumerate(notes):
        if i:
            t.keyboard.press("PageDown")
        box.wait_for()
        assert box.text_content() == text
        if i:
            t.evaluate("url=>{window.wav=url;results.length=0}", speech(text))
        before = box.evaluate("b=>b.scrollTop")
        if i:
            t.keyboard.press("Space")
        button("Pause").wait_for()
        t.wait_for_function("results.some(x=>x.final)", timeout=90000)
        t.wait_for_function("document.querySelectorAll('.spoken').length>=4")
        t.wait_for_timeout(450)
        after = box.evaluate("b=>b.scrollTop")
        print(
            i + 1,
            stage.locator(".spoken").count(),
            stage.locator("[data-word]").count(),
            before,
            after,
            flush=True,
        )
        assert after > before and t.evaluate("results.some(x=>!x.final)")
        if i + 1 < len(notes):
            button("Pause").click()
            assert t.evaluate("track.readyState==='ended'")
    # Keep the final microphone open while navigating. Replay an actual old result.
    t.keyboard.press("PageUp")
    box.wait_for()
    assert box.text_content() == notes[-2]
    assert t.evaluate("track.readyState==='live'")
    t.evaluate(
        "decoder.dispatchEvent(new MessageEvent('message',{data:results.find(x=>x.final)}))"
    )
    assert not stage.locator("[data-current]").count()
    stage.locator("[data-word]").nth(3).click()
    assert stage.locator(".spoken").count() == 3
    t.evaluate("track.onended()")
    button("Retry").wait_for()
    t.evaluate("window.deny=true")
    button("Retry").click()
    stage.get_by_text("Error: Denied", exact=True).wait_for()
    button("Pause timer").click()
    assert stage.locator("output").inner_text() != "0:00"
    button("Restart").click()
    box.wait_for()
    assert box.text_content() == notes[0]
    button("Slides").click()
    button("Slide 2").click()
    box.wait_for()
    assert box.text_content() == notes[1]
    button("‹ Review").click()
    t.get_by_text("Edit notes", exact=True).click()
    t.get_by_label("Slide notes", exact=True).fill("")
    t.locator("dialog[open]").get_by_text("Done", exact=True).click()
    t.get_by_text("Rehearse", exact=True).click()
    stage.locator(".hold").wait_for()
    assert button("Start").is_disabled()
    t.keyboard.press("ArrowLeft")
    box.wait_for()
    assert box.text_content() == notes[0]
    button("Fullscreen").click()
    t.wait_for_function("!!document.fullscreenElement")
    t.keyboard.press("Escape")
    t.wait_for_function("!document.fullscreenElement")
    box.wait_for()
    button("‹ Review").click()
    t.get_by_label("Close notes").click()
    assert t.evaluate("JSON.stringify(localStorage)") == saved
    assert t.evaluate(record, False) == original
    assert not errors, errors
    print(
        "Navigation, stale results, seek, device loss, denial, timer, hold and fullscreen passed"
    )
    b.close()
