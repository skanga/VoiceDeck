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
  const worker = new Worker("./decode.js?v=12")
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

type SpeechResult = (
  final: string,
  interim: string,
  cue?: string,
  boundary?: boolean,
) => void

export class OfflineRecognizer {
  private worker?: Worker
  private session = ++nextSession
  private completedSegment = -1
  private atEndpoint = false
  private context?: AudioContext
  private capture?: AudioWorkletNode
  private mic?: MediaStream
  private timeout?: number
  shortCue = false
  slideCommands = false
  onquiet?: () => void
  onvoice?: () => void
  private subscriber?: SpeechResult

  constructor(
    private listening: () => void,
    private fail: (reason: string) => void,
  ) {}

  onresult(callback: SpeechResult) {
    this.subscriber = callback
  }

  private resolve?: (worker: Worker) => void
  private prepared?: () => void

  modelReady(worker: Worker) {
    this.resolve?.(worker)
  }
  modelFailed() {
    this.fail("Offline model unavailable. Press Play to retry.")
  }
  result(data: {
    session: number
    segment?: number
    prepared?: boolean
    final: boolean
    text: string
    quiet?: boolean
    cue?: string
    boundary?: boolean
  }) {
    if (data.session !== this.session) return
    if (data.prepared) return this.prepared?.()
    if (data.quiet !== undefined) {
      if (data.quiet) this.onquiet?.()
      else this.onvoice?.()
      return
    }
    if (data.segment !== undefined && data.segment <= this.completedSegment)
      return
    if (!data.final) return this.subscriber?.("", data.text)
    if (data.segment !== undefined) {
      this.completedSegment = data.segment
      this.atEndpoint = true
    }
    try {
      this.subscriber?.(data.text, "", data.cue, data.boundary)
    } finally {
      this.atEndpoint = false
    }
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
      // On a cold start, compiling the first encoder pass can outlast a
      // complete cue. Keep "Starting…" visible until the stream can listen.
      while (this.shortCue) {
        const session = this.session
        await new Promise<void>((resolve, reject) => {
          this.prepared = resolve
          this.timeout = window.setTimeout(
            () =>
              reject(
                Error("Speech preparation timed out. Retry the microphone."),
              ),
            30000,
          )
          worker.postMessage({
            prepareCue: true,
            session,
            shortCue: true,
            slideCommands: this.slideCommands,
          })
        })
        clearTimeout(this.timeout)
        this.prepared = undefined
        if (this.context !== context || this.worker !== worker) return
        if (session === this.session) break
      }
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

  resetStream() {
    // The worker already ends this utterance. Tearing down its stream from
    // a spoken command would discard the beginning of the next phrase.
    if (this.atEndpoint) return
    // Manual navigation and mode changes must still drop queued speech.
    this.completedSegment = -1
    this.session = ++nextSession
    this.prepared?.()
    this.capture?.port.postMessage(this.session)
    this.worker?.postMessage({ stop: true })
  }
  stop() {
    this.capture?.disconnect()
    this.capture = undefined
    clearTimeout(this.timeout)
    if (active === this) active = undefined
    this.resolve = undefined
    this.prepared?.()
    this.prepared = undefined
    this.worker?.postMessage({ stop: true })
    this.worker = undefined
    this.mic?.getTracks().forEach(track => track.stop())
    void this.context?.close()
    this.context = undefined
  }
}
