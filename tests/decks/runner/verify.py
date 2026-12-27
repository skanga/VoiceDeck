"""Exercise the deployed presenter and audience, without printing private content."""

import argparse
from array import array
import base64
import io
from pathlib import Path
import re
import sys
import time
import traceback
from urllib.request import urlopen
import wave

from playwright.sync_api import sync_playwright
from pptx import Presentation
from inputs import M9_ENDS, load

site = "https://skanga.github.io/VoiceDeck/"


def deployed(expected):
    with urlopen(site + "revision.txt", timeout=30) as response:
        revision = response.read(128).decode().strip()
    if not re.fullmatch("[0-9a-f]{40}", revision) or (
        expected and expected != revision
    ):
        raise ValueError("Unexpected Pages revision")
    with urlopen(site + "?v=" + revision, timeout=30) as response:
        html = response.read(200000).decode()
    bundle = re.search(r"/assets/index-[a-zA-Z0-9_-]+[.]js", html)
    if not bundle:
        raise ValueError("No Pages entry bundle")
    return revision, bundle.group()


def run(pw, brand, revision, bundle, deck, clips, private=False, ends=M9_ENDS, commands=False, spoken=False):
    if commands:
        import commands as controls
        deck = controls.fixture(deck)
    if spoken:
        from spoken import fixture
        deck = fixture(deck)
    timings = []
    notes = [
        s.notes_slide.notes_text_frame.text
        for s in Presentation(io.BytesIO(deck)).slides
    ]
    assert len(notes) == 7
    native = brand in ("firefox", "safari")
    from native import Native

    if native:
        b = t = Native(brand)
    else:
        b = pw.chromium.launch(channel=brand)
    try:
        if native:
            t.setup(site, revision, bundle, deck)
            click = t.click
        else:
            print("Browser", brand, b.version, flush=True)
            t = b.new_page(viewport={"width": 1370, "height": 900})
            errors = []
            t.on("pageerror", lambda e: errors.append(type(e).__name__))
            t.add_init_script(path=Path(__file__).parent.parent / "playback.js")
            assert (
                t.request.get(site + "revision.txt?v=" + revision).text().strip()
                == revision
            )
            t.goto(site + "?v=" + revision, timeout=90000)
            assert t.evaluate(
                "bundle=>[...document.scripts].some(x=>x.src.endsWith(bundle))", bundle
            )
            t.get_by_text("Ready", exact=True).wait_for(timeout=180000)
            t.get_by_text("Open slide deck", exact=True).click()
            t.locator("input[type=file]").set_input_files(
                dict(
                    name="presentation.pptx",
                    mimeType="application/vnd.openxmlformats-officedocument.presentationml.presentation",
                    buffer=deck,
                )
            )
            t.locator(".frame[data-state=ready]").wait_for()
            stage = t.locator(".practice")

            def click(name):
                stage.get_by_role("button", name=name, exact=True).click()

        t.evaluate("""()=>{
          window.begin=0;window.cuts=[]; window.moves=[]; let seen=1
          let prev=1
          new MutationObserver(()=>{
            const n=parseInt(document.querySelector('[aria-label="Slide position"]')?.textContent)
            if(n && n!==seen){moves.push([n,performance.now()-begin]);seen=n}
            if(n && n!==prev && (window.rehearsing ?
              document.querySelector('.practice .reading') :
              document.querySelector('.practice small[role=status]')?.textContent==='Live')){
              cuts.push({n,at:performance.now()-begin});prev=n
            }
          }).observe(document.body,{subtree:true,childList:true,characterData:true})
        }""")

        def wait_for(expr, arg):
            if native:
                t.wait_for_function(expr, arg)
            else:
                t.wait_for_function(expr, arg=arg)

        def prepare_audio(clip):
            with wave.open(io.BytesIO(clip)) as w:
                seconds = w.getnframes() // 16000 + 7
            encoded = "data:audio/wav;base64," + base64.b64encode(clip).decode()
            if brand == "safari":
                # SafariDriver can truncate a large JSON argument. Stage each
                # clip before the playback clock starts, including on Resume.
                t.evaluate("()=>{window.wav=''}")
                for start in range(0, len(encoded), 16384):
                    chunk = encoded[start:start + 16384]
                    length = t.evaluate("part=>(window.wav+=part).length", chunk)
                    assert length == start + len(chunk)
                t.evaluate("s=>{window.seconds=s;window.results=[];window.begin=0}", seconds)
            else:
                t.evaluate(
                    "([wav,seconds])=>{window.wav=wav;window.seconds=seconds;window.results=[];window.begin=0}",
                    [encoded, seconds],
                )

        t.evaluate("flag=>{window.rehearsing=flag}", private)
        if clips:
            if spoken:
                t.evaluate("""()=>{
                  window.publicCommands=true
                  new MutationObserver(()=>{
                    if(document.querySelector('.reading [data-current],.reading .spoken'))
                      window.highlighted=true
                  }).observe(document.body,{subtree:true,childList:true,attributes:true})
                }""")
            prepare_audio(clips[0])
            if commands:
                controls.install(t)
        else:
            t.evaluate("""()=>{
              window.seconds=1
              Object.getPrototypeOf(navigator.mediaDevices).getUserMedia=async()=>{
                throw new DOMException('Denied','NotAllowedError')
              }
            }""")
        if native:
            t.launch(private)
        elif private:
            t.get_by_text("Rehearse", exact=True).click()
        else:
            with t.expect_popup() as popup:
                t.get_by_text("Present", exact=True).click()
            a = popup.value
            a.on("pageerror", lambda e: errors.append(type(e).__name__))
        wait_for("""label=>[...document.querySelectorAll('.practice button')]
          .some(b=>b.textContent.trim()===label)""", "Pause" if clips else "Retry")
        assert t.evaluate("""[...document.querySelectorAll('.practice button')]
          .some(b=>b.textContent==='Auto on' && b.getAttribute('aria-pressed')==='true')""")

        def verify(i):
            wait_for(
                "n=>parseInt(document.querySelector('[aria-label=\"Slide position\"]').textContent)===n",
                i + 1,
            )
            if private:
                assert (len(t.driver.window_handles) if native else len(t.context.pages)) == 1
                wait_for("x=>!!document.querySelector('.practice .reading')", 1)
            elif native:
                t.live()
            else:
                stage.get_by_text("Live", exact=True).wait_for()
            assert (
                t.evaluate("document.querySelector('.reading').textContent") == notes[i]
            )
            if private:
                return
            if native:
                return t.check()
            assert a.evaluate(
                "document.body.firstElementChild?.width>1 && document.body.children.length===1 && document.body.firstElementChild.tagName==='CANVAS' && !document.body.textContent.trim()"
            )
            assert t.evaluate("""()=>{
                const p=document.querySelector('.practice .frame canvas')
                const pixels=new Uint32Array(p.getContext('2d').getImageData(0,0,p.width,p.height).data.buffer)
                return pixels.some(c=>c!==pixels[0])
            }""")
            assert t.evaluate(
                "document.querySelector('.practice .frame canvas').toDataURL()"
            ) == a.evaluate("document.querySelector('canvas').toDataURL()")

        verify(0)
        if spoken:
            from spoken import check, contrasts, sequence
            timings = check(t, wait_for, verify, click, prepare_audio, clips)
            contrasts(t, wait_for, verify, click, prepare_audio)
            sequence(t, wait_for, verify, click, prepare_audio)
            if brand == "firefox":
                from spoken import connected
                connected(t, wait_for, verify, click, prepare_audio, clips[0])
        elif commands:
            controls.check(t, wait_for, verify, notes, click)
        elif not clips:
            for i in range(1, 7):
                if native:
                    t.next_slide()
                else:
                    stage.get_by_role("button", name="Next slide", exact=True).click()
                verify(i)
            assert [m[0] for m in t.evaluate("moves")] == list(range(2, 8))
            print(brand, "seven manual slides matched, private")
        elif len(clips) == 7:
            lags = []
            for i, clip in enumerate(clips):
                with wave.open(io.BytesIO(clip)) as w:
                    assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (
                        1,
                        16000,
                        2,
                    )
                    pcm = array("h", w.readframes(w.getnframes()))
                end = (
                    1 + next(j for j in reversed(range(len(pcm))) if abs(pcm[j]) > 160)
                ) / 16
                if i:
                    prepare_audio(clip)
                    click("Resume")
                wait_for(
                    "ms=>begin>0 && performance.now()-begin>ms", len(pcm) / 16 + 2500
                )
                assert t.evaluate("results.some(r=>r.final)&&results.some(r=>!r.final)")
                cuts = t.evaluate("cuts")
                assert [c["n"] for c in cuts] == list(range(2, min(i + 2, 7) + 1))
                assert [m[0] for m in t.evaluate("moves")] == [c["n"] for c in cuts]
                verify(min(i + 1, 6))
                click("Pause")
                assert t.evaluate(
                    "n=>track.readyState==='ended' && starts===n && resets===n", i + 1
                )
                if i < 6:
                    presenter = t.evaluate("moves")[-1]
                    assert presenter[0] == i + 2
                    assert end <= presenter[1] <= cuts[-1]["at"] < end + 2000
                    lags.append(cuts[-1]["at"] - end)
                    timings.append((presenter[1] - end, lags[-1]))
                    print(
                        brand,
                        "slide",
                        i + 2,
                        "presenter and audience ms",
                        round(presenter[1] - end, 1),
                        round(lags[-1], 1),
                        "matched, private, stopped",
                        flush=True,
                    )
            assert all(0 <= lag < 2000 for lag in lags)
        else:
            with wave.open(io.BytesIO(clips[0])) as w:
                duration = w.getnframes() / 16
            wait_for("x=>begin>0", 1)
            lags = []
            while True:
                now, moves, cuts = t.evaluate("[performance.now()-begin,moves,cuts]")
                assert [m[0] for m in moves] == list(range(2, len(moves) + 2))
                for c in cuts[len(lags) :]:
                    i = len(lags)
                    assert c["n"] == i + 2
                    verify(i + 1)
                    lags.append((moves[i][1] - ends[i], c["at"] - ends[i]))
                    print(
                        brand,
                        "slide",
                        i + 2,
                        "presenter and notes ms" if private else "presenter and audience ms",
                        *[round(x) for x in lags[-1]],
                        "private, no popup" if private else "pixel match, private",
                        flush=True
                    )
                if now > duration + 3200:
                    break
                time.sleep(0.1)
            print(
                brand,
                "moves",
                len(moves),
                "matched",
                len(lags),
                "early",
                sum(x < 0 for x, y in lags),
                flush=True,
            )
            assert len(moves) == len(lags) == 6
            verify(6)
            assert t.evaluate(
                "starts===1&&resets===0&&track.readyState==='live'&&results.some(r=>r.final)&&results.some(r=>!r.final)"
            )
            assert all(0 <= x <= y < 2000 for x, y in lags)
            timings = lags
        click("‹ Review" if private else "End presentation")
        wait_for("x=>!document.querySelector('.practice')", 1)
        if clips:
            wait_for("x=>track.readyState==='ended'", 1)
        if native:
            t.finished(private)
        else:
            if not private and not a.is_closed():
                a.wait_for_event("close")
            assert len(t.context.pages) == 1 and not errors
        print(brand, "final slide held, session closed")
        return timings
    finally:
        b.close()


def main():
    if not __debug__:
        sys.exit("Assertions are required")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=["chrome", "msedge", "safari", "firefox"])
    parser.add_argument("mode", choices=["smoke", "continuous", "restart"])
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument("--revision", default="")
    parser.add_argument("--rehearse", action="store_true")
    args = parser.parse_args()
    try:
        deck, clips = load(args.mode, args.files)
        revision, bundle = deployed(args.revision)
        print(args.mode, revision, bundle, flush=True)
        if args.browser in ("safari", "firefox"):
            run(None, args.browser, revision, bundle, deck, clips, args.rehearse)
        else:
            with sync_playwright() as pw:
                run(pw, args.browser, revision, bundle, deck, clips, args.rehearse)
        assert deployed(revision) == (revision, bundle)
    except Exception as e:
        # Browser exceptions can embed file contents, URLs and DOM snapshots.
        print(
            "Failed",
            type(e).__name__,
            [(f.name, f.lineno) for f in traceback.extract_tb(e.__traceback__)],
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
