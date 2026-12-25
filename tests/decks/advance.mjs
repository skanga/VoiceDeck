// Node 22 with --experimental-strip-types. Times are in milliseconds.
import assert from "node:assert/strict"
import { Evidence, policy } from "../../src/lib/decks/advance.ts"

const vocabulary =
  "morning waves break softly along this distant shore while birds gather near the quiet water beneath a bright blue sky and children walk home together after lunch".split(
    " ",
  )
const next =
  "inspect materials collected during the previous winter season".split(" ")
const script = vocabulary.slice(0, 12)
const ending = script.join(" ")

// Test full notes, pauses inside notes, skipped words, repetitions,
// partial-to-final revisions, and speech continuing across a boundary.
for (let i = 0; i < 100; i++) {
  const start = i % vocabulary.length
  const words = vocabulary
    .concat(vocabulary)
    .slice(start, start + 10 + (i % 15))
  const spoken = words.slice(i % 3)
  const mid = Math.floor(spoken.length / 2)
  const gate = new Evidence(words)
  gate.update(spoken.slice(0, mid).join(" "), true)
  gate.setQuiet(true)
  gate.evaluate(0, true)
  assert.equal(gate.armed, false)
  gate.setQuiet(false)
  const rest = spoken.slice(mid).join(" ")
  gate.update(rest, false)
  assert.equal(gate.evaluate(1000, true).cursor, words.length - 1)
  assert.equal(gate.armed, true)
  const suffix = i % 2 ? " inspect materials" : ""
  gate.update(rest + suffix, i % 3 === 0)
  gate.evaluate(1400, true)
  assert.equal(gate.commit(1000 + policy.delay - 1, true), false)
  assert.equal(gate.commit(1000 + policy.delay, true), true)
  assert.equal(gate.commit(2000, true), false)
  const carried = gate.advance(next)
  assert.equal(carried.inspect().cursor, i % 2 ? 1 : -1)
  carried.update(
    (i % 3 === 0 ? next.slice(i % 2 ? 2 : 0) : [rest, ...next]).join(" "),
    true,
  )
  assert.equal(carried.evaluate(2300, true).eligible, true)
  const incomplete = [
    [],
    words.slice(0, -1),
    words.slice(0, 3).concat(words.slice(0, 3)),
    words.slice(0, -4).concat("a different ending here".split(" ")),
    words.slice(0, 5).concat("sorry one moment".split(" ")),
    words.slice(0, -1).concat("x"),
  ][i % 6]
  const bad = new Evidence(words)
  bad.update(incomplete.join(" "), true)
  bad.setQuiet(true)
  bad.evaluate(1, true)
  assert.equal(bad.commit(1500, true), false)
}

// Regression for "Ending unconfirmed". The final word was aligned, but
// the decoder missed multiple words including part of the last phrase.
// Neither a next-slide phrase nor a silence event should be necessary.
for (const final of [true, false]) {
  for (const spoken of [
    "morning waves along distant shore while near",
    "morning waves sorry waves along distant shore birds near",
    ending,
    ending + " one moment please",
  ]) {
    const gate = new Evidence(script)
    gate.update(spoken, final)
    const state = gate.evaluate(10, true)
    assert.equal(state.cursor, script.length - 1)
    assert.equal(gate.armed, true)
    gate.setQuiet(false)
    assert.equal(gate.commit(10 + policy.delay, true), true)
  }
}

// Any revision that removes the last word withdraws the countdown.
// A new match can arm again. Only a deliberate cancel permanently holds.
for (const action of ["cancel", "disconnect", "revision", "not ready"]) {
  const gate = new Evidence(script)
  gate.update(ending, false)
  gate.evaluate(10, action !== "not ready")
  if (action === "cancel") gate.cancel()
  if (action === "revision") {
    gate.update(script.slice(0, -1).join(" "), false)
    gate.evaluate(400, true)
  }
  assert.equal(gate.commit(900, action !== "disconnect"), false)
  gate.update(ending, true)
  gate.evaluate(1000, true)
  assert.equal(gate.commit(1000 + policy.delay - 1, true), false)
  assert.equal(gate.commit(1000 + policy.delay, true), action !== "cancel")
}
const corrected = new Evidence(script)
corrected.update(ending, false)
corrected.evaluate(1, true)
corrected.update("a correction", false)
assert.equal(corrected.commit(800, true), false)

for (let size = 1; size <= 7; size++) {
  const cue = vocabulary.slice(0, size)
  for (const final of [true, false]) {
    const gate = new Evidence(cue)
    gate.update(cue.slice(0, -1).join(" "), false)
    gate.evaluate(10, true)
    assert.equal(gate.armed, false)
    gate.update(cue.join(" "), final)
    gate.evaluate(20, true)
    assert.equal(gate.commit(20 + policy.delay, true), true)
  }
}
const seek = new Evidence(script)
seek.seek(script.length - 1)
seek.evaluate(0, true)
assert.equal(seek.armed, false)
seek.update(script[script.length - 1], true)
seek.evaluate(20, true)
assert.equal(seek.commit(20 + policy.delay, true), true)

const split = new Evidence(["everyone", "is", "here"])
split.update("every one is here", false)
split.evaluate(5, true)
split.update("everyone is here to day we", false)
split.evaluate(200, true)
assert.equal(split.commit(605, true), true)
const following = split.advance(["today", "we", "begin"])
following.update("everyone is here to day we begin", true)
following.evaluate(900, true)
assert.equal(following.commit(1500, true), true)

const current =
  "before we start this morning review coastal erosion along the eastern shore near quiet water".split(
    " ",
  )
for (const [word, expected] of [
  ["watar", true],
  ["other", false],
  ["", false],
  ["weather please", false],
]) {
  const gate = new Evidence(current)
  gate.update([...current.slice(0, -1), word].join(" "), true)
  gate.setQuiet(true)
  gate.evaluate(1, true)
  assert.equal(gate.commit(1 + policy.delay, true), expected)
}
console.log(
  "100 continuous and incomplete pairs, last-word, cancel, recovery, split, seek and short-cue checks passed",
)
