// Gemmer appen og hentede OCR-filer (sprogdata m.m.), så den virker offline efter første brug.
const CACHE = 'mona-tool-v14';
const SHELL = ['./', 'index.html', 'scanner.html', 'konto.html', 'konto.css', 'nav.js', 'nav.css', 'sync.js', 'i18n.js', 'i18n-en.js', 'style.css', 'app.js', 'epub.js', 'ordliste.js', 'ocrtext.js', 'imgproc.js', 'batch.js', 'sorter.js', 'lydbog.js', 'bibliotek.js', 'laeser.html', 'laeser.css', 'laeser.js', 'lydmeta.js', 'manifest.json', 'icons/icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isCdn = url.hostname.endsWith('jsdelivr.net') || url.hostname.endsWith('unpkg.com');
  if (isCdn) { // cache først (store, uforanderlige filer)
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
    })));
  } else if (url.origin === location.origin && !url.pathname.startsWith('/api/')) { // netværk først, cache som reserve
    e.respondWith(fetch(e.request).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
    }).catch(() => caches.match(e.request)));
  }
});
