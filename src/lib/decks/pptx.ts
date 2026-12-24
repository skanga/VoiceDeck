// PptxViewJS stores document state on window. A separate document per deck
// keeps those references, chart callbacks and embedded fonts out of the app.
import { PPTXViewer } from "pptxviewjs"
import type { Engine } from "./frames"

// The renderer has its own window. Track only blob URLs created in it.
const urls = new Set<string>()
const create = URL.createObjectURL.bind(URL)
const revoke = URL.revokeObjectURL.bind(URL)
URL.createObjectURL = blob => {
  const url = create(blob)
  urls.add(url)
  return url
}
URL.revokeObjectURL = url => {
  urls.delete(url)
  revoke(url)
}

const open = async (data: Blob, ratio: number): Promise<Engine> => {
  const viewer = new PPTXViewer({
    enableThumbnails: false,
    // Frames snapshots the completed slide and releases the scratch canvas.
    autoChartRerenderDelayMs: 0,
    logger: new Proxy(console, { get: () => () => {} }),
  })
  let closed = false
  function dispose() {
    if (closed) return
    closed = true
    window.removeEventListener("pagehide", dispose)
    try {
      viewer.destroy()
    } finally {
      for (const url of urls) revoke(url)
      urls.clear()
    }
  }
  window.addEventListener("pagehide", dispose)
  try {
    // Read inside this realm so the viewer receives its own ArrayBuffer.
    await viewer.loadFile(await new Blob([data]).arrayBuffer())
  } catch (error) {
    dispose()
    throw error
  }
  return {
    count: viewer.getSlideCount(),
    async draw(index, width) {
      const canvas = document.createElement("canvas")
      const longest = Math.min(width, 2048)
      canvas.width = Math.max(1, Math.round(longest * Math.min(1, ratio)))
      canvas.height = Math.max(1, Math.round(longest / Math.max(1, ratio)))
      // The first context request sets the backing store for the viewer.
      // Full slides are read back across the iframe before it releases them.
      if (!canvas.getContext("2d", { willReadFrequently: true }))
        throw Error("Slide canvas unavailable")
      await viewer.renderSlide(index, canvas)
      await document.fonts.ready
      return canvas
    },
    dispose,
  }
}
Object.assign(window, { openSlides: open })
export type OpenSlides = typeof open
