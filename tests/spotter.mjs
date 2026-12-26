// The public speech package must contain both recognizers in the same WASM.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const dir = new URL("../public/sherpa/", import.meta.url)
const bytes = ext =>
  readFileSync(new URL("sherpa-onnx-wasm-main-asr." + ext, dir))
const wasm = await WebAssembly.compile(bytes("wasm"))
const wrapper = readFileSync(new URL("sherpa-onnx-asr.js", dir), "utf8")
assert.ok(wrapper.includes("createKws"), "Keyword recognizer missing")
const js = bytes("js").toString()
for (const name of [
  "CreateKeywordSpotter",
  "DecodeKeywordStream",
  "ResetKeywordStream",
]) {
  assert.ok(js.includes("SherpaOnnx" + name), name)
}
assert.ok(WebAssembly.Module.exports(wasm).length > 0)
