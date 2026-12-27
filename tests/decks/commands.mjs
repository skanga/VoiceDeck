import assert from "node:assert/strict"
import "./pauses.mjs"
import {
  classify,
  commandCheck,
  alternativePhrase,
  parseAlternatives,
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
assert.equal(alternativePhrase("NEXT LIGHT"), "next light")
for (const phrase of [
  "next",
  "previous slide",
  "don't go",
  "stop now",
  "voice deck next slide",
])
  assert.equal(alternativePhrase(phrase), "")
assert.equal(
  classify("next light", true, "Natural", script, [
    { phrase: "next light", action: "next" },
  ])?.action,
  "next",
)
assert.equal(
  classify(
    "next light",
    true,
    "Natural",
    ["the next light"],
    [{ phrase: "next light", action: "next" }],
  ),
  undefined,
)
assert.equal(
  classify("next light", true, "Off", script, [
    { phrase: "next light", action: "next" },
  ]),
  undefined,
)
assert.match(commandCheck("next slide", "Natural", ["next slide"], []), /notes/)
assert.match(commandCheck("next slide", "VoiceDeck prefix", [], []), /before/)

// Transcription alone must never turn these into commands. The keyword
// model can only help on final speech with a matching direction.
for (const raw of [
  "LIKE SLAB",
  "T NIGHT",
  "NEXT NIGHT",
  "NEXT DAY",
  "NEXT LAMB",
  "NEXT LANE",
  "NEXT LEG",
  "NEXT LAND",
  "NEXT LINE",
  "NEXT LIGHT",
]) {
  assert.equal(classify(raw, true, "Natural", []), undefined)
  if (raw.startsWith("NEXT ")) {
    assert.equal(classify(raw, false, "Natural", []), "pending")
    assert.equal(
      classify(raw, true, "Natural", [], [], "NEXT SLIDE")?.action,
      "next",
    )
  }
}
for (const word of ["next", "previous", "first", "last"]) {
  const raw = word + " lane"
  const cue = word + " slide"
  assert.equal(classify(raw, true, "Natural", [], [], cue)?.action, word)
  for (const notes of [[raw], ["", cue]]) {
    assert.equal(classify(raw, true, "Natural", notes, [], cue), undefined)
  }
  for (const mode of ["VoiceDeck prefix", "Off"])
    assert.equal(classify(raw, true, mode, [], [], cue), undefined)
  assert.equal(
    classify("voice deck " + raw, true, "VoiceDeck prefix", [], [], cue)
      ?.action,
    word,
  )
}
for (const text of [
  "next",
  "day",
  "no next land",
  "the next land",
  "previous land",
  "next land soon",
  "next land please",
  "next stop",
]) {
  assert.equal(classify(text, true, "Natural", [], [], "NEXT SLIDE"), undefined)
}
assert.equal(
  classify("next land", true, "Natural", [], [], "next day"),
  undefined,
)
assert.match(
  commandCheck("next land", "Natural", [], [], "NEXT SLIDE"),
  /Recognized Next slide/,
)
assert.match(
  commandCheck("next land", "Natural", ["next slide"], [], "NEXT SLIDE"),
  /notes/,
)
console.log("Keyword confirmation, note protection and near misses passed")

const alternatives = ["next line", "next night"].map(phrase => ({
  phrase,
  action: "next",
}))
for (const input of ["NEXT LINE", "Next night."]) {
  assert.equal(classify(input, true, "Natural", script), undefined)
  assert.equal(
    classify(input, false, "Natural", script, alternatives),
    "pending",
  )
  assert.equal(
    classify(input, true, "Natural", script, alternatives)?.action,
    "next",
  )
  assert.match(
    commandCheck(input, "Natural", script, alternatives),
    /Recognized Next slide/,
  )
  for (const mode of ["Off", "VoiceDeck prefix"])
    assert.equal(classify(input, true, mode, script, alternatives), undefined)
  for (const notes of [
    [input],
    ["", input],
    ["Next slide"],
    ["", "Next slide"],
  ])
    assert.equal(
      classify(input, true, "Natural", notes, alternatives),
      undefined,
    )
}
for (const text of [
  "next",
  "the next line",
  "next night we traveled",
  "don't say next line",
])
  assert.equal(classify(text, true, "Natural", script, alternatives), undefined)
assert.equal(
  classify("next line", true, "Natural", script, [
    { phrase: "next night", action: "next" },
  ]),
  undefined,
)
assert.equal(
  classify("next night", true, "Natural", script, [
    { phrase: "next night", action: "next" },
  ])?.action,
  "next",
)
console.log(
  "Multiple explicit Next slide alternatives and note protections passed",
)

const personal = [
  { phrase: "next night", action: "next" },
  { phrase: "first light", action: "first" },
  { phrase: "last night", action: "last" },
  ...["grievous light", "pestleigh", "previous low", "grievously"].map(
    phrase => ({ phrase, action: "previous" }),
  ),
]
for (const { phrase, action } of personal) {
  const raw = phrase.toUpperCase()
  assert.equal(classify(raw, true, "Natural", []), undefined)
  assert.equal(alternativePhrase(raw), phrase)
  assert.equal(classify(raw, false, "Natural", [], personal), "pending")
  assert.equal(
    classify(raw.slice(0, 4), false, "Natural", [], personal),
    "pending",
  )
  assert.equal(classify(raw, true, "Natural", [], personal)?.action, action)
  assert.equal(
    classify("we said " + raw, true, "Natural", [], personal),
    undefined,
  )
  assert.equal(
    classify(raw + " was interesting", true, "Natural", [], personal),
    undefined,
  )
  for (const mode of ["Off", "VoiceDeck prefix"])
    assert.equal(classify(raw, true, mode, [], personal), undefined)
  for (const text of [phrase, action + " slide"])
    for (const notes of [[text], ["", text]])
      assert.match(commandCheck(raw, "Natural", notes, personal), /notes/)
  assert.match(
    commandCheck(raw, "Natural", [], personal),
    new RegExp("Recognized " + action + " slide", "i"),
  )
}
for (const word of [
  "next",
  "back",
  "previous",
  "advance",
  "questions",
  "cancel",
  "slide",
  "pause",
  "stop",
  "please",
  "never",
  "seven",
  "grievously not",
  "last slide",
])
  assert.equal(alternativePhrase(word), "")
assert.equal(
  classify("first light", true, "Natural", [], personal, "FIRST SLIDE")?.action,
  "first",
)
console.log(
  "All four personal directions, including single-word results and script guards, passed",
)
const saved = JSON.stringify(personal)
assert.deepEqual(parseAlternatives(saved), personal)
for (const bad of [
  null,
  "",
  "{",
  "[]x",
  "null",
  "{}",
  "[null]",
  JSON.stringify([...personal, personal[0]]),
  JSON.stringify([{ action: "questions", phrase: "test mode" }]),
  JSON.stringify([{ action: "next", phrase: "last slide" }]),
  JSON.stringify([{ action: "previous", phrase: "stop" }]),
])
  assert.equal(parseAlternatives(bad), null)
console.log("Saved phrases validate before activation")

for (const phrase of commands) {
  const detect = (isolated, final = true) =>
    classify(phrase, final, "Natural", [], [], "", isolated)
  assert.equal(detect(false), undefined, "Missing pause around " + phrase)
  assert.equal(detect(false, false), "pending")
  assert.deepEqual(detect(true), classify(phrase, true, "Natural", []))
  assert.equal(
    classify(phrase, true, "Natural", [phrase], [], "", true),
    undefined,
  )
}
const pauseAlternatives = [{ phrase: "next night", action: "next" }]
assert.equal(
  classify("next night", true, "Natural", [], pauseAlternatives, "", false),
  undefined,
)
assert.equal(
  classify("next night", true, "Natural", [], pauseAlternatives, "", true)
    ?.action,
  "next",
)
assert.equal(
  classify("next leg", true, "Natural", [], [], "NEXT SLIDE", false),
  undefined,
)
assert.equal(
  classify("VoiceDeck next slide", true, "VoiceDeck prefix", [], [], "", false)
    ?.action,
  "next",
)
assert.match(commandCheck("next slide", "Natural", [], [], "", false), /pause/i)
assert.equal(
  classify("first page", true, "Natural", [], [], "", true)?.action,
  "first",
)
assert.equal(classify("first page", false, "Natural", []), "pending")
for (const words of ["first page", "first slide"])
  assert.equal(
    classify("first page", true, "Natural", ["", words], [], "", true),
    undefined,
  )
for (const phrase of [
  "We are currently on the first page of the deck",
  "don't go to the first page",
  "next night",
  "first light",
])
  assert.equal(classify(phrase, true, "Natural", [], [], "", true), undefined)
console.log(
  "Pause checks for all 16 commands, notes, personal phrases and prefix passed",
)

// The model sometimes hears "first line" as "FIRST SLIGHT" even with
// perfect pauses. An unverified homophone must not override the audio.
for (const direction of ["first", "last", "previous", "next"]) {
  const heard = direction + " slight"
  const cue = direction + " slide"
  assert.equal(classify(heard, true, "Natural", [], [], "", true), undefined)
  assert.equal(
    classify(heard, true, "Natural", [], [], cue, true)?.action,
    direction,
  )
  assert.equal(
    classify(heard, true, "Natural", [heard], [], cue, true),
    undefined,
  )
}

const savedPage = [{ phrase: "first page", action: "previous" }]
assert.deepEqual(parseAlternatives(JSON.stringify(savedPage)), savedPage)
assert.equal(
  classify("first page", true, "Natural", [], savedPage, "", true)?.action,
  "previous",
)
assert.equal(
  classify("first page", true, "Natural", [], [], "", false),
  undefined,
)
assert.equal(
  classify("first page", true, "VoiceDeck prefix", [], [], "", true),
  undefined,
)
assert.equal(classify("first page", true, "Off", [], [], "", true), undefined)
assert.equal(
  classify("VoiceDeck first page", true, "VoiceDeck prefix", [], [], "", false)
    ?.action,
  "first",
)
