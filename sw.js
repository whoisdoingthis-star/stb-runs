// Keeps the app itself on the phone so it opens with no signal.
// Bump VERSION whenever any file changes, so phones pick up the new copy.
const VERSION = 'stb-runs-v142';
const SHELL = [
  './', 'index.html', 'styles.css', 'config.js', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/phonestore.js', 'js/leftout.js', 'js/geo.js', 'js/parser.js', 'js/sequence.js', 'js/orderpick.js', 'js/village.js', 'js/timemodel.js', 'js/rows.js', 'js/splash.js', 'js/assistant.js', 'js/shifts.js', 'js/dayplan.js', 'js/notices.js', 'js/spares.js', 'js/stanlines.js', 'js/stansay.js', 'js/shiftsummary.js', 'js/runkm.js', 'js/stanfx.js', 'js/sfx.js', 'js/stanwalk.js', 'js/runhead.js', 'js/photoview.js', 'js/streaks.js', 'js/strays.js', 'js/late.js', 'js/whatsnew.js', 'js/stan.js', 'js/stanvoice.js', 'js/stanvoice-worker.js', 'js/stanchat.js', 'js/avatars.js', 'js/runmap.js', 'js/report.js', 'js/watch.js', 'js/exif.js', 'js/stangame.js', 'js/insights.js', 'js/training.js', 'js/training-sync.js',
  'vendor/supabase.mjs', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png', 'icons/icon-512-maskable.png',
  'assets/stan/scenes/no-runs.webp', 'assets/stan/scenes/run-complete.webp', 'assets/stan/scenes/offline.webp',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  // Clear out older versions of the app, but only those: other caches (Stan's voice, 100 MB,
  // 'stb-stan-voice') must survive an update.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('stb-runs-v') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // database calls go straight to the network
  // Network first so updates arrive quickly; fall back to the saved copy offline.
  // "no-cache" makes the phone check with the server every time instead of
  // reusing its own 10-minute copy, so a new version shows up on the next open.
  const fresh = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(fresh.then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
