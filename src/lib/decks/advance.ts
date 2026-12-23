// Evidence is separate from the fuzzy cursor. Only final decoder output counts.
export const policy = { minimum: 8, coverage: 0.8, ending: 4, delay: 1500 }

function same(a: string, b: string) {
  if (a === b) return true
  // Allow one spelling error in longer words, never short substitutions.
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1)
    return false
  let i = 0
  while (a[i] === b[i]) i++
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  )
}

export class Evidence {
  private at = 0
  private count = 0
  private tail = 0
  private previous = ""
  private finished = false
  private words: string[]
  constructor(words: string[]) {
    this.words = words
  }
  confirm(text: string) {
    const heard = text.toLowerCase().match(/[a-z0-9]+/g) ?? []
    if (
      this.finished ||
      this.words.length < policy.minimum ||
      !heard.length ||
      text === this.previous
    )
      return false
    this.previous = text
    // Match in order, allowing small omissions and split compounds such as
    // "power point". Never give skipped words credit for a cursor jump.
    for (let i = 0; i < heard.length; i++) {
      let found = false
      for (let j = this.at; j < Math.min(this.at + 5, this.words.length); j++) {
        const word = this.words[j]
        let part = heard[i]
        let end = i
        while (
          !same(part, word) &&
          end + 1 < heard.length &&
          part.length < word.length &&
          end < i + 4
        )
          part += heard[++end]
        if (!same(part, word)) continue
        this.tail = j === this.at ? this.tail + 1 : 1
        this.at = j + 1
        this.count++
        i = end
        found = true
        break
      }
      if (!found) this.tail = 0
    }
    if (this.at !== this.words.length) return false
    this.finished = true
    return (
      this.count >= Math.ceil(policy.coverage * this.words.length) &&
      this.tail >= policy.ending
    )
  }
}
