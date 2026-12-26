import time, base64, wave, io
from pathlib import Path
from native import Native
from verify import deployed,site

rev,bundle=deployed("")
print(rev,bundle)
t=Native("firefox")
def read(file):
    with wave.open(file) as f:
        return f.readframes(f.getnframes())
try:
    t.setup(site,rev,bundle,Path("speech/test.pptx").read_bytes())
    for i,delay in enumerate([3,0,0.05,0.4]):
        out=io.BytesIO()
        with wave.open(out,"wb") as w:
            w.setparams((1,2,16000,0,"NONE",""))
            lead=read("speech/0.wav")[:32000] if i else b""
            w.writeframes(lead+bytes(int(32000*delay))+read("speech/spoken-0.wav"))
        t.js("window.publicCommands=true;window.wav=arguments[0];window.seconds=10;window.results=[];window.begin=0","data:audio/wav;base64,"+base64.b64encode(out.getvalue()).decode())
        if i==0:
            t.launch(False)
        else:
            t.click("Restart")
            t.click("Resume")
        t.wait(lambda _:t.js("return window.begin>0"))
        time.sleep(6.7)
        t.live()
        print("SPOKEN",delay,t.js("return [results.map(x=>[x.text,x.final]),document.querySelector('.bottom strong').textContent,document.querySelector('.command-status')?.textContent]"))
        t.check()
        t.click("Pause")
    t.click("End presentation")
finally:
    t.close()
