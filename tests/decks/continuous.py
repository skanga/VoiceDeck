"""Run Firefox with URL, PPTX and one continuous 16 kHz mono WAV of the notes."""

import wave
import base64
import collections.abc
import sys
from pathlib import Path
from pptx import Presentation
from playwright.sync_api import sync_playwright

url, deck, recording = sys.argv[1:]
notes = [s.notes_slide.notes_text_frame.text for s in Presentation(deck).slides]
with wave.open(recording) as audio:
    assert (audio.getnchannels(), audio.getframerate()) == (1, 16000)
    duration = audio.getnframes() / 16000
print(
    "seconds",
    round(duration, 1),
    "wpm",
    round(sum(len(n.split()) for n in notes) * 60 / duration),
)
with sync_playwright() as pw:
    b = pw.firefox.launch()
    t = b.new_page(viewport=dict(width=1152, height=768))
    t.set_default_timeout(30000)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.add_init_script("""(()=>{
 if(window.opener)return;window.results=[];window.starts=0;window.resets=0
 window.Worker=class extends Worker{
 constructor(...args){
 super(...args)
 if(String(args[0]).includes('decode.js'))window.decoder=this
 this.addEventListener('message',({data})=>{if(data.text)results.push({final:data.final,at:performance.now()})})
 }
 // Firefox headless lacks a hardware clock. Pace the actual worklet PCM at
 // its sample rate without touching recognition results or inserting breaks.
 postMessage(data,transfer){
 if(!data.samples){if(data.stop)resets++;return super.postMessage(data,transfer)}
 if(!this.time){this.time=window.begin=performance.now()}
 const delay=Math.max(0,this.time-performance.now())
 this.time+=1000*data.samples.length/data.rate
 setTimeout(()=>super.postMessage(data,transfer),delay)
 }
 }
 window.AudioContext=class extends OfflineAudioContext{
 constructor(){super(1,16000*window.seconds,16000)}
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
 window.starts++
 const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(await(await fetch(window.wav)).arrayBuffer())
 const track=window.track={readyState:"live",stop(){this.readyState="ended"}}
 return {buffer,getTracks:()=>[track],getAudioTracks:()=>[track]}
 }
 })()""")
    t.goto(url, timeout=90000)
    print(t.evaluate("navigator.userAgent"))
    t.get_by_text("Offline ready", exact=True).wait_for(timeout=180000)
    t.get_by_text("Open presentation", exact=True).click()
    t.locator("input[type=file]").set_input_files(deck)
    t.locator(".frame[data-state=ready]").wait_for()
    t.get_by_text("Rehearse", exact=True).click()
    stage = t.locator(".practice")
    button = lambda name: stage.get_by_role("button", name=name, exact=True)
    box = stage.locator(".reading")
    box.wait_for()

    with t.expect_popup() as popup:
        button("Open audience window").click()
    a = popup.value
    button("Show slides").click()
    button("Auto off").click()

    def verify(i):
        stage.get_by_text("Live", exact=True).wait_for()
        assert box.text_content() == notes[i]
        assert stage.locator(".frame canvas").evaluate("c=>c.toDataURL()") == a.locator(
            "canvas"
        ).evaluate("c=>c.toDataURL()")
        assert a.evaluate(
            "document.body.children.length===1 && !document.body.textContent.trim()"
        )

    verify(0)
    t.evaluate(
        "([wav,seconds])=>{window.wav=wav;window.seconds=seconds}",
        [
            "data:audio/wav;base64,"
            + base64.b64encode(Path(recording).read_bytes()).decode(),
            int(duration) + 6,
        ],
    )
    button("Start").click()
    button("Pause").wait_for()
    for i in range(1, len(notes)):
        t.wait_for_function(
            """n=>parseInt(document.querySelector('[aria-label="Slide position"]').textContent)>=n""",
            arg=i + 1,
            timeout=45000,
        )
        verify(i)
        print(
            "slide",
            i + 1,
            "synchronized",
            t.evaluate("Math.round(performance.now()-begin)"),
            flush=True,
        )
    t.wait_for_function(
        "duration=>results.some(r=>r.final && (r.at-begin)>duration*1000)",
        arg=duration,
        timeout=60000,
    )
    t.wait_for_timeout(1800)
    verify(len(notes) - 1)
    assert t.evaluate(
        "starts===1&&resets===0&&track.readyState==='live'&&results.some(r=>!r.final)"
    )
    button("End presentation").click()
    a.locator('canvas[width="1"]').wait_for()
    assert not errors, errors
    print("Last slide held, audience blanked, no audio restarts")
    b.close()
