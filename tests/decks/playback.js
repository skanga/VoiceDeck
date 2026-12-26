// Inject a WAV at the microphone boundary. Deliver each real worklet buffer
// only once its entire interval has elapsed on the playback clock.
;(() => {
  if (window.opener) return
  window.results = []
  window.starts = 0
  window.resets = 0
  const orig = Worker.prototype.postMessage
  let t = 0,
    generation = 0
  const observed = new WeakSet()
  let preparing
  Worker.prototype.postMessage = function (data, transfer) {
    if (data.prepareCue) {
      preparing = data.session
      const complete = ({ data: reply }) => {
        if (reply.prepared && reply.session === data.session) {
          if (preparing === data.session) preparing = undefined
          this.removeEventListener("message", complete, true)
        }
      }
      this.addEventListener("message", complete, true)
    }
    if (!data.samples) {
      if (data.stop) {
        window.resets++
        generation++
        t = 0
      }
      return orig.call(this, data, transfer)
    }
    // The app's onmessage handler can resume getUserMedia in a microtask
    // before our listener sees the same event. Test the first real buffer.
    if (preparing !== undefined) throw Error("Speech captured before warmup")
    if (!t) t = window.begin = performance.now()
    if (!observed.has(this)) {
      observed.add(this)
      this.addEventListener("message", ({ data }) => {
        if (data.text)
          results.push({
            text: window.publicCommands ? data.text : undefined,
            cue: window.publicCommands ? data.cue : undefined,
            final: data.final,
            at: performance.now(),
          })
      })
    }
    t += (1000 * data.samples.length) / data.rate
    const delay = Math.max(0, t - performance.now())
    const session = generation
    setTimeout(() => {
      if (session === generation) orig.call(this, data, transfer)
    }, delay)
  }
  window.AudioContext = class extends OfflineAudioContext {
    constructor() {
      const rate = window.playbackRateHz || 16000
      super(1, rate * window.seconds, rate)
    }
    async resume() {}
    async close() {}
    createMediaStreamSource(mic) {
      const src = this.createBufferSource()
      const padded = this.createBuffer(1, this.length, this.sampleRate)
      padded.copyToChannel(mic.buffer.getChannelData(0), 0)
      src.buffer = padded
      src.start()
      setTimeout(() => this.startRendering(), 100)
      return src
    }
  }
  // Keep the WebKit media wrapper alive during long playback tests.
  window.heldDevices = navigator.mediaDevices
  Object.getPrototypeOf(window.heldDevices).getUserMedia = async () => {
    window.starts++
    const buffer = await new OfflineAudioContext(
      1,
      1,
      window.playbackRateHz || 16000,
    ).decodeAudioData(await (await fetch(window.wav)).arrayBuffer())
    const track = (window.track = {
      readyState: "live",
      stop() {
        this.readyState = "ended"
      },
    })
    return { buffer, getTracks: () => [track], getAudioTracks: () => [track] }
  }
})()
