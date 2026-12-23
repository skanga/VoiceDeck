// Inject a WAV at the microphone boundary. Deliver each real worklet buffer
// only once its entire interval has elapsed on the playback clock.
;(() => {
  if (window.opener) return
  window.results = []
  window.starts = 0
  window.resets = 0
  const orig = Worker.prototype.postMessage
  let t = 0
  Worker.prototype.postMessage = function (data, transfer) {
    if (!data.samples) {
      if (data.stop) resets++
      return orig.call(this, data, transfer)
    }
    if (!t) {
      t = window.begin = performance.now()
      this.addEventListener("message", ({ data }) => {
        if (data.text)
          results.push({ final: data.final, at: performance.now() })
      })
    }
    t += (1000 * data.samples.length) / data.rate
    const delay = Math.max(0, t - performance.now())
    setTimeout(() => orig.call(this, data, transfer), delay)
  }
  window.AudioContext = class extends OfflineAudioContext {
    constructor() {
      super(1, 16000 * window.seconds, 16000)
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
    const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await (await fetch(window.wav)).arrayBuffer(),
    )
    const track = (window.track = {
      readyState: "live",
      stop() {
        this.readyState = "ended"
      },
    })
    return { buffer, getTracks: () => [track], getAudioTracks: () => [track] }
  }
})()
