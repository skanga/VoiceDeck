export type Mode = "Natural" | "VoiceDeck prefix" | "Off"
const phrases = {
  next: ["next slide", "go to the next slide", "go to next slide"],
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
  "last slight",
  "previous slight",
  ...aliases.keys(),
  "go to slide",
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
  const body = normalized
    .replace(/^voice ?deck(?: |$)/, "")
    .replace(/^please /, "")
    .replace(/ please$/, "")
  const phrase = canonical(body)
  const command = parse(phrase)
  if (
    !final &&
    (!body ||
      command ||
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
