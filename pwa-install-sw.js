// Service worker liviano para instalación de la PWA.
// No guarda ni intercepta datos de sesión, pagos, Firebase o SMS.
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => { /* La respuesta sigue por red, sin interceptar ni almacenar. */ });
