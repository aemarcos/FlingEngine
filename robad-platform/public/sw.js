const CACHE_NAME = 'robad-shell-v125-bacon-r6-textures';
const APP_SHELL = [
  '/',
  '/index.html',
  '/style.css',
  '/client-v1.9.113.js',
  '/client-v1.9.109.js',
  '/client-v1.9.108.js',
  '/client-v1.9.107.js',
  '/client-v1.9.106.js',
  '/client-v1.9.105.js',
  '/head-pressure-pose.mjs',
  '/client-v1.9.104.js',
  '/client-v1.9.100.js',
  '/client-v1.9.99.js',
  '/avatar-motion.mjs',
  '/high-speed-slide.mjs',
  '/client-v1.9.98.js',
  '/avatar-fit.mjs',
  '/native-physics/old-spring.js',
  '/native-physics/aemarcos-old-spring.wasm',
  '/native-renderer/renderer.js',
  '/native-renderer/aemarcos-renderer.wasm',
  '/audio/classic-walk.mp3',
  '/audio/classic-jump.mp3',
  '/audio/classic-getup.mp3',
  '/audio/classic-fling-scream.mp3',
  '/assets/classic-default-face.png',
  
  '/pwa.js',
  '/vr-connect.html',
  '/vr-connect.js',
  '/xbox.html',
  '/xbox-launch.js',
  '/xbox-controller.mjs',
  '/manifest.webmanifest',
  '/icons/robad-192.png',
  '/icons/robad-512.png',
  '/assets/robad-logo.png',
  '/assets/bacon-face.png',
  '/assets/bacon-hair.png',
  '/assets/maintenance-surprised.png',
  '/offline.html',
  '/maintenance.html',
  '/icons/chat-social.png',
  '/loading-spinner.gif',
  '/gifs/wave.gif',
  '/gifs/lol.gif',
  '/gifs/wow.gif',
  '/gifs/gg.gif',
  '/gifs/love.gif',
  '/gifs/cry.gif'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
    return;
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    }
    return response;
  })));
});
