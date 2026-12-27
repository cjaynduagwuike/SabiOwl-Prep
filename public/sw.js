// Network first, so a new deploy always wins. The saved copy is only used when offline.
const CACHE = 'sabiowl-v1'
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy))) }
      return response
    }).catch(async () => (await caches.match(request)) ?? (request.mode === 'navigate' && await caches.match('/')) ?? Response.error()),
  )
})
