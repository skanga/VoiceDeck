from pathlib import Path
from base64 import b64encode
from pptx import Presentation
from pptx.util import Inches
from playwright.sync_api import sync_playwright

out = Path('demo')
out.mkdir(exist_ok=True)
def pair(style, front, back, name):
    # The two live windows appear unmodified, with captions outside their edges.
    pic = lambda data: "data:image/png;base64," + b64encode(data).decode()
    sheet.set_viewport_size(dict(width=1824, height=648))
    sheet.set_content("""<!doctype html>
<style>
body {margin:0; display:flex; gap:32px; padding:32px; background:#101720; color:#f2f5f7; font:600 30px/35px system-ui;letter-spacing:-.8px;}
img {display:block;width:100%;margin-top:16px;border-radius:11px;box-shadow:0 5px 16px #0002;outline:1px solid #80808040}
div {flex:1;min-width:0;}
""" + style + """</style>
<div>Presenter view<img src='""" + pic(front) + """'></div>
<div>Audience view<img src='""" + pic(back) + """'></div>""")
    sheet.evaluate("Promise.all([...document.images].map(i=>i.decode()))")
    h = sheet.evaluate("document.body.getBoundingClientRect().height")
    sheet.set_viewport_size(dict(width=1824, height=round(h)))
    sheet.screenshot(path=str(out / f"{name}.png"))

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    sheet = browser.new_page(viewport=dict(width=1600, height=900))
    sheet.set_content(Path("landscape.html").read_text())
    sheet.screenshot(path="talk.png")
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13+1/3), Inches(7.5)
    for i in range(7):
        s = prs.slides.add_slide(prs.slide_layouts[6])
        s.shapes.add_picture("talk.png", 0,0, prs.slide_width,prs.slide_height)
        s.notes_slide.notes_text_frame.text = ("I used to fill every silence.\nNow I pause for a breath.\nIt gives you a moment to\npicture what I just said." if i==2 else "Let's take a look at the next example.")
    prs.save("talk.pptx")
    ctx = browser.new_context(viewport=dict(width=1200,height=800),device_scale_factor=2, reduced_motion='reduce',permissions=["microphone"])
    t = ctx.new_page()
    t.on("pageerror",lambda e: print('Browser error', str(e)[:300]))
    t.set_default_timeout(20000)
    t.goto("https://skanga.github.io/VoiceDeck/",timeout=90000)
    print(t.title(),browser.version)
    try:
        t.get_by_text("Ready",exact=True).wait_for(timeout=140000)
        t.get_by_text("Open slide deck",exact=True).click()
        t.locator("input[type=file]").set_input_files("talk.pptx")
        t.locator(".frame[data-state=ready]").wait_for()
        t.wait_for_timeout(800)
        t.locator(".deck-list button").nth(2).click()
        t.locator(".frame[data-state=ready]").wait_for()
        with t.expect_popup() as event:
            t.get_by_role("button",name="Present",exact=True).click()
        a=event.value
        a.set_viewport_size(dict(width=864,height=486))
        stage=t.locator('.practice')
        button=lambda x: stage.get_by_role('button',name=x,exact=True)
        stage.get_by_text('Live',exact=True).wait_for()
        button('Pause').wait_for()
        assert stage.locator('strong').text_content()=='3 / 7'
        assert a.title()=='VoiceDeck Audience' and a.evaluate("document.body.children.length===1 && document.body.firstElementChild.tagName==='CANVAS' && !document.body.textContent.trim()")
        assert t.locator('.practice canvas').evaluate('c=>c.toDataURL()') == a.locator('canvas').evaluate('c=>c.toDataURL()')
        back=a.screenshot()
        print('Verified Live, Auto on, slide 3, identical audience canvas')
        t.set_viewport_size(dict(width=960,height=540))
        for key,width,size,pos,backdrop in [('wide',68,38,10,88),('close',71,42,10,94),('center',80,44,50,82)]:
            button('Display').click()
            for label, value in {'Size':size,'Width':width,'Position':pos,'Line':36,'Backdrop':backdrop,'Shadow':2}.items():
                stage.get_by_role('slider',name=label,exact=True).fill(str(value))
            button('Done').click()
            stage.locator('[data-word]').filter(has_text='pause').click()
            t.mouse.move(930,450)
            t.wait_for_timeout(580)
            assert stage.locator('[data-current]').text_content()=='pause'
            print(key,stage.locator('.reading').evaluate("e=>[...e.querySelectorAll('[data-word]')].map(w=>[w.innerText,Math.round(w.getBoundingClientRect().top)])"))
            front=t.screenshot()
            pair('',front,back,key)
            pair('body {background:#f0f3f7;color:#161e27}',front,back,key+'-light')
            pair('body {background:linear-gradient(120deg,#161d29,#262134);align-items:center; padding:42px;gap:38px}div:first-child{flex:1.18}',front,back,key+'-offset')
        button('End presentation').click()
    except Exception:
        print(t.locator('body').inner_text()[-650:])
        raise
    finally:
        browser.close()
