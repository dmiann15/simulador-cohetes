// Primero la red, y la copia guardada si no hay conexión. Cambiar VERSION al publicar cambios.
const VERSION = 'cohetes-6';
const ARCHIVOS = ['./', 'index.html', 'calculos.js', 'contenido.js', 'asistente.js', 'escena.js', 'analisis.js', 'registro.js', 'app.js', 'manifest.webmanifest', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png', 'fuentes/barlow-latin-400-normal.woff2', 'fuentes/barlow-latin-600-normal.woff2', 'fuentes/barlow-condensed-latin-700-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cohetes-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(VERSION).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
