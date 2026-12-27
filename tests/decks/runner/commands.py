"""Deterministic worker events for races that real audio cannot time reliably."""

import io
import time
from pptx import Presentation
from spoken import enter_phrase


def fixture(deck):
    doc = Presentation(io.BytesIO(deck))
    doc.slides[0].notes_slide.notes_text_frame.text = "The sun is rising high."
    doc.slides[4].notes_slide.notes_text_frame.text = "Next slide is a phrase in this script."
    doc.slides[5].notes_slide.notes_text_frame.text = "Next morning we slide down the hill."
    output = io.BytesIO()
    doc.save(output)
    return output.getvalue()


def install(t):
    # The playback worklet renders ahead. Observe the real capture session
    # changes, including resets, and inject at the existing decoder boundary.
    t.evaluate("""()=>{
      const send=Worker.prototype.postMessage, port=MessagePort.prototype.postMessage
      Worker.prototype.postMessage=function(data,...rest){
        if(!data.samples) return send.call(this,data,...rest)
        if(!window.decoder){window.decoder=this;window.currentSession=data.session}
        return send.call(this,data,...rest)
      }
      MessagePort.prototype.postMessage=function(data,...rest){
        if(typeof data==="number") window.currentSession=data
        return port.call(this,data,...rest)
      }
      // Start beyond the actual Q&A segment and replay IDs to test duplicates.
      let next=1000
      window.say=(text,final=true,session=currentSession,cue,segment=next,boundary=true)=>{
        if(final && segment===next) next++
        decoder.dispatchEvent(new MessageEvent("message",{data:{text,final,session,cue,segment,boundary}}))
        return segment
      }
    }""")


