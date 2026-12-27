"""Play public English instructions via the microphone. Never inject decoder events."""

import io
import wave
from pathlib import Path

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


# One original speaker plus three additional voices for the audio verifier.
# These are literal utterances. None of the reported substitutions is an alias.
CONTRASTS = (
    ("amy", "Next slide"),
    ("northern_english_male", "Next slide"),
    ("ryan", "Next slide"),
    ("amy", "Like slab"),
    ("ryan", "T night"),
    ("northern_english_male", "Next night"),
    ("amy", "Next day"),
    ("ryan", "Next lamb"),
    ("ryan", "Next lane"),
    ("amy", "Next leg"),
    ("northern_english_male", "Next land"),
    ("northern_english_male", "Next line"),
    ("ryan", "Next light"),
    ("amy", "Next slide is important"),
    ("ryan", "Don't go to the next slide"),
    ("ryan", "First light"),
    ("amy", "Last night"),
    ("ryan", "Next night"),
    ("voice", "First light"),
    ("ryan", "Grievously"),
    ("ryan", "Grievous light"),
)


def fixture(deck):
    # Give the contrast test a slide with no shared words, including "the"
    # and "is". Normal narration should follow those words when present.
    from pptx import Presentation

    doc = Presentation(io.BytesIO(deck))
    doc.slides[2].notes_slide.notes_text_frame.text = "Bright stars glow above mountain peaks."
    output = io.BytesIO()
    doc.save(output)
    return output.getvalue()


def clips(folder):
    return [(folder / f"spoken-{i}.wav").read_bytes() for i in range(len(CASES))]


