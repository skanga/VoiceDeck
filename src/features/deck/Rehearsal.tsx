import {
  destination,
  classify,
  commandCheck,
  alternativePhrase,
  directions,
  parseAlternatives,
  slideLabel,
  type Alternative,
  type Direction,
  type Command,
  type Mode,
} from "../../lib/decks/commands"
import { Evidence, policy } from "../../lib/decks/advance"
import type { Reading } from "../../lib/decks/saved"
import { AudienceLink, type AudienceState } from "./AudienceLink"
import {
  useCallback,
  useImperativeHandle,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { Frames } from "../../lib/decks/frames"
import { OfflineRecognizer } from "../../lib/offline"
import { tokenize } from "../../lib/word-tokenizer"
import { computeSpeechRecognitionTokenIndex as match } from "../../lib/speech-matcher"
import { Preview } from "./Preview"
import "./rehearsal.scss"

type Bookmark = {
  index: number
  cursor: number
  confirmed: number
  automatic: boolean
  held: boolean
  paused: boolean
}
type Slide = { source: number; page: number; text: string; failed: boolean }
type Props = {
  launch: RefObject<((share: boolean) => void) | null>
  initial: Reading
  progress: (reading: Reading) => void
  storageWarning: string
  slides: Slide[]
  frames: Frames
  selected: number
  exit: (source: number) => void
}
function wordsOf(text: string) {
  return tokenize(text)
    .filter(t => t.type === "TOKEN")
    .map(t => t.value.toLowerCase())
}
const defaults = {
  Size: 44,
  Width: 66,
  Position: 50,
  Line: 38,
  Backdrop: 68,
  Brightness: 100,
  Shadow: 6,
}
const ranges = {
  Size: [20, 96],
  Width: [30, 100],
  Position: [0, 100],
  Line: [10, 80],
  Backdrop: [0, 100],
  Brightness: [40, 100],
  Shadow: [0, 16],
}

const alternativesKey = "voicedeck:slide-alternatives"

function storedAlternatives() {
  try {
    return parseAlternatives(localStorage.getItem(alternativesKey))
  } catch {
    return null
  }
}

function SlideAlternatives({
  phrases,
  suggestion,
  remember,
  change,
}: {
  phrases: Alternative[]
  suggestion: string
  remember: boolean
  change: (phrases: Alternative[], remember?: boolean) => void
}) {
  const [input, setInput] = useState("")
  const [action, setAction] = useState<Direction>("next")
  const phrase = suggestion || alternativePhrase(input)
  const added = phrases.find(p => p.phrase === phrase)
  function add() {
    if (!phrase || added) return
    change([...phrases, { action, phrase }])
    setInput("")
  }
  return (
    <div className="slide-alternatives">
      <strong>Slide command alternatives</strong>
      <div role="group" aria-label="Slide command">
        {directions.map(direction => (
          <button
            key={direction}
            type="button"
            aria-pressed={action === direction}
            onClick={() => setAction(direction)}
          >
            {slideLabel(direction).split(" ")[0]}
          </button>
        ))}
      </div>
      {suggestion ? (
        <button onClick={add}>
          Use “{suggestion}” for {slideLabel(action)}
        </button>
      ) : (
        <>
          <small>
            Enter the words shown after “Heard”. Saying them on their own can
            move the slides.
          </small>
          <form
            onSubmit={event => {
              event.preventDefault()
              add()
            }}
          >
            <input
              type="text"
              aria-label={"Alternative for " + slideLabel(action)}
              placeholder="Words VoiceDeck heard"
              autoComplete="off"
              maxLength={48}
              value={input}
              onChange={event => setInput(event.target.value)}
            />
            <button type="submit" disabled={!phrase || !!added}>
              Add phrase
            </button>
          </form>
          {input.trim() && (!phrase || added) && (
            <small role="status">
              {added
                ? "Already assigned to " + slideLabel(added.action) + "."
                : "Try 2–5 words or a distinctive word of at least 6 letters. Commands and negatives are reserved."}
            </small>
          )}
          <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={event => change(phrases, event.target.checked)}
            />
            Remember on this device
          </label>
          <small>
            {remember
              ? "Saved in this browser for other decks too. Uncheck to delete the saved list."
              : "This presentation only."}
          </small>
          {phrases.length > 0 && (
            <ul>
              {phrases.map(p => (
                <li key={p.phrase}>
                  <span>{slideLabel(p.action)}</span>
                  <button
                    onClick={() => change(phrases.filter(other => other !== p))}
                  >
                    Remove “{p.phrase}”
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function Timer() {
  const [start, setStart] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (start === null) return
    const id = setInterval(() => setNow(performance.now()), 250)
    return () => clearInterval(id)
  }, [start])
  const seconds = Math.floor(
    (elapsed + (start === null ? 0 : now - start)) / 1000,
  )
  return (
    <div className="clock">
      <output>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </output>
      <button
        onClick={() => {
          const time = performance.now()
          if (start === null) {
            setStart(time)
            setNow(time)
          } else {
            setElapsed(elapsed + time - start)
            setStart(null)
          }
        }}
      >
        {start === null ? "Start timer" : "Pause timer"}
      </button>
      <button
        aria-label="Reset timer"
        onClick={() => {
          setElapsed(0)
          setStart(null)
        }}
      >
        ↺
      </button>
    </div>
  )
}

export function Rehearsal({
  launch,
  slides,
  frames,
  selected,
  exit,
  initial,
  progress,
  storageWarning,
}: Props) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      slides.findIndex(s => s.source === selected),
    ),
  )
  const slide = slides[index]
  const tokens = useMemo(() => tokenize(slide.text), [slide.text])
  const scripted = tokens.some(t => t.type === "TOKEN")
  const [ready, setReady] = useState(-1)
  const [audience, setAudience] = useState<AudienceState>("off")
  const [link] = useState(() => new AudienceLink(setAudience))
  const visual = useRef<HTMLCanvasElement | null>(null)
  const painted = useCallback(
    (page: number, canvas: HTMLCanvasElement, image?: ImageData) => {
      visual.current = canvas
      setReady(page)
      link.frame(canvas, image)
    },
    [link],
  )
  const firstFrame = useRef(false)
  useLayoutEffect(() => link.close, [link])
  useLayoutEffect(() => {
    if (audience === "blocked" || audience === "disconnected")
      firstFrame.current = false
    if (
      firstFrame.current &&
      audience === "blank" &&
      ready === slide.page &&
      visual.current
    ) {
      firstFrame.current = false
      link.show(visual.current)
    }
  }, [audience, ready, slide.page, link])
  const sharing = audience === "live" || audience === "sending"
  const disconnected = audience === "blocked" || audience === "disconnected"
  const [retry, setRetry] = useState(0)
  const mic = useRef<OfflineRecognizer | null>(null)
  const [status, setStatus] = useState<
    "Start" | "Starting…" | "Pause" | "Resume" | "Retry"
  >("Start")
  const [error, setError] = useState("")
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Audience controls replace one another. If the focused button disappeared,
    // keep clicker key events inside the rehearsal without stealing input focus.
    if (!root.current?.contains(document.activeElement)) root.current?.focus()
  }, [audience])
  const confirmed = useRef(
    initial.source === slide.source ? initial.position : -1,
  )
  const [{ cursor }, move] = useState({ cursor: confirmed.current })
  const setCursor = (cursor: number) => move({ cursor })
  const [panel, showPanel] = useState<"Slides" | "Display" | null>(null)
  const [probe, setProbe] = useState<{
    text: string
    final: boolean
    cue?: string
    boundary?: boolean
  } | null>(null)
  const [stored] = useState(storedAlternatives)
  const [alternatives, setAlternatives] = useState<Alternative[]>(stored ?? [])
  const [remember, setRemember] = useState(stored !== null)
  const [saveError, setSaveError] = useState(false)
  function changeAlternatives(phrases: Alternative[], save = remember) {
    if (phrases !== alternatives) {
      // Discard speech captured before the presenter changed a binding.
      resetEvidence()
      mic.current?.resetStream()
      setAlternatives(phrases)
    }
    if (save || remember) {
      try {
        if (save) localStorage.setItem(alternativesKey, JSON.stringify(phrases))
        else localStorage.removeItem(alternativesKey)
        setRemember(save)
        setSaveError(false)
      } catch {
        setSaveError(true)
      }
    }
  }
  function testing(active: boolean) {
    notify("")
    lastAuto.current = -Infinity
    resetEvidence()
    mic.current?.resetStream()
    setProbe(active ? { text: "", final: false } : null)
  }
  function setPanel(next: typeof panel) {
    if (probe && next !== "Display") testing(false)
    showPanel(next)
  }
  const [style, setStyle] = useState({ ...defaults, ...initial.style })
  const [mirror, setMirror] = useState(initial.mirror ?? false)
  const [mode, setMode] = useState<Mode>(() => {
    try {
      const value = localStorage.getItem("voicedeck:commands")
      if (value === "VoiceDeck prefix" || value === "Off") return value
    } catch {
      /* Preferences are optional. */
    }
    return "Natural"
  })
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [qa, setQA] = useState<Bookmark | null>(null)
  const history = useRef<Bookmark | null>(null)
  const candidate = useRef(false)
  const lastAuto = useRef(-Infinity)
  const [feedback, setFeedback] = useState(false)
  const [notice, setNotice] = useState<{ text: string } | null>(null)
  function notify(text: string) {
    // Even an identical second instruction gets its own display time.
    setNotice(text ? { text } : null)
  }
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), feedback ? 4000 : 2000)
    return () => clearTimeout(id)
  }, [notice, feedback])
  const position = qa?.confirmed ?? confirmed.current
  const source = slides[qa?.index ?? index].source
  useEffect(() => {
    progress({ source, position, style, mirror })
  }, [source, position, style, mirror])
  const prompt = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [hidden, setHidden] = useState(false)
  const enabled = ready === slide.page && scripted

  const listeningAllowed = scripted || mode !== "Off"
  const followingNotes = scripted && !paused && !qa
  const [automatic, setAutomatic] = useState(true)
  const words = useMemo(() => wordsOf(slide.text), [slide.text])
  // Even a long note can start with a two-word command. Prime the encoder
  // before the first microphone frame and after each stream reset.
  const primeCue =
    mode !== "Off" ||
    !followingNotes ||
    !automatic ||
    words.length < policy.recoverableCue
  const [armed, setArmed] = useState(false)
  const wordIndices = useMemo(
    () => tokens.filter(t => t.type === "TOKEN").map(t => t.index),
    [tokens],
  )
  const following = slides[index + 1]?.text ?? ""
  const nextWords = useMemo(() => wordsOf(following), [following])
  const scripts = followingNotes ? [slide.text, following] : []
  const suggestion =
    probe?.final &&
    mode === "Natural" &&
    !classify(probe.text, true, mode, [], alternatives, probe.cue, true)
      ? alternativePhrase(probe.text)
      : ""
  const [initialGate] = useState(() => new Evidence(words))
  const evidence = useRef(initialGate)
  const pending = useRef<number | undefined>(undefined)
  const preloaded = useRef(false)
  const permitted =
    automatic &&
    !probe &&
    followingNotes &&
    !held &&
    enabled &&
    index + 1 < slides.length &&
    words.length > 0 &&
    (audience === "off" || audience === "live")
  const canAdvance = useRef(false)
  const sharingNow = useRef(false)
  // Automatic cuts and spoken commands keep the microphone stream open.
  // Manual navigation discards queued speech from the previous slide.
  function clearTimer() {
    clearTimeout(pending.current)
    pending.current = undefined
    setArmed(false)
  }
  function cancelAdvance() {
    setHeld(true)
    evidence.current.cancel()
    clearTimer()
  }
  function resetEvidence(pos = confirmed.current + 1) {
    candidate.current = false
    clearTimer()
    evidence.current = new Evidence(words)
    evidence.current.seek(wordIndices.filter(i => i < pos).length)
  }
  function safe() {
    return (
      !!mic.current &&
      !candidate.current &&
      canAdvance.current &&
      preloaded.current &&
      (!sharingNow.current || link.synchronized())
    )
  }
  function track() {
    const gate = evidence.current
    const result = gate.evaluate(performance.now(), safe())
    const position = wordIndices[result.position] ?? -1
    const cursor = wordIndices[result.cursor] ?? -1
    if (position >= 0) confirmed.current = position
    if (cursor >= 0) setCursor(cursor)
    if (!gate.armed) {
      if (pending.current !== undefined) clearTimer()
      return
    }
    if (pending.current !== undefined) return
    setArmed(true)
    const audio = mic.current
    pending.current = window.setTimeout(
      () => {
        if (gate !== evidence.current || mic.current !== audio) return
        clearTimer()
        if (!gate.commit(performance.now(), safe())) return
        lastAuto.current = performance.now()
        evidence.current = gate.advance(nextWords)
        confirmed.current = -1
        setCursor(-1)
        setReady(-1)
        setIndex(index + 1)
      },
      gate.remaining(performance.now()) + 5,
    )
  }
  useLayoutEffect(() => {
    sharingNow.current = audience === "live"
    canAdvance.current = permitted
    preloaded.current = false
    const controller = new AbortController()
    if (!listeningAllowed && mic.current) pause()
    if (mic.current) mic.current.shortCue = primeCue
    if (!permitted && evidence.current.armed) {
      evidence.current.disarm()
      clearTimer()
    }
    if (permitted) {
      frames
        .request(slides[index + 1].page, false, controller.signal)
        .then(() => {
          if (controller.signal.aborted) return
          preloaded.current = true
          if (mic.current) track()
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Next slide unavailable. Advance manually.")
        })
    }
    return () => {
      controller.abort()
      canAdvance.current = false
    }
  }, [index, permitted, audience, listeningAllowed, primeCue, frames])
  useLayoutEffect(() => {
    if (mic.current) listen(mic.current)
  })
  useLayoutEffect(() => () => clearTimeout(pending.current), [])
  function pause(message = "") {
    notify("")
    setProbe(null)
    resetEvidence()
    mic.current?.stop()
    mic.current = null
    setStatus(message ? "Retry" : "Resume")
    setError(message)
  }
  useImperativeHandle(launch, () => (share: boolean) => {
    if (listeningAllowed) startListening()
    if (share) {
      firstFrame.current = true
      link.open()
    }
  })
  function toggle() {
    if (mic.current) return pause()
    if (listeningAllowed && ready === slide.page) startListening()
  }
  function startListening() {
    setError("")
    setStatus("Starting…")
    const audio = new OfflineRecognizer(
      () => {
        if (mic.current === audio) setStatus("Pause")
      },
      reason => {
        if (mic.current === audio) pause(reason)
      },
    )
    audio.shortCue = primeCue
    mic.current = audio
    listen(audio)
    void audio.start(status === "Resume")
  }
  function bookmark(): Bookmark {
    return {
      index,
      cursor,
      confirmed: confirmed.current,
      automatic,
      held,
      paused,
    }
  }
  function restore(saved: Bookmark) {
    jump(saved.index)
    confirmed.current = saved.confirmed
    setCursor(saved.cursor)
    const target = tokenize(slides[saved.index].text)
    evidence.current.seek(
      target.filter(t => t.type === "TOKEN" && t.index <= saved.confirmed)
        .length,
    )
    setAutomatic(saved.automatic)
    setPaused(saved.paused)
    setHeld(saved.held)
  }
  function setAuto(value: boolean) {
    resetEvidence()
    mic.current?.resetStream()
    setHeld(false)
    setAutomatic(value)
  }
  function execute(command: Command) {
    const action = command.action
    if (
      action === "next" &&
      performance.now() - lastAuto.current < 2000 &&
      cursor < 0
    ) {
      // A late endpoint for the spoken next belongs to the automatic cut.
      if (feedback) notify("Auto already advanced this slide.")
      resetEvidence()
      mic.current?.resetStream()
      return
    }
    lastAuto.current = -Infinity
    switch (action) {
      case "questions":
        if (!qa) setQA(bookmark())
        break
      case "present":
        if (qa) {
          restore(qa)
          setQA(null)
          return
        }
        break
      case "pause":
      case "resume":
        if (!qa) setPaused(action === "pause")
        break
      case "hold":
      case "cancel":
        if (!qa) setHeld(true)
        break
      case "on":
      case "off":
        if (!qa) return setAuto(action === "on")
        break
      case "back":
        if (history.current) {
          const saved = history.current
          history.current = null
          restore(saved)
          return
        }
        notify("No saved jump")
        break
      default: {
        const target = destination(command, index, slides)
        if (target >= 0 && target < slides.length && target !== index) {
          if (action !== "next" && action !== "previous")
            history.current = bookmark()
          jump(target)
          return
        }
        notify(target === index ? "Already here" : "Slide unavailable")
      }
    }
    resetEvidence()
    mic.current?.resetStream()
  }
  function listen(audio: OfflineRecognizer) {
    audio.slideCommands = mode !== "Off"
    audio.onquiet = () => {
      if (mic.current !== audio || probe || !followingNotes || !automatic)
        return
      evidence.current.setQuiet(true)
      if (enabled) track()
    }
    audio.onvoice = () => {
      evidence.current.setQuiet(false)
    }
    audio.onresult((final, interim, cue, boundary) => {
      if (mic.current !== audio) return
      if (probe) {
        setProbe({ text: final || interim, final: !!final, cue, boundary })
        return
      }
      const command = classify(
        final || interim,
        !!final,
        mode,
        scripts,
        alternatives,
        cue,
        boundary,
      )
      candidate.current = command === "pending"
      if (command === "pending") {
        evidence.current.disarm()
        clearTimer()
        return
      }
      if (feedback && final) {
        const heard = "Heard “" + final.slice(-60) + "”"
        const audioMatch = cue ? " · Audio match “" + cue + "”" : ""
        notify(
          heard +
            audioMatch +
            " · " +
            commandCheck(final, mode, scripts, alternatives, cue, boundary),
        )
      }
      if (command) return execute(command)
      if (!followingNotes) return
      if (automatic) {
        evidence.current.update(final || interim, !!final)
        if (enabled) track()
        return
      }
      if (!enabled) return
      const pos = match(final || interim, tokens, confirmed.current + 1)
      if (pos >= tokens.length) return
      if (final) confirmed.current = pos
      setCursor(pos)
    })
  }
  useEffect(
    () => () => {
      mic.current?.stop()
      mic.current = null
    },
    [],
  )
  function seek(pos: number) {
    lastAuto.current = -Infinity
    resetEvidence(pos)
    mic.current?.resetStream()
    confirmed.current = Math.max(-1, pos - 1)
    setCursor(pos)
  }
  function jump(next: number) {
    if (next < 0 || next >= slides.length) return
    lastAuto.current = -Infinity
    setHeld(false)
    setPanel(null)
    seek(-1)
    if (next !== index) {
      evidence.current = new Evidence(wordsOf(slides[next].text))
      setReady(-1)
    }
    setIndex(next)
    root.current?.focus()
  }
  useLayoutEffect(() => {
    const box = prompt.current
    if (!box) return
    const word =
      box.querySelector<HTMLElement>("[data-current]") ??
      box.querySelector<HTMLElement>("[data-word]")
    const align = () => {
      if (word)
        box.scrollTo({
          top: Math.max(
            0,
            word.offsetTop - (box.clientHeight * style.Line) / 100,
          ),
          behavior:
            cursor < 0 || matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
        })
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(box)
    return () => observer.disconnect()
  }, [cursor, style, index, ready])
  useEffect(() => {
    let id: number
    function reveal() {
      setHidden(false)
      clearTimeout(id)
      if (document.fullscreenElement && !panel && status === "Pause")
        id = window.setTimeout(() => setHidden(true), 2200)
    }
    function sync() {
      setFull(!!document.fullscreenElement)
      reveal()
    }
    sync()
    document.addEventListener("fullscreenchange", sync)
    window.addEventListener("pointermove", reveal)
    window.addEventListener("pointerdown", reveal)
    window.addEventListener("keydown", reveal, true)
    return () => {
      clearTimeout(id)
      document.removeEventListener("fullscreenchange", sync)
      window.removeEventListener("pointermove", reveal)
      window.removeEventListener("pointerdown", reveal)
      window.removeEventListener("keydown", reveal, true)
    }
  }, [panel, status])
  const count = index + 1 + " / " + slides.length
  return (
    <div
      className="practice"
      data-hidden={hidden && !disconnected && audience !== "blank"}
      ref={root}
      tabIndex={-1}
      onKeyDown={e => {
        e.stopPropagation()
        if (
          e.altKey ||
          e.metaKey ||
          e.ctrlKey ||
          (e.target as HTMLElement).closest(
            "input,textarea,select,[contenteditable=true]",
          )
        )
          return
        if (e.key === "Escape" && evidence.current.armed) {
          e.preventDefault()
          cancelAdvance()
          return
        }
        if (e.key === "Escape" && !document.fullscreenElement) {
          e.preventDefault()
          if (panel) {
            setPanel(null)
            root.current?.focus()
          } else exit(slide.source)
          return
        }
        const delta = ["PageDown", "ArrowRight", "ArrowDown"].includes(e.key)
          ? 1
          : ["PageUp", "ArrowLeft", "ArrowUp"].includes(e.key)
            ? -1
            : 0
        if (!delta && e.code !== "Space") return
        e.preventDefault()
        if (!e.repeat) {
          if (delta) jump(index + delta)
          else toggle()
        }
      }}
    >
      <Preview
        frames={frames}
        key={slide.page + "-" + retry}
        page={slide.page}
        onReady={painted}
        retry={() => setRetry(n => n + 1)}
      />
      {ready === slide.page &&
        (scripted ? (
          <div
            ref={prompt}
            className="reading"
            style={{
              width: style.Width + "%",
              left: ((100 - style.Width) * style.Position) / 100 + "%",
              background: `rgb(3 9 15 / ${style.Backdrop}%)`,
              transform: mirror ? "scaleX(-1)" : undefined,
              fontSize: style.Size,
              textShadow: style.Shadow
                ? `0 2px ${style.Shadow}px black`
                : "none",
              color: `hsl(0 0% ${style.Brightness}%)`,
            }}
          >
            <div
              style={{
                paddingTop: style.Line * 0.74 + "dvh",
                paddingBottom: "74dvh",
              }}
            >
              {tokens.map(t =>
                t.type === "TOKEN" ? (
                  <span
                    key={t.index}
                    data-word={t.index}
                    data-current={cursor === t.index ? "" : undefined}
                    className={
                      t.index <= confirmed.current
                        ? "spoken"
                        : t.index <= cursor
                          ? "interim"
                          : ""
                    }
                    onClick={() => {
                      setHeld(false)
                      seek(t.index)
                    }}
                  >
                    {t.value}
                  </span>
                ) : (
                  t.value
                ),
              )}
            </div>
          </div>
        ) : (
          <div className="hold">
            {slide.failed ? "Notes unavailable" : "No notes"} ·{" "}
            {status === "Pause" ? "Voice navigation" : "Manual advance"}
          </div>
        ))}
      <div className="practice-bar top">
        <button onClick={() => exit(slide.source)}>
          {audience === "off" ? "‹ Review" : "End presentation"}
        </button>
        {sharing ? (
          <>
            <small role="status">
              {audience === "live" && ready === slide.page
                ? "Live"
                : "Updating…"}
            </small>
            <button className="blank-output" onClick={link.blank}>
              Blank
            </button>
          </>
        ) : audience === "blank" ? (
          <button
            className="primary"
            disabled={ready !== slide.page}
            onClick={() => {
              if (visual.current) link.show(visual.current)
            }}
          >
            Show slides
          </button>
        ) : (
          <button disabled={audience === "connecting"} onClick={link.open}>
            {disconnected
              ? "Retry audience"
              : audience === "connecting"
                ? "Connecting…"
                : "Open audience window"}
          </button>
        )}
        <Timer />
        <button
          onClick={() => setPanel(panel === "Display" ? null : "Display")}
        >
          Display
        </button>
        {document.fullscreenEnabled && (
          <button
            onClick={async () => {
              try {
                if (full) await document.exitFullscreen()
                else await document.documentElement.requestFullscreen()
              } catch {
                setError("Fullscreen unavailable")
              }
            }}
          >
            {full ? "Exit fullscreen" : "Fullscreen"}
          </button>
        )}
      </div>
      {(audience === "blank" || disconnected) && (
        <div className="share-hint" role="status">
          {disconnected
            ? audience === "blocked"
              ? "Popup blocked. Allow popups and retry."
              : "Audience disconnected. Retry when ready."
            : "Audience blank. Share only “VoiceDeck Audience”. Sharing your screen may expose notes. Check audio and slides before starting."}
        </div>
      )}
      {storageWarning && <div className="mic-error">{storageWarning}</div>}
      {error && (
        <div role="alert" className="mic-error">
          {error}
        </div>
      )}
      {armed && (
        <button
          style={{ animationDuration: policy.delay + "ms" }}
          className="advance-warning"
          onClick={cancelAdvance}
        >
          Cancel advance
        </button>
      )}
      {(notice ||
        qa ||
        paused ||
        held ||
        (!scripted && status === "Pause")) && (
        <div className="command-status" role="status">
          {qa ? (
            <button onClick={() => execute({ action: "present" })}>
              Q&amp;A · Resume presentation
            </button>
          ) : paused ? (
            <button onClick={() => execute({ action: "resume" })}>
              Resume scrolling
            </button>
          ) : held ? (
            <button onClick={() => setAuto(true)}>
              Slide held · Enable Auto
            </button>
          ) : null}
          {!followingNotes && status === "Pause" && mode !== "Off" && (
            <span>Commands only</span>
          )}
          {notice && (
            <span>
              {feedback && <>Slide {count} · </>}
              {notice.text}
            </span>
          )}
        </div>
      )}
      <div className="practice-bar bottom">
        <button
          aria-pressed={automatic}
          title="Advance after the last word of the note"
          disabled={!!qa}
          onClick={() => setAuto(!automatic)}
        >
          {automatic ? "Auto on" : "Auto off"}
        </button>
        <button onClick={() => setPanel(panel === "Slides" ? null : "Slides")}>
          Slides
        </button>
        <button onClick={() => jump(0)}>Restart</button>
        <button
          disabled={!index}
          aria-label="Previous slide"
          onClick={() => jump(index - 1)}
        >
          ←
        </button>
        <strong aria-label="Slide position">{count}</strong>
        <button
          disabled={index === slides.length - 1}
          aria-label="Next slide"
          onClick={() => jump(index + 1)}
        >
          →
        </button>
        <button
          className="primary"
          disabled={(!listeningAllowed || ready !== slide.page) && !mic.current}
          onClick={toggle}
        >
          {status}
        </button>
      </div>
      {panel === "Slides" && (
        <div className="practice-panel strip">
          {slides.map((s, i) => (
            <button
              key={s.source}
              aria-current={i === index ? "page" : undefined}
              onClick={() => jump(i)}
            >
              <Preview frames={frames} page={s.page} small />
              Slide {s.source + 1}
            </button>
          ))}
        </div>
      )}
      {panel === "Display" && (
        <div className="practice-panel sliders">
          <div className="display-options">
            <label>
              Voice commands
              <select
                value={mode}
                onChange={event => {
                  const value = event.target.value as Mode
                  setMode(value)
                  notify("")
                  setProbe(null)
                  resetEvidence()
                  mic.current?.resetStream()
                  try {
                    localStorage.setItem("voicedeck:commands", value)
                  } catch {
                    /* Session only. */
                  }
                }}
              >
                <option>Natural</option>
                <option>VoiceDeck prefix</option>
                <option>Off</option>
              </select>
            </label>
            <section className="voice-check">
              <button
                disabled={status !== "Pause"}
                onClick={() => testing(!probe)}
              >
                {probe ? "End voice test" : "Test voice commands"}
              </button>
              {probe ? (
                <>
                  <small>
                    Private test · Slides and scrolling stay put. Pause briefly
                    before and after a command.
                  </small>
                  <div role="status">
                    {probe.text ? (
                      <>
                        Heard “{probe.text.slice(-100)}”<br />
                        {probe.cue && (
                          <>
                            Audio match “{probe.cue}”<br />
                          </>
                        )}
                        {probe.final
                          ? commandCheck(
                              probe.text,
                              mode,
                              scripts,
                              alternatives,
                              probe.cue,
                              probe.boundary,
                            )
                          : "Listening for the end of the phrase…"}
                      </>
                    ) : (
                      "Listening…"
                    )}
                  </div>
                </>
              ) : (
                status !== "Pause" && (
                  <small>Start the microphone to test.</small>
                )
              )}
              {!probe && (
                <>
                  <button
                    onClick={() => {
                      notify("")
                      setFeedback(!feedback)
                    }}
                  >
                    {feedback ? "Hide live feedback" : "Show live feedback"}
                  </button>
                  <small>
                    See results in the presenter window while you navigate.
                  </small>
                </>
              )}
              {mode === "Natural" && (!probe || suggestion) && (
                <SlideAlternatives
                  phrases={alternatives}
                  suggestion={suggestion}
                  remember={remember}
                  change={changeAlternatives}
                />
              )}
              {saveError && (
                <small role="alert">
                  Browser storage unavailable. Changes apply here, but the saved
                  list could not be updated.
                </small>
              )}
            </section>
            {(Object.keys(style) as (keyof typeof defaults)[]).map(k => (
              <label key={k}>
                {k}
                <input
                  type="range"
                  min={ranges[k][0]}
                  max={ranges[k][1]}
                  value={style[k]}
                  onChange={e =>
                    setStyle({ ...style, [k]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
            <label>
              Mirror notes
              <input
                type="checkbox"
                checked={mirror}
                onChange={e => setMirror(e.target.checked)}
              />
            </label>
          </div>
          <button
            onClick={() => {
              setPanel(null)
              root.current?.focus()
            }}
          >
            Done
          </button>
        </div>
      )}
    </div>
  )
}
