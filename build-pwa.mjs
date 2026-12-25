import { pin } from "./sherpa.mjs"
import "./build-notices.mjs"
import { cpSync, readFileSync, writeFileSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"

for (const size of [192, 512]) {
  writeFileSync(
    `build/icon-${size}.png`,
    Buffer.from(readFileSync(`icon-${size}.base64`, "utf8"), "base64"),
  )
}
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  cpSync("node_modules/pdfjs-dist/" + dir, "build/pdf-assets/" + dir, {
    recursive: true,
  })
}
const manifest = JSON.parse(readFileSync("build/.vite/manifest.json", "utf8"))
const deferred = new Set(
  Object.values(manifest)
    .filter(
      entry =>
        entry.isDynamicEntry ||
        ["pptx.html", "audience.html"].includes(entry.src),
    )
    .map(entry => entry.file),
)
deferred.add("pptx.html")
deferred.add("audience.html")
const pdfAssets = readdirSync("build", { recursive: true })
  .map(p => p.replaceAll("\\", "/"))
  .filter(
    p =>
      p.endsWith(".mjs") ||
      (/^pdf-assets\//.test(p) && /\.(bcmap|ttf|pfb|wasm|js)$/.test(p)),
  )
const model = JSON.parse(
  readFileSync("build/sherpa/sherpa-onnx-asr.js", "utf8")
    .split(";")[0]
    .split(" = ")[1],
)
if (model.version !== pin.version || !model.wasmSize)
  throw Error("Speech assets are stale. Run npm run setup:offline before building.")
const files = readdirSync("build", { recursive: true })
  .filter(
    path =>
      /\.(html|js|css|woff2|ttf|webmanifest|svg|png)$/.test(path) &&
      path !== "sw.js" &&
      !path.startsWith("pdf-assets"),
  )
  .map(path => path.replaceAll("\\", "/"))
  .sort()
const code = readFileSync("service-worker.js", "utf8")
const hash = createHash("sha256").update(code)
for (const file of [...files, ...pdfAssets])
  hash.update(file).update(readFileSync("build/" + file))
writeFileSync(
  "build/sw.js",
  `const pdfAssets=${JSON.stringify(pdfAssets)},model=${JSON.stringify(model)}\nconst deferred=${JSON.stringify([...deferred])}\nconst revision="${hash.digest("hex")}"\nconst files=${JSON.stringify(files)}\n${code}`,
)

// Only ship the compiled site. Keep test fixtures and local recordings private.
for (const file of readdirSync("build", { recursive: true })) {
  if (/\.(pptx?|pptm|pdf|wav|mp3|webm|ogg|m4a|flac)$/i.test(file))
    throw Error("Unexpected presentation or recording in build: " + file)
}
