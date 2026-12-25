import { pin } from "./sherpa.mjs"
import { readFileSync, readdirSync, writeFileSync } from "node:fs"

// Keep notices alongside distributed code, including assets copied outside Rollup.
const notices = [
  readFileSync("LICENSE", "utf8"),
  `Speech engine: sherpa-onnx ${pin.version} (Apache-2.0)\nhttps://github.com/k2-fsa/sherpa-onnx/tree/${pin.version}\nVoiceDeck configures the wrapper for English and repackages the model.`,
  "Streaming Zipformer 20M (Apache-2.0), converted to ORT format\nhttps://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small",
  "ONNX Runtime 1.17.1 (MIT)\nCopyright (c) Microsoft Corporation. All rights reserved.\nhttps://github.com/microsoft/onnxruntime/tree/v1.17.1",
]
const packages = [
  "@fortawesome/fontawesome-free",
  "@reduxjs/toolkit",
  "@xmldom/xmldom",
  "bulma",
  "bulma-extensions",
  "bulma-slider",
  "chart.js",
  "@kurkle/color",
  "fflate",
  "html-escaper",
  "jszip",
  "pako",
  "lie",
  "immediate",
  "setimmediate",
  "readable-stream",
  "pdfjs-dist",
  "pptxviewjs",
  "react",
  "react-dom",
  "react-redux",
  "redux",
  "redux-thunk",
  "reselect",
  "immer",
  "scheduler",
  "use-sync-external-store",
]
for (const name of packages) {
  const dir = "node_modules/" + name
  const meta = JSON.parse(readFileSync(dir + "/package.json", "utf8"))
  const license = readdirSync(dir).find(file => /^license(\.|$)/i.test(file))
  if (!license) throw new Error("Missing notice for " + name)
  notices.push(
    name +
      " " +
      meta.version +
      "\n" +
      readFileSync(dir + "/" + license, "utf8"),
  )
}
for (const dir of ["standard_fonts", "wasm", "cmaps"]) {
  const folder = "node_modules/pdfjs-dist/" + dir
  for (const file of readdirSync(folder)
    .filter(f => f.startsWith("LICENSE"))
    .sort())
    notices.push(
      dir + "/" + file + "\n" + readFileSync(folder + "/" + file, "utf8"),
    )
}
writeFileSync(
  "build/THIRD-PARTY.txt",
  notices.join("\n\n--------------------\n\n"),
)
