import assert from "node:assert/strict"
import { latest, pin } from "../sherpa.mjs"
const releases = [
  { tag_name: "nightly" },
  { tag_name: "asr-models" },
  { tag_name: "v3.0.0", draft: true },
  { tag_name: "v4.0.0", prerelease: true },
  { tag_name: "v2.0.0-rc1" },
  { tag_name: "v1.9.9" },
  { tag_name: "v1.10.0" },
]
assert.equal(latest(releases, "v1.8.0").tag_name, "v1.10.0")
assert.equal(latest(releases, "v1.10.0"), undefined)
assert.equal(latest(releases, "v2.0.0"), undefined)
assert.match(pin.sha256, /^[a-f0-9]{64}$/)
assert.ok(["source", "binary"].includes(pin.kind))
