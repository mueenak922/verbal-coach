// VerbalCoach service worker – exists ONLY to make the app installable.
// It caches nothing: every request goes straight to the network as usual,
// so you always see the latest passages and the latest deployed version.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
// A fetch listener is still required by some older Android browsers to offer "Install".
// We don't call respondWith(), so the browser handles every request normally.
self.addEventListener('fetch', () => {})
