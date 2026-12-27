// The command clock advances only on actual microphone samples.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"

const CommandPauses = runInNewContext(
  readFileSync(
    new URL("../../public/command-pauses.js", import.meta.url),
    "utf8",
  ) + "\nCommandPauses",
)

for (const rate of [16000, 44100, 48000]) {
  const pause = new CommandPauses()
  const feed = (ms, level = 0) => {
    let flushes = 0
    for (let n = Math.round((ms * rate) / 1000); n > 0; n -= 2048) {
      const samples = new Float32Array(Math.min(n, 2048)).fill(level)
      if (pause.accept(rate, samples)) flushes++
    }
    return flushes
  }
  feed(200)
  feed(500, 0.09)
  assert.equal(feed(120), 0)
  assert.equal(pause.isolated, false)
  feed(200, 0.08)
  assert.equal(feed(400), 1)
  assert.equal(pause.isolated, true)
  assert.equal(feed(800), 0)
  pause.finish()
  feed(4100, 0.08)
  feed(400)
  assert.equal(pause.isolated, false)
  pause.finish()
  feed(1000, 0.1)
  pause.finish() // ASR cut in the middle of narration
  feed(500, 0.1)
  feed(600)
  assert.equal(pause.isolated, false)
  pause.reset()
  feed(30)
  feed(700, 0.08)
  feed(600)
  assert.equal(pause.isolated, false)
  pause.reset()
  assert.equal(feed(2500, 0.012), 0)
  feed(550, 0.075)
  assert.equal(feed(500, 0.013), 1)
  assert.equal(pause.isolated, true)
}
console.log("PCM pause checks passed at 16, 44.1 and 48 kHz")

// A 16 kHz worklet packet can straddle a pause and the next word.
const paused = new CommandPauses()
paused.accept(16000, new Float32Array(3200))
paused.accept(16000, new Float32Array(8000).fill(0.08))
paused.accept(16000, new Float32Array(3840))
const packet = new Float32Array(2048)
packet.fill(0.08, 960)
const cut = paused.accept(16000, packet)
assert.ok(cut >= 160 && cut <= 960)
assert.ok(paused.isolated)
paused.finish()
paused.accept(16000, packet.subarray(cut))
assert.equal(paused.isolated, false)

// Drive the actual worker with a deterministic endpoint. Decoder padding
// must never satisfy the separate 700 ms quiet rule for automatic advance.
const events = []
let quiet = 0,
  speech = 0,
  segment = 0
const recognizer = {
  createStream: () => ({
    free() {},
    acceptWaveform(rate, samples) {
      for (const value of samples) {
        if (value) {
          speech++
          quiet = 0
        } else quiet++
      }
    },
  }),
  isReady: () => false,
  getResult: () => ({ text: speech ? "NEXT SLIDE" : "", segment }),
  isEndpoint: () => speech > 0 && quiet >= 16000 * 0.65,
  reset() {
    segment++
    speech = quiet = 0
  },
}
// Count real keyword steps on both sides of the decoder endpoint.
const checks = []
const streams = []
const spotter = {
  createStream() {
    const stream = {
      audio: 0,
      steps: 0,
      freed: 0,
      acceptWaveform(rate, data) {
        this.audio += data.length
      },
      free() {
        this.freed++
      },
    }
    streams.push(stream)
    return stream
  },
  isReady: s => s.audio >= (s.steps + 1) * 5120,
  decode(s) {
    s.steps++
    checks.push(recognizer.isEndpoint())
  },
  getResult: s => ({ keyword: s.steps === 4 ? "FIRST_SLIDE" : "" }),
}
let clock = 0
const worker = {
  location: new URL("https://localhost/decode.js"),
  URL,
  performance,
  CommandPauses,
  modelInfo: { size: 0, wasmSize: 0 },
  fetch: async () => ({ ok: true, arrayBuffer: () => new ArrayBuffer(0) }),
  WebAssembly: { compile: async () => ({}) },
  importScripts(name) {
    if (name.endsWith("main-asr.js")) worker.Module.onRuntimeInitialized()
  },
  createOnlineRecognizer: () => recognizer,
  createSlideSpotter: () => spotter,
  SlideKeywords: runInNewContext(
    readFileSync(
      new URL("../../public/slide-keywords.js", import.meta.url),
      "utf8",
    ) + "\nSlideKeywords",
    { performance: { now: () => clock } },
  ),
  postMessage(event) {
    events.push(event)
  },
}
worker.self = worker
await runInNewContext(
  readFileSync(new URL("../../public/decode.js", import.meta.url), "utf8"),
  worker,
)
assert.ok(events.at(-1).ready, events.at(-1).error)
const send = (count, level, slideCommands = true) => {
  for (let i = 0; i < count; i++)
    worker.onmessage({
      data: {
        rate: 16000,
        session: 1,
        slideCommands,
        samples: new Float32Array(640).fill(level),
      },
    })
}
const finals = () => events.filter(e => e.final)
const silences = () => events.filter(e => e.quiet)
send(5, 0)
send(14, 0.1)
send(6, 0)
assert.equal(finals().length, 0)
send(2, 0)
assert.equal(finals().length, 1)
assert.equal(finals()[0].boundary, true)
assert.equal(silences().length, 0)
send(10, 0)
assert.equal(silences().length, 1)
assert.equal(finals().length, 1)
send(11, 0.1)
send(8, 0)
assert.equal(finals().length, 2)
assert.equal(finals()[1].boundary, true)
worker.onmessage({ data: { stop: true } })
send(5, 0, false)
send(12, 0.1, false)
send(10, 0, false)
assert.equal(finals().length, 2)
send(10, 0, false)
assert.equal(finals().length, 3)
assert.equal(finals()[2].boundary, undefined)
console.log("Microphone and decoder clocks remain independent")

