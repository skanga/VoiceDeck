// Only confirmed decoder output counts. For continuous speech, require a
// stable ending AND independent evidence that the next note has begun.
export const policy = {
  longNote: 8,
  // Only the shortest cues lack enough closing words to recover a clipped start.
  recoverableCue: 6,
  coverage: 0.8,
  ending: 4,
  delay: 600,
  recoveryCoverage: 0.55,
  recoveryEnding: 3,
  recoveryMinimum: 7,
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
function align(words: string[], heard: string[], start = 0) {
  let at = 0,
    count = 0,
    tail = 0,
    end = start,
    anchor = false,
    first = -1
  for (let i = start; i < heard.length && at < words.length; i++) {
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
      if (first < 0) first = j
      if (part === word && word.length >= 4) anchor = true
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
  return { at, count, tail, end, anchor, first }
}

export class Evidence {
  private words: string[]
  private next: string[]
  private finals: string[] = []
  private partial: string[] = []
  private previous: string[] = []
  private offset = 0
  private stable = 0
  private boundary = 0
  private deadline = 0
  private quiet = false
  private awaitOpening = false
  // Voice activity can precede the next transcript. Withdraw the timer,
  // keeping the warning and requiring a corroborated crossing to rearm.
  resumeSpeech() {
    this.quiet = false
    if (!this.armed || this.continuous) return false
    this.deadline = 0
    this.awaitOpening = true
    return true
  }
  setQuiet(value: boolean) {
    this.quiet = value
  }
  private previewCut = -1
  private previewStart = 0
  get previewing() {
    return this.previewCut >= 0 && !this.blocked
  }
  remaining(now: number) {
    return Math.max(0, this.deadline - now)
  }
  private blocked = false
  private start = 0
  constructor(words: string[], next: string[] = []) {
    this.words = words
    this.next = next
  }
  seek(start: number) {
    this.start = start
  }
  get armed() {
    return this.deadline > 0
  }
  get continuous() {
    return (
      this.boundary > 0 &&
      this.boundary < this.finals.length + this.partial.length
    )
  }
  cancel() {
    this.deadline = 0
    this.blocked = true
  }
  // Carry the unconsumed prefix, even across a decoder endpoint or a slow paint.
  advance(words: string[], next: string[]) {
    const gate = new Evidence(words, next)
    gate.finals = this.finals.slice(this.boundary)
    gate.offset = this.offset + Math.max(0, this.boundary - this.finals.length)
    gate.partial = this.partial.slice(
      Math.max(0, this.boundary - this.finals.length),
    )
    gate.previous = this.previous.slice(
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
    this.previous = final ? [] : this.partial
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
  private inspectCue(heard: string[], cursor: number, position: number) {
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
    const exact = endOf(target, 0)
    let cut = exact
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
    const matched = cut > 0 && this.start === 0
    const completed =
      matched && cut === heard.length && cut === this.finals.length
    const paused = this.quiet && cut === heard.length && this.words.length >= 3
    const opening = heard.slice(cut, cut + 3).join("")
    const next = this.next.join("")
    const prefix = next.slice(0, 5)
    const crossing =
      this.stable >= cut &&
      ((prefix.length === 5 &&
        opening.startsWith(prefix) &&
        (opening.startsWith(this.next[0]) || next.startsWith(opening))) ||
        (next.length > 0 &&
          next.length < 5 &&
          opening === next &&
          this.stable === heard.length))
    return {
      cursor,
      position,
      completed,
      cut,
      preview: matched ? cut : -1,
      eligible:
        matched &&
        (crossing ||
          (!this.awaitOpening && (paused || (exact > 0 && completed)))),
    }
  }
  inspect() {
    const heard = this.finals.concat(this.partial)
    const remaining = this.words.slice(this.start)
    const match = align(remaining, heard)
    const confirmed = align(remaining, heard.slice(0, this.stable))
    if (this.words.length > 0 && this.words.length < policy.longNote)
      return this.inspectCue(
        heard,
        this.start + match.at - 1,
        this.start + confirmed.at - 1,
      )
    const enough = (confirmed: ReturnType<typeof align>) =>
      this.words.length >= policy.longNote &&
      confirmed.at + this.start === this.words.length &&
      confirmed.count >= Math.ceil(policy.coverage * this.words.length) &&
      confirmed.tail >= policy.ending
    // Continuous recovery needs next-slide evidence. The pause path below
    // also requires higher coverage and no trailing speech.
    const recoverable = (m: ReturnType<typeof align>) =>
      this.words.length >= policy.longNote &&
      m.at + this.start === this.words.length &&
      m.count >=
        Math.max(
          policy.recoveryMinimum,
          Math.ceil(this.words.length * policy.recoveryCoverage),
        ) &&
      m.tail >= policy.recoveryEnding &&
      m.anchor
    const ending = enough(confirmed)
    // The decoder can retain its last word as a partial throughout a pause.
    // Only use an actual quiet microphone and a match ending at the last token.
    // One substituted final word is different from stopping one word early.
    // Require a spoken token, strong coverage and a contiguous lead-in.
    const substitution =
      this.words.length >= policy.longNote &&
      match.at === this.words.length - 1 &&
      match.count >= Math.ceil(this.words.length * 0.85) &&
      match.end + 1 === heard.length &&
      this.words[match.at].length >= 5 &&
      heard[match.end].length === this.words[match.at].length &&
      heard[match.end].slice(0, 3) === this.words[match.at].slice(0, 3) &&
      align(remaining, heard.slice(0, match.end)).tail >= 4
    const paused =
      this.quiet &&
      match.end === heard.length &&
      recoverable(match) &&
      match.count * 3 > this.words.length * 2
    const silentEnd = paused || (this.quiet && substitution)
    const cut = silentEnd ? heard.length : confirmed.end
    const completed = cut === heard.length && cut === this.finals.length
    const opening = align(
      this.next.slice(0, 6),
      heard.slice(0, Math.min(this.stable, cut + 8)),
      cut,
    )
    // Confirm a distinctive opening before waiting for a third complete
    // word. Require a stable first word and agreement with the next prefix,
    // or a long second word with corroborating sounds from the first.
    const [first = "", second = ""] = this.next
    const after = heard.slice(cut, cut + 3)
    const firstMatch =
      first.length >= 5 &&
      after[0] === first &&
      this.stable > cut &&
      !!after[1] &&
      second.startsWith(after[1]) &&
      (after[1].length >= 2 || /^[^aeiou]{3,}$/.test(second))
    const secondMatch =
      first.length >= 4 &&
      second.length >= 8 &&
      [1, 2].some(i => {
        const lead = after.slice(0, i).join("")
        const fragment = after[i] ?? ""
        if (this.stable < cut + i || !second.startsWith(fragment)) return false
        // A split first word needs a substantial overlap in both words.
        if (i === 2)
          return (
            lead.endsWith(first.slice(-4)) &&
            Math.abs(lead.length - first.length) <= 1 &&
            fragment.length >= 7
          )
        return (
          fragment === second &&
          (lead === first ||
            lead.endsWith(first.slice(-3)) ||
            (lead.length >= 4 &&
              Math.abs(lead.length - first.length) <= 1 &&
              lead.startsWith(first.slice(0, 2))))
        )
      })
    const crossing =
      opening.first >= 0 &&
      opening.first <= 1 &&
      opening.anchor &&
      opening.count >= 2 &&
      opening.end - cut <= opening.count + 3
    const lead = after[0] ?? ""
    const prior = this.previous[cut - this.finals.length] ?? ""
    // A distinctive first word can finish across two decoder updates.
    const growing =
      first.length >= 5 &&
      lead === first &&
      !this.words.includes(first) &&
      prior.length >= 3 &&
      prior.length < first.length &&
      first.startsWith(prior) &&
      after.length === 1
    const splitLead =
      first.length >= 5 &&
      !!after[1] &&
      lead + after[1] === first &&
      this.stable > cut &&
      (after[2]?.length ?? 0) >= 3 &&
      second.startsWith(after[2])
    const skippedOpening =
      ending &&
      this.stable > cut &&
      !!after[1] &&
      after[1].length >= 4 &&
      this.next
        .slice(1, 9)
        .some(
          (word, i) =>
            word === lead &&
            word.length >= 4 &&
            this.next[i + 2]?.startsWith(after[1]) &&
            !this.words.includes(this.next[i + 2]),
        )
    const corroborated =
      firstMatch ||
      secondMatch ||
      splitLead ||
      growing ||
      (crossing && opening.first === 0 && after[0] === first)
    return {
      preview: substitution
        ? heard.length
        : (enough(match) || recoverable(match)) && heard.length - match.end <= 8
          ? match.end
          : -1,
      completed,
      cursor: this.start + match.at - 1,
      position: this.start + confirmed.at - 1,
      cut,
      eligible:
        (silentEnd && !this.awaitOpening) ||
        (ending &&
          ((completed && !this.awaitOpening) || crossing || skippedOpening)) ||
        ((ending || recoverable(confirmed)) && corroborated),
    }
  }
  evaluate(now: number, ready: boolean) {
    const result = this.inspect()
    // Overlap the presenter's cancellation window with decoder confirmation.
    // A tentative match only starts the warning. It cannot schedule a move.
    const preview = ready && !this.blocked ? result.preview : -1
    if (preview !== this.previewCut) {
      this.previewCut = preview
      this.previewStart = now
    }
    if (!ready || !result.eligible || this.blocked) {
      if (this.armed) this.cancel()
      return result
    }
    if (!this.armed) {
      this.boundary = result.cut
      this.deadline =
        (result.cut === preview ? this.previewStart : now) + policy.delay
    } else if (result.cut !== this.boundary) this.cancel()
    return result
  }
  commit(now: number, ready: boolean) {
    if (!this.armed || now < this.deadline) return false
    const check = this.inspect()
    this.cancel()
    return ready && check.eligible && check.cut === this.boundary
  }
}
