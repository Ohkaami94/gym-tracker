// Keeps a copy of the app so it opens without internet. It never touches workouts.
// Change VERSION each time any app file changes, or phones will keep the old app.
const PREFIX = "gym-tracker-";
const VERSION = PREFIX + "10";
const FILES = ["./", "index.html", "style.css", "theme.js", "logic.js", "library.js", "app.js",
  "manifest.webmanifest", "icon-180.png", "icon-512.png"];

// Save every file. If one fails, nothing is switched over.
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

// Remove this app's older copies only.
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Use the saved copy first, then the internet.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
