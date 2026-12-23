import { useEffect, useRef, useState, type RefObject } from "react"
import type { Manifest } from "../../lib/decks/reader"
import "./deck.scss"

export function DeckReview({
  dialog,
}: {
  dialog: RefObject<HTMLDialogElement | null>
}) {
  const input = useRef<HTMLInputElement>(null)
  const job = useRef<Worker | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [deck, setDeck] = useState<Manifest>()
  const [selected, setSelected] = useState(0)
  function stop() {
    window.clearTimeout(timer.current)
    job.current?.terminate()
    job.current = null
  }
  useEffect(() => stop, [])
  function finish(message = "") {
    stop()
    setBusy(false)
    setError(message)
  }
  function load(files: FileList | null) {
    if (!files?.length) return
    finish()
    if (files.length !== 1 || !/\.pptx$/i.test(files[0].name))
      return finish(
        "Choose one .pptx file. PDF and older PowerPoint formats are not supported yet.",
      )
    if (files[0].size > 100 * 1024 * 1024)
      return finish("Choose a deck no larger than 100 MiB.")
    setBusy(true)
    try {
      const worker = new Worker(
        new URL("../../lib/decks/import.worker.ts", import.meta.url),
        { type: "module" },
      )
      job.current = worker
      worker.onmessage = ({
        data,
      }: {
        data: { manifest?: Manifest; error?: string }
      }) => {
        if (worker !== job.current) return
        if (data.manifest) {
          setDeck(data.manifest)
          setSelected(0)
        }
        finish(data.error)
      }
      worker.onerror = () => {
        if (job.current === worker)
          finish("Could not start the importer. Reload VoiceDeck and retry.")
      }
      timer.current = window.setTimeout(
        () => finish("Import timed out. Try a smaller deck."),
        20000,
      )
      worker.postMessage(files[0])
    } catch {
      finish("Could not open this file. Try again.")
    }
  }
  function close() {
    finish()
    setDeck(undefined)
    setSelected(0)
    dialog.current?.close()
  }
  const slide = deck?.slides[selected]
  const missing = deck?.slides.filter(s =>
    s.warnings.includes("No notes"),
  ).length
  const hidden = deck?.slides.filter(s => s.warnings.includes("Hidden")).length
  const failed = deck?.slides.filter(s =>
    s.warnings.includes("Notes unavailable"),
  ).length
  return (
    <dialog
      className="deck-review"
      aria-label="Presentation notes"
      ref={dialog}
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => {
        e.preventDefault()
        close()
      }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault()
        load(e.dataTransfer.files)
      }}
    >
      <div className="deck-tools">
        <h2>Speaker notes</h2>
        <input
          type="file"
          hidden
          accept=".pptx"
          aria-label="PowerPoint file"
          ref={input}
          onChange={e => {
            load(e.currentTarget.files)
            e.currentTarget.value = ""
          }}
        />
        {deck && !busy && (
          <button onClick={() => input.current?.click()}>Change file</button>
        )}
        <button aria-label="Close notes" onClick={close}>
          ✕
        </button>
      </div>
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
          <div className="deck-count">
            {deck.slides.length} slides · {hidden} hidden · {missing} without
            notes · {failed} unreadable
          </div>
          <div className="deck-pages">
            <div className="deck-list" aria-label="Slides">
              {deck.slides.map((s, i) => (
                <button
                  key={s.id}
                  aria-current={selected === i ? "page" : undefined}
                  onClick={() => setSelected(i)}
                >
                  Slide {s.number}
                  {s.warnings.includes("Hidden")
                    ? " · Hidden"
                    : !s.notes.trim()
                      ? " · —"
                      : ""}
                </button>
              ))}
            </div>
            <section aria-label="Current slide notes" key={slide.id}>
              <h3>Slide {slide.number}</h3>
              {slide.warnings.length > 0 && (
                <small>{slide.warnings.join(" · ")}</small>
              )}
              <div className="deck-notes">{slide.notes}</div>
            </section>
          </div>
        </>
      ) : (
        <div className="deck-drop">
          <strong>Drop a PowerPoint file here</strong>
          <span>
            Review speaker notes in slide order. PPTX only, up to 100 MiB.
          </span>
          <button className="primary" onClick={() => input.current?.click()}>
            Choose file
          </button>
        </div>
      )}
      <small>
        Notes only. The deck stays on this device and is discarded when you
        close this view. Your script stays unchanged.
      </small>
    </dialog>
  )
}