def check(t, wait, verify, notes, click):
    wait("x=>!!window.decoder", 1)

    def say(text, final=True):
        t.evaluate("([text,final])=>say(text,final)", [text, final])

    def state():
        return t.evaluate("""[parseInt(document.querySelector('[aria-label="Slide position"]').textContent),
          document.querySelector('.reading [data-current]')?.textContent||'',
          document.querySelectorAll('.reading .spoken').length]""")

    def status(text):
        wait("s=>document.querySelector('.command-status')?.textContent.includes(s)", text)

    def go(phrase, target):
        say(phrase)
        verify(target - 1)

    # The first instruction goes through the actual worklet and offline ASR.
    status("Q&A")
    assert t.evaluate("results.some(x=>x.final)") and state() == [1, "", 0]
    say("resume the presentation")
    wait("x=>!document.querySelector('.command-status')", 1)
    print("PASS spoken Q&A entry with no transcript progress", flush=True)

    for phrase in ("On the next slide we will see", "The previous slide showed",
                   "Don't go to the next slide", "As you can see on slide five",
                   "next", "go to slide ninety nine"):
        say(phrase)
    # A final without a pause must not move, even with a spotter hit.
    t.evaluate("()=>say('next slide',true,currentSession,'',undefined,false)")
    t.evaluate("()=>say('NEXT LEG',true,currentSession,'NEXT SLIDE',undefined,false)")
    say("next slide", False)
    say("next slide is just a phrase")
    assert not t.evaluate("moves.length")
    go("go to slide five", 5)
    say("next slide")
    wait("x=>document.querySelectorAll('.spoken').length===2", 1)
    assert state() == [5, "slide", 2]
    go("voice deck next slide", 6)
    say("next", False)
    say("next slide", False)
    assert state() == [6, "", 0]
    segment = t.evaluate("()=>say('next slide')")
    verify(6)
    t.evaluate("id=>say('first slide',true,currentSession,'',id)", segment)
    verify(6)
    go("previous slide", 6)
    go("first slide", 1)
    go("last slide", 7)
    go("go back two slides", 5)
    go("skip ahead two slides", 7)
    go("return to where we were", 5)
    go("first slide", 1)
    say("the sun is rising")
    wait("x=>document.querySelectorAll('.spoken').length===4", 1)
    before = state()
    say("pause scrolling")
    status("Resume scrolling")
    say(notes[0])
    assert state() == before
    say("resume scrolling")
    say("auto advance off")
    wait("x=>document.querySelector('.bottom button').textContent==='Auto off'", 1)
    say("let's take some questions")
    status("Q&A")
    say(notes[0])
    assert state() == before
    go("last slide", 7)
    say("let's take some questions")
    say(notes[6])
    assert state() == [7, "", 0]
    go("let's resume the presentation", 1)
    assert state() == before and t.evaluate("document.querySelector('.bottom button').textContent==='Auto off'")
    say("auto advance on")
    say("hold this slide")
    status("Slide held")
    say("high")
    time.sleep(0.85)
    assert state() == [1, "high", 5]
    go("next slide", 2)
    wait("x=>document.querySelector('.bottom button').textContent==='Auto on'", 1)
    time.sleep(0.4)
    t.evaluate("text=>{say(text);say('cancel',false)}", notes[1])
    time.sleep(0.8)
    say("cancel advance")
    status("Slide held")
    assert state()[0] == 2
    go("first slide", 1)
    time.sleep(0.4)
    t.evaluate("text=>{say(text);say('next slide')}", notes[0])
    verify(1)
    time.sleep(0.85)
    assert state() == [2, "", 0]
    say(notes[1])
    wait("x=>parseInt(document.querySelector('.bottom strong').textContent)===3", 1)
    say("next slide")
    verify(2)
    time.sleep(0.8)
    assert state() == [3, "", 0]
    assert [move[0] for move in t.evaluate("moves")] == [5,6,7,6,1,7,5,7,5,1,7,1,2,1,2,3]
    click("Display")
    click("Test voice commands")
    t.evaluate("()=>say('next slide',true,currentSession,'',undefined,false)")
    wait("x=>document.querySelector('.voice-check').textContent.includes('Pause before and after')", 1)
    say("next slide")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "Recognized Next slide")
    verify(2)
    assert state() == [3, "", 0]
    t.evaluate("()=>say('NEXT LAND',true,currentSession,'NEXT SLIDE')")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "Audio match “NEXT SLIDE”")
    assert t.evaluate("document.querySelector('.voice-check').textContent.includes('Recognized Next slide')")
    assert state() == [3, "", 0]
    verify(2)
    say("next light")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "Use “next light”")
    click("Use “next light” for Next slide")
    click("End voice test")
    click("Done")
    go("next light", 4)
    click("Display")
    # A focused control must remain visible above Done, even in a short window.
    size = None if hasattr(t, "driver") else t.viewport_size
    if size:
        t.set_viewport_size({"width": 1024, "height": 610})
    t.evaluate("()=>document.querySelector('.slide-alternatives li button').focus()")
    wait("""x=> {
      const button=document.querySelector('.slide-alternatives li button')
      const {left,top,width,height}=button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(left+width/2,top+height/2))
    }""", 1)
    if size:
        t.set_viewport_size(size)
    click("Remove “next light”")
    click("Done")
    say("next light")
    assert state()[0] == 4
    verify(3)
    click("Restart")
    verify(0)
    click("Display")
    click("Test voice commands")
    say("ADVANCE ONE SLIDE")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "Recognized Next slide")
    verify(0)
    old = t.evaluate("currentSession")
    click("End voice test")
    click("Show live feedback")
    click("Done")
    t.evaluate("id=>say('LAST NIGHT',true,id,'LAST SLIDE')", old)
    verify(0)
    t.evaluate("()=>{window.moves=[];window.highlighted=false}")
    first = t.evaluate("()=>say('ADVANCE ONE SLIDE')")
    verify(1)
    status("Slide 2 / 7")
    t.evaluate("id=>say('ADVANCE ONE SLIDE',true,currentSession,'',id)", first)
    say("NEXT NIGHT")
    status("No command matched")
    verify(1)
    assert state() == [2, "", 0]
    for text, cue, target in [("NEXT LEG", "NEXT SLIDE", 3),
                              ("FIRST LIGHT", "FIRST SLIDE", 1),
                              ("LAST NIGHT", "LAST SLIDE", 7)]:
        t.evaluate("([raw,cue])=>say(raw,true,currentSession,cue)", [text, cue])
        verify(target - 1)
        status(f"Audio match “{cue}”")
        status(f"Slide {target} / 7")
        assert state() == [target, "", 0]
    assert t.evaluate("moves.map(m=>m[0])") == [2, 3, 1, 7]
    say("LAST SLIDE")
    status("Already here")
    say("We are currently on the first page of the deck")
    say("FIRST SLIGHT")
    verify(6)
    go("first page", 1)
    assert t.evaluate("moves.map(m=>m[0])") == [2, 3, 1, 7, 1]
    click("Display")
    click("Hide live feedback")
    click("Done")
    wait("x=>!document.querySelector('.command-status')", 1)
    click("Restart")
    verify(0)
    for phrase in ("NEXT LINE", "NEXT NIGHT"):
        say(phrase)
    assert state() == [1, "", 0]

    click("Display")
    for phrase in ("Next line", "next night"):
        enter_phrase(t, phrase)
        click("Add phrase")
    enter_phrase(t, "NEXT LINE")
    assert t.evaluate("document.querySelector('.voice-check form button').disabled")
    click("Done")
    t.evaluate("()=>{window.moves=[]}")
    say("NEXT LINE", False)
    say("NEXT LINE FOLLOWS")
    assert state() == [1, "", 0]
    go("NEXT LINE", 2)
    go("NEXT NIGHT", 3)
    assert state() == [3, "", 0]
    click("Display")
    click("Remove “next line”")
    click("Done")
    say("NEXT LINE")
    assert state() == [3, "", 0]
    go("NEXT NIGHT", 4)
    # Slide 5 contains “next slide”, so the note guard now applies.
    say("NEXT NIGHT")
    assert state() == [4, "", 0]
    assert t.evaluate("moves.map(m=>m[0])") == [2, 3, 4]
    click("Display")
    click("Remove “next night”")
    click("Done")
    click("Restart")
    verify(0)
    click("Display")
    click("Test voice commands")
    say("PESTLEIGH")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "PESTLEIGH")
    click("Previous")
    click("Use “pestleigh” for Previous slide")
    wait("s=>document.querySelector('.voice-check').textContent.includes(s)", "Recognized Previous slide")
    verify(0)
    click("End voice test")
    for direction, text in (("Next", "next night"), ("First", "first light"), ("Last", "last night"),
                            ("Previous", "grievous light"), ("Previous", "previous low"), ("Previous", "grievously")):
        click(direction)
        enter_phrase(t, text)
        click("Add phrase")
    key = "voicedeck:slide-alternatives"
    assert t.evaluate("key=>localStorage.getItem(key)", key) is None
    click("Next")
    enter_phrase(t, "FIRST LIGHT")
    assert t.evaluate("document.querySelector('.voice-check form button').disabled")
    t.evaluate("()=>document.querySelector('.slide-alternatives input[type=checkbox]').click()")
    wait("key=>JSON.parse(localStorage.getItem(key))?.length===7", key)
    t.evaluate("()=>document.querySelector('.slide-alternatives input[type=checkbox]').click()")
    wait("key=>localStorage.getItem(key)===null", key)
    click("Done")
    t.evaluate("()=>{window.moves=[]}")
    for phrase, target in (("NEXT NIGHT", 2), ("FIRST LIGHT", 1), ("LAST NIGHT", 7),
                           ("GRIEVOUS LIGHT", 6), ("PESTLEIGH", 5), ("PREVIOUS LOW", 4), ("GRIEVOUSLY", 3)):
        say(phrase, False)
        go(phrase, target)
        assert state() == [target, "", 0]
    assert t.evaluate("moves.map(m=>m[0])") == [2, 1, 7, 6, 5, 4, 3]
    print("PASS all six reported results and a Last slide alternative, unique bindings and device opt-in", flush=True)
    print("PASS two personal phrases, exact matching, individual removal and script guard", flush=True)
    print("PASS reported recognizer outputs in Present after the private test", flush=True)
    print("PASS private command test, alias, forget and audience isolation", flush=True)
    print("PASS all 16 commands, Q&A restore, false activations, duplicate advances and transcript isolation", flush=True)
