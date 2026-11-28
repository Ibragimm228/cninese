const cacheName = 'moli-app-' + BUILD_ID
const shell = new URL('index.html', self.registration.scope).pathname
const offlineAssets = PRECACHE.map((path) => new URL(path, self.registration.scope).pathname)
const bundled = new Set(offlineAssets)

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(offlineAssets.map((path) => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('moli-app-') && key !== cacheName).map((key) => caches.delete(key)))).then(() => self.clients.claim()))
})

async function serve(request, path) {
  const cache = await caches.open(cacheName)
  if (request.mode === 'navigate') {
    return await cache.match(shell) ?? fetch(request)
  }
  const saved = await cache.match(request, { ignoreVary: true })
  if (saved) return saved
  try {
    const fresh = await fetch(request)
    if (fresh.ok && !fresh.headers.get('content-type')?.includes('text/html')) await cache.put(request, fresh.clone())
    if (fresh.ok || !path.endsWith('.glb')) return fresh
  } catch (error) {
    if (!path.endsWith('.glb')) throw error
  }
  return await cache.match(path.replace(/(?<!-lite)\.glb$/, '-lite.glb')) ?? Response.error()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate' || bundled.has(url.pathname) || /\/assets\/hsk[456]-[\w-]+\.js$/.test(url.pathname) || /\/models\/\w+\.glb$/.test(url.pathname)) {
    event.respondWith(serve(request, url.pathname))
  }
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const learn = new URL('learn', self.registration.scope).href
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (clients) => {
    const existing = clients[0]
    if (existing) { await existing.navigate(learn); return existing.focus() }
    return self.clients.openWindow(learn)
  }))
})
