// Classic worker for the Emscripten distribution. Keep all model requests local.
const assets = new URL("./sherpa/", self.location.href)
const asset = name => new URL(name, assets).href
const start = performance.now()
const elapsed = since => Math.round(performance.now() - since)
const report = {}
const progress = stage => postMessage({ stage, report })
const prefix = "voicedeck-model:" + assets.href + ":"
importScripts(asset("sherpa-onnx-asr.js"), "./slide-keywords.js")
const name = prefix + self.modelInfo.version + "-" + self.modelInfo.id
async function load(cache, ext, size) {
  const url =
    asset("sherpa-onnx-wasm-main-asr." + ext) + "?model=" + self.modelInfo.id
  const before = performance.now()
  let bytes
  try {
    const hit = await cache?.match(url)
    if (hit) bytes = await hit.arrayBuffer()
  } catch {
    /* Treat inaccessible entries as misses. */
  }
  if (bytes?.byteLength === size) {
    report[ext + " source"] = "Browser storage"
    report[ext + " read ms"] = elapsed(before)
    return bytes
  }
  progress("Downloading " + (ext === "data" ? "English model" : "WASM") + "…")
  const response = await fetch(url, { cache: "reload" })
  if (!response.ok) throw Error("Fetch failed: " + response.status)
  bytes = await response.arrayBuffer()
  if (bytes.byteLength !== size) throw Error("Incomplete " + ext)
  report[ext + " download ms"] = elapsed(before)
  report[ext + " source"] = "Network · temporary"
  if (cache) {
    const write = performance.now()
    try {
      await cache.put(url, new Response(bytes))
      report[ext + " source"] = "Network · saved"
      report[ext + " save ms"] = elapsed(write)
    } catch {
      /* Continue in memory when storage is full. */
    }
  }
  return bytes
}

// Warm the streaming encoder with a nonverbal, varying signal. Never
// play it or publish its hypotheses. Flush lookahead and reset the
// decoder before submitting a single microphone sample.
function prepareCueStream(model, stream) {
  const wave = new Float32Array(46080 + 20480)
  let phase = 0
  for (let i = 0; i < 46080; i++) {
    const t = i / 16000
    phase +=
      (2 * Math.PI * (155 + 32 * Math.sin(t * 7) + 25 * Math.sin(t * 19))) /
      16000
    wave[i] =
      (Math.sin(phase) + Math.sin(phase * 4) + Math.sin(phase * 9)) *
      (0.06 + 0.04 * Math.sin(t * 24))
  }
  stream.acceptWaveform(16000, wave)
  while (model.isReady(stream)) model.decode(stream)
  model.reset(stream)
}

async function boot() {
  let cache
  try {
    cache = await caches.open(name)
  } catch {
    /* Storage disabled */
  }
  progress("Checking model cache…")
  const [compiled, data] = await Promise.all([
    compileRuntime(cache),
    load(cache, "data", self.modelInfo.size),
  ])
  if (cache && !Object.values(report).includes("Network · temporary")) {
    try {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key)
    } catch {
      /* Cleanup is optional. */
    }
  }
  const runtime = performance.now()
  progress("Starting runtime…")
  self.Module = {
    getPreloadedPackage: () => data,
    instantiateWasm(imports, receive) {
      WebAssembly.instantiate(compiled, imports)
        .then(instance => receive(instance, compiled))
        .catch(fail)
      return {}
    },
    locateFile: asset,
    onAbort: reason => postMessage({ error: String(reason) }),
    onRuntimeInitialized() {
      delete self.Module.getPreloadedPackage
      delete self.Module.instantiateWasm
      report["Runtime ms"] = elapsed(runtime)
      progress("Initializing speech engine…")
      const init = performance.now()
      const model = createOnlineRecognizer(self.Module)
      const keywords = new SlideKeywords()
      let spotter
      let stream
      let previous = ""
      let quietSamples = 0,
        spoke = false
      self.onmessage = ({ data }) => {
        if (data.stop) {
          keywords.clear()
          stream?.free()
          stream = undefined
          previous = ""
          quietSamples = 0
          spoke = false
          return
        }
        if (!stream) {
          // A resumed microphone often starts directly on a new note. Give
          // it two 320 ms chunks of context without carrying over old audio.
          // Keep the original alignment for uninterrupted presentations.
          const seconds = data.resuming ? 0.64 : 1
          stream = model.createStream()
          if (data.shortCue) prepareCueStream(model, stream)
          else
            stream.acceptWaveform(
              data.rate,
              new Float32Array(Math.round(data.rate * seconds)),
            )
        }
        if (data.slideCommands && !spotter)
          spotter = createSlideSpotter(self.Module)
        if (data.prepareCue) {
          postMessage({ prepared: true, session: data.session })
          return
        }
        if (data.slideCommands) keywords.accept(data.rate, data.samples)
        // Measure contiguous quiet audio on the same timeline as recognition.
        // A stalled microphone cannot create a pause by elapsed time alone.
        let energy = 0
        for (const sample of data.samples) energy += sample * sample
        if (energy > data.samples.length * 0.000004) {
          quietSamples = 0
          spoke = true
          postMessage({ session: data.session, quiet: false })
        } else if (spoke) {
          quietSamples += data.samples.length
          if (quietSamples >= data.rate * 0.7) {
            spoke = false
            postMessage({ session: data.session, quiet: true })
          }
        }
        stream.acceptWaveform(data.rate, data.samples)
        while (model.isReady(stream)) model.decode(stream)
        const result = model.getResult(stream)
        const text = result.text.trim()
        const final = model.isEndpoint(stream)
        const cue =
          final && text && data.slideCommands
            ? keywords.confirm(data.rate, text, spotter)
            : undefined
        if (text && (final || previous !== text))
          postMessage({
            text,
            final,
            session: data.session,
            segment: result.segment,
            cue,
          })
        // Resetting an empty endpoint can discard speech still in the encoder lookahead.
        if (final && text) {
          keywords.clear()
          model.reset(stream)
        }
        previous = final ? "" : text
      }
      report["Model initialization ms"] = elapsed(init)
      report["Total worker startup ms"] = elapsed(start)
      postMessage({ ready: true, report })
    },
  }
  importScripts(asset("sherpa-onnx-wasm-main-asr.js"))
}
function fail(error) {
  postMessage({ error: String(error) })
}
boot().catch(fail)

async function compileRuntime(cache) {
  const wasm = await load(cache, "wasm", self.modelInfo.wasmSize)
  progress("Compiling WASM…")
  const compile = performance.now()
  const compiled = await WebAssembly.compile(wasm)
  report["WASM compile ms"] = elapsed(compile)
  return compiled
}
