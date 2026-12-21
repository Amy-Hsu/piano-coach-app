// Piano Coach: keeps a copy of the app on the device, so the public web page opens fast and works without internet.
// publish.sh replaces b377bd1cf308 on every publish, so phones and tablets pick up the new files after an update.
const CACHE = 'piano-coach-b377bd1cf308';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('piano-coach-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Answer from the saved copy straight away and refresh it in the background.
// Requests to other sites (the Google fonts) go to the network as usual; without internet the app uses the phone's own fonts.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const cached = await c.match(req, { ignoreSearch: true });
    const fresh = fetch(req)
      .then((res) => { if (res.ok) c.put(req, res.clone()); return res; })
      .catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    // Not saved yet: use the network; without internet, open the saved app page instead of an error page.
    return (await fresh) || (req.mode === 'navigate' && await c.match('./index.html')) || Response.error();
  }));
});
