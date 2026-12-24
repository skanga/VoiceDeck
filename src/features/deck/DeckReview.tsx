import { flushSync } from "react-dom"
import { useSavedDeck } from "./useSavedDeck"
import type { Reading, Saved } from "../../lib/decks/saved"
import { Rehearsal } from "./Rehearsal"
import { useEffect, useRef, useState, type RefObject } from "react"
import type { Manifest, Slide } from "../../lib/decks/reader"
import { Frames, openPowerPoint, type Engine } from "../../lib/decks/frames"
import { Preview } from "./Preview"
import "./deck.scss"

type Deck = {
  slides: Slide[]
  preview?: Blob
  pptx?: File
  pdf?: File
  ratio: number
  pages: number
  frames?: Frames
}
function readNotes(file: File, signal: AbortSignal, render: boolean) {
  return new Promise<Manifest & { preview?: Blob }>((resolve, reject) => {
    const worker = new Worker(
      new URL("../../lib/decks/import.worker.ts", import.meta.url),
      { type: "module" },
    )
    const cancel = () => {
      worker.terminate()
      reject(signal.reason)
    }
    signal.addEventListener("abort", cancel, { once: true })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      signal.removeEventListener("abort", cancel)
      if (data.error) reject(Error(data.error))
      else resolve({ ...data.manifest, preview: data.preview })
    }
    worker.onerror = () => {
      worker.terminate()
      reject(Error("Could not start the notes importer. Reload and retry."))
    }
    worker.postMessage({ file, render })
  })
}
function suggest(deck: Deck) {
  let page = 0
  return deck.slides.map((s, i) => {
    if (s.warnings.includes("Hidden")) return -1
    if (!deck.pdf || !deck.pptx || deck.pages === deck.slides.length) return i
    return page < deck.pages ? page++ : -2
  })
}

