import { useEffect, useRef, useState } from "react"
import type { Frames } from "../../lib/decks/frames"

export function Preview({
  frames,
  page,
  small = false,
  retry,
  onReady,
}: {
  frames: Frames
  page: number
  small?: boolean
  retry?: () => void
  onReady?: (page: number, canvas: HTMLCanvasElement, image?: ImageData) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  useEffect(() => {
    const element = canvas.current!
    let job: AbortController | undefined
    let observer: IntersectionObserver | undefined
    let disposed = false
    function render() {
      job?.abort()
      const active = (job = new AbortController())
      setState("loading")
      frames
        .request(page, small, active.signal)
        .then(frame => {
          if (active.signal.aborted) return
          const image = onReady && frames.takeSnapshot(frame)
          if (element.width !== frame.width) element.width = frame.width
          if (element.height !== frame.height) element.height = frame.height
          const ctx = element.getContext("2d", {
            willReadFrequently: !!onReady,
          })!
          if (image) ctx.putImageData(image, 0, 0)
          else {
            ctx.clearRect(0, 0, frame.width, frame.height)
            ctx.drawImage(frame, 0, 0)
          }
          setState("ready")
          onReady?.(page, element, image)
        })
        .catch(() => {
          if (!active.signal.aborted) setState("failed")
        })
    }
    if (small) {
      observer = new IntersectionObserver(([item]) => {
        if (disposed) return
        if (item.isIntersecting) render()
        else {
          job?.abort()
          element.width = 1
          element.height = 1
        }
      })
      observer.observe(element)
    } else render()
    return () => {
      disposed = true
      job?.abort()
      observer?.disconnect()
      // Release the backing store even when tooling retains detached nodes.
      element.width = element.height = 0
    }
  }, [frames, page, small, onReady])
  return (
    <div className={small ? "mini" : "frame"} data-state={state}>
      <canvas
        ref={canvas}
        aria-hidden={small}
        aria-label={small ? undefined : "Slide preview"}
      />
      {!small && state === "loading" && <span role="status">Rendering…</span>}
      {!small && state === "failed" && (
        <div role="alert">
          Couldn’t render this slide. Try a PDF export.
          <button onClick={retry}>Retry</button>
        </div>
      )}
    </div>
  )
}
