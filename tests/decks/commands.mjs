import assert from "node:assert/strict"
import { classify } from "../../src/lib/decks/commands.ts"

const commands = [
  "next slide",
  "previous slide",
  "first slide",
  "last slide",
  "go to slide five",
  "go back two slides",
  "skip ahead three slides",
  "return to where we were",
  "hold this slide",
  "cancel advance",
  "auto advance on",
  "auto advance off",
  "pause scrolling",
  "resume scrolling",
  "Let's take some questions",
  "Let's resume the presentation",
]
const actions = new Set()
for (const phrase of commands) {
  const result = classify(phrase, true, "Natural", [])
  actions.add(result.action)
  for (const mode of ["VoiceDeck prefix", "Off"])
    assert.equal(classify(phrase, true, mode, []), undefined)
  for (const script of [
    [phrase, ""],
    ["", phrase],
  ]) {
    assert.equal(classify(phrase, true, "Natural", script), undefined)
    assert.deepEqual(
      classify("Voice Deck " + phrase, true, "VoiceDeck prefix", script),
      result,
    )
  }
  const tokens = phrase.split(" ")
  for (let i = 1; i <= tokens.length; i++)
    assert.equal(
      classify(tokens.slice(0, i).join(" "), false, "Natural", []),
      "pending",
    )
  for (const mention of [
    "don't " + phrase,
    phrase + " is a command",
    "on the " + phrase,
  ])
    assert.equal(classify(mention, true, "Natural", []), undefined)
}
assert.equal(actions.size, 16)
for (const n of [
  "0",
  "-1",
  "2.5",
  "five six",
  "two and",
  "one hundred and",
  "ten thousand",
  "one hundred eleven two",
])
  assert.equal(classify("go to slide " + n, true, "Natural", []), undefined, n)
for (const n of ["125", "one hundred and twenty-five"])
  assert.deepEqual(classify("please go to slide " + n, true, "Natural", []), {
    action: "goto",
    count: 125,
  })
console.log("All 16 command grammars, mode and script guards passed")
assert.equal(
  classify("next slight", true, "Natural", ["next slide"]),
  undefined,
)
assert.equal(
  classify("go to slide five", true, "Natural", ["Go to slide 5."]),
  undefined,
)
assert.equal(classify("next slight", true, "Natural", [])?.action, "next")
assert.equal(
  classify("voicedecknext slide", true, "VoiceDeck prefix", []),
  undefined,
)

// An isolated substitution in the English recognizer must still respect
// explicit prefix mode, ordinary mentions and scripted text.
assert.equal(classify("PASCOLING", true, "Natural", [])?.action, "pause")
assert.equal(classify("PASCO", false, "Natural", []), "pending")
assert.equal(classify("PASCOLING", true, "VoiceDeck prefix", []), undefined)
for (const text of ["pascoling", "pause scrolling"])
  assert.equal(classify("PASCOLING", true, "Natural", [text]), undefined)
for (const text of [
  "past scrolling",
  "pascoling example",
  "scrolling",
  "pasco",
])
  assert.equal(classify(text, true, "Natural", []), undefined)
