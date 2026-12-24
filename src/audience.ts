// This entry deliberately has no presenter dependencies or persistence.
const screenCanvas = document.querySelector("canvas")!
// Keep the audience surface readable on WebKit, like the rehearsal preview.
const context = screenCanvas.getContext("2d", {
  alpha: false,
  willReadFrequently: true,
})!
const nonce = crypto.randomUUID()
let channel: MessagePort | undefined
let session = ""
let sequence = 0
let heartbeat = 0

function blank() {
  screenCanvas.width = screenCanvas.height = 1
}
function disconnect() {
  blank()
  channel?.close()
  channel = undefined
}
function expired() {
  if (channel && performance.now() - heartbeat >= 10000) disconnect()
  return !channel
}
function connect(event: MessageEvent) {
  const data = event.data
  if (
    !opener ||
    event.source !== opener ||
    event.origin !== location.origin ||
    data?.type !== "READY" ||
    data.nonce !== nonce ||
    typeof data.session !== "string" ||
    !event.ports[0]
  )
    return
  window.removeEventListener("message", connect)
  session = data.session
  heartbeat = performance.now()
  const port = (channel = event.ports[0])
  const ack = () => port.postMessage({ type: "PAINTED", session, sequence })
  port.onmessage = ({ data }) => {
    if (expired() || data?.session !== session) return
    if (data.type === "HEARTBEAT") {
      heartbeat = performance.now()
      ack()
      return
    }
    if (!Number.isSafeInteger(data.sequence) || data.sequence <= sequence)
      return
    if (data.type === "END") {
      disconnect()
      return
    }
    if (data.type !== "FRAME" && data.type !== "BLANK") return
    sequence = data.sequence
    try {
      if (data.type === "BLANK") blank()
      else {
        const { width, height, pixels } = data
        if (
          !(pixels instanceof ArrayBuffer) ||
          !Number.isInteger(width) ||
          !Number.isInteger(height) ||
          width < 1 ||
          height < 1 ||
          width > 2048 ||
          height > 2048 ||
          pixels.byteLength !== width * height * 4
        )
          throw Error()
        // Synchronous pixel replacement avoids any outstanding decodes after Blank.
        const image = new ImageData(
          new Uint8ClampedArray(pixels),
          width,
          height,
        )
        if (screenCanvas.width !== width) screenCanvas.width = width
        if (screenCanvas.height !== height) screenCanvas.height = height
        context.putImageData(image, 0, 0)
      }
      ack()
    } catch {
      blank()
      port.postMessage({ type: "ERROR", session })
      disconnect()
    }
  }
  port.onmessageerror = disconnect
  ack()
}
window.addEventListener("message", connect)
window.addEventListener("pagehide", disconnect)
document.addEventListener("visibilitychange", expired)
setInterval(expired, 500)
window.opener?.postMessage({ type: "HELLO", nonce }, location.origin)
export {}
