export type Reading = {
  source: number
  position: number
  style?: Record<string, number>
  mirror?: boolean
}
export type Snapshot = {
  mapping: number[]
  confirmed: boolean
  skipExtras: boolean
  notes: Record<number, string>
  reading: Reading
}
export type Sources = { pptx?: File; pdf?: File }
export type Saved = Snapshot & { id: string; revision: number }
const name = "voicedeck:presentations"
const key = "active"

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1)
    open.onupgradeneeded = () => open.result.createObjectStore("deck")
    open.onerror = open.onblocked = () =>
      reject(Error("Browser storage unavailable"))
    open.onsuccess = () => resolve(open.result)
  })
}

// One transaction stages the new bytes, switches the pointer and removes the
// old bytes. An abort rolls all three back, so no staging records survive.
async function transact<T>(
  run: (
    store: IDBObjectStore,
    current: Saved | undefined,
    done: (value: T) => void,
  ) => void,
): Promise<T> {
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("deck", "readwrite")
      const store = tx.objectStore("deck")
      let result: T
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? Error("Save cancelled"))
      const read = store.get(key)
      read.onsuccess = () => {
        try {
          run(store, read.result, value => {
            result = value
          })
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  } finally {
    db.close()
  }
}

export const currentDeck = () =>
  transact<Saved | undefined>((_, current, done) => done(current))
export const readDeck = (saved: Saved) =>
  transact<Sources>((store, current, done) => {
    check(saved, current)
    const source = store.get(saved.id)
    source.onsuccess = () => {
      const value = source.result
      if (!value || !(value.pdf?.size || value.pptx?.size))
        store.transaction.abort()
      else done(value)
    }
  })
function check(expected?: Saved, current?: Saved) {
  if (expected?.id !== current?.id || expected?.revision !== current?.revision)
    throw Error(
      "Saved presentation changed in another tab. Reopen before saving.",
    )
}
export function writeDeck(
  expected?: Saved,
  snapshot?: Snapshot,
  files?: Sources,
) {
  return transact<Saved | undefined>((store, current, done) => {
    check(expected, current)
    if (!snapshot) {
      if (current) store.delete(current.id)
      store.delete(key)
      return done(undefined)
    }
    const id = files ? crypto.randomUUID() : current?.id
    if (!id || !snapshot.mapping.length) throw Error("Missing presentation")
    if (files) {
      if (!files.pptx?.size && !files.pdf?.size)
        throw Error("Empty presentation")
      store.add({ pptx: files.pptx, pdf: files.pdf }, id)
      if (current) store.delete(current.id)
    }
    const next = { ...snapshot, id, revision: (current?.revision ?? 0) + 1 }
    store.put(next, key)
    done(next)
  })
}

export async function preparePresentation(pdf: boolean, pptx: boolean) {
  const worker = navigator.serviceWorker?.controller
  if (!worker) throw Error("Reload online to prepare offline access.")
  return new Promise<void>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const timeout = setTimeout(() => {
      port1.close()
      reject(Error("Offline preparation timed out. Retry online."))
    }, 180000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout)
      port1.close()
      if (data === true) resolve()
      else
        reject(
          Error(
            "Offline files incomplete. Wait for speech startup and retry online.",
          ),
        )
    }
    worker.postMessage({ type: "PREPARE", pdf, pptx }, [port2])
  })
}
