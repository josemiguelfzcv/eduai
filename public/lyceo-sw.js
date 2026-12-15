/* Public offline fallback only. Student pages, API responses and credentials are never cached here. */
const CACHE = 'lyceo-public-shell-v1'
const OFFLINE = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: 'reload' }))))
  // An update waits for older windows to close; it must not interrupt an active exam.
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('lyceo-public-shell-') && key !== CACHE).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(CACHE)
    return await cache.match(OFFLINE) || new Response('You are offline. Reconnect to continue with Lyceo.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }))
})
