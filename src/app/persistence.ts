import { makeStore } from "./store"
import {
  navbarSlice,
  storageFailed,
  type NavBarSliceState,
} from "../features/navbar/navbarSlice"
import { contentSlice } from "../features/content/contentSlice"
import { tokenize } from "../lib/word-tokenizer"

const prefix = "voicedeck:"
const displayKey = prefix + "display"
const rememberKey = prefix + "remember"
const key = "current"

function display({
  fontSize,
  margin,
  opacity,
  scrollOffset,
  horizontallyFlipped,
  verticallyFlipped,
}: NavBarSliceState) {
  return {
    fontSize,
    margin,
    opacity,
    scrollOffset,
    horizontallyFlipped,
    verticallyFlipped,
  }
}

function openScript(): Promise<{
  db: IDBDatabase
  text: string
  position: number
}> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(prefix + "script", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("scripts")
    request.onerror = request.onblocked = () => reject()
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      const read = db.transaction("scripts").objectStore("scripts").get(key)
      read.onerror = () => reject()
      read.onsuccess = () =>
        resolve({
          db,
          text: typeof read.result?.text === "string" ? read.result.text : "",
          position: read.result?.position,
        })
    }
  })
}

export async function persistentStore() {
  const navbar = { ...navbarSlice.getInitialState() }
  const content = { ...contentSlice.getInitialState() }
  let db: IDBDatabase | undefined
  try {
    navbar.remember = localStorage.getItem(rememberKey) !== "false"
    const saved = JSON.parse(localStorage.getItem(displayKey) || "{}")
    for (const [name, min, max] of [
      ["fontSize", 10, 200],
      ["margin", 0, 500],
      ["opacity", 0, 100],
      ["scrollOffset", 10, 200],
    ] as const) {
      const value = saved[name]
      if (Number.isInteger(value) && value >= min && value <= max)
        navbar[name] = value
    }
    navbar.horizontallyFlipped = saved.horizontallyFlipped === true
    navbar.verticallyFlipped = saved.verticallyFlipped === true
  } catch {
    navbar.storageError = true
    navbar.remember = false
  }
  try {
    const saved = await Promise.race([
      openScript(),
      new Promise<never>((_, reject) => window.setTimeout(reject, 3000)),
    ])
    db = saved.db
    if (navbar.remember) {
      content.rawText = saved.text
      content.textElements = tokenize(saved.text)
      if (
        Number.isInteger(saved.position) &&
        saved.position > 0 &&
        saved.position < content.textElements.length - 2
      ) {
        content.finalTranscriptIndex = content.interimTranscriptIndex =
          saved.position
      }
    }
  } catch {
    navbar.storageError = true
  }
  const store = makeStore({ navbar, content })
  const fail = () => {
    if (!store.getState().navbar.storageError) store.dispatch(storageFailed())
  }
  let previous = store.getState()
  let timer: number | undefined
  let edited = false
  function flush() {
    window.clearTimeout(timer)
    timer = undefined
    const { navbar, content } = store.getState()
    if (!db) return
    try {
      const tx = db.transaction("scripts", "readwrite")
      tx.onabort = fail
      const scripts = tx.objectStore("scripts")
      const text = content.rawText
      const record = { text, position: content.interimTranscriptIndex }
      if (!navbar.remember || !text.trim()) scripts.delete(key)
      else if (localStorage.getItem(rememberKey) !== "false") {
        if (edited) scripts.put(record, key)
        else {
          // A stale reading tab must not resurrect a deleted or replaced script.
          const current = scripts.get(key)
          current.onsuccess = () => {
            if (current.result?.text === text) scripts.put(record, key)
          }
        }
      }
      edited = false
    } catch {
      fail()
    }
  }
  store.subscribe(() => {
    const state = store.getState()
    const old = previous
    previous = state
    const { navbar, content } = state
    const changed = navbar.remember !== old.navbar.remember
    try {
      if (changed) localStorage.setItem(rememberKey, String(navbar.remember))
      if (
        navbar !== old.navbar &&
        JSON.stringify(display(navbar)) !== JSON.stringify(display(old.navbar))
      )
        localStorage.setItem(displayKey, JSON.stringify(display(navbar)))
    } catch {
      fail()
    }
    if (!navbar.remember && !changed) return
    edited ||= changed || content.rawText !== old.content.rawText
    if (
      changed ||
      (edited && navbar.status !== "editing") ||
      content.interimTranscriptIndex !== old.content.interimTranscriptIndex
    )
      flush()
    else if (edited) {
      window.clearTimeout(timer)
      timer = window.setTimeout(flush, 500)
    }
  })
  const finish = () => {
    if (timer !== undefined) flush()
  }
  window.addEventListener("pagehide", finish)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) finish()
  })
  return store
}
