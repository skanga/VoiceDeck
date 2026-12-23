import { readFileSync, writeFileSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"

for (const size of [192, 512]) {
  writeFileSync(
    `build/icon-${size}.png`,
    Buffer.from(readFileSync(`icon-${size}.base64`, "utf8"), "base64"),
  )
}
const files = readdirSync("build", { recursive: true })
  .filter(
    path =>
      /\.(html|js|css|woff2|ttf|webmanifest|svg|png)$/.test(path) &&
      path !== "sw.js",
  )
  .map(path => path.replaceAll("\\", "/"))
  .sort()
const code = readFileSync("service-worker.js", "utf8")
const hash = createHash("sha256").update(code)
for (const file of files)
  hash.update(file).update(readFileSync("build/" + file))
writeFileSync(
  "build/sw.js",
  `const revision="${hash.digest("hex")}"\nconst files=${JSON.stringify(files)}\n${code}`,
)
