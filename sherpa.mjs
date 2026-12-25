import { readFileSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"

export const pin = JSON.parse(
  readFileSync(new URL("./sherpa.json", import.meta.url)),
)
// The 2.x WebAssembly runtime cannot initialize VoiceDeck's ORT-format graphs.
export const useOrt = pin.version.startsWith("v1.")
const stable = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const runtime = version =>
  `sherpa-onnx-wasm-simd-${version}-en-asr-zipformer`
export const source = version =>
  `https://codeload.github.com/k2-fsa/sherpa-onnx/tar.gz/refs/tags/${version}`

function newer(a, b) {
  const left = a.slice(1).split(".").map(Number)
  const right = b.slice(1).split(".").map(Number)
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2]
}

export function latest(releases, current) {
  return releases
    .filter(
      r =>
        !r.draft &&
        !r.prerelease &&
        stable.test(r.tag_name) &&
        newer(r.tag_name, current) > 0,
    )
    .sort((a, b) => newer(b.tag_name, a.tag_name))[0]
}

async function get(url, headers = {}) {
  const response = await fetch(url, { headers })
  if (!response.ok) throw Error(url + " returned " + response.status)
  return response
}

async function check() {
  const headers = process.env.GITHUB_TOKEN
    ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN }
    : {}
  const releases = await (
    await get(
      "https://api.github.com/repos/k2-fsa/sherpa-onnx/releases?per_page=30",
      headers,
    )
  ).json()
  const release = latest(releases, pin.version)
  if (!release) return console.log("Current:", pin.version)
  const version = release.tag_name
  const asset = release.assets.find(
    a => a.name === runtime(version) + ".tar.bz2",
  )
  let candidate
  if (asset) {
    if (!/^sha256:[0-9a-f]{64}$/.test(asset.digest))
      throw Error("Missing runtime digest")
    candidate = { version, kind: "binary", sha256: asset.digest.slice(7) }
  } else {
    const data = await (await get(source(version))).arrayBuffer()
    candidate = {
      version,
      kind: "source",
      sha256: createHash("sha256").update(new Uint8Array(data)).digest("hex"),
    }
  }
  console.log("Candidate:", candidate)
  if (process.argv.includes("--stage"))
    writeFileSync("sherpa.json", JSON.stringify(candidate, null, 2) + "\n")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await check()
