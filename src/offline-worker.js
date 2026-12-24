// The production build prefixes this script with the exact assets and revisions.
const scope = self.registration.scope
const prefix = 'spidey-royale:' + new URL(scope).pathname + ':'
const shell = prefix + 'client-' + clientVersion
const city = prefix + 'nyc-' + cityVersion
const indexURL = new URL('./', scope).href
const files = new Set(assets.map((path) => new URL(path, scope).href))
self.addEventListener('install', (event) => {
  // A warm HTTP cache normally supplies the same files loaded by the first tab.
  // Install atomically so a partial download cannot replace a playable build.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell)
      const requests = [...files].map(
        (url) => new Request(url, { cache: 'force-cache' }),
      )
      await cache.addAll([
        new Request(indexURL, { cache: 'no-cache' }),
        ...requests,
      ])
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      const names = await caches.keys()
      await Promise.all(
        names
          .filter(
            (key) => key.startsWith(prefix) && key !== shell && key !== city,
          )
          .map((key) => caches.delete(key)),
      )
    })(),
  )
})

async function page(request) {
  // One small HTML request sees a new deployment immediately, preserves invite
  // links and avoids pinning the browser to an obsolete game client.
  try {
    const response = await fetch(request, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(3500),
    })
    if (response.ok) return response
  } catch {
    /* Fall back to the installed game for Solo. */
  }
  return (
    (await caches.match(indexURL, { cacheName: shell, ignoreVary: true })) ||
    fetch(request)
  )
}

async function local(request, name) {
  let cache
  try {
    cache = await caches.open(name)
    // These exact same-origin static files have no per-user variants.
    // A script preload can send Origin where the install request omitted it.
    const hit = await cache.match(request, { ignoreVary: true })
    if (hit) return hit
  } catch {
    /* Storage may be restricted or evicted by the browser. */
  }
  const response = await fetch(request)
  if (cache && response.status === 200 && !response.redirected) {
    try {
      await cache.put(request, response.clone())
    } catch {
      /* Quota full. */
    }
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const r = event.request
  if (r.method !== 'GET' || !r.url.startsWith(scope) || r.headers.has('range'))
    return
  const path = r.url.slice(scope.length).split('?')[0]
  if (r.mode === 'navigate' && (!path || path === 'index.html'))
    event.respondWith(page(r))
  else if (files.has(r.url)) event.respondWith(local(r, shell))
  else if (/^nyc\/(-?\d+_-?\d+\.bin|boroughs\.webp)$/.test(path))
    event.respondWith(local(r, city))
})
