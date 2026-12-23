// Batch small Web Audio render quanta before crossing threads.
class Microphone extends AudioWorkletProcessor {
  samples = new Float32Array(2048)
  offset = 0
  constructor(options) {
    super()
    this.session = options.processorOptions.session
    this.port.onmessage = ({ data }) => {
      this.offset = 0
      this.session = data
    }
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel) {
      for (const sample of channel) {
        this.samples[this.offset++] = sample
        if (this.offset === this.samples.length) {
          this.port.postMessage(
            { session: this.session, samples: this.samples },
            [this.samples.buffer],
          )
          this.samples = new Float32Array(2048)
          this.offset = 0
        }
      }
    }
    return true
  }
}
registerProcessor("microphone", Microphone)
