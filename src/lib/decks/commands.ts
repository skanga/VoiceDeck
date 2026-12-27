export type Mode = "Natural" | "VoiceDeck prefix" | "Off"
export const directions = ["next", "previous", "first", "last"] as const
export type Direction = (typeof directions)[number]
export type Alternative = { phrase: string; action: Direction }

export function slideLabel(action: Direction) {
  return action[0].toUpperCase() + action.slice(1) + " slide"
}

const phrases = {
  next: [
    "next slide",
    "advance slide",
    "advance one slide",
    "move forward one slide",
    "go to the next slide",
    "go to next slide",
  ],
  previous: ["previous slide", "go to the previous slide", "go back a slide"],
  first: ["first slide", "go to the first slide", "go to first slide"],
  last: ["last slide", "go to the last slide", "go to last slide"],
  back: ["return to where we were", "take me back to where we were"],
  hold: ["hold this slide", "stay on this slide"],
  cancel: ["cancel advance", "cancel the advance"],
  on: ["auto advance on", "turn on auto advance"],
  off: ["auto advance off", "turn off auto advance"],
  pause: ["pause scrolling", "pause the scrolling"],
  resume: ["resume scrolling", "resume the scrolling"],
  questions: [
    "lets take some questions",
    "lets take questions",
    "start q and a",
    "start q a",
  ],
  present: [
    "lets resume the presentation",
    "resume the presentation",
    "end q and a",
    "end q a",
  ],
}
type Action = keyof typeof phrases
export type Command =
  | { action: Action }
  | { action: "goto" | "forward" | "rewind"; count: number }
const aliases = new Map<string, Action>()
for (const key of Object.keys(phrases) as Action[])
  for (const phrase of phrases[key]) aliases.set(phrase, key)

const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  )
const tens =
  "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ")
function number(text: string): number {
  if (/^[1-9]\d{0,3}$/.test(text)) return Number(text)
  const parts = text.split(" ")
  let result = 0
  if (parts[1] === "hundred") {
    const n = small.indexOf(parts[0])
    if (n < 1 || n > 9) return 0
    result = n * 100
    parts.splice(0, 2)
    if (!parts.length) return result
    if (parts[0] === "and") parts.shift()
  }
  const unit = small.indexOf(parts[parts.length - 1] ?? "")
  const ten = tens.indexOf(parts[0])
  if (parts.length === 1 && unit > 0) return result + unit
  if (ten >= 2 && parts.length === 1) return result + ten * 10
  if (ten >= 2 && parts.length === 2 && unit > 0 && unit < 10)
    return result + ten * 10 + unit
  return 0
}
function parse(text: string): Command | undefined {
  const action = aliases.get(text)
  if (action) return { action }
  const absolute = /^go to slide (.+)$/.exec(text)
  const relative = /^(go back|skip ahead) (.+) slides?$/.exec(text)
  const count = number(absolute?.[1] ?? relative?.[2] ?? "")
  if (count)
    return {
      action: absolute
        ? "goto"
        : relative?.[1] === "go back"
          ? "rewind"
          : "forward",
      count,
    }
}
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}
// The English model sometimes substitutes these words on isolated cues.
// Apply only to whole instructions and preserve literal script matches.
function canonical(text: string) {
  return text
    .replace(/^(next|previous|first|last) slight$/, "$1 slide")
    .replace(/^go to slight /, "go to slide ")
    .replace(/^keep ahead /, "skip ahead ")
    .replace(/^hold a slide$/, "hold this slide")
    .replace(/^pascoling$/, "pause scrolling")
    .replace(/^counsel advance$/, "cancel advance")
    .replace(/^ought to advance (on|off)$/, "auto advance $1")
}
const starts = [
  "keep ahead",
  "hold a slide",
  "counsel advance",
  "pascoling",
  "ought to advance",
  "next slight",
  "first slight",
  "first page",
  "last slight",
  "previous slight",
  ...aliases.keys(),
  "go to slide",
  "go to slight",
  "go back",
  "skip ahead",
  "please",
  "voice deck",
  "voicedeck",
]
// Only a complete utterance can execute. A revision of an interim candidate
// goes back to the reader in full, exactly as the decoder delivered it.
export function classify(
  raw: string,
  final: boolean,
  mode: Mode,
  scripts: string[],
  alternatives: readonly Alternative[] = [],
  cue = "",
  boundary?: boolean,
): Command | "pending" | undefined {
  if (mode === "Off") return
  if (/[-−]\d/.test(raw)) return
  const normalized = normalize(raw)
  if (!normalized) return
  const wake = /^voice ?deck(?: |$)/.test(normalized)
  if (
    !wake &&
    mode !== "Natural" &&
    !"voice deck".startsWith(normalized) &&
    !"voicedeck".startsWith(normalized)
  )
    return
  if (final && !wake && boundary === false) return
  // The decoder sometimes joins an instruction to the note. Require an
  // exact stretch of the current script, never an arbitrary spoken prefix.
  const joined =
    mode === "Natural" &&
    scripts[0] &&
    /^(.+?) (next sli(?:d(?:e)?|g(?:h(?:t)?)?)?(?: please)?)$/.exec(normalized)
  const prefix = joined && joined[1]
  const attached =
    prefix &&
    prefix.split(" ").length >= 3 &&
    !/\b(?:no|not|never|dont|cannot|cant|on|in|the|about|say|saying|to|our|this|that|your|my|a)$/.test(
      prefix,
    ) &&
    (" " + normalize(scripts[0]) + " ").includes(" " + prefix + " ")
  const body = (attached && joined ? joined[2] : normalized)
    .replace(/^voice ?deck(?: |$)/, "")
    .replace(/^please /, "")
    .replace(/ please$/, "")
  // A spotter hit only corroborates a two-word direction. Require the
  // same direction and preserve both readings for the note guard below.
  const direction =
    /^(?:voice ?deck )?(next|previous|first|last) ([a-z]+)$/.exec(normalized)
  const possible =
    direction && !/^(no|not|never|stop|cancel|dont|please)$/.test(direction[2])
  // "First line" can also decode as "first slight". With microphone
  // evidence available, require the keyword model to confirm "slide".
  if (
    final &&
    boundary &&
    !wake &&
    direction?.[2] === "slight" &&
    normalize(cue) !== direction[1] + " slide"
  )
    return
  const custom =
    mode === "Natural" && alternatives.find(p => p.phrase === normalized)
  // Keep existing personal bindings valid. Only an isolated request or
  // an explicit wake phrase turns "first page" into a navigation command.
  const phrase =
    body === "first page" && !custom && (boundary || wake)
      ? "first slide"
      : final && possible && normalize(cue) === direction[1] + " slide"
        ? normalize(cue)
        : canonical(body)
  const command: Command | undefined =
    parse(phrase) ?? (custom ? { action: custom.action } : undefined)
  if (
    !final &&
    (!body ||
      possible ||
      command ||
      (mode === "Natural" &&
        alternatives.some(p => p.phrase.startsWith(normalized))) ||
      starts.some(
        p =>
          p.startsWith(body) ||
          (body.startsWith(p + " ") &&
            "please".startsWith(body.slice(p.length + 1))),
      ) ||
      /^(?:go to slide|go back|skip ahead|keep ahead) /.test(body))
  )
    return "pending"
  if (!command || (!wake && mode !== "Natural")) return
  if (
    !wake &&
    scripts.some(text => {
      const script = " " + normalize(text) + " "
      return [
        body,
        phrase,
        ...(custom ? [normalized, custom.action + " slide"] : []),
        ...("count" in command
          ? [
              command.action === "goto"
                ? "go to slide " + command.count
                : (command.action === "forward" ? "skip ahead " : "go back ") +
                  command.count +
                  " slide" +
                  (command.count === 1 ? "" : "s"),
            ]
          : []),
      ].some(p => script.includes(" " + p + " "))
    })
  )
    return
  return command
}

