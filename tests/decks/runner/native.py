import base64
from pathlib import Path
from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait


class Native:
    def __init__(self, brand):
        self.brand = brand
        if brand == "firefox":
            options = webdriver.FirefoxOptions()
            options.add_argument("-headless")
            options.set_preference("dom.disable_open_during_load", False)
            self.driver = webdriver.Firefox(options=options)
            self.driver.set_window_size(1370, 900)
        else:
            self.driver = webdriver.Safari()
        self.js = self.driver.execute_script
        self.wait = WebDriverWait(self.driver, 35, poll_frequency=0.2).until

    def close(self):
        self.driver.quit()

    def evaluate(self, expr, *args):
        return self.js(
            "return ("
            + expr
            + ")"
            + ("(arguments[0])" if args or expr.startswith("()=>") else ""),
            *args
        )

    def wait_for_function(self, expr, arg):
        self.wait(lambda _: self.evaluate(expr, arg))

    def click(self, label):
        print(self.brand, label, flush=True)
        button = self.wait(
            lambda _: self.js(
                "return [...document.querySelectorAll('button')].find(b=>!b.disabled && b.offsetWidth && b.textContent.trim()===arguments[0]) || null",
                label,
            )
        )
        if label in ("Show slides", "Auto off"):
            self.js("arguments[0].click()", button)
        else:
            button.click()

    def live(self):
        self.wait(
            lambda _: self.js(
                """return document.querySelector('.practice small[role=status]')?.textContent==='Live'"""
            )
        )

    def setup(self, site, revision, bundle, deck, speech):
        d = self.driver
        print("Browser", self.brand, d.capabilities["browserVersion"], flush=True)
        d.get(site + "revision.txt?v=" + revision)
        assert self.js("return document.body.innerText.trim()") == revision
        d.get(site + "?v=" + revision)
        assert self.js(
            "return [...document.scripts].some(x=>x.src.endsWith(arguments[0]))", bundle
        )
        self.js((Path(__file__).parent.parent / "playback.js").read_text())
        self.js(
            """window.errorsSeen=0;addEventListener('error',()=>window.errorsSeen++)
  const openWindow=window.open.bind(window);window.open=(...args)=>window.outputWindow=openWindow(...args)"""
        )
        WebDriverWait(d, 180).until(
            lambda _: self.js(
                "return document.querySelector('header .status')?.textContent === 'Ready'"
            )
        )
        self.click("Open presentation")
        self.wait(
            lambda _: self.js("return !!document.querySelector('input[type=file]')")
        )
        self.js(
            """const input=document.querySelector('input[type=file]'),dt=new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(arguments[0]),c=>c.charCodeAt(0))],'presentation.pptx',{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}));
  input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))""",
            base64.b64encode(deck).decode(),
        )
        self.wait(
            lambda _: self.js(
                "return !!document.querySelector('.frame[data-state=ready]')"
            )
        )
        self.click("Rehearse")
        presenter = d.current_window_handle
        self.js("""
        window.trace=[];
        const send=MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage=function(m,...rest){
          if(m?.type==='FRAME'||m?.type==='BLANK'){
            trace.push([m.type,m.sequence,m.width||0,m.height||0]);
            if(!this.seen){this.seen=true;this.addEventListener('message',e=>{if(trace.length<20)trace.push([e.data.type,e.data.sequence||0])})}
          }
          try{return send.call(this,m,...rest)}catch(e){trace.push(["post",e.name]);throw e}
        };
        const read=CanvasRenderingContext2D.prototype.getImageData;
        CanvasRenderingContext2D.prototype.getImageData=function(...args){
          try{return read.apply(this,args)}catch(e){trace.push(["read",e.name,this.canvas.width,this.canvas.height,this.canvas.isConnected]);throw e}
        }
        """)
        self.click("Open audience window")
        self.wait(lambda _: len(d.window_handles) == 2)
        d.switch_to.window(presenter)
        import time

        time.sleep(2.5)
        self.click("Show slides")
        try:
            self.live()
        finally:
            print(
                self.brand + " initial audience",
                self.js("""return {
              trace:window.trace, buttons:[...document.querySelectorAll(".practice-bar.top button")].map(b=>b.textContent).filter(x=>["Retry audience","Show slides","Blank"].includes(x)), visible: document.visibilityState, errors: errorsSeen,
              audienceWidth: outputWindow.document.querySelector('canvas')?.width,
              status: document.querySelector('.practice small[role=status]')?.textContent,
              retry: !!document.querySelector('.share-hint'),
              blank: !!document.querySelector('.blank-output')
            }"""),
                flush=True,
            )
        self.js("outputWindow.addEventListener('error',()=>window.errorsSeen++)")
        if not speech:
            return
        self.click("Auto off")
        self.wait(
            lambda _: self.js(
                """return !!document.querySelector('.practice .bottom button[aria-pressed=true]')"""
            )
        )
        self.live()

    def next_slide(self):
        self.js("""document.querySelector('[aria-label="Next slide"]').click()""")

    def check(self):
        # Compare RGBA, since PNG encoders can differ across backing stores.
        result = self.js("""
          const b=outputWindow.document.body, a=b.firstElementChild,
            p=document.querySelector('.practice .frame canvas');
          if (b.children.length!==1 || a?.tagName!=='CANVAS' || b.textContent.trim())
            return {error:'audience content'};
          const {width:w,height:h}=p;
          if (w<=1 || h<=1 || a.width!==w || a.height!==h)
            return {error:'dimensions'};
          const copy=document.createElement('canvas');
          copy.width=w;copy.height=h;
          try {
            const ctx=copy.getContext('2d',{willReadFrequently:true});
            function pixels(source) {
              ctx.clearRect(0,0,w,h);
              ctx.drawImage(source,0,0);
              return ctx.getImageData(0,0,w,h).data;
            }
            const expected=pixels(p), actual=pixels(a);
            let different=0, maxDelta=0, alpha=0, presenterInk=0, audienceInk=0;
            for(let i=0;i<expected.length;i++){
              if(i%4===3){
                if(expected[i]) presenterInk++;
                if(actual[i]) audienceInk++;
              }
              if(expected[i]===actual[i]) continue;
              different++;
              if(i%4===3) alpha++;
              maxDelta=Math.max(maxDelta,Math.abs(expected[i]-actual[i]));
            }
            return {different,alpha,maxDelta,presenterInk,audienceInk};
          } catch(e) {return {error:e.name}}
          finally {copy.width=copy.height=0}
        """)
        if result.get("different") != 0 or not result["presenterInk"]:
            print("Audience mismatch", result, flush=True)
            raise AssertionError("Audience pixels or privacy check failed")

    def blank(self):
        self.wait(
            lambda _: self.js(
                "return outputWindow.document.querySelector('canvas')?.width===1"
            )
        )
        assert self.js("return errorsSeen===0")
