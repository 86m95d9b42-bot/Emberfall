/* Emberfall service worker.
 *
 * Strategy: network first, cache as fallback. When online you always get the latest
 * files (so pushing to GitHub updates every device on its next launch); when offline
 * the last copies seen are served. Everything in APP_FILES is cached at install so
 * the game works offline right after it is installed.
 *
 * Bump CACHE_VERSION when you add, rename or remove files, so old caches are dropped.
 */
const CACHE_VERSION = 'emberfall-v5';

const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/01-config.js',
  'js/02-utils.js',
  'js/03-hex.js',
  'js/04-units.js',
  'js/05-battle-state.js',
  'js/06-board-queries.js',
  'js/07-combat.js',
  'js/08-enemy-ai.js',
  'js/09-turn-flow.js',
  'js/10-effects.js',
  'js/11-render-board.js',
  'js/12-render-ui.js',
  'js/13-dungeon.js',
  'js/14-raycaster.js',
  'js/15-explore-ui.js',
  'js/16-progression.js',
  'js/17-town.js',
  'js/18-town-render.js',
  'js/19-facilities.js',
  'js/20-input.js',
  'js/21-settings-audio.js',
  'js/22-main.js',
  'js/23-autoplay.js',
  'js/pwa.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(APP_FILES.map(path => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('emberfall-') && key !== CACHE_VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // version.json is how the game learns an update is out: always ask the network, never the cache.
  if (new URL(request.url).pathname.endsWith('/version.json')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
