import type { OpenSlides } from "./pptx"
export interface Engine {
  count: number
  draw(
    index: number,
    width: number,
    signal: AbortSignal,
  ): Promise<HTMLCanvasElement>
  dispose(): void
}
export async function openPowerPoint(
  file: Blob,
  ratio: number,
  count: number,
  signal: AbortSignal,
): Promise<Engine> {
  const frame = document.createElement("iframe")
  frame.hidden = true
  frame.title = "PowerPoint rendering helper"
  const remove = () => frame.remove()
  signal.addEventListener("abort", remove, { once: true })
  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve()
      frame.onerror = () => reject(Error("Renderer unavailable"))
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      })
      frame.src = new URL("./pptx.html", document.baseURI).href
      document.body.append(frame)
    })
    const renderer = frame.contentWindow as Window & { openSlides: OpenSlides }
    const engine = await renderer.openSlides(file, ratio)
    signal.throwIfAborted()
    if (engine.count !== count) throw Error("Slide order cannot be verified")
    return {
      ...engine,
      dispose() {
        try {
          engine.dispose()
        } finally {
          remove()
        }
      },
    }
  } catch (e) {
    remove()
    throw e
  } finally {
    signal.removeEventListener("abort", remove)
  }
}

// Serialize calls into the renderer. A foreground request supersedes queued
// previews. Cache only the selected page and immediate neighbours.
export class Frames {
  // Keep at most one transferable snapshot, keyed by the exact cached
  // canvas. A retry or a different page falls back to normal capture.
  private prepared?: { frame: HTMLCanvasElement; image: ImageData }
  takeSnapshot(frame: HTMLCanvasElement) {
    if (this.prepared?.frame !== frame) return
    const { image } = this.prepared
    this.prepared = undefined
    return image
  }
  private cache = new Map<number, HTMLCanvasElement>()
  private thumbs = new Map<number, HTMLCanvasElement>()
  private queue = Promise.resolve()
  private active?: AbortController
  private focus = -1
  private closed = false
  constructor(private engine: Engine) {}
  dispose() {
    this.closed = true
    this.prepared = undefined
    this.active?.abort()
    for (const canvas of [...this.thumbs.values(), ...this.cache.values()])
      canvas.width = canvas.height = 0
    this.thumbs.clear()
    this.cache.clear()
    this.engine.dispose()
  }
  request(page: number, small: boolean, signal: AbortSignal) {
    if (!small && page !== this.focus) {
      this.focus = page
      for (const key of this.cache.keys())
        if (Math.abs(key - page) > 1) this.cache.delete(key)
    }
    const run = async () => {
      signal.throwIfAborted()
      if (this.closed) throw Error("Closed")
      const hit =
        this.cache.get(page) ?? (small ? this.thumbs.get(page) : undefined)
      if (hit) return hit
      const controller = new AbortController()
      const cancel = () => controller.abort()
      this.active = controller
      signal.addEventListener("abort", cancel, { once: true })
      let result: HTMLCanvasElement | undefined
      try {
        result = await this.engine.draw(
          page,
          small ? 240 : 1600,
          controller.signal,
        )
        controller.signal.throwIfAborted()
        if (!result.width || !result.height) throw Error("Empty frame")
        // Copy the completed frame. A late chart callback cannot mutate it.
        const copy = document.createElement("canvas")
        const scale = Math.min(
          1,
          (small ? 192 : 2048) / Math.max(result.width, result.height),
        )
        copy.width = Math.max(1, Math.round(result.width * scale))
        copy.height = Math.max(1, Math.round(result.height * scale))
        const snapshot =
          !small && scale === 1 && result.ownerDocument !== document
        const target = copy.getContext("2d", { willReadFrequently: snapshot })!
        if (snapshot) {
          // Snapshot before releasing the source. On WebKit a deferred
          // cross-document draw can otherwise leave an empty slide.
          const source = result.getContext("2d")!
          const image = source.getImageData(0, 0, copy.width, copy.height)
          target.putImageData(image, 0, 0)
          this.prepared = { frame: copy, image }
        } else {
          target.drawImage(result, 0, 0, copy.width, copy.height)
        }
        if (small) this.thumbs.set(page, copy)
        else if (Math.abs(this.focus - page) <= 1) this.cache.set(page, copy)
        return copy
      } finally {
        if (result) result.width = result.height = 0
        signal.removeEventListener("abort", cancel)
        this.active = undefined
      }
    }
    const pending = this.queue.then(run)
    this.queue = pending.then(
      () => {},
      () => {},
    )
    return pending
  }
}
