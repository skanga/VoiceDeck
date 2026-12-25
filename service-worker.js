// The build prepends files and revision. Keep model binaries in a separate cache.
const root = self.registration.scope
const prefix = "voicedeck-shell:" + root + ":"
const shell = prefix + revision
const urls = new Set(files.map(file => new URL(file, root).href))
const optional = new Set(deferred.map(file => new URL(file, root).href))
const prepared = new URL(".offline-assets", root).href
// If a user explicitly prepared an older shell, stage the same optional
// renderers before activating the upgrade. Failed installs leave it intact.
async function upgrade() {
  for (const key of await caches.keys()) {
    if (!key.startsWith(prefix) || key === shell) continue
    const marker = await (await caches.open(key)).match(prepared)
    if (!marker) continue
    const mode = await marker.json()
    if (!(await prepare(mode, true))) throw Error("Incomplete optional assets")
    return
  }
}
self.addEventListener("install", event => {
  event.waitUntil(
    caches
      .open(shell)
      .then(cache =>
        cache.addAll(
          [...urls]
            .filter(url => !optional.has(url))
            .map(url => new Request(url, { cache: "reload" })),
        ),
      )
      .then(upgrade)
      .catch(async error => {
        await caches.delete(shell)
        throw error
      }),
  )
})
self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== shell) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (event.request.method !== "GET" || !url.href.startsWith(root)) return
  url.search = ""
  if (url.href === root) url.pathname += "index.html"
  if (
    optional.has(url.href) ||
    url.href.startsWith(root + "pdf-assets/") ||
    url.pathname.endsWith(".mjs")
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(shell)
        const hit = await cache.match(url.href)
        if (hit) return hit
        const response = await fetch(event.request)
        if (response.ok)
          await cache.put(url.href, response.clone()).catch(() => {})
        return response
      })(),
    )
    return
  }
  if (!urls.has(url.href)) return
  event.respondWith(
    caches
      .open(shell)
      .then(
        async cache => (await cache.match(url.href)) || fetch(event.request),
      ),
  )
})

// Only local build assets can be requested. Presentation data lives in IndexedDB.
async function prepare({ pdf, pptx }, upgrading = false) {
  const cache = await caches.open(shell)
  const needed = files.filter(
    path =>
      !deferred.includes(path) ||
      path.includes("audience") ||
      (pptx && path.includes("pptx")) ||
      (pdf && path.includes("pdf")),
  )
  if (pdf) needed.push(...pdfAssets)
  const keys = new Set((await cache.keys()).map(request => request.url))
  const missing = needed
    .map(path => new URL(path, root).href)
    .filter(url => !keys.has(url))
  for (let i = 0; i < missing.length; i += 8)
    await cache.addAll(missing.slice(i, i + 8))
  const saved = new Set((await cache.keys()).map(request => request.url))
  if (!needed.every(path => saved.has(new URL(path, root).href))) return false
  await cache.put(prepared, new Response(JSON.stringify({ pdf, pptx })))
  if (upgrading) return true
  const assets = new URL("sherpa/", root).href
  const speech = await caches.open(
    "voicedeck-model:" + assets + ":" + model.version + "-" + model.id,
  )
  for (const [ext, size] of [
    ["data", model.size],
    ["wasm", model.wasmSize],
  ]) {
    const hit = await speech.match(
      assets + "sherpa-onnx-wasm-main-asr." + ext + "?model=" + model.id,
    )
    if (!hit || (await hit.blob()).size !== size) return false
  }
  return true
}
self.addEventListener("message", event => {
  if (event.data?.type !== "PREPARE" || !event.ports[0]) return
  event.waitUntil(
    prepare(event.data)
      .catch(() => false)
      .then(ok => event.ports[0].postMessage(ok)),
  )
})