export function DeckReview({
  dialog,
}: {
  dialog: RefObject<HTMLDialogElement | null>
}) {
  const input = useRef<HTMLInputElement>(null)
  const job = useRef<AbortController | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const replacing = useRef(false)
  const current = useRef<Deck | undefined>(undefined)
  const [rehearsing, setRehearsing] = useState(false)
  const launch = useRef<((share: boolean) => void) | null>(null)
  function enter(share: boolean) {
    // Mount first, but keep audio and popup creation in the original click.
    flushSync(() => setRehearsing(true))
    launch.current?.(share)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [deck, setDeck] = useState<Deck>()
  const [selected, setSelected] = useState(0)
  const [mapping, setMapping] = useState<number[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [skipExtras, setSkipExtras] = useState(false)
  const [retry, setRetry] = useState(0)
  const [power, setPower] = useState<{ source: Deck; frames?: Frames }>()
  const [editing, setEditing] = useState(false)
  const [revision, setRevision] = useState(0)
  const notes = useRef<Record<number, string>>({})
  const storage = useSavedDeck()
  const reading = useRef<Reading>({ source: 0, position: -1 })
  function snapshot() {
    return {
      mapping,
      confirmed,
      skipExtras,
      notes: { ...notes.current },
      reading: reading.current,
    }
  }
  function progress(value: Reading) {
    reading.current = value
    storage.update(snapshot())
  }
  useEffect(() => {
    if (!deck || rehearsing) return
    if (reading.current.source !== selected)
      reading.current = { ...reading.current, source: selected, position: -1 }
    storage.update(snapshot(), editing)
  }, [
    deck,
    selected,
    revision,
    mapping,
    confirmed,
    skipExtras,
    editing,
    rehearsing,
  ])
  const slide = deck?.slides[selected]
  const paired = !!deck?.pptx && !!deck.pdf
  const frames =
    deck?.frames ?? (power?.source === deck ? power?.frames : undefined)
  const page = mapping[selected]
  const visiblePage = deck?.pdf ? page : selected
  const included = mapping.filter(p => p >= 0)
  const unused = Array.from({ length: deck?.pages ?? 0 }, (_, i) => i).filter(
    p => !included.includes(p),
  )
  const duplicates = new Set(included).size !== included.length
  const unresolved = mapping.includes(-2)
  function stop() {
    window.clearTimeout(timer.current)
    job.current?.abort()
    job.current = null
  }
  useEffect(
    () => () => {
      stop()
      current.current?.frames?.dispose()
    },
    [],
  )
  useEffect(() => {
    if (!deck?.pptx || deck.pdf) return
    const controller = new AbortController()
    let pool: Frames | undefined
    const timeout = window.setTimeout(() => {
      controller.abort()
      setPower({ source: deck })
    }, 30000)
    openPowerPoint(
      deck.preview ?? deck.pptx,
      deck.ratio,
      deck.pages,
      controller.signal,
    )
      .then(engine => {
        if (controller.signal.aborted) {
          engine.dispose()
          return
        }
        pool = new Frames(engine)
        setPower({ source: deck, frames: pool })
      })
      .catch(() => {
        if (!controller.signal.aborted) setPower({ source: deck })
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
      pool?.dispose()
    }
  }, [deck, retry])
  function finish(message = "") {
    stop()
    setBusy(false)
    setError(message)
  }
  function choose(attach = false) {
    replacing.current = attach
    input.current!.accept = attach ? ".pdf" : ".pptx,.pdf"
    input.current!.multiple = !attach
    input.current!.click()
  }
  async function load(files: File[], attach = false, restore?: Saved) {
    if (!files.length) return
    finish()
    const pptx = files.find(f => /\.pptx$/i.test(f.name))
    const pdf = files.find(f => /\.pdf$/i.test(f.name))
    if (files.length !== Number(!!pptx) + Number(!!pdf) || (attach && !pdf))
      return finish("Choose one PPTX, one PDF, or one of each.")
    if (files.some(f => f.size > 100 * 1024 * 1024))
      return finish("Choose files no larger than 100 MiB each.")
    const controller = (job.current = new AbortController())
    const signal = controller.signal
    setBusy(true)
    timer.current = window.setTimeout(
      () => finish("Import timed out. Try a smaller file."),
      20000,
    )
    let engine: Engine | undefined
    try {
      const manifest = attach
        ? deck
        : pptx
          ? await readNotes(pptx, signal, !pdf)
          : undefined
      if (pdf) {
        const { openPdf } = await import("../../lib/decks/pdf")
        signal.throwIfAborted()
        try {
          engine = await openPdf(pdf, signal)
        } catch {
          throw Error(
            "Couldn’t open this PDF. Use an unencrypted PDF with 1–300 pages.",
          )
        }
      }
      signal.throwIfAborted()
      const slides =
        manifest?.slides ??
        Array.from(
          { length: engine!.count },
          (_, i): Slide => ({
            id: "page-" + i,
            number: i + 1,
            notes: "",
            warnings: ["No notes"],
          }),
        )
      const next: Deck = {
        slides,
        preview: pdf ? undefined : manifest?.preview,
        ratio: manifest?.ratio ?? 1,
        pptx: attach ? deck?.pptx : pptx,
        pdf,
        pages: engine?.count ?? slides.length,
        frames: engine ? new Frames(engine) : undefined,
      }
      if (
        restore &&
        (restore.mapping.length !== slides.length ||
          restore.mapping.some(n => n >= next.pages) ||
          !slides[restore.reading.source])
      )
        throw Error("Saved presentation data is inconsistent.")
      storage.bind(restore)
      current.current?.frames?.dispose()
      current.current = next
      setDeck(next)
      setPower(undefined)
      setEditing(false)
      setMapping(restore?.mapping ?? suggest(next))
      setConfirmed(restore?.confirmed ?? false)
      setSkipExtras(restore?.skipExtras ?? false)
      if (!attach) {
        notes.current = restore?.notes ?? {}
        reading.current = restore?.reading ?? { source: 0, position: -1 }
        setSelected(reading.current.source)
      }
      finish()
    } catch (e) {
      engine?.dispose()
      if (job.current === controller)
        finish(e instanceof Error ? e.message : "Could not open file.")
    }
  }
  function close() {
    storage.bind()
    finish()
    current.current?.frames?.dispose()
    current.current = undefined
    notes.current = {}
    setPower(undefined)
    setDeck(undefined)
    setMapping([])
    setSelected(0)
    dialog.current?.close()
  }
  function change(index: number) {
    setSelected(index)
    setEditing(false)
    dialog.current
      ?.querySelectorAll(".deck-list button")
      [index]?.scrollIntoView({ block: "nearest" })
  }
  function remap(value: number) {
    setMapping(mapping.map((p, i) => (i === selected ? value : p)))
    setConfirmed(false)
    setSkipExtras(false)
  }
  function note(i: number) {
    return notes.current[i] ?? deck?.slides[i].notes ?? ""
  }
  const missing = deck?.slides.filter(
    (s, i) => !note(i).trim() && !s.warnings.includes("Notes unavailable"),
  ).length
  const hidden = deck?.slides.filter(s => s.warnings.includes("Hidden")).length
  const failed = deck?.slides.filter(s =>
    s.warnings.includes("Notes unavailable"),
  ).length
  const retryRender = () => {
    if (!deck?.pdf) setPower(undefined)
    setRetry(r => r + 1)
  }
  const cannotEnter =
    storage.pending ||
    !frames ||
    !included.length ||
    editing ||
    (paired && !confirmed)
  return (
    <dialog
      className={rehearsing ? "deck-review rehearsing" : "deck-review"}
      aria-label="Presentation notes"
      ref={dialog}
      onKeyDown={e => {
        e.stopPropagation()
        if (
          rehearsing ||
          e.repeat ||
          !deck ||
          busy ||
          editing ||
          e.target instanceof HTMLSelectElement
        )
          return
        if (["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(e.key)) {
          e.preventDefault()
          change(
            Math.max(
              0,
              Math.min(
                deck.slides.length - 1,
                selected +
                  (["ArrowRight", "PageDown"].includes(e.key) ? 1 : -1),
              ),
            ),
          )
        }
      }}
      onCancel={e => {
        e.preventDefault()
        if (storage.pending) return
        if (rehearsing) setRehearsing(false)
        else close()
      }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault()
        if (!rehearsing && !storage.pending)
          void load([...e.dataTransfer.files])
      }}
    >
      {rehearsing && deck && frames ? (
        <Rehearsal
          launch={launch}
          frames={frames}
          slides={deck.slides.flatMap((s, i) =>
            mapping[i] >= 0
              ? [
                  {
                    source: i,
                    page: mapping[i],
                    text: note(i),
                    failed: s.warnings.includes("Notes unavailable"),
                  },
                ]
              : [],
          )}
          selected={selected}
          initial={reading.current}
          progress={progress}
          storageWarning={!storage.enabled ? storage.message : ""}
          exit={index => {
            change(index)
            setRehearsing(false)
          }}
        />
      ) : (
        <>
          <div className="deck-tools">
            <h2>
              {deck
                ? paired
                  ? "Paired preview"
                  : deck.pdf
                    ? "PDF preview"
                    : "PowerPoint preview"
                : "Import slides"}
            </h2>
            <input
              type="file"
              hidden
              multiple
              accept=".pptx,.pdf"
              aria-label="Presentation files"
              ref={input}
              onChange={e => {
                void load(
                  Array.from(e.currentTarget.files ?? []),
                  replacing.current,
                )
                e.currentTarget.value = ""
              }}
            />
            {deck && !busy && (
              <>
                <button
                  className="primary"
                  disabled={cannotEnter}
                  title="Show slides in a separate window and listen for speaker notes"
                  onClick={() => enter(true)}
                >
                  Present
                </button>
                <button
                  disabled={cannotEnter}
                  title="Practice privately with the microphone"
                  onClick={() => enter(false)}
                >
                  Rehearse
                </button>
                {deck.pptx && (
                  <button
                    disabled={storage.pending}
                    onClick={() => choose(true)}
                  >
                    {paired ? "Replace PDF" : "Add PDF"}
                  </button>
                )}
                <button disabled={storage.pending} onClick={() => choose()}>
                  Change file
                </button>
              </>
            )}
            <button
              aria-label="Close notes"
              disabled={storage.pending}
              onClick={close}
            >
              ✕
            </button>
          </div>
          {storage.message && (
            <div role="status" className="save-message">
              {storage.message}
            </div>
          )}
          {error && (
            <div className="deck-error" role="alert">
              {error}
            </div>
          )}
          {busy ? (
            <div className="deck-drop">
              <span role="status">Reading presentation…</span>
              <button onClick={() => finish()}>Cancel</button>
            </div>
          ) : deck && slide ? (
            <>
              <div className="save-controls">
                {storage.enabled ? (
                  <>
                    <span>Saved on this device</span>
                    <button
                      disabled={storage.pending}
                      onClick={storage.prepare}
                    >
                      {storage.pending ? "Preparing…" : "Prepare offline"}
                    </button>
                  </>
                ) : (
                  <button
                    disabled={
                      storage.pending ||
                      !frames ||
                      editing ||
                      !included.length ||
                      (paired && !confirmed)
                    }
                    onClick={() => storage.save(snapshot(), deck)}
                  >
                    Save on this device
                  </button>
                )}
                {storage.saved && (
                  <button disabled={storage.pending} onClick={storage.clear}>
                    Clear saved deck
                  </button>
                )}
              </div>
              <div className="deck-count">
                {deck.slides.length} slides · {hidden} hidden · {missing}{" "}
                without notes · {failed} unreadable
              </div>
              <div className="deck-pages">
                <div className="deck-list" aria-label="Slides">
                  {deck.slides.map((s, i) => {
                    const visual = deck.pdf ? mapping[i] : i
                    return (
                      <button
                        key={s.id}
                        aria-current={selected === i ? "page" : undefined}
                        onClick={() => change(i)}
                      >
                        {frames && visual >= 0 && (
                          <Preview frames={frames} page={visual} small />
                        )}
                        <span className="excerpt">{note(i).slice(0, 55)}</span>
                        <span>
                          {s.number}
                          {paired && visual >= 0 ? " → " + (visual + 1) : ""}
                          {mapping[i] === -1
                            ? " · Excluded"
                            : mapping[i] === -2
                              ? " · Unmatched"
                              : ""}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="deck-stage">
                  {visiblePage < 0 ? (
                    <div className="frame">
                      {page === -1 ? "Slide excluded" : "Choose a PDF page"}
                    </div>
                  ) : frames ? (
                    <Preview
                      key={retry + "-" + visiblePage}
                      frames={frames}
                      page={visiblePage}
                      retry={retryRender}
                    />
                  ) : (
                    <div className="frame">
                      {power?.source === deck ? (
                        <div role="alert">
                          Preview unavailable. Try a PDF export.
                          <button onClick={retryRender}>Retry</button>
                        </div>
                      ) : (
                        "Loading slides…"
                      )}
                    </div>
                  )}
                  <div className="deck-controls">
                    <button
                      aria-label="Previous slide"
                      disabled={!selected}
                      onClick={() => change(selected - 1)}
                    >
                      ←
                    </button>
                    <h3>Slide {slide.number}</h3>
                    <button
                      aria-label="Next slide"
                      disabled={selected === deck.slides.length - 1}
                      onClick={() => change(selected + 1)}
                    >
                      →
                    </button>
                    {paired ? (
                      <select
                        aria-label="PDF page"
                        value={page}
                        onChange={e => remap(Number(e.target.value))}
                      >
                        <option value={-2}>Choose page</option>
                        <option value={-1}>Exclude slide</option>
                        {Array.from({ length: deck.pages }, (_, i) => (
                          <option key={i} value={i}>
                            PDF page {i + 1}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          checked={page !== -1}
                          onChange={e =>
                            remap(e.target.checked ? selected : -1)
                          }
                        />
                        Include
                      </label>
                    )}
                  </div>
                </div>
                <section aria-label="Current slide notes" key={slide.id}>
                  <div className="deck-tools">
                    <strong>Speaker notes</strong>
                    <button onClick={() => setEditing(!editing)}>
                      {editing ? "Done" : "Edit notes"}
                    </button>
                  </div>
                  {slide.warnings.length > 0 && (
                    <small>
                      {slide.warnings
                        .filter(w => w !== "No notes" || !note(selected))
                        .join(" · ")}
                    </small>
                  )}
                  {editing ? (
                    <textarea
                      autoFocus
                      aria-label="Slide notes"
                      value={note(selected)}
                      onChange={e => {
                        reading.current = { ...reading.current, position: -1 }
                        notes.current[selected] = e.target.value
                        setRevision(revision + 1)
                      }}
                    />
                  ) : (
                    <div className="deck-notes">{note(selected)}</div>
                  )}
                </section>
              </div>
              {paired && (
                <div className="mapping">
                  <span>
                    {confirmed
                      ? "Pairing confirmed"
                      : duplicates
                        ? "A page is assigned twice."
                        : unresolved
                          ? "Map or exclude unmatched slides."
                          : "Check slide order and confirm that no PDF page shows private notes."}
                  </span>
                  {!!unused.length && (
                    <label>
                      <input
                        type="checkbox"
                        checked={skipExtras}
                        onChange={e => {
                          setSkipExtras(e.target.checked)
                          setConfirmed(false)
                        }}
                      />
                      Skip PDF pages {unused.map(p => p + 1).join(", ")}
                    </label>
                  )}
                  <button
                    className="primary"
                    disabled={
                      confirmed ||
                      !included.length ||
                      duplicates ||
                      unresolved ||
                      (!!unused.length && !skipExtras)
                    }
                    onClick={() => setConfirmed(true)}
                  >
                    Confirm pairing
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="deck-drop">
              {storage.saved && (
                <>
                  <strong>Saved presentation</strong>
                  <div className="save-controls">
                    {[false, true].map(restart => (
                      <button
                        key={String(restart)}
                        disabled={storage.pending}
                        onClick={() =>
                          storage.resume(
                            (files, record) => load(files, false, record),
                            restart,
                          )
                        }
                      >
                        {restart ? "Restart" : "Resume"}
                      </button>
                    ))}
                    <button disabled={storage.pending} onClick={storage.clear}>
                      Clear saved deck
                    </button>
                  </div>
                </>
              )}
              <strong>Drop a PPTX or PDF here</strong>
              <span>Choose both to pair PowerPoint notes with PDF slides.</span>
              <button className="primary" onClick={() => choose()}>
                Choose files
              </button>
            </div>
          )}
          <small>
            {deck?.pptx && !paired
              ? "Static preview. Fonts and diagrams may differ. "
              : ""}
            {storage.enabled
              ? "Notes and progress save locally."
              : "Session only. Save to keep edits after closing."}
          </small>
        </>
      )}
    </dialog>
  )
}
