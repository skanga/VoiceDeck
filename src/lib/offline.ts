let nextSession = 0
let cached: Worker | undefined
let active: OfflineRecognizer | undefined
type Phase = "idle" | "loading" | "ready" | "failed"
let phase: Phase = "idle"
let notify: ((state: Phase) => void) | undefined
let timer: number
let stats = { stage: "", report: {} as Record<string, string | number> }
export const startupSnapshot = () => stats
const listeners = new Set<() => void>()
export function subscribeStartup(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function publish(stage: string, report: typeof stats.report) {
  stats = { stage, report }
  listeners.forEach(fn => fn())
}

function update(state: Phase) {
  phase = state
  notify?.(state)
}

export function releaseModel() {
  clearTimeout(timer)
  cached?.terminate()
  cached = undefined
  update("idle")
}

function prepare() {
  if (cached) return cached
  const worker = new Worker("./decode.js?v=9")
  publish("Starting worker…", {})
  cached = worker
  update("loading")
  const failed = () => {
    if (cached !== worker) return
    releaseModel()
    update("failed")
    active?.modelFailed()
  }
  timer = window.setTimeout(failed, 180000)
  worker.onerror = failed
  worker.onmessage = ({ data }) => {
    if (cached !== worker) return
    if (data.report) publish(data.stage || "", data.report)
    if (data.stage) {
      clearTimeout(timer)
      timer = window.setTimeout(failed, 300000)
      return
    }
    if (data.error) return failed()
    if (data.ready) {
      clearTimeout(timer)
      update("ready")
      active?.modelReady(worker)
    } else active?.result(data)
  }
  return worker
}

export function observeModel(listener: (state: Phase) => void) {
  notify = listener
  try {
    prepare()
    listener(phase)
  } catch {
    update("failed")
  }
  return () => {
    notify = undefined
  }
}

export class OfflineRecognizer {
  private worker?: Worker
  private session = ++nextSession
  private context?: AudioContext
  private capture?: AudioWorkletNode
  private mic?: MediaStream
  private timeout?: number
  shortCue = false
  slideCommands = false
  onquiet?: () => void
  onvoice?: () => void
  private subscriber?: (final: string, interim: string, cue?: string) => void

  constructor(
    private listening: () => void,
    private fail: (reason: string) => void,
  ) {}

  onresult(callback: (final: string, interim: string, cue?: string) => void) {
    this.subscriber = callback
  }

  private resolve?: (worker: Worker) => void

  modelReady(worker: Worker) {
    this.resolve?.(worker)
  }
  modelFailed() {
    this.fail("Offline model unavailable. Press Play to retry.")
  }
  result(data: {
    session: number
    final: boolean
    text: string
    quiet?: boolean
    cue?: string
  }) {
    if (data.session !== this.session) return
    if (data.quiet !== undefined) {
      if (data.quiet) this.onquiet?.()
      else this.onvoice?.()
      return
    }
    if (data.final) this.subscriber?.(data.text, "", data.cue)
    else this.subscriber?.("", data.text)
  }

  async start(resuming = false) {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
        throw new Error(
          "Microphone access needs HTTPS or localhost and AudioWorklet support.",
        )
      }
      const context = (this.context = new AudioContext())
      this.timeout = window.setTimeout(() => {
        this.fail(
          "Audio did not start. Check your audio device and browser playback permissions.",
        )
      }, 15000)
      await context.resume()
      if (this.context !== context) return
      clearTimeout(this.timeout)
      active = this
      const model = prepare()
      const ready =
        phase === "ready"
          ? Promise.resolve(model)
          : new Promise<Worker>(resolve => {
              this.resolve = resolve
            })
      const [worker] = await Promise.all([
        ready,
        context.audioWorklet.addModule("./capture.js?v=3"),
      ])
      if (this.context !== context) return
      this.worker = worker
      if (this.shortCue)
        worker.postMessage({
          prepareCue: true,
          shortCue: true,
          slideCommands: this.slideCommands,
        })
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
      })
      if (this.worker !== worker) {
        mic.getTracks().forEach(track => track.stop())
        return
      }
      this.mic = mic
      this.listening()
      mic.getAudioTracks()[0].onended = () =>
        this.fail("Microphone disconnected.")
      const capture = new AudioWorkletNode(context, "microphone", {
        processorOptions: { session: this.session },
        channelCount: 1,
        channelCountMode: "explicit",
      })
      capture.onprocessorerror = () => {
        if (this.capture === capture)
          this.fail("Audio capture stopped. Retry the microphone.")
      }
      this.capture = capture
      capture.port.onmessage = ({ data }) => {
        if (this.worker === worker && data.session === this.session) {
          worker.postMessage(
            {
              session: this.session,
              samples: data.samples,
              rate: context.sampleRate,
              resuming,
              shortCue: this.shortCue,
              slideCommands: this.slideCommands,
            },
            [data.samples.buffer],
          )
        }
      }
      context
        .createMediaStreamSource(mic)
        .connect(capture)
        .connect(context.destination)
    } catch (err) {
      if (this.context) this.fail(String(err))
    }
  }

  // Drop partial PCM in the worklet and reject already queued frames/results.
  resetStream() {
    this.session = ++nextSession
    this.capture?.port.postMessage(this.session)
    this.worker?.postMessage({ stop: true })
  }
  stop() {
    this.capture?.disconnect()
    this.capture = undefined
    clearTimeout(this.timeout)
    if (active === this) active = undefined
    this.resolve = undefined
    this.worker?.postMessage({ stop: true })
    this.worker = undefined
    this.mic?.getTracks().forEach(track => track.stop())
    void this.context?.close()
    this.context = undefined
  }
}
