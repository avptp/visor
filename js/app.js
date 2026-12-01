/* Aplicació instal·lable (PWA). Tot el que fa falta és en este fitxer, en
 * manifest.webmanifest, en sw.js i en img/icones/ (vegeu APP.md).
 *
 * - Registra el service worker (sw.js), que permet obrir el visor sense connexió.
 * - Si el navegador permet instal·lar el visor (Chrome, Edge, Samsung Internet...),
 *   mostra un avís amb el botó «Instal·la». En iPhone i iPad, on Safari no ho permet
 *   des de la pàgina, l'avís explica com afegir-lo a la pantalla d'inici.
 * - L'avís no ix si el visor ja s'ha obert com a aplicació, si està incrustat en una
 *   altra pàgina o si l'usuari l'ha tancat fa menys de DIES_SILENCI dies.
 */
(function () {
  'use strict';

  const DIES_SILENCI = 30;
  const CLAU = 'visor-app-avis-tancat';
  const ESPERA_MS = 2500;

  const TEXTOS = {
    ca: {
      text: 'Instal·la el visor com a aplicació en el teu dispositiu.',
      boto: 'Instal·la',
      ios: 'Per a tindre el visor com a aplicació, toca el botó Compartir i després «Afegeix a la pantalla d’inici».',
      tanca: 'Tanca',
    },
    es: {
      text: 'Instala el visor como aplicación en tu dispositivo.',
      boto: 'Instalar',
      ios: 'Para tener el visor como aplicación, toca el botón Compartir y después «Añadir a pantalla de inicio».',
      tanca: 'Cerrar',
    },
  };

  const ESTIL = `
.avis.avis-app { align-items: center; border-left-color: var(--turquesa, #5fc1c8); }
.avis-app img { width: 36px; height: 36px; border-radius: 8px; flex: none; }
.avis.avis-app .app-instal {
  flex: none; padding: 6px 12px; border-radius: 8px; font-size: .9rem; font-weight: 600; line-height: 1.3;
  background: var(--turquesa-fosc, #1f7d85); color: #fff;
}
.avis.avis-app .app-instal:hover { background: var(--mari, #30364b); }`;

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href).catch(() => {});
    });
  }

  const esApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let incrustat = false;
  try { incrustat = window.top !== window.self; } catch (e) { incrustat = true; }
  if (esApp || incrustat) return;

  function silenciat() {
    try { return Date.now() - Number(localStorage.getItem(CLAU) || 0) < DIES_SILENCI * 864e5; } catch (e) { return false; }
  }
  function silencia() {
    try { localStorage.setItem(CLAU, String(Date.now())); } catch (e) { /* res */ }
  }

  function t(clau) {
    return TEXTOS[document.documentElement.lang === 'es' ? 'es' : 'ca'][clau];
  }

  let avis = null;
  function tradueix() {
    if (!avis) return;
    avis.querySelectorAll('[data-app-t]').forEach((el) => { el.textContent = t(el.dataset.appT); });
    const x = avis.querySelector('.app-tanca');
    x.setAttribute('aria-label', t('tanca')); x.title = t('tanca');
  }

  function mostra(ios, enInstalla) {
    if (avis || silenciat()) return;
    const cont = document.getElementById('avisos');
    if (!cont) return;
    if (!document.getElementById('estil-app')) {
      const s = document.createElement('style');
      s.id = 'estil-app'; s.textContent = ESTIL;
      document.head.append(s);
    }
    avis = document.createElement('div');
    avis.className = 'avis avis-app';
    avis.setAttribute('role', 'status');
    avis.innerHTML =
      '<img src="img/icones/icona-192.png" alt="" width="36" height="36">' +
      `<p data-app-t="${ios ? 'ios' : 'text'}"></p>` +
      (ios ? '' : '<button type="button" class="app-instal" data-app-t="boto"></button>') +
      '<button type="button" class="app-tanca">×</button>';
    tradueix();
    avis.querySelector('.app-tanca').addEventListener('click', () => { silencia(); amaga(); });
    if (!ios) avis.querySelector('.app-instal').addEventListener('click', enInstalla);
    cont.append(avis);
  }
  function amaga() {
    if (avis) avis.remove();
    avis = null;
  }

  // En canviar d'idioma des dels botons del visor
  document.addEventListener('click', (ev) => {
    if (avis && ev.target.closest('[data-idioma]')) setTimeout(tradueix, 0);
  });

  // Chrome, Edge, Samsung Internet...: el navegador avisa quan el visor es pot instal·lar.
  let peticio = null;
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    peticio = ev;
    setTimeout(() => mostra(false, async () => {
      if (!peticio) return;
      peticio.prompt();
      const r = await peticio.userChoice.catch(() => null);
      peticio = null;
      if (r && r.outcome === 'dismissed') silencia();
      amaga();
    }), ESPERA_MS);
  });
  window.addEventListener('appinstalled', () => { peticio = null; amaga(); });

  // iPhone i iPad: Safari no avisa; només es pot fer des del botó Compartir.
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) setTimeout(() => mostra(true), ESPERA_MS);
})();
