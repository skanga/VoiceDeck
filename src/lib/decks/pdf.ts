import { getDocument, GlobalWorkerOptions, AnnotationMode } from "pdfjs-dist"
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url"
import type { Engine } from "./frames"
GlobalWorkerOptions.workerSrc = worker

export async function openPdf(
  file: File,
  signal: AbortSignal,
): Promise<Engine> {
  const base = new URL(
    import.meta.env.DEV ? "./node_modules/pdfjs-dist/" : "./pdf-assets/",
    document.baseURI,
  )
  const data = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-"))
    throw Error("Invalid PDF")
  signal.throwIfAborted()
  const task = getDocument({
    data,
    isEvalSupported: false,
    enableXfa: false,
    stopAtErrors: true,
    maxImageSize: 32 * 1024 * 1024,
    canvasMaxAreaInBytes: 64 * 1024 * 1024,
    cMapUrl: base + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: base + "standard_fonts/",
    wasmUrl: base + "wasm/",
    useWorkerFetch: true,
    verbosity: 0,
  })
  const destroy = () => {
    void task.destroy().catch(() => {})
  }
  signal.addEventListener("abort", destroy, { once: true })
  try {
    const doc = await task.promise
    if (doc.numPages < 1 || doc.numPages > 300)
      throw Error("Unsupported page count")
    return {
      count: doc.numPages,
      async draw(index, width, abort) {
        const page = await doc.getPage(index + 1)
        abort.throwIfAborted()
        const unit = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({
          scale: Math.min(width, 2048) / Math.max(unit.width, unit.height),
        })
        const canvas = document.createElement("canvas")
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        if (!canvas.width || !canvas.height) throw Error("Invalid page")
        const render = page.render({
          canvas,
          viewport,
          annotationMode: AnnotationMode.DISABLE,
        })
        const cancel = () => render.cancel()
        abort.addEventListener("abort", cancel, { once: true })
        try {
          await render.promise
          return canvas
        } finally {
          abort.removeEventListener("abort", cancel)
          page.cleanup()
        }
      },
      dispose: destroy,
    }
  } catch (error) {
    destroy()
    throw error
  } finally {
    signal.removeEventListener("abort", destroy)
  }
}
