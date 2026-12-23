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

const version = "v1.12.29"
const runtime = `sherpa-onnx-wasm-simd-${version}-en-asr-zipformer`
const model = "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17"
const temp = await mkdtemp(join(tmpdir(), "teleprompter-"))
async function unpack(name, tag, expected, local) {
  const archive = local || join(temp, name + ".tar.bz2")
  if (!local) {
    console.log("Fetching", name)
    const res = await fetch(
      `https://github.com/k2-fsa/sherpa-onnx/releases/download/${tag}/${name}.tar.bz2`,
    )
    if (!res.ok) throw Error("Download failed " + res.status)
    await pipeline(res.body, createWriteStream(archive))
  }
  const hash = createHash("sha256")
  for await (const part of createReadStream(archive)) hash.update(part)
  if (hash.digest("hex") !== expected)
    throw Error("Checksum mismatch for " + name)
  execFileSync("tar", ["-xjf", archive, "-C", temp])
  return join(temp, name)
}
try {
  const runtimeDir = await unpack(
    runtime,
    version,
    "5f55313ecfb25cfc36ddcb9f83d638b85af1ffa26baddc27dc8aff226d782460",
    process.argv[2],
  )
  const modelDir = await unpack(
    model,
    "asr-models",
    "9c559283e8498d3fe95913c79ca1cb454bb26281ac2b102b41306c7d752765d9",
    process.argv[3],
  )
  execFileSync(process.env.PYTHON || "python", ["optimize-model.py", modelDir])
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
      join(modelDir, tokens ? "tokens.txt" : part + ".ort"),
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
  const js = await readFile(join(runtimeDir, base + ".js"), "utf8")
  const marker = /loadPackage\(\{"files":.*?"remote_package_size":190951044\}/
  if (!marker.test(js)) throw Error("Unexpected sherpa-onnx package layout")
  const loader = js.replace(
    marker,
    "loadPackage(" + JSON.stringify({ files, remote_package_size: end }),
  )
  await writeFile(join(dest, base + ".data"), Buffer.concat(buffers))
  await writeFile(join(dest, base + ".js"), loader)
  await copyFile(join(runtimeDir, base + ".wasm"), join(dest, base + ".wasm"))
  const wrapper = "sherpa-onnx-asr.js"
  const source = await readFile(join(runtimeDir, wrapper), "utf8")
  // Avoid constructing a second encoder session to detect the architecture.
  if (!source.includes("modelType: ''")) throw Error("Unexpected ASR wrapper")
  // Keep a short pause between phrases, but leave time for the end-of-slide
  // warning and audience acknowledgement after the encoder lookahead.
  const endpoint = "rule2MinTrailingSilence: 1.2"
  if (!source.includes(endpoint)) throw Error("Unexpected ASR endpoint config")
  const configured = source
    .replace(endpoint, "rule2MinTrailingSilence: 0.65")
    .replace("modelType: ''", "modelType: 'zipformer'")
    .replace("debug: 1", "debug: 0")
  const hash = createHash("sha256")
  for (const buffer of buffers) hash.update(buffer)
  const info = { size: end, id: hash.digest("hex").slice(0, 16) }
  await writeFile(
    join(dest, wrapper),
    "self.modelInfo = " + JSON.stringify(info) + ";\n" + configured,
  )
  console.log("Installed English Zipformer 20M INT8")
} finally {
  await rm(temp, { recursive: true, force: true })
}
