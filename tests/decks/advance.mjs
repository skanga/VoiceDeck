// Node 22 with --experimental-strip-types. Time is supplied by the test.
import assert from "node:assert/strict"
import { Evidence, policy } from "../../src/lib/decks/advance.ts"
const vocabulary =
  "morning waves break softly along this distant shore while birds gather near the quiet water beneath a bright blue sky and children walk home together after lunch".split(
    " ",
  )
let eligible = 0,
  unexpected = 0
for (let i = 0; i < 100; i++) {
  const start = i % vocabulary.length
  const words = vocabulary
    .concat(vocabulary)
    .slice(start, start + 10 + (i % 15))
  const next = "some other section opens with more words here today".split(" ")
  const spoken = words.slice(i % 3)
  const gate = new Evidence(words, next)
  const mid = Math.floor(spoken.length / 2)
  gate.update(spoken.slice(0, mid).join(" "), true)
  assert.equal(gate.evaluate(0, true).eligible, false)
  const ending = spoken.slice(mid).join(" ")
  if (i % 2) {
    // The same tentative ending cannot by itself cause a move.
    gate.update(ending, false)
    gate.evaluate(200, true)
    assert.equal(gate.armed, false)
    gate.update(ending + " some other", false)
    gate.evaluate(300, true)
    assert.equal(gate.armed, false)
    gate.update(ending + " some other section", false)
  } else gate.update(ending, true)
  gate.evaluate(500, true)
  const startWarning = i % 2 ? 200 : 500
  assert.equal(gate.commit(startWarning + policy.delay - 1, true), false)
  eligible += Number(gate.commit(500 + policy.delay, true))
  assert.equal(gate.commit(500 + policy.delay + 1, true), false)
  if (i % 2) {
    const carried = gate.advance(next, [])
    assert.equal(carried.inspect().cursor, 2)
    carried.update(ending + " " + next.join(" "), true)
    assert.equal(carried.inspect().eligible, true)
  }
  const negative = [
    [],
    words.slice(-4),
    words.slice(0, -1),
    words.slice(0, -4).concat("a different ending here".split(" ")),
    words.slice(0, 3).concat(words.slice(-4)),
    words.slice(0, 4).concat(words.slice(0, 4)),
    words.slice().reverse(),
    words.concat("aside"),
    words.slice(0, 7),
    words.slice(0, -3).concat(words.slice(-2)),
  ][i % 10]
  const bad = new Evidence(words, next)
  bad.update(negative.join(" "), true)
  bad.evaluate(0, true)
  unexpected += Number(bad.commit(2000, true))
}
assert.equal(eligible, 100)
assert.equal(unexpected, 0)
for (const reason of [
  "cancel",
  "disconnect",
  "interruption",
  "not ready",
  "short",
  "revision",
]) {
  const words = vocabulary.slice(0, reason === "short" ? 7 : 12)
  const gate = new Evidence(words, vocabulary.slice(12))
  gate.update(words.join(" "), reason !== "revision")
  gate.evaluate(0, reason !== "not ready")
  if (reason === "cancel") gate.cancel()
  if (reason === "interruption") {
    gate.update("an aside", false)
    gate.evaluate(600, true)
  }
  if (reason === "revision") {
    gate.update("instead a different idea", false)
    gate.evaluate(600, true)
  }
  assert.equal(gate.commit(2000, reason !== "disconnect"), false, reason)
}
console.log({ eligible, unexpected })

// The warning runs while the decoder confirms the boundary. A candidate
// by itself cannot authorize a cut, even after the full preview interval.
const script = vocabulary.slice(0, 12)
const ending = script.join(" ")
const opening = ["gather", "materials", "before", "you", "start"]
for (const suffix of [
  "",
  " gather",
  " gather elsewhere",
  " different materials",
  " gather m",
]) {
  const gate = new Evidence(script, opening)
  gate.update(ending, false)
  gate.evaluate(10, true)
  assert.equal(gate.previewing, true)
  gate.update(ending + suffix, false)
  gate.evaluate(800, true)
  assert.equal(gate.commit(2000, true), false, suffix)
}
for (const action of ["cancel", "commit", "revise", "disconnect"]) {
  const gate = new Evidence(script, opening)
  gate.update(ending, false)
  gate.evaluate(10, true)
  if (action === "cancel") gate.cancel()
  gate.update(ending + " gather", false)
  gate.evaluate(310, true)
  gate.update(ending + " gather mater", false)
  gate.evaluate(500, true)
  assert.equal(gate.commit(10 + policy.delay - 1, true), false)
  if (action === "revise") gate.update(ending + " gather everyone", false)
  assert.equal(
    gate.commit(10 + policy.delay, action !== "disconnect"),
    action === "commit",
  )
}

// M9. A skipped introduction leaves less than 80% coverage. Only a
// corroborating opening can recover it. No pause or timer can do so alone.
const current =
  "before we start this morning review coastal erosion along the eastern shore near quiet water".split(
    " ",
  )
const next =
  "inspect materials collected during the previous winter season".split(" ")
const skipped = current.slice(5).join(" ")
function checkBoundary(spoken, continuation, expected, upcoming = next) {
  const gate = new Evidence(current, upcoming)
  gate.update(spoken, false)
  gate.evaluate(10, true)
  assert.equal(gate.armed, false)
  gate.update(spoken + continuation, true)
  gate.evaluate(900, true)
  assert.equal(gate.commit(1600, true), expected, spoken + continuation)
}
checkBoundary(skipped, " inspect materials", true)
checkBoundary(skipped, "", false)
checkBoundary(skipped, " inspect unrelated", false)
checkBoundary(skipped, " materials collected", false)
checkBoundary(skipped, " one second please", false)
checkBoundary(current.slice(-6).join(" "), " inspect materials", false)
checkBoundary(current.slice(0, -1).join(" "), " inspect materials", false)
checkBoundary(
  skipped.replace("erosion", "erosion erosion sorry one moment"),
  " inspect materials",
  true,
)
checkBoundary(
  current.slice(0, 8).join(" ") + " around that area near quiet water",
  " inspect materials",
  true,
)
checkBoundary(
  current.slice(0, 8).join(" ") + " around that area near quiet water",
  "",
  false,
)
checkBoundary(current.join(" "), " inspect materials", true, [
  "first",
  "we",
  "can",
  "go",
  "and",
  ...next,
])
for (const revise of [true, false]) {
  const gate = new Evidence(current, next)
  gate.update(skipped + " insp", false)
  gate.evaluate(0, true)
  gate.update(skipped + " inspect", false)
  gate.evaluate(100, true)
  if (revise) gate.update(skipped + " instead", false)
  assert.equal(gate.commit(800, true), !revise)
}

// A split opening needs corroboration from the following word. The
// original thresholds still apply to a finalized ending without a crossing.
for (const [suffix, expected] of [
  [" in spect mat", true],
  [" in spect unrelated", false],
  [" in spect", false],
  [" inspector materials", false],
]) {
  const gate = new Evidence(current, next)
  gate.update(skipped + " in sp", false)
  gate.evaluate(0, true)
  gate.update(skipped + suffix, false)
  gate.evaluate(700, true)
  assert.equal(gate.commit(1400, true), expected, suffix)
}
