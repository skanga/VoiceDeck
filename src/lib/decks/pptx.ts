// PptxViewJS stores document state on window. A separate document per deck
// keeps those references, chart callbacks and embedded fonts out of the app.
import { PPTXViewer } from "pptxviewjs"
import type { Engine } from "./frames"

const open = async (data: ArrayBuffer, ratio: number): Promise<Engine> => {
  const viewer = new PPTXViewer({
    enableThumbnails: false,
    logger: new Proxy(console, { get: () => () => {} }),
  })
  await viewer.loadFile(new Uint8Array(new Uint8Array(data)).buffer)
  return {
    count: viewer.getSlideCount(),
    async draw(index, width) {
      const canvas = document.createElement("canvas")
      const longest = Math.min(width, 2048)
      canvas.width = Math.max(1, Math.round(longest * Math.min(1, ratio)))
      canvas.height = Math.max(1, Math.round(longest / Math.max(1, ratio)))
      await viewer.renderSlide(index, canvas)
      await document.fonts.ready
      return canvas
    },
    dispose() {
      viewer.destroy()
    },
  }
}
Object.assign(window, { openSlides: open })
export type OpenSlides = typeof open
