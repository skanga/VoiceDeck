import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import {
  copyFile,
  mkdir,
  mkdtemp,
  rm,
  readFile,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pipeline } from "node:stream/promises"

import { pin, runtime, source, useOrt } from "./sherpa.mjs"
const { version, kind, sha256 } = pin
const model = "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17"
const temp = await mkdtemp(join(tmpdir(), "teleprompter-"))
async function unpack(name, tag, expected, local, fromSource = false) {
  const archive = local || join(temp, name + ".tar.bz2")
  if (!local) {
    console.log("Fetching", name)
    const res = await fetch(
      fromSource
        ? source(tag)
        : `https://github.com/k2-fsa/sherpa-onnx/releases/download/${tag}/${name}.tar.bz2`,
    )
    if (!res.ok) throw Error("Download failed " + res.status)
    await pipeline(res.body, createWriteStream(archive))
  }
  const hash = createHash("sha256")
  for await (const part of createReadStream(archive)) hash.update(part)
  if (hash.digest("hex") !== expected)
    throw Error("Checksum mismatch for " + name)
  execFileSync("tar", [fromSource ? "-xzf" : "-xjf", archive, "-C", temp])
  return join(temp, name)
}
try {
  const fromSource = kind === "source"
  const directory = await unpack(
    fromSource ? "sherpa-onnx-" + version.slice(1) : runtime(version),
    version,
    sha256,
    process.argv[2],
    fromSource,
  )
  const modelDir = await unpack(
    model,
    "asr-models",
    "9c559283e8498d3fe95913c79ca1cb454bb26281ac2b102b41306c7d752765d9",
    process.argv[3],
  )
  if (useOrt)
    execFileSync(process.env.PYTHON || "python", [
      "optimize-model.py",
      modelDir,
    ])
  const suffix = useOrt ? ".ort" : "-epoch-99-avg-1.int8.onnx"
  const dest = "public/sherpa"
  await mkdir(dest, { recursive: true })
  const base = "sherpa-onnx-wasm-main-asr"
  // The Emscripten loader indexes files by byte range in a single data blob.
  const files = [],
    buffers = []
  let end = 0
  for (const part of ["decoder", "encoder", "joiner", "tokens"]) {
    const tokens = part === "tokens"
    const data = await readFile(
      join(modelDir, tokens ? "tokens.txt" : part + suffix),
    )
    const start = end
    end += data.length
    files.push({
      filename: tokens ? "/tokens.txt" : "/" + part + ".onnx",
      start,
      end,
    })
    buffers.push(data)
  }
  let runtimeDir = directory
  let ortVersion
  if (fromSource) {
    const cmake = await readFile(
      join(directory, "cmake/onnxruntime-wasm-simd.cmake"),
      "utf8",
    )
    ortVersion = cmake.match(/releases\/download\/v(\d+\.\d+\.\d+)\//)?.[1]
    if (!ortVersion) throw Error("Unknown WebAssembly ONNX Runtime dependency")
    // Compile with the optimized model already present. Emscripten supplies
    // the matching byte offsets, so no generated loader patch is needed.
    const assets = join(directory, "wasm/asr/assets")
    await rm(assets, { recursive: true, force: true })
    await mkdir(assets)
    for (let i = 0; i < files.length; i++)
      await writeFile(join(assets, files[i].filename.slice(1)), buffers[i])
    execFileSync("bash", ["build-wasm-simd-asr.sh"], {
      cwd: directory,
      stdio: "inherit",
    })
    runtimeDir = join(directory, "build-wasm-simd-asr/install/bin/wasm/asr")
    for (const ext of [".data", ".js"])
      await copyFile(join(runtimeDir, base + ext), join(dest, base + ext))
  } else {
    const js = await readFile(join(runtimeDir, base + ".js"), "utf8")
    const marker = /loadPackage\(\{"files":.*?"remote_package_size":190951044\}/
    if (!marker.test(js)) throw Error("Unexpected sherpa-onnx package layout")
    const loader = js.replace(
      marker,
      "loadPackage(" + JSON.stringify({ files, remote_package_size: end }),
    )
    await writeFile(join(dest, base + ".data"), Buffer.concat(buffers))
    await writeFile(join(dest, base + ".js"), loader)
  }
  await copyFile(join(runtimeDir, base + ".wasm"), join(dest, base + ".wasm"))
  const wrapper = "sherpa-onnx-asr.js"
  const wrapperCode = await readFile(join(runtimeDir, wrapper), "utf8")
  // Avoid constructing a second encoder session to detect the architecture.
  if (!wrapperCode.includes("modelType: ''"))
    throw Error("Unexpected ASR wrapper")
  // Keep a short pause between phrases, but leave time for the end-of-slide
  // warning and audience acknowledgement after the encoder lookahead.
  const endpoint = "rule2MinTrailingSilence: 1.2"
  if (!wrapperCode.includes(endpoint))
    throw Error("Unexpected ASR endpoint config")
  const configured = wrapperCode
    .replace(endpoint, "rule2MinTrailingSilence: 0.65")
    .replace("modelType: ''", "modelType: 'zipformer'")
    .replace("debug: 1", "debug: 0")
  const hash = createHash("sha256")
  const data = await readFile(join(dest, base + ".data"))
  const wasm = await readFile(join(dest, base + ".wasm"))
  hash.update(data).update(wasm)
  const info = {
    version,
    size: data.length,
    ortVersion,
    wasmSize: wasm.length,
    id: hash.digest("hex").slice(0, 16),
  }
  await writeFile(
    join(dest, wrapper),
    "self.modelInfo = " + JSON.stringify(info) + ";\n" + configured,
  )
  console.log("Installed English Zipformer 20M INT8")
} finally {
  await rm(temp, { recursive: true, force: true })
}
