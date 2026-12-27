// English GigaSpeech 3.3M BPE pieces. Include similar-sounding noncommands
// so the keyword search can reject them instead of forcing a slide match.
const slideKeywords = `
▁NEXT ▁S LI DE @NEXT_SLIDE
▁FIRST ▁S LI DE @FIRST_SLIDE
▁LAST ▁S LI DE @LAST_SLIDE
▁PRE V IOUS ▁S LI DE @PREVIOUS_SLIDE
▁NEXT ▁LI NE @NEXT_LINE
▁FIRST ▁LI NE :1.8 @FIRST_LINE
▁LAST ▁LI NE :1.8 @LAST_LINE
▁PRE V IOUS ▁LI NE :1.8 @PREVIOUS_LINE
▁NEXT ▁ SIDE @NEXT_SIDE
▁NEXT ▁ L IGHT :1.8 @NEXT_LIGHT
▁NEXT ▁F L IGHT @NEXT_FLIGHT
▁NEXT ▁S IT E @NEXT_SITE
▁NEXT ▁DAY @NEXT_DAY
▁NEXT ▁ N IGHT @NEXT_NIGHT
▁NEXT ▁LA NE @NEXT_LANE
▁NEXT ▁ LAND @NEXT_LAND
▁NEXT ▁LE G @NEXT_LEG
▁NEXT ▁TIME @NEXT_TIME
▁NEXT ▁LIFE @NEXT_LIFE
`.trim()

function createSlideSpotter(runtime) {
  return self.createKws(runtime, {
    modelConfig: {
      transducer: {
        encoder: "./kws-encoder.onnx",
        decoder: "./kws-decoder.onnx",
        joiner: "./kws-joiner.onnx",
      },
      tokens: "./kws-tokens.txt",
      debug: 0,
    },
    numTrailingBlanks: 2,
    keywordsBuf: slideKeywords,
    keywordsBufSize: runtime.lengthBytesUTF8(slideKeywords),
  })
}

// Keep only a short tail in worker memory. No second decoder runs during
// ordinary narration. Each final result retires its audio, even on a miss.
class SlideKeywords {
  frames = []
  length = 0

  clear() {
    this.early?.stream.free()
    this.early = undefined
    this.frames.length = 0
    this.length = 0
  }

  accept(rate, samples) {
    this.frames.push(samples)
    this.length += samples.length
    while (this.length > rate * 4) this.length -= this.frames.shift().length
  }

  clip() {
    const audio = new Float32Array(this.length)
    let at = 0
    for (const frame of this.frames) {
      audio.set(frame, at)
      at += frame.length
    }
    let peak = 0
    for (const sample of audio) peak = Math.max(peak, Math.abs(sample))
    const onset = audio.findIndex(sample => Math.abs(sample) > 0.04 * peak)
    return { audio, onset }
  }

  // Spend at most one keyword step per quiet microphone packet while
  // waiting for the endpoint. Never publish a partial or decide a vote here.
  prepare(rate, text, spotter) {
    if (
      !/^(?:VOICE ?DECK )?(?:NEXT|PREVIOUS|FIRST|LAST)(?: [A-Z]+)?$/.test(
        text,
      ) ||
      text.endsWith(" SLIDE")
    )
      return
    // Leave most of the shortest pause (260 ms) to the speech decoder.
    // One native step cannot be interrupted. Stop scheduling more once
    // we've spent 100 ms. This budget never affects the final check.
    if (this.early?.spent >= 100) return
    const start = performance.now()
    if (!this.early) {
      const { audio, onset } = this.clip()
      if (onset < 0) return
      const stream = spotter.createStream()
      this.early = {
        stream,
        first: this.frames[0],
        onset,
        length: audio.length,
        rate,
        hit: "",
        spent: 0,
      }
      stream.acceptWaveform(rate, new Float32Array(Math.round(rate * 0.32)))
      stream.acceptWaveform(rate, audio.subarray(onset))
    }
    const early = this.early
    if (!early.hit && spotter.isReady(early.stream)) {
      spotter.decode(early.stream)
      early.hit = spotter.getResult(early.stream).keyword
    }
    early.spent += performance.now() - start
  }

  confirm(rate, text, spotter) {
    const match = /^(?:VOICE ?DECK )?(NEXT|PREVIOUS|FIRST|LAST) ([A-Z]+)$/.exec(
      text,
    )
    if (!match || match[2] === "SLIDE") return
    const { audio, onset } = this.clip()
    if (onset < 0) return
    // If a louder word changed the onset, or the rolling window moved,
    // replay from scratch with the final audio as usual.
    const early = this.early
    const reuse =
      early &&
      early.first === this.frames[0] &&
      early.rate === rate &&
      early.onset === onset
    // A short command can straddle model chunks. Require agreement at
    // two different alignments, with a third pass only to settle a tie.
    let votes = 0
    for (const offset of [0.32, 0.4, 0.36]) {
      const prepared = offset === 0.32 && reuse ? early : undefined
      const stream = prepared?.stream ?? spotter.createStream()
      try {
        if (prepared) this.early = undefined
        else
          stream.acceptWaveform(
            rate,
            new Float32Array(Math.round(rate * offset)),
          )
        let hit = prepared?.hit
        const start = prepared?.length ?? onset
        if (!hit && start < audio.length)
          stream.acceptWaveform(rate, audio.subarray(start))
        while (!hit && spotter.isReady(stream)) {
          spotter.decode(stream)
          hit = spotter.getResult(stream).keyword
        }
        if (hit === match[1] + "_SLIDE") votes++
      } finally {
        stream.free()
      }
      if (votes === 2) return match[1] + " SLIDE"
      if (votes === 0 && offset === 0.4) return
    }
  }
}
