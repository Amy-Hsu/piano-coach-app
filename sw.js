// Piano Coach: keeps a copy of the app on the device, so the public web page opens fast and works without internet.
// publish.sh replaces 73f2c4d8c2a1 on every publish, so phones and tablets pick up the new files after an update.
const CACHE = 'piano-coach-73f2c4d8c2a1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
// The two fonts come from another site. They are saved too, so the app looks the same without internet.
// FONT_CSS must be the same address as the style sheet link in index.html (publish.sh checks this).
const FONTS = 'piano-coach-fonts-v1';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap';
const FONT_SITES = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// A font site that never answers must not keep a request open forever.
const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('too slow')), ms))]);

// Saves whatever part of the app is missing on this device. Does nothing, and needs no internet, when all of it is there.
async function saveApp() {
  const c = await caches.open(CACHE);
  await Promise.all(ASSETS.map(async (u) => {
    if (await c.match(u)) return;
    const res = await fetch(new Request(u, { cache: 'reload' }));
    if (!res.ok) throw new Error(u + ' ' + res.status);
    await c.put(u, res);
  }));
}

// Saves the font list and the files for Latin letters (Chinese uses the device's own font). Nice to have: the app works without them.
async function saveFonts() {
  const css = await (await font(FONT_CSS)).text();
  const files = css.split('@font-face').filter((b) => b.includes('U+0000-00FF')).map((b) => (b.match(/url\((https:[^)]+)\)/) || [])[1]);
  await Promise.all([...new Set(files)].filter(Boolean).map(font));
}

// The font list or one font file: the saved copy, otherwise fetch it once and keep it.
async function font(url) {
  const c = await caches.open(FONTS);
  const saved = await c.match(url, { ignoreVary: true });
  if (saved) return saved;
  const res = await within(15000, fetch(url));
  if (res.ok) await c.put(url, res.clone());
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(saveApp().then(() => self.skipWaiting())); // the fonts follow below: they must not delay this
});

// Only this app's own old copies are removed: the other apps on the same site keep theirs.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('piano-coach-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The lock screen and the app say "save-offline" each time they open. Fill in what is missing (a browser can clear it),
// tell the app whether it is all there, then see to the fonts.
self.addEventListener('message', (e) => {
  if (e.data !== 'save-offline') return;
  const answer = (saved) => e.ports[0] && e.ports[0].postMessage(saved);
  e.waitUntil(saveApp().then(() => answer(true), () => answer(false)).then(saveFonts).catch(() => {}));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Without the fonts the app uses the device's own.
  if (FONT_SITES.includes(url.hostname)) { e.respondWith(font(req.url).catch(() => Response.error())); return; }
  if (!url.href.startsWith(self.registration.scope)) return; // another app on the same site
  // Answer from the saved copy straight away and refresh it in the background.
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
