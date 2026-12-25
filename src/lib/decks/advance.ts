// The underline and Auto share one word alignment. Once the last word
// is in place the presenter gets a full cancellation window.
export const policy = {
  longNote: 8,
  recoverableCue: 6,
  delay: 600,
}

function same(a: string, b: string) {
  if (a === b) return true
  // Inflections sometimes lose the final d or s. Don't fuzzy-match short words.
  if (a.length >= 4 && (a + "d" === b || a + "s" === b)) return true
  // Vowels in long technical terms can vary while consonants stay intact.
  if (
    b.length >= 12 &&
    Math.abs(a.length - b.length) <= 1 &&
    a.slice(0, 4) === b.slice(0, 4) &&
    a.replace(/[aeiou]/g, "") === b.replace(/[aeiou]/g, "")
  )
    return true
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1)
    return false
  let i = 0
  while (a[i] === b[i]) i++
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  )
}

function split(text: string) {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

// Bounded lookahead keeps skips local. Count each reference word at most
// once, including when a spoken compound arrives as two or more tokens.
function align(words: string[], heard: string[]) {
  let at = 0,
    count = 0,
    tail = 0,
    end = 0
  for (let i = 0; i < heard.length && at < words.length; i++) {
    let found = false
    // Resynchronize after an omitted introduction only on two whole
    // words. Prefer the earliest occurrence when a phrase repeats.
    if (
      !count &&
      words.length >= 12 &&
      heard[i].length >= 4 &&
      heard[i + 1]?.length >= 4
    ) {
      for (let k = 0; k <= 8; k++) {
        if (words[k] === heard[i] && words[k + 1] === heard[i + 1]) {
          at = k
          break
        }
      }
    }
    for (let j = at; j < Math.min(at + 5, words.length); j++) {
      const word = words[j]
      let part = heard[i],
        last = i
      while (
        !same(part, word) &&
        last + 1 < heard.length &&
        part.length < word.length &&
        last < i + 4
      )
        part += heard[++last]
      // A split compound can duplicate the next word's initial consonant.
      const overlap =
        word.length >= 3 &&
        heard[i] === word + words[j + 1]?.[0] &&
        heard[i + 1] === words[j + 1]
      const spelled =
        word.length >= 3 &&
        word.length <= 6 &&
        part.length === word.length &&
        last - i + 1 === word.length &&
        [...part].filter((c, k) => c !== word[k]).length <= 1
      if (!same(part, word) && !overlap && !spelled) continue
      tail = j === at ? tail + 1 : 1
      at = j + 1
      count++
      end = last + 1
      i = last
      found = true
      break
    }
    if (!found) tail = 0
  }
  return { at, count, tail, end }
}

export class Evidence {
  private words: string[]
  private finals: string[] = []
  private partial: string[] = []
  private offset = 0
  private stable = 0
  private boundary = 0
  private deadline = 0
  private quiet = false
  setQuiet(value: boolean) {
    this.quiet = value
  }
  // A correction or a temporarily unavailable frame can recover. Only
  // an explicit Cancel holds the slide until navigation or a new seek.
  disarm() {
    this.deadline = 0
  }
  remaining(now: number) {
    return Math.max(0, this.deadline - now)
  }
  private blocked = false
  private start = 0
  constructor(words: string[]) {
    this.words = words
  }
  seek(start: number) {
    this.start = start
  }
  get armed() {
    return this.deadline > 0
  }
  cancel() {
    this.deadline = 0
    this.blocked = true
  }
  // Carry the unconsumed prefix, even across a decoder endpoint or a slow paint.
  advance(words: string[]) {
    const gate = new Evidence(words)
    gate.finals = this.finals.slice(this.boundary)
    gate.offset = this.offset + Math.max(0, this.boundary - this.finals.length)
    gate.partial = this.partial.slice(
      Math.max(0, this.boundary - this.finals.length),
    )
    gate.stable = Math.max(0, this.stable - this.boundary)
    return gate
  }
  update(text: string, final: boolean) {
    const tokens = split(text).slice(this.offset)
    // Bound memory during extended off-script speech and require a manual reset.
    if (this.finals.length + tokens.length > 3 * this.words.length + 64) {
      this.cancel()
      return
    }
    if (final) {
      this.finals.push(...tokens)
      this.offset = 0
      this.partial = []
      this.stable = this.finals.length
    } else {
      // A trailing fragment can still grow. Only seal words before it that
      // persisted through a distinct, longer decoding hypothesis.
      let common = 0
      while (
        common < tokens.length - 1 &&
        this.partial[common] === tokens[common]
      )
        common++
      this.stable = this.finals.length + common
      this.partial = tokens
    }
  }
  // Measure the cut in decoder tokens. A compound such as "every one"
  // can use two tokens, both of which must be retired on the next slide.
  private cueEnd(heard: string[]) {
    if (!this.words.length) return 0
    const target = this.words.join("")
    const endOf = (text: string, from: number) => {
      let prefix = ""
      for (let i = from; i < heard.length; i++) {
        prefix += heard[i]
        if (prefix === text) return i + 1
        if (!text.startsWith(prefix)) break
      }
      return 0
    }
    let cut = endOf(target, 0)
    // Tolerate up to two opening errors. Require at least four
    // consecutive literal closing words, including a distinctive word.
    if (
      !cut &&
      this.words.length >= policy.recoverableCue &&
      !endOf(target, 1) &&
      !endOf(target, 2)
    ) {
      const tail = this.words.slice(2)
      if (tail.some(w => w.length >= 5)) {
        for (let i = 2; i <= 4; i++) {
          cut = endOf(tail.join(""), i)
          if (cut) break
        }
      }
    }
    return cut
  }
  inspect() {
    const heard = this.finals.concat(this.partial)
    const remaining = this.words.slice(this.start)
    const match = align(remaining, heard)
    const confirmed = align(remaining, heard.slice(0, this.stable))
    const cue =
      !this.start && this.words.length < policy.longNote
        ? this.cueEnd(heard)
        : 0
    // No coverage quota, pause or next-slide phrase is needed. A seek
    // alone never completes a note. At least one word must be spoken.
    const reached = match.end > 0 && match.at === remaining.length
    // Keep the pause fallback for a misheard last word after an unusually
    // strong lead-in. Stopping one word early must never trigger it.
    const substitution =
      this.words.length >= policy.longNote &&
      match.at === this.words.length - 1 &&
      match.count >= Math.ceil(this.words.length * 0.85) &&
      match.end + 1 === heard.length &&
      this.words[match.at].length >= 5 &&
      heard[match.end].length === this.words[match.at].length &&
      heard[match.end].slice(0, 3) === this.words[match.at].slice(0, 3) &&
      align(remaining, heard.slice(0, match.end)).tail >= 4
    const cut =
      cue ||
      (reached ? match.end : this.quiet && substitution ? heard.length : 0)
    return {
      cursor: cue ? this.words.length - 1 : this.start + match.at - 1,
      position: this.start + confirmed.at - 1,
      cut,
      eligible: cut > 0,
    }
  }
  evaluate(now: number, ready: boolean) {
    const result = this.inspect()
    if (!ready || !result.eligible || this.blocked) this.disarm()
    else if (!this.armed) this.deadline = now + policy.delay
    return result
  }
  commit(now: number, ready: boolean) {
    if (!this.armed || now < this.deadline) return false
    this.disarm()
    if (!ready || this.blocked) return false
    // The decoder may have revised word breaks or started the next note
    // during the countdown. Consume exactly the current ending.
    const check = this.inspect()
    if (!check.eligible) return false
    this.boundary = check.cut
    this.blocked = true
    return true
  }
}