export function destination(
  command: Command,
  index: number,
  slides: { source: number }[],
) {
  switch (command.action) {
    case "first":
      return 0
    case "last":
      return slides.length - 1
    case "previous":
      return index - 1
    case "next":
      return index + 1
    case "forward":
      return index + command.count
    case "rewind":
      return index - command.count
    case "goto":
      return slides.findIndex(s => s.source + 1 === command.count)
    default:
      return -1
  }
}

// A single misheard word can stand for a whole phrase. Keep short words,
// numbers and the vocabulary of built-in commands out of that shortcut.
export function alternativePhrase(raw: string) {
  const phrase = normalize(raw)
  if (
    phrase.length > 48 ||
    !/^[a-z]+(?: [a-z]+){0,4}$/.test(phrase) ||
    /\b(?:dont|not|never|no|cancel|stop|voice|voicedeck)\b/.test(phrase) ||
    (!phrase.includes(" ") &&
      (phrase.length < 6 ||
        number(phrase) ||
        starts.some(p => p.split(" ").includes(phrase)))) ||
    classify(phrase, true, "Natural", [])
  )
    return ""
  return phrase
}

// Saved choices are opt-in. Reject malformed or conflicting bindings before
// they can steer a presentation, including newly reserved built-in phrases.
export function parseAlternatives(json: string | null): Alternative[] | null {
  if (json === null) return null
  let entries
  try {
    entries = JSON.parse(json)
  } catch {
    return null
  }
  if (!Array.isArray(entries)) return null
  const result: Alternative[] = []
  for (const entry of entries) {
    if (
      !entry ||
      !directions.includes(entry.action) ||
      typeof entry.phrase !== "string" ||
      !entry.phrase ||
      alternativePhrase(entry.phrase) !== entry.phrase ||
      result.some(p => p.phrase === entry.phrase)
    )
      return null
    result.push({ phrase: entry.phrase, action: entry.action })
  }
  return result
}

export function commandCheck(
  raw: string,
  mode: Mode,
  scripts: string[],
  alternatives: readonly Alternative[],
  cue = "",
  boundary?: boolean,
) {
  if (mode === "Off") return "Voice commands are off."
  const found = classify(raw, true, mode, scripts, alternatives, cue, boundary)
  if (found && found !== "pending") {
    const direction = directions.find(d => d === found.action)
    if (direction) return "Recognized " + slideLabel(direction) + "."
    return (
      "Recognized command · " +
      found.action +
      ("count" in found ? " " + found.count : "")
    )
  }
  if (mode === "VoiceDeck prefix" && !/^voice ?deck /.test(normalize(raw)))
    return "Say VoiceDeck before the command."
  if (
    boundary === false &&
    classify(raw, true, mode, scripts, alternatives, cue, true)
  )
    return "Pause before and after the command."
  if (classify(raw, true, mode, [], alternatives, cue, boundary))
    return "This phrase appears in the notes. Say VoiceDeck before it."
  const first = normalize(raw).split(" ")[0]
  const direction = directions.find(d => d === first)
  if (direction) {
    const retry =
      direction === "next"
        ? "advance one slide"
        : "go to the " + direction + " slide"
    return "No command matched. Try “" + retry + "”."
  }
  return "No command matched."
}
