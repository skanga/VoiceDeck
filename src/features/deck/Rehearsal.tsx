import { Evidence, policy } from "../../lib/decks/advance"
import type { Reading } from "../../lib/decks/saved"
import { AudienceLink, type AudienceState } from "./AudienceLink"
import {
  useCallback,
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

type Slide = { source: number; page: number; text: string; failed: boolean }
type Props = {
  initial: Reading
  progress: (reading: Reading) => void
  storageWarning: string
  slides: Slide[]
  frames: Frames
  selected: number
  exit: (source: number) => void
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
    (page: number, canvas: HTMLCanvasElement) => {
      visual.current = canvas
      setReady(page)
      link.frame(canvas)
    },
    [link],
  )
  useLayoutEffect(() => link.end, [link])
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
    root.current?.focus()
  }, [])
  const confirmed = useRef(
    initial.source === slide.source ? initial.position : -1,
  )
  const [{ cursor }, move] = useState({ cursor: confirmed.current })
  const setCursor = (cursor: number) => move({ cursor })
  const [panel, setPanel] = useState<"Slides" | "Display" | null>(null)
  const [style, setStyle] = useState({ ...defaults, ...initial.style })
  const [mirror, setMirror] = useState(initial.mirror ?? false)
  const position = confirmed.current
  useEffect(() => {
    progress({ source: slide.source, position, style, mirror })
  }, [slide.source, position, style, mirror])
  const prompt = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [hidden, setHidden] = useState(false)
  const enabled = ready === slide.page && scripted

  const [automatic, setAutomatic] = useState(false)
  const [held, setHeld] = useState(false)
  const [armed, setArmed] = useState(false)
  const words = useMemo(
    () =>
      tokens.filter(t => t.type === "TOKEN").map(t => t.value.toLowerCase()),
    [tokens],
  )
  const evidence = useRef(new Evidence([]))
  const pending = useRef<number | undefined>(undefined)
  const preloaded = useRef(false)
  const permitted =
    automatic &&
    enabled &&
    index + 1 < slides.length &&
    words.length >= policy.minimum &&
    (audience === "off" || audience === "live")
  const canAdvance = useRef(false)
  const sharingNow = useRef(false)
  function cancelAdvance() {
    clearTimeout(pending.current)
    pending.current = undefined
    setArmed(false)
  }
  function resetEvidence() {
    cancelAdvance()
    setHeld(false)
    evidence.current = new Evidence(words)
  }
  useLayoutEffect(() => {
    sharingNow.current = audience === "live"
    canAdvance.current = permitted
    resetEvidence()
    preloaded.current = false
    const controller = new AbortController()
    if (permitted) {
      frames
        .request(slides[index + 1].page, false, controller.signal)
        .then(() => {
          if (!controller.signal.aborted) preloaded.current = true
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Next slide unavailable. Advance manually.")
        })
    }
    return () => {
      controller.abort()
      clearTimeout(pending.current)
      canAdvance.current = false
    }
  }, [index, automatic, permitted, audience, words, frames])
  function arm(audio: OfflineRecognizer) {
    if (!preloaded.current || !canAdvance.current) return
    const generation = evidence.current
    setArmed(true)
    pending.current = window.setTimeout(() => {
      cancelAdvance()
      if (
        mic.current !== audio ||
        generation !== evidence.current ||
        !canAdvance.current ||
        !preloaded.current
      )
        return
      if (sharingNow.current && !link.synchronized()) return
      jump(index + 1)
    }, policy.delay)
  }
  function pause(message = "") {
    resetEvidence()
    mic.current?.stop()
    mic.current = null
    setStatus(message ? "Retry" : "Resume")
    setError(message)
  }
  function toggle() {
    if (mic.current) return pause()
    if (!enabled) return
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
    mic.current = audio
    listen(audio)
    void audio.start()
  }
  function listen(audio: OfflineRecognizer) {
    audio.onvoice = () => {
      if (pending.current !== undefined) cancelAdvance()
    }
    audio.onresult((final, interim) => {
      if (!enabled || mic.current !== audio) return
      if (pending.current !== undefined) cancelAdvance()
      const eligible =
        final && canAdvance.current && evidence.current.confirm(final)
      if (eligible) arm(audio)
      const pos = match(final || interim, tokens, confirmed.current + 1)
      if (pos >= tokens.length) return
      if (final) {
        confirmed.current = pos
        if (canAdvance.current && !eligible && pos >= tokens.length - 2)
          setHeld(true)
      }
      setCursor(pos)
    })
  }
  useLayoutEffect(() => {
    const audio = mic.current
    if (!audio) return
    if (!scripted) {
      pause()
      return
    }
    audio.resetStream()
    listen(audio)
  }, [tokens, enabled, slide.page])
  useEffect(
    () => () => {
      mic.current?.stop()
      mic.current = null
    },
    [],
  )
  function seek(pos: number) {
    resetEvidence()
    mic.current?.resetStream()
    confirmed.current = Math.max(-1, pos - 1)
    setCursor(pos)
  }
  function jump(next: number) {
    if (next < 0 || next >= slides.length) return
    seek(-1)
    if (next !== index) setReady(-1)
    setIndex(next)
    setPanel(null)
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
                    onClick={() => seek(t.index)}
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
            {slide.failed ? "Notes unavailable" : "No notes"} · Manual advance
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
      {automatic && held && !armed && (
        <div className="auto-hold" role="status">
          Ending unconfirmed · Advance manually
        </div>
      )}
      {armed && (
        <button className="advance-warning" onClick={cancelAdvance}>
          Next slide in 1.5 s · Cancel
        </button>
      )}
      <div className="practice-bar bottom">
        <button
          aria-pressed={automatic}
          title="Advance after a confirmed spoken ending"
          onClick={() => {
            resetEvidence()
            setAutomatic(!automatic)
          }}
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
          disabled={!enabled && !mic.current}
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
