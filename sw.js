/* Service worker del visor de l'AVPTP (aplicació instal·lable).
 *
 * - Visor i dades: primer la xarxa, perquè sempre es veja la versió publicada. Cada fitxer
 *   que es baixa se'n guarda una còpia, que es fa servir si no hi ha connexió o si la
 *   xarxa tarda massa.
 * - Llibreries (unpkg): de la còpia guardada; les adreces porten la versió.
 * - Mapes de fons: es guarden els últims mosaics vistos (fins a MAX_MOSAICS), perquè
 *   les zones ja consultades es vegen també sense connexió.
 *
 * Per a publicar canvis en el visor o en les dades no cal tocar res d'ací.
 * Només cal pujar VERSIO si es canvia este mateix fitxer.
 */
const VERSIO = '1';
const CACHE_APP = 'visor-app';
const CACHE_LLIBRERIES = 'visor-llibreries-' + VERSIO;
const CACHE_MAPES = 'visor-mapes';
const MAX_MOSAICS = 800;
const ESPERA_XARXA_MS = 4000;

const BASE = new URL('./', self.location).href;

// El mínim per a obrir el visor sense connexió. La resta es guarda en la primera visita.
const FITXERS_APP = [
  './',
  'manifest.webmanifest',
  'css/visor.css',
  'js/i18n.js',
  'js/informe.js',
  'js/visor.js',
  'js/app.js',
  'img/avptp-blanc.svg',
  'img/avptp-isotip.svg',
  'img/icones/icona-192.png',
  'img/icones/icona-512.png',
  'img/icones/apple-touch-icon.png',
  'dades/config.json',
];
const LLIBRERIES = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
];

const HOSTS_LLIBRERIES = ['unpkg.com'];
const HOSTS_MAPES = ['tiles.openfreemap.org', 'www.ign.es'];

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const app = await caches.open(CACHE_APP);
    await Promise.allSettled(FITXERS_APP.map((u) => app.add(u)));
    const llib = await caches.open(CACHE_LLIBRERIES);
    await Promise.allSettled(LLIBRERIES.map((u) =>
      llib.add(new Request(u, { mode: 'cors', credentials: 'omit' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const n of await caches.keys()) {
      if (n.startsWith('visor-llibreries-') && n !== CACHE_LLIBRERIES) await caches.delete(n);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.url.startsWith(BASE)) {
    ev.respondWith(primerXarxa(req, CACHE_APP, req.mode === 'navigate'));
  } else if (HOSTS_LLIBRERIES.includes(url.hostname)) {
    ev.respondWith(primerCache(req, CACHE_LLIBRERIES));
  } else if (HOSTS_MAPES.includes(url.hostname)) {
    // Els mosaics i les fonts no canvien; l'estil i la descripció del mapa vectorial sí.
    const esMosaic = /\.(pbf|mvt|png|jpe?g|webp)$/i.test(url.pathname) || /GetTile/i.test(url.search);
    ev.respondWith(esMosaic
      ? primerCache(req, CACHE_MAPES, true)
      : primerXarxa(req, CACHE_MAPES, false));
  }
  // La resta (documents PDF, enllaços externs...) va directament a la xarxa.
});

async function primerXarxa(req, nomCache, esNavegacio) {
  const cache = await caches.open(nomCache);
  // Sense la consulta (?hl=ca, ?v=...): el fitxer és el mateix.
  const clau = esNavegacio ? BASE : req.url.split('?')[0];

  const xarxa = fetch(req).then((r) => {
    if (r.ok && r.type !== 'opaque') cache.put(clau, r.clone());
    return r;
  });

  const guardat = await cache.match(clau, { ignoreVary: true });
  if (!guardat) return xarxa.catch(() => Response.error());

  // Si la xarxa no respon a temps, es servix la còpia (i la xarxa l'actualitza igualment).
  const espera = new Promise((res) => setTimeout(() => res(guardat), ESPERA_XARXA_MS));
  return Promise.race([xarxa.catch(() => guardat), espera]);
}

async function primerCache(req, nomCache, limita = false) {
  const cache = await caches.open(nomCache);
  const guardat = await cache.match(req, { ignoreVary: true });
  if (guardat) return guardat;
  try {
    const r = await fetch(req);
    if (r.ok && r.type !== 'opaque') {
      await cache.put(req, r.clone());
      if (limita) retalla(cache);
    }
    return r;
  } catch (e) {
    return Response.error();
  }
}

let retallant = false;
async function retalla(cache) {
  if (retallant) return;
  retallant = true;
  try {
    const claus = await cache.keys();
    for (let i = 0; i < claus.length - MAX_MOSAICS; i++) await cache.delete(claus[i]);
  } finally {
    retallant = false;
  }
}
