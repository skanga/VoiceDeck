"""Play public English instructions via the microphone. Never inject decoder events."""

import io
import wave

# Expected source number, Auto state and presenter-only status after each action.
CASES = (
    ("Next slide", 2, True, ""),
    ("Previous slide", 1, True, ""),
    ("Go to slide five", 5, True, ""),
    ("Go back two slides", 3, True, ""),
    ("Skip ahead three slides", 6, True, ""),
    ("Return to where we were", 3, True, ""),
    ("First slide", 1, True, ""),
    ("Last slide", 7, True, ""),
    ("Hold this slide", 1, True, "Slide held"),
    ("Cancel advance", 1, True, "Slide held"),
    ("Auto advance off", 1, False, ""),
    ("Auto advance on", 1, True, ""),
    ("Pause scrolling", 1, True, "Resume scrolling"),
    ("Resume scrolling", 1, True, ""),
    ("Let's take some questions", 1, True, "Q&A"),
    ("Let's resume the presentation", 1, True, ""),
)


def clips(folder):
    return [(folder / f"spoken-{i}.wav").read_bytes() for i in range(len(CASES))]


def check(t, wait, verify, click, prepare, audio):
    assert len(audio) == len(CASES) == 16
    failures = []
    stops = 0
    previous = 1
    for i, ((phrase, target, auto, status), clip) in enumerate(zip(CASES, audio)):
        if phrase in ("Hold this slide", "Cancel advance"):
            click("Restart")
            verify(0)
            previous = 1
        if phrase == "Let's resume the presentation":
            click("Slides")
            click("Slide 4")
            verify(3)
            previous = 4
        if i:
            prepare(clip)
            t.evaluate("()=>{window.moves=[]; window.highlighted=false}")
            click("Resume")
        with wave.open(io.BytesIO(clip)) as stream:
            duration = stream.getnframes() * 1000 / stream.getframerate()
        wait("ms=>begin>0 && performance.now()-begin>ms", duration + 2600)
        observed = t.evaluate("""()=>({
          finals:results.filter(r=>r.final).map(r=>r.text),
          moves:moves.map(m=>m[0]),
          auto:document.querySelector('.bottom button').getAttribute('aria-pressed')==='true',
          status:document.querySelector('.command-status')?.textContent || '',
          cursor:!!window.highlighted,
          resets:window.resets,
          slide:parseInt(document.querySelector('.bottom strong').textContent)
        })""")
        # Every command retires one capture generation. The microphone
        # stops once more between clips. An unchanged control is not a pass.
        navigation = i < 8 or phrase == "Let's resume the presentation"
        ok = (len(observed["finals"]) == 1 and observed["slide"] == target
              and observed["resets"] == stops + 1
              and observed["moves"] == ([target] if navigation else [])
              and (previous != target) == navigation
              and observed["auto"] == auto and not observed["cursor"]
              and (status in observed["status"] if status else not observed["status"]))
        print("SPOKEN", "PASS" if ok else "FAIL", phrase, observed, flush=True)
        if not ok:
            failures.append(phrase)
        verify(observed["slide"] - 1)
        previous = observed["slide"]
        click("Pause")
        stops = t.evaluate("window.resets")
        assert t.evaluate("track.readyState==='ended'")
    assert not failures, failures
    print("PASS 16/16 spoken commands through sherpa-onnx", flush=True)


def connected(t, wait, verify, click, prepare, next_slide):
    """Repeat the Windows reproduction with one 48 kHz stream per trial."""
    from pathlib import Path

    with wave.open(str(Path("speech/0.wav"))) as note:
        lead = note.readframes(16000)
    with wave.open(io.BytesIO(next_slide)) as cue:
        command = cue.readframes(cue.getnframes())
    for delay in (None, 0, 0.4):
        click("Restart")
        verify(0)
        out = io.BytesIO()
        with wave.open(out, "wb") as stream:
            stream.setparams((1, 2, 16000, 0, "NONE", ""))
            prefix = bytes(96000) if delay is None else lead + bytes(int(32000 * delay))
            stream.writeframes(prefix + command)
        prepare(out.getvalue())
        t.evaluate("()=>{window.moves=[];window.playbackRateHz=48000}")
        click("Resume")
        wait("ms=>begin>0 && performance.now()-begin>ms", 6500)
        print("Firefox 48 kHz next slide", delay, t.evaluate("results.filter(x=>x.final).map(x=>x.text)"))
        assert t.evaluate("moves.length===1 && moves[0][0]===2")
        verify(1)
        click("Pause")
