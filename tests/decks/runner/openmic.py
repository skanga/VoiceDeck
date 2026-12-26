import time, base64
from pathlib import Path
from native import Native
from verify import deployed,site

rev,bundle=deployed("")
print(rev,bundle)
t=Native("firefox")
try:
    t.setup(site,rev,bundle,Path("speech/test.pptx").read_bytes())
    t.launch(False)
    t.wait(lambda _:t.js("return !!window.out"))
    time.sleep(3)
    print(t.js("return [ctx.sampleRate,ctx.state,document.querySelector('.bottom strong').textContent]"))
    for n in [0,1,2,14,15]:
        data=base64.b64encode(Path(f"speech/spoken-{n}.wav").read_bytes()).decode()
        t.js("window.done=false;speak(arguments[0]).then(()=>window.done=true)",data)
        t.wait(lambda _:t.js("return window.done"))
        time.sleep(2.4)
        t.live()
        print("SPOKEN",n,t.js("return [log.splice(0),document.querySelector('.bottom strong').textContent,document.querySelector('.command-status')?.textContent]"))
        t.check()
    t.click("End presentation")
finally:
    t.close()
