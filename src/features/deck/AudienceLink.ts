export type AudienceState =
  | "off"
  | "blocked"
  | "connecting"
  | "blank"
  | "sending"
  | "live"
  | "disconnected"

// Safari can reject readback from the composited preview. Retry once on
// a fresh, detached surface, keeping Blank and End synchronous.
function capture(canvas: HTMLCanvasElement) {
  const { width, height } = canvas
  try {
    return canvas.getContext("2d")!.getImageData(0, 0, width, height).data
      .buffer
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "InvalidStateError"))
      throw error
    const copy = document.createElement("canvas")
    try {
      copy.width = width
      copy.height = height
      const context = copy.getContext("2d", { willReadFrequently: true })!
      context.drawImage(canvas, 0, 0)
      return context.getImageData(0, 0, width, height).data.buffer
    } finally {
      copy.width = copy.height = 0
    }
  }
}

// The only visual input is the unadorned slide canvas. Never capture the window.
export class AudienceLink {
  private popup?: Window
  private port?: MessagePort
  private session = ""
  private sequence = 0
  private lastReply = 0
  private sharing = false
  private tick?: number
  private url = new URL("./audience.html", document.baseURI)
  constructor(private report: (state: AudienceState) => void) {}

  open = () => {
    this.end()
    let popup: Window | null
    try {
      popup = window.open(
        this.url.href,
        "_blank",
        "popup,width=1152,height=648",
      )
    } catch {
      popup = null
    }
    if (!popup || popup.closed) {
      this.report("blocked")
      return
    }
    this.popup = popup
    window.focus()
    this.report("connecting")
    this.lastReply = performance.now()
    window.addEventListener("message", this.hello)
    window.addEventListener("pagehide", this.end)
    this.tick = window.setInterval(() => {
      if (popup.closed || performance.now() - this.lastReply >= 10000)
        this.lost()
      else this.port?.postMessage({ type: "HEARTBEAT", session: this.session })
    }, 2000)
  }
  private hello = (event: MessageEvent) => {
    if (
      !this.popup ||
      event.source !== this.popup ||
      event.origin !== location.origin ||
      event.data?.type !== "HELLO" ||
      typeof event.data.nonce !== "string" ||
      this.popup.location.href !== this.url.href
    )
      return
    this.port?.close()
    this.sharing = false
    this.sequence = 0
    this.lastReply = performance.now()
    this.report("connecting")
    const { port1, port2 } = new MessageChannel()
    this.port = port1
    const session = (this.session = crypto.randomUUID())
    port1.onmessage = ({ data }) => {
      if (this.port !== port1 || data?.session !== session) return
      if (data.type === "ERROR") return this.lost()
      if (data.type !== "PAINTED" || data.sequence !== this.sequence) return
      this.lastReply = performance.now()
      this.report(this.sharing ? "live" : "blank")
    }
    port1.onmessageerror = () => {
      if (this.port === port1) this.lost()
    }
    this.popup.postMessage(
      { type: "READY", nonce: event.data.nonce, session },
      location.origin,
      [port2],
    )
  }
  synchronized() {
    return (
      this.sharing &&
      !!this.popup &&
      !this.popup.closed &&
      !!this.port &&
      performance.now() - this.lastReply < 10000
    )
  }
  show(canvas: HTMLCanvasElement) {
    this.sharing = true
    this.frame(canvas)
  }
  frame(canvas: HTMLCanvasElement, image?: ImageData) {
    if (!this.port || !this.sharing) return
    try {
      const { width, height } = canvas
      const pixels = image?.data.buffer ?? capture(canvas)
      this.report("sending")
      this.port.postMessage(
        {
          type: "FRAME",
          session: this.session,
          sequence: ++this.sequence,
          width,
          height,
          pixels,
        },
        [pixels],
      )
    } catch {
      this.lost()
    }
  }
  blank = () => {
    this.sharing = false
    this.port?.postMessage({
      type: "BLANK",
      session: this.session,
      sequence: ++this.sequence,
    })
    this.report("blank")
  }
  private lost() {
    this.end()
    this.report("disconnected")
  }
  close = () => {
    const popup = this.popup
    this.end()
    if (!popup || popup.closed) return
    try {
      // Leave a window alone if the user navigated it away from VoiceDeck.
      if (
        popup.location.href === this.url.href ||
        popup.location.href === "about:blank"
      )
        popup.close()
    } catch {
      // The popup has navigated to a different origin.
    }
  }
  end = () => {
    clearInterval(this.tick)
    window.removeEventListener("message", this.hello)
    window.removeEventListener("pagehide", this.end)
    this.sharing = false
    if (this.port) {
      for (const type of ["BLANK", "END"])
        this.port.postMessage({
          type,
          session: this.session,
          sequence: ++this.sequence,
        })
      this.port.close()
      this.port = undefined
    }
    this.popup = undefined
  }
}
