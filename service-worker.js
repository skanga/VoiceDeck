// The build prepends files and revision. Keep model binaries in a separate cache.
const root = self.registration.scope
const prefix = "voicedeck-shell:" + root + ":"
const shell = prefix + revision
const urls = new Set(files.map(file => new URL(file, root).href))
self.addEventListener("install", event => {
  event.waitUntil(
    caches
      .open(shell)
      .then(cache =>
        cache.addAll(
          [...urls].map(url => new Request(url, { cache: "reload" })),
        ),
      ),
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
  if (!urls.has(url.href)) return
  event.respondWith(
    caches
      .open(shell)
      .then(
        async cache => (await cache.match(url.href)) || fetch(event.request),
      ),
  )
})
