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
  createSlideSpotter: () => ({}),
  SlideKeywords: class {
    clear() {}
    accept() {}
    confirm() {}
  },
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
