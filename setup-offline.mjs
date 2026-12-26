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

import { pin, source, useOrt } from "./sherpa.mjs"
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
  if (kind !== "source")
    throw Error("The keyword recognizer needs a source pin")
  const directory = await unpack(
    "sherpa-onnx-" + version.slice(1),
    version,
    sha256,
    process.argv[2],
    true,
  )
  const keywordDir = await unpack(
    "sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01",
    "kws-models",
    "f170013b4716e41b62b9bfd809687c207cef798ef9bc6534d524e17af9b6561a",
    process.argv[4],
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
  const cmake = await readFile(
    join(directory, "cmake/onnxruntime-wasm-simd.cmake"),
    "utf8",
  )
  const ortVersion = cmake.match(/releases\/download\/v(\d+\.\d+\.\d+)\//)?.[1]
  if (!ortVersion) throw Error("Unknown WebAssembly ONNX Runtime dependency")

  // Use one WASM heap, one ONNX Runtime and one offline cache entry.
  const asr = join(directory, "wasm/asr")
  const assets = join(asr, "assets")
  await rm(assets, { recursive: true, force: true })
  await mkdir(assets)
  for (const part of ["decoder", "encoder", "joiner"]) {
    await copyFile(join(modelDir, part + suffix), join(assets, part + ".onnx"))
    await copyFile(
      join(keywordDir, part + "-epoch-12-avg-2-chunk-16-left-64.int8.onnx"),
      join(assets, "kws-" + part + ".onnx"),
    )
  }
  await copyFile(join(modelDir, "tokens.txt"), join(assets, "tokens.txt"))
  await copyFile(join(keywordDir, "tokens.txt"), join(assets, "kws-tokens.txt"))
  const buildFile = join(asr, "CMakeLists.txt")
  const original = await readFile(buildFile, "utf8")
  const marker = "set(exported_functions"
  if (!original.includes(marker)) throw Error("Unexpected sherpa-onnx exports")
  await writeFile(
    buildFile,
    original.replace(
      marker,
      marker +
        `
  SherpaOnnxCreateKeywordSpotter
  SherpaOnnxCreateKeywordStream
  SherpaOnnxDecodeKeywordStream
  SherpaOnnxDestroyKeywordResult
  SherpaOnnxDestroyKeywordSpotter
  SherpaOnnxGetKeywordResult
  SherpaOnnxIsKeywordStreamReady
  SherpaOnnxResetKeywordStream`,
    ),
  )
  execFileSync("bash", ["build-wasm-simd-asr.sh"], {
    cwd: directory,
    stdio: "inherit",
  })
  const runtimeDir = join(directory, "build-wasm-simd-asr/install/bin/wasm/asr")
  for (const ext of [".data", ".js"])
    await copyFile(join(runtimeDir, base + ext), join(dest, base + ext))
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
  // Upstream's two JS bindings declare different versions of freeConfig.
  // Scope the keyword binding so it cannot overwrite the ASR functions.
  const kws = await readFile(
    join(directory, "wasm/kws/sherpa-onnx-kws.js"),
    "utf8",
  )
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
    "self.modelInfo = " +
      JSON.stringify(info) +
      ";\n" +
      configured +
      "\nself.createKws = (() => {\n" +
      kws +
      "\nreturn createKws;\n})();\n",
  )
  console.log(
    "Installed English Zipformer 20M and GigaSpeech 3.3M keyword spotter",
  )
} finally {
  await rm(temp, { recursive: true, force: true })
}
