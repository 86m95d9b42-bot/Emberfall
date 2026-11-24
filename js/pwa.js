'use strict';
/* Registers the service worker so Emberfall can be installed and played offline.
   Service workers need https or localhost, so this does nothing when the page is
   opened straight from disk (file://). */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(error => console.warn('Emberfall: offline support unavailable', error));
  });
}
