// Count real microphone samples only. A stalled callback, model warmup
// and silence added for encoder lookahead cannot create a pause.
class CommandPauses {
  constructor() {
    this.reset()
  }

  reset() {
    this.floor = 0
    this.quiet = 0
    this.finish()
    this.opening = true
  }

  // A decoder endpoint alone does not imply a new leading pause.
  finish() {
    this.opening = false
    this.leading = false
    this.duration = 0
    this.flushed = false
  }

  get ended() {
    // In a noisy room a quiet consonant can fall below the noise floor.
    // Leave a little more time for the rest of the word.
    return (
      this.duration >= 0.1 &&
      this.quiet >= 0.26 + Math.min(0.14, this.floor * 4)
    )
  }

  get isolated() {
    return this.leading && this.duration <= 4 && this.ended
  }

  // Return the cut within the packet, leaving any following word intact.
  accept(rate, samples) {
    const size = Math.round(rate * 0.01)
    for (let at = 0; at < samples.length; at += size) {
      const end = Math.min(at + size, samples.length)
      const seconds = (end - at) / rate
      let energy = 0
      for (let i = at; i < end; i++) energy += samples[i] * samples[i]
      const rms = Math.sqrt(energy / (end - at))
      if (this.opening && !this.duration && this.quiet < 0.1) {
        this.floor = Math.min(
          0.035,
          (this.floor * this.quiet + rms * seconds) / (this.quiet + seconds),
        )
      }
      if (rms <= Math.max(0.002, this.floor * 2.5)) {
        // Adapt only during quiet, with a ceiling for loud environments.
        this.floor = Math.min(
          0.035,
          this.floor +
            (rms - this.floor) * seconds * (rms < this.floor ? 1.5 : 1),
        )
        this.quiet += seconds
        if (!this.flushed && this.ended) {
          this.flushed = true
          return end
        }
      } else {
        if (!this.duration || this.quiet >= 0.4) {
          this.leading = this.quiet >= (this.opening ? 0.16 : 0.25)
          this.duration = 0
          this.opening = false
        } else this.duration += this.quiet
        this.duration += seconds
        this.quiet = 0
        this.flushed = false
      }
    }
    return 0
  }
}