// Use the existing pause to prepare the first alignment. Partial speech
// must never navigate, substitute for a second vote or leak across a stop.
assert.equal(checks.length, 0)
worker.onmessage({ data: { stop: true } })
recognizer.reset()
recognizer.getResult = () => ({
  text: speech ? (recognizer.isEndpoint() ? "FIRST SLIGHT" : "FIRST") : "",
  segment,
})
send(6, 0)
send(15, 0.1)
assert.equal(checks.length, 0)
send(6, 0)
assert.ok(checks.length > 0, "No keyword work during the natural pause")
assert.equal(finals().length, 3)
assert.ok(events.every(e => !e.cue))
send(2, 0)
assert.equal(finals().length, 4)
assert.equal(finals().at(-1).cue, "FIRST SLIDE")
assert.equal(streams.length, 2)
assert.equal(checks.length, 8)
assert.ok(checks.some(x => x) && checks.some(x => !x))
assert.ok(streams.every(s => s.freed === 1))
send(6, 0)
send(15, 0.1)
send(5, 0)
assert.equal(streams.length, 3)
worker.onmessage({ data: { stop: true } })
assert.ok(streams.every(s => s.freed === 1))
console.log("Keyword work starts early and still requires two votes on a final")

// When the final clip differs, it must be decoded afresh. Passing an
// obsolete positive vote through here would turn a tie into a command.
for (const change of ["onset", "window", "rate", "none"]) {
  const keywords = new worker.SlideKeywords()
  const first = streams.length
  const rate = change === "rate" ? 48000 : 16000
  const audio = new Float32Array(20000).fill(0.1)
  audio[0] = 0.01
  keywords.accept(16000, audio)
  spotter.getResult = stream => ({
    keyword:
      stream === streams[first] && stream.steps === 1 ? "FIRST_SLIDE" : "",
  })
  keywords.prepare(16000, "FIRST", spotter)
  if (change === "onset") keywords.accept(16000, Float32Array.of(0.9))
  if (change === "window")
    keywords.accept(16000, new Float32Array(48000).fill(0.1))
  assert.equal(keywords.confirm(rate, "FIRST SLIGHT", spotter), undefined)
  keywords.clear()
  assert.equal(streams.length - first, 3)
  assert.ok(streams.slice(first).every(s => s.freed === 1))
  // Only the unchanged clip reuses a vote and needs a third alignment.
  const last = streams.at(-1)
  const length = change === "window" ? 48000 : 20000
  const offset = change === "none" ? 0.36 : 0.4
  assert.equal(last.audio, length + Math.round(rate * offset))
}

// A slow machine must not queue a whole verification behind an interim
// "NEXT" that could still turn into a clean "NEXT SLIDE".
const slow = new worker.SlideKeywords()
const slowSpotter = {
  ...spotter,
  decode(s) {
    clock += 120
    spotter.decode(s)
  },
  getResult: s => ({ keyword: s.steps === 4 ? "NEXT_SLIDE" : "" }),
}
slow.accept(16000, new Float32Array(20000).fill(0.1))
for (let i = 0; i < 6; i++) slow.prepare(16000, "NEXT", slowSpotter)
assert.equal(streams.at(-1).steps, 1)
assert.equal(slow.confirm(16000, "NEXT SLED", slowSpotter), "NEXT SLIDE")
slow.clear()
assert.ok(streams.every(s => s.freed === 1))
