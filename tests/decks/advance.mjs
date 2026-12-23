// Run with Node 22.18+ or Node 22 with --experimental-strip-types.
import assert from "node:assert/strict"
import { Evidence } from "../../src/lib/decks/advance.ts"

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
  const gate = new Evidence(words)
  const spoken = words.slice(i % 3)
  const mid = Math.floor(spoken.length / 2)
  assert.equal(gate.confirm(spoken.slice(0, mid).join(" ")), false)
  eligible += Number(gate.confirm(spoken.slice(mid).join(" ")))
  assert.equal(gate.confirm(spoken.join(" ")), false)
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
  unexpected += Number(new Evidence(words).confirm(negative.join(" ")))
}
assert.equal(eligible, 100)
assert.equal(unexpected, 0)
assert.equal(
  new Evidence(vocabulary.slice(0, 7)).confirm(
    vocabulary.slice(0, 7).join(" "),
  ),
  false,
)
console.log({ eligible, unexpected })
