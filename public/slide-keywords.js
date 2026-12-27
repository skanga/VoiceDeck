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
    this.frames.length = 0
    this.length = 0
  }

  accept(rate, samples) {
    this.frames.push(samples)
    this.length += samples.length
    while (this.length > rate * 4) this.length -= this.frames.shift().length
  }

  confirm(rate, text, spotter) {
    const match = /^(?:VOICE ?DECK )?(NEXT|PREVIOUS|FIRST|LAST) ([A-Z]+)$/.exec(
      text,
    )
    if (!match || match[2] === "SLIDE") return
    const audio = new Float32Array(this.length)
    let at = 0
    for (const frame of this.frames) {
      audio.set(frame, at)
      at += frame.length
    }
    let peak = 0
    for (const sample of audio) peak = Math.max(peak, Math.abs(sample))
    const onset = audio.findIndex(sample => Math.abs(sample) > 0.04 * peak)
    if (onset === -1) return
    // A short command can straddle model chunks. Require agreement at
    // two different alignments, with a third pass only to settle a tie.
    let votes = 0
    for (const offset of [0.32, 0.4, 0.36]) {
      const stream = spotter.createStream()
      try {
        stream.acceptWaveform(rate, new Float32Array(Math.round(rate * offset)))
        stream.acceptWaveform(rate, audio.subarray(onset))
        while (spotter.isReady(stream)) {
          spotter.decode(stream)
          const hit = spotter.getResult(stream).keyword
          if (!hit) continue
          if (hit === match[1] + "_SLIDE") votes++
          break
        }
      } finally {
        stream.free()
      }
      if (votes === 2) return match[1] + " SLIDE"
      if (votes === 0 && offset === 0.4) return
    }
  }
}