def check(t, wait, verify, click, prepare, audio):
    assert len(audio) == len(CASES) == 16
    failures = []
    timings = {}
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
          finalAt:results.find(r=>r.final)?.at - begin,
          moves:moves.map(m=>m[0]),
          auto:document.querySelector('.bottom button').getAttribute('aria-pressed')==='true',
          status:document.querySelector('.command-status')?.textContent || '',
          cursor:!!window.highlighted,
          resets:window.resets,
          slide:parseInt(document.querySelector('.bottom strong').textContent)
        })""")
        # Use the playback clock, independent of WebDriver polling and the
        # extra wait for duplicate actions. Keep missing finals diagnosable.
        final_at = observed.pop("finalAt")
        if len(observed["finals"]) == 1:
            timings[phrase] = observed["finalMs"] = round(final_at - duration)
        # Commands must leave capture running. Only the Pause button stops it.
        navigation = i < 8 or phrase == "Let's resume the presentation"
        ok = (len(observed["finals"]) == 1 and observed["slide"] == target
              and observed["resets"] == stops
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
    return timings


def enter_phrase(t, text):
    if hasattr(t, "driver"):
        t.driver.find_element("css selector", ".slide-alternatives input[type=text]").send_keys(text)
    else:
        t.locator(".slide-alternatives input[type=text]").fill(text)


def contrasts(t, wait, verify, click, prepare):
    """Distinguish genuine slide commands from near neighbors in actual PCM."""
    click("Slides")
    click("Slide 3")
    verify(2)
    failures = []
    rescued = 0
    for i, (speaker, phrase) in enumerate(CONTRASTS):
        clip = Path(f"speech/contrast-{i}.wav").read_bytes()
        with wave.open(io.BytesIO(clip)) as stream:
            duration = stream.getnframes() * 1000 / stream.getframerate()
        prepare(clip)
        t.evaluate("()=>{window.moves=[];window.highlighted=false}")
        click("Resume")
        wait("ms=>begin>0 && performance.now()-begin>ms", duration + 2700)
        observed = t.evaluate("""()=>({
          finals:results.filter(r=>r.final).map(r=>[r.text,r.cue || ""]),
          moves:moves.map(m=>m[0]),cursor:!!window.highlighted,
          slide:parseInt(document.querySelector('.bottom strong').textContent)
        })""")
        expected = phrase == "Next slide"
        ok = (len(observed["finals"]) == 1 and
              observed["moves"] == ([4] if expected else []) and
              observed["slide"] == (4 if expected else 3) and
              not observed["cursor"])
        if expected and ok and observed["finals"][0][1] == "NEXT SLIDE":
            rescued += 1
        print("CONTRAST", "PASS" if ok else "FAIL", speaker, phrase, observed, flush=True)
        if not ok:
            failures.append((speaker, phrase))
        verify(observed["slide"] - 1)
        click("Pause")
        if observed["slide"] != 3:
            click("Slides")
            click("Slide 3")
            verify(2)
    assert not failures, failures
    assert rescued, "No additional voice exercised the keyword recognizer"
    print("PASS voice and near-miss checks, audio confirmations", rescued, flush=True)

    # Replay the very same noncommands, this time with explicit opt-in.
    personal = (
        ("Next", ("northern_english_male", "Next line"), 4),
        ("Next", ("ryan", "Next night"), 5),
        ("First", ("voice", "First light"), 1),
        ("Last", ("amy", "Last night"), 7),
        ("Previous", ("ryan", "Grievously"), 6),
        ("Previous", ("ryan", "Grievous light"), 5),
    )
    click("Display")
    for direction, (_, phrase), _ in personal:
        click(direction)
        enter_phrase(t, phrase)
        click("Add phrase")
    click("Done")
    for _, case, target in personal:
        clip = Path(f"speech/contrast-{CONTRASTS.index(case)}.wav").read_bytes()
        prepare(clip)
        t.evaluate("()=>{window.moves=[];window.highlighted=false}")
        click("Resume")
        wait("ms=>begin>0 && performance.now()-begin>ms", 4500)
        assert t.evaluate("results.filter(r=>r.final).map(r=>[r.text,r.cue||''])") == [[case[1].upper(), ""]]
        assert t.evaluate("moves.map(m=>m[0])") == [target]
        assert not t.evaluate("window.highlighted")
        verify(target - 1)
        click("Pause")
    click("Display")
    for _, (_, phrase), _ in personal:
        click(f"Remove “{phrase.lower()}”")
    click("Done")
    print("PASS six spoken personal phrases across all four directions only after opt-in", flush=True)


def connected(t, wait, verify, click, prepare, next_slide):
    """Repeat the Windows reproduction with one 48 kHz stream per trial."""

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


def sequence(t, wait, verify, click, prepare):
    """Speak five commands on a single open mic, including two genuine repeats."""
    click("Restart")
    verify(0)
    clips = ("advance", "contrast-0", "contrast-1", "spoken-6", "spoken-7")
    targets = [2, 3, 4, 1, 7]
    ends = []
    out = io.BytesIO()
    with wave.open(out, "wb") as stream:
        stream.setparams((1, 2, 16000, 0, "NONE", ""))
        for name in clips:
            with wave.open(f"speech/{name}.wav") as clip:
                stream.writeframes(clip.readframes(clip.getnframes()))
            ends.append(stream.getnframes() / 16)
            # Fixtures already include 200 ms of silence before speech.
            stream.writeframes(bytes(2 * 13600))
        duration = stream.getnframes() / 16
    prepare(out.getvalue())
    starts, resets = t.evaluate("""()=>{
      window.moves=[];window.highlighted=false;window.playbackRateHz=48000
      return [starts,resets]
    }""")
    click("Resume")
    for i, target in enumerate(targets):
        wait("([n,ms])=>moves.length>=n || (begin>0 && performance.now()-begin>ms)", [i + 1, duration + 2600])
        print("Open mic", target, t.evaluate("results.filter(x=>x.final).map(x=>[x.text,x.cue || ''])"), flush=True)
        assert t.evaluate("moves.map(m=>m[0])") == targets[:i + 1]
        verify(target - 1)
    wait("ms=>begin>0 && performance.now()-begin>ms", duration + 2000)
    moves = t.evaluate("moves")
    assert [slide for slide, _ in moves] == targets
    delays = [round(at - end) for (_, at), end in zip(moves, ends)]
    print("Open mic presenter delays (ms)", delays, flush=True)
    assert t.evaluate("results.filter(x=>x.final).length") == len(clips)
    assert t.evaluate("[starts,resets,track.readyState,highlighted]") == [starts + 1, resets, "live", False]
    click("Pause")
    print("PASS five consecutive commands on one 48 kHz microphone, synchronized with audience", flush=True)
