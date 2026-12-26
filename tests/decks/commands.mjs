import assert from "node:assert/strict"
import {
  classify,
  commandCheck,
  nextAlias,
} from "../../src/lib/decks/commands.ts"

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

const script = ["The sun is rising over the mountains.", "A small boat"]
for (const phrase of [
  "the sun is rising next slide",
  "go to slight five",
  "advance one slide",
]) {
  assert.ok(classify(phrase, true, "Natural", script))
  assert.equal(classify(phrase, true, "VoiceDeck prefix", script), undefined)
}
for (const phrase of [
  "on the next slide",
  "never say next slide",
  "please don't go to the next slide",
  "the sun is rising next slide shows",
  "the sun is rising next slide",
]) {
  assert.equal(
    classify(phrase, true, "Natural", [...script, "Next slide"]),
    undefined,
  )
}
assert.equal(
  classify("look at the next slide", true, "Natural", ["look at the chart"]),
  undefined,
)
assert.equal(
  classify("the sun is rising next slide", true, "Natural", []),
  undefined,
)
assert.equal(nextAlias("NEXT LIGHT"), "next light")
for (const phrase of [
  "next",
  "previous slide",
  "don't go",
  "stop now",
  "voice deck next slide",
])
  assert.equal(nextAlias(phrase), "")
assert.equal(
  classify("next light", true, "Natural", script, "next light")?.action,
  "next",
)
assert.equal(
  classify("next light", true, "Natural", ["the next light"], "next light"),
  undefined,
)
assert.equal(
  classify("next light", true, "Off", script, "next light"),
  undefined,
)
assert.match(commandCheck("next slide", "Natural", ["next slide"], ""), /notes/)
assert.match(commandCheck("next slide", "VoiceDeck prefix", [], ""), /before/)
