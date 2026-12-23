import { useEffect, useRef, useState } from "react"
import {
  currentDeck,
  preparePresentation,
  readDeck,
  writeDeck,
  type Snapshot,
  type Saved,
  type Sources,
} from "../../lib/decks/saved"

export function useSavedDeck() {
  const [saved, setSaved] = useState<Saved>()
  const [message, setMessage] = useState("")
  const [enabled, setEnabled] = useState(false)
  const [pending, setPending] = useState(false)
  const active = useRef<{ saved: Saved; draft?: Snapshot } | undefined>(
    undefined,
  )
  const queue = useRef(Promise.resolve())
  const timeout = useRef<number | undefined>(undefined)
  function flush() {
    clearTimeout(timeout.current)
    const binding = active.current
    const draft = binding?.draft
    if (!binding || !draft) return
    binding.draft = undefined
    queue.current = queue.current
      .then(async () => {
        const updated = await writeDeck(binding.saved, draft)
        if (updated) {
          binding.saved = updated
          setSaved(updated)
        }
      })
      .catch(() => {
        if (active.current === binding) {
          active.current = undefined
          setEnabled(false)
        }
        setMessage(
          "Couldn't save changes. Check storage or reopen the latest saved version.",
        )
      })
  }
  function update(snapshot: Snapshot, delay = false) {
    if (!active.current) return
    active.current.draft = snapshot
    clearTimeout(timeout.current)
    if (delay) timeout.current = window.setTimeout(flush, 500)
    else flush()
  }
  function bind(record?: Saved) {
    flush()
    active.current = record ? { saved: record } : undefined
    setEnabled(!!record)
    setMessage("")
  }
  useEffect(() => {
    void currentDeck()
      .then(setSaved)
      .catch(() =>
        setMessage("Local saving unavailable. You can still rehearse."),
      )
    document.addEventListener("visibilitychange", flush)
    window.addEventListener("pagehide", flush)
    return () => {
      flush()
      document.removeEventListener("visibilitychange", flush)
      window.removeEventListener("pagehide", flush)
    }
  }, [])
  async function action(fn: () => Promise<void>) {
    setPending(true)
    setMessage("")
    try {
      flush()
      await queue.current
      await fn()
    } catch (e) {
      setMessage(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Storage unavailable or full. Continue in this window.",
      )
    } finally {
      setPending(false)
    }
  }
  function save(snapshot: Snapshot, files: Sources) {
    if (
      saved &&
      !window.confirm(
        "Replace your saved presentation and its notes on this device?",
      )
    )
      return
    return action(async () => {
      const record = await writeDeck(saved, snapshot, files)
      setSaved(record)
      bind(record)
    })
  }
  function clear() {
    if (
      !window.confirm(
        "Delete the saved presentation, notes and progress from this browser?",
      )
    )
      return
    return action(async () => {
      await writeDeck(active.current?.saved ?? saved)
      bind()
      setSaved(undefined)
    })
  }
  function resume(
    open: (files: File[], record: Saved) => Promise<void>,
    restart: boolean,
  ) {
    return action(async () => {
      const latest = await currentDeck()
      setSaved(latest)
      if (!latest) throw Error("Saved presentation no longer available.")
      const files = await readDeck(latest)
      const first = Math.max(
        0,
        latest.mapping.findIndex(n => n >= 0),
      )
      if (restart)
        latest.reading = { ...latest.reading, source: first, position: -1 }
      await open(
        [files.pptx, files.pdf].filter((f): f is File => !!f),
        latest,
      )
    })
  }
  function prepare() {
    return action(async () => {
      const binding = active.current
      if (!binding) return
      const files = await readDeck(binding.saved)
      await preparePresentation(!!files.pdf, !!files.pptx)
      await readDeck(binding.saved)
      if (active.current === binding) setMessage("Presentation ready offline")
    })
  }
  return {
    enabled,
    saved,
    pending,
    message,
    save,
    clear,
    resume,
    prepare,
    bind,
    update,
    flush,
  }
}
