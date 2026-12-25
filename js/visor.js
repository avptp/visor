
/* Visor de la xarxa de transport públic · AVPTP
 *
 * Llig dades/config.json, els GeoJSON que s'hi indiquen i la documentació,
 * i mostra la fitxa de cada element en seleccionar-lo. Tipus d'element:
 *   linia      línia de ferrocarril (servei, codi, color, parades)
 *   concessio  concessió d'autobús interurbà (servei, linies_bus)
 *   node       estació principal d'autobusos o d'Adif (subtipus, estacions)
 * Camps opcionals de les línies i concessions:
 *   estat      «servei» (per defecte), «projecte» o «proposta» (proposta de l'AVPTP): les línies en
 *              projecte es dibuixen amb guions i les propostes amb ratlla-punt; les propostes estan
 *              amagades d'inici i només es veuen si s'activen al filtre d'estat
 *   complet    recorregut sencer (MultiLineString) quan la geometria està retallada al límit de la
 *              Comunitat: es mostra difuminat en seleccionar la línia
 *   ramals     [{nom, parades}] per a les línies amb ramals (es mostren davall del recorregut)
 * Les estacions (tipus «estacio») no es poden seleccionar: només es mostren com a
 * parades de la línia seleccionada i al seu recorregut.
 */
'use strict';

(() => {
  const TEXTOS = window.VISOR_TEXTOS;
  const E = {
    cfg: null, meta: null, idioma: 'ca', editor: false,
    mapa: null, renderer: null, base: null, etiquetesBase: null, idBase: null,
    objectes: new Map(), alies: new Map(), estacions: new Map(), docs: new Map(), index: [],
    perServei: new Map(), regles: [],
    actius: new Set(), ocults: new Set(), desplegats: new Set(),
    sel: null, halo: null, parades: null, complet: null, radi: 0,
    // Les propostes de l'AVPTP comencen amagades: només es veuen si l'usuari les activa
    estatsOcults: new Set(['proposta']),
    vista: null,
  };
  const INTERNES = new Set(['observacio', 'operador', 'tipus_text', 'parades_punts', 'id', 'id_avptp', 'tipus', 'servei', 'serveis', 'nom', 'nom_ca', 'nom_es', 'codi', 'color',
    'parades', 'linies', 'sistema', 'sistema_es', 'subtipus', 'estacions', 'nodes', 'productes', 'concessions',
    'linies_bus', 'linies_bus_es', 'n_parades', 'web', 'estat', 'complet', 'ramals', 'corredor', 'fora_cv']);
  const ESTATS = ['servei', 'projecte', 'proposta'];
  // «Licitat» (encara sense servici) es tracta com «en projecte» per a dibuixar i filtrar
  const estatDe = (o) => {
    const e = o.f.properties.estat;
    if (e === 'proposta') return 'proposta';
    return ['projecte', 'licitat'].includes(e) ? 'projecte' : 'servei';
  };
  // Traç segons l'estat: continu (en servici), guions (en projecte) o ratlla-punt (proposta AVPTP).
  // El punt és un guió de llargària quasi nul·la que el remat redó convertix en un cercle.
  const tracEstat = (o, g) => {
    const e = estatDe(o);
    if (e === 'projecte') return { lineCap: 'butt', dashArray: `${g * 2.6} ${g * 1.6}` };
    if (e === 'proposta') return { lineCap: 'round', dashArray: `${g * 3} ${g * 2.4} 0.1 ${g * 2.4}` };
    return { lineCap: 'round', dashArray: null };
  };

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esMobil = () => matchMedia('(max-width: 700px)').matches;
  const ordre = (a, b) => String(a).localeCompare(String(b), 'ca', { numeric: true });

  const SVG_TANCA = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const SVG_MINIMITZA = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_AILLAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3" fill="currentColor"/><path d="M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M13 3h2.5A1.5 1.5 0 0 1 17 4.5V7M17 13v2.5a1.5 1.5 0 0 1-1.5 1.5H13M7 17H4.5A1.5 1.5 0 0 1 3 15.5V13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const SVG_TORNA = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_LLOC = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18s-5.5-5.2-5.5-9.3a5.5 5.5 0 0 1 11 0C15.5 12.8 10 18 10 18Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="10" cy="8.6" r="2" fill="currentColor"/></svg>';
  const SVG_FLETXA = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_BUS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M5 2.5h10a2 2 0 0 1 2 2V14a1.5 1.5 0 0 1-1 1.4V17a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1.5H7V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-1.6A1.5 1.5 0 0 1 3 14V4.5a2 2 0 0 1 2-2Zm0 3v4.5h10V5.5H5Zm1 6.6a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm8 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Z"/></svg>';
  const SVG_PDF = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5h6.5L16 7v9.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.5 2.5V7H16M10 9.5v5m0 0-2.2-2.2M10 14.5l2.2-2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_NODE = {
    ferrocarril: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#fff" stroke="#30364b" stroke-width="4"/><circle cx="12" cy="12" r="3" fill="#5fc1c8"/></svg>',
    bus: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#30364b" stroke="#fff" stroke-width="1.5"/><g transform="translate(4.4 4.2) scale(.76)" color="#fff">' +
      SVG_BUS.replace(/^<svg[^>]*>|<\/svg>$/g, '') + '</g></svg>',
  };

  /* ---------- Idioma ---------- */

  function t(clau, vars = {}) {
    let s = TEXTOS[E.idioma][clau] ?? TEXTOS.ca[clau] ?? clau;
    if (Array.isArray(s)) s = s[(vars.n ?? 2) === 1 ? 0 : 1];
    return String(s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  }
  const tx = (obj) => (obj && typeof obj === 'object' ? (obj[E.idioma] ?? obj.ca ?? '') : (obj ?? ''));
  const nomDe = (p) => (E.idioma === 'es' ? (p.nom_es || p.nom) : (p.nom_ca || p.nom)) || p.id;
  const sistemaDe = (p) => (E.idioma === 'es' ? (p.sistema_es || p.sistema) : p.sistema) || '';
  const nomServei = (s) => tx(E.cfg.serveis[s]?.nom) || s;

  function normIdioma(v) {
    if (!v) return null;
    v = String(v).toLowerCase();
    if (/^(ca|va|val)/.test(v)) return 'ca';
    if (/^es/.test(v)) return 'es';
    return null;
  }
  function galeta(nom) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + nom + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }
  function idiomaInicial() {
    const q = new URLSearchParams(location.search).get('hl');
    let desat = null;
    try { desat = localStorage.getItem('visor-idioma'); } catch { /* sense emmagatzematge */ }
    return normIdioma(q) || normIdioma(galeta('language')) || normIdioma(desat) ||
      (normIdioma(navigator.language) === 'es' ? 'es' : 'ca');
  }

  function posaIdioma(idioma, desa = false) {
    E.idioma = idioma;
    document.documentElement.lang = idioma === 'ca' ? 'ca' : 'es';
    if (desa) {
      // Mateixa galeta i paràmetre que la web de l'AVPTP, perquè l'idioma es mantinga
      const segura = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `language=${idioma}; Path=/; Max-Age=31536000; SameSite=Lax${segura}`;
      try { localStorage.setItem('visor-idioma', idioma); } catch { /* res */ }
      const u = new URL(location.href);
      u.searchParams.set('hl', idioma);
      history.replaceState(null, '', u);
    }
    document.querySelectorAll('.idiomes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.idioma === idioma)));
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-t-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.tAria)); el.title = t(el.dataset.tAria); });
    const titol = tx(E.cfg?.titol) || 'Visor';
    $('#titol').textContent = titol;
    document.title = `${titol} · AVPTP`;
    $('#cerca').placeholder = t('cerca');
    $('#cerca').setAttribute('aria-label', t('cerca'));
    $('#resultats').setAttribute('aria-label', t('cerca_resultats'));
    if (!E.mapa) return;
    for (const o of E.objectes.values()) o.capa.setTooltipContent?.(esc(nomDe(o.f.properties)));
    for (const o of E.objectes.values()) if (o.tipus === 'node') o.capa.getElement()?.setAttribute('aria-label', nomDe(o.f.properties));
    construeixIndex();
    pintaCapes();
    if (E.sel) pintaFitxa(E.sel);
  }

  /* ---------- Utilitats ---------- */

  const colorValid = (c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim());

  function colorText(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return '#fff';
    const l = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    // Blanc sempre que tinga prou contrast (≥ 3,5:1, text gros i en negreta), com als plànols oficials
    const lum = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    return 1.05 / (lum + 0.05) >= 3.5 ? '#fff' : '#000';
  }

  function colorObjecte(o) {
    const p = o.f.properties;
    // Una vista específica pot pintar els elements a la seua manera (p. ex. segons l'estat)
    const cv = E.vista?.color?.(o);
    if (colorValid(cv)) return cv;
    if (o.tipus === 'node') return '#30364B';
    const forcat = E.cfg.colorsLinies?.[o.id] || (p.id_avptp && E.cfg.colorsLinies?.[p.id_avptp]);
    if (colorValid(forcat)) return forcat.trim();
    if (o.tipus === 'linia' && colorValid(p.color)) return p.color.trim();
    return o.origen?.color || E.cfg.serveis[o.servei]?.color || '#30364B';
  }

  function textTipus(o) {
    if (o.tipus === 'node') return t(o.f.properties.subtipus === 'bus' ? 'tipus_node_bus' : 'tipus_node_ferrocarril');
    // Un element pot dur el seu propi text de tipus (p. ex. una concessió VAC dins de «Línies estatals»)
    const propi = tx(o.f.properties.tipus_text) || tx(E.cfg.serveis[o.servei]?.textTipus);
    return propi || t(`tipus_${o.tipus}`);
  }

  function urlSegura(u) {
    if (!u) return null;
    try {
      const x = new URL(String(u).trim(), location.href);
      return ['http:', 'https:'].includes(x.protocol) ? x.href : null;
    } catch { return null; }
  }

  function avis(text) {
    const d = document.createElement('div');
    d.className = 'avis';
    d.setAttribute('role', 'alert');
    d.innerHTML = `<p>${esc(text)}</p><button type="button" aria-label="${esc(t('tanca_avis'))}">×</button>`;
    d.querySelector('button').addEventListener('click', () => d.remove());
    $('#avisos').append(d);
  }

  function distintiu(o) {
    const c = colorObjecte(o);
    const estil = `style="--c:${esc(c)};--ct:${colorText(c)}"`;
    const p = o.f.properties;
    if (o.tipus === 'linia') return `<span class="bala" ${estil}>${esc(p.codi || '·')}</span>`;
    if (o.tipus === 'concessio') return `<span class="bala" ${estil}>${p.codi ? esc(p.codi) : SVG_BUS}</span>`;
    return `<span class="icona-node">${SVG_NODE[p.subtipus] || SVG_NODE.ferrocarril}</span>`;
  }

  function botoLinia(id) {
    const o = E.objectes.get(id);
    if (!o) return '';
    const p = o.f.properties;
    const c = colorObjecte(o);
    const nom = nomDe(p);
    return `<button type="button" class="bala" data-id="${esc(id)}" style="--c:${esc(c)};--ct:${colorText(c)}"
      title="${esc(nom)}" aria-label="${esc(`${p.codi || ''} ${nom}`)}">${o.tipus === 'concessio' && !p.codi ? SVG_BUS : esc(p.codi || '·')}</button>`;
  }

  function botoElement(o) {
    return `<li>${distintiu(o)}<button type="button" class="boto-text" data-id="${esc(o.id)}">${esc(nomDe(o.f.properties))}</button></li>`;
  }

  /* ---------- CSV / JSON de documentació ---------- */

  function llegeixCSV(text) {
    text = text.replace(/^﻿/, '');
    const primera = text.split(/\r?\n/, 1)[0];
    const sep = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ';' : ',';
    const files = [];
    let fila = [], camp = '', cometes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (cometes) {
        if (ch === '"') { if (text[i + 1] === '"') { camp += '"'; i++; } else cometes = false; } else camp += ch;
      } else if (ch === '"') cometes = true;
      else if (ch === sep) { fila.push(camp); camp = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        fila.push(camp); files.push(fila); fila = []; camp = '';
      } else camp += ch;
    }
    if (camp !== '' || fila.length) { fila.push(camp); files.push(fila); }
    const cap = (files.shift() || []).map((h) => norm(h).trim());
    return files.filter((f) => f.some((v) => v.trim() !== ''))
      .map((f) => Object.fromEntries(cap.map((h, i) => [h, (f[i] || '').trim()])));
  }

  async function carregaDocs(fonts) {
    for (const url of [].concat(fonts || [])) {
      try {
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok) throw new Error(String(r.status));
        const files = /\.json($|\?)/i.test(url) ? await r.json() : llegeixCSV(await r.text());
        for (const fila of files) {
          const ids = String(fila.id || fila.ids || '').split(/[|\s]+/).filter(Boolean);
          for (const id of ids) {
            if (!E.docs.has(id)) E.docs.set(id, []);
            E.docs.get(id).push(fila);
          }
        }
      } catch (e) {
        avis(t('err_docs', { f: url, e: e.message }));
      }
    }
  }

  /* ---------- Mapa ---------- */

  /* ---------- Comentaris sobre el visor (correu a l'associació) ---------- */

  function controlComentaris(correu) {
    const TIPUS = ['millora', 'error', 'altres'];
    const C = L.Control.extend({
      options: { position: 'bottomright' },
      onAdd() {
        const div = L.DomUtil.create('div', 'comentaris');
        div.innerHTML = `
          <button type="button" class="comentaris-boto" aria-expanded="false" aria-controls="comentaris-panell" data-t-aria="comentaris_obri">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 8h8M8 11.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            <span data-t="comentaris"></span>
          </button>
          <div class="comentaris-panell" id="comentaris-panell" role="dialog" aria-labelledby="comentaris-titol" hidden>
            <p class="comentaris-titol" id="comentaris-titol" data-t="comentaris_titol"></p>
            <p class="comentaris-avis" data-t="comentaris_avis"></p>
            <div class="comentaris-opcions">
              ${TIPUS.map((k) => `<a class="comentaris-opcio" data-tipus="${k}" href="#"><strong data-t="comentaris_${k}"></strong><span data-t="comentaris_${k}_detall"></span></a>`).join('')}
            </div>
            <p class="comentaris-peu"><span data-t="comentaris_peu"></span> <a href="mailto:${esc(correu)}">${esc(correu)}</a></p>
          </div>`;
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);
        const boto = div.querySelector('.comentaris-boto');
        const panell = div.querySelector('.comentaris-panell');
        const obri = (v) => {
          panell.hidden = !v;
          boto.setAttribute('aria-expanded', String(v));
          if (v) panell.querySelector('.comentaris-opcio')?.focus();
        };
        boto.addEventListener('click', () => obri(panell.hidden));
        div.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && !panell.hidden) { e.stopPropagation(); obri(false); boto.focus(); }
        });
        document.addEventListener('click', (e) => { if (!panell.hidden && !div.contains(e.target)) obri(false); });
        // L'enllaç es genera en el moment del clic: inclou l'idioma i l'adreça actual del visor
        div.querySelectorAll('.comentaris-opcio').forEach((a) => {
          a.addEventListener('click', () => {
            const k = a.dataset.tipus;
            const assumpte = `[${t('comentaris_assumpte')}] ${t('comentaris_' + k)}`;
            const cos = t('comentaris_cos', { url: location.href, nav: navigator.userAgent });
            a.href = `mailto:${correu}?subject=${encodeURIComponent(assumpte)}&body=${encodeURIComponent(cos)}`;
            setTimeout(() => obri(false), 0);
          });
        });
        div.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
        boto.setAttribute('aria-label', t('comentaris_obri'));
        boto.title = t('comentaris_obri');
        return div;
      },
    });
    return new C();
  }

  function creaMapa() {
    E.mapa = L.map('mapa', { zoomControl: false, minZoom: 6, maxZoom: 19 });
    // Ordre de dibuix: teselles (200) < etiquetes del mapa base < vel fora de la Comunitat < xarxa (400)
    E.mapa.createPane('etiquetesBase').style.zIndex = 210;
    const pm = E.mapa.createPane('mascara');
    pm.style.zIndex = 250;
    pm.style.pointerEvents = 'none';
    const m = marges();
    E.mapa.fitBounds(E.cfg.limits, { paddingTopLeft: m.tl, paddingBottomRight: m.br });
    L.control.zoom({ position: 'bottomright', zoomInTitle: '+', zoomOutTitle: '−' }).addTo(E.mapa);
    if (E.cfg.comentaris?.correu) controlComentaris(E.cfg.comentaris.correu).addTo(E.mapa);
    E.mapa.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    if (E.cfg.atribucioDades) E.mapa.attributionControl.addAttribution(E.cfg.atribucioDades);
    E.renderer = L.canvas({ padding: margeCanvas(), tolerance: 6 });
    let desat = null;
    try { desat = localStorage.getItem('visor-mapa'); } catch { /* res */ }
    posaMapaBase(E.cfg.mapesBase.some((x) => x.id === desat) ? desat : E.cfg.mapesBase[0].id);
    E.mapa.on('zoomend', ajustaRadis);
    // Etiquetes amb el codi de cada línia o concessió sobre el traçat, a partir d'un cert zoom
    const pe = E.mapa.createPane('etiquetesCodi');
    pe.style.zIndex = 450;
    E.etiquetes = L.layerGroup().addTo(E.mapa);
    E.mapa.on('moveend', programaEtiquetes);
    // Amb un element aïllat, tocar el mapa no tanca la fitxa (s'ix amb el botó d'aïllar o la creu)
    E.mapa.on('click', () => { if (E.sel && !E.aillat && !E.bloqueig) tancaFitxa(); });
  }

  // Carrega MapLibre i el connector per a Leaflet només la primera vegada que cal un mapa vectorial
  let promesaMaplibre = null;
  function carregaMaplibre() {
    if (window.L?.maplibreGL) return Promise.resolve();
    if (promesaMaplibre) return promesaMaplibre;
    const c = E.cfg.maplibre || {};
    const script = (src) => new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => ko(new Error(src));
      document.head.append(s);
    });
    if (c.css) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = c.css;
      document.head.append(l);
    }
    promesaMaplibre = script(c.js).then(() => script(c.leaflet)).catch((e) => { promesaMaplibre = null; throw e; });
    return promesaMaplibre;
  }

  /* Noms del mapa vectorial. Els municipis i pobles porten la denominació oficial (camp name) i, quan és doble
   * («Alacant / Alicante»), només la valenciana. La resta (països, mars, comarques…), en l'idioma configurat
   * (name:ca), amb el nom oficial si no n'hi ha. */
  function idiomaEtiquetes(gl) {
    const cfg = E.cfg.etiquetesMapa || {};
    const nom = ['coalesce', ['get', `name:${cfg.idioma || 'ca'}`], ['get', 'name']];
    const subs = Object.entries(cfg.substitucions || {}).filter(([k]) => !k.startsWith('_'));
    const oficial = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
    const poblacio = ['match', ['get', 'class'], ['city', 'town', 'village'], ['case', ['in', '/', oficial], nom, oficial], nom];
    const amb = (n) => (subs.length ? ['match', n, ...subs.flat(), n] : n);
    for (const capa of gl.getStyle().layers || []) {
      if (capa.type !== 'symbol') continue;
      const actual = gl.getLayoutProperty(capa.id, 'text-field');
      // Només les etiquetes amb nom (no els números de carretera)
      if (actual && /name/.test(JSON.stringify(actual))) {
        gl.setLayoutProperty(capa.id, 'text-field', amb(capa['source-layer'] === 'place' ? poblacio : nom));
      }
    }
  }

  function capaRaster(m) {
    const opc = {
      maxZoom: 19, attribution: m.atribucio, crossOrigin: true,
      subdomains: m.subdominis || 'abc', detectRetina: false,
      ...(m.maxNativeZoom ? { maxNativeZoom: m.maxNativeZoom } : {}),
    };
    if (m.etiquetes) E.etiquetesBase = L.tileLayer(m.etiquetes, { ...opc, attribution: '', pane: 'etiquetesBase' }).addTo(E.mapa);
    return L.tileLayer(m.url, opc);
  }

  let tornBase = 0;
  async function posaMapaBase(id, desa = true) {
    const m = E.cfg.mapesBase.find((x) => x.id === id) || E.cfg.mapesBase[0];
    const torn = ++tornBase;   // si es canvia de mapa mentre se'n carrega un, només val l'últim
    if (E.base) { E.base.remove(); E.base = null; }
    if (E.etiquetesBase) { E.etiquetesBase.remove(); E.etiquetesBase = null; }
    E.idBase = m.id;
    if (desa) try { localStorage.setItem('visor-mapa', m.id); } catch { /* res */ }

    let capa;
    if (m.tipus === 'vectorial') {
      try {
        await carregaMaplibre();
        if (torn !== tornBase) return;
        capa = L.maplibreGL({ style: m.estil, interactive: false, attribution: m.atribucio });
        capa.addTo(E.mapa);
        const gl = capa.getMaplibreMap();
        const aplica = () => { try { idiomaEtiquetes(gl); } catch { /* estil encara no llest */ } };
        gl.on('style.load', aplica);
        if (gl.isStyleLoaded()) aplica();
      } catch {
        if (torn !== tornBase) return;
        capa?.remove();
        // Sense WebGL o sense accés a les llibreries: es passa al primer mapa raster
        const alternatiu = E.cfg.mapesBase.find((x) => x.tipus !== 'vectorial');
        avis(t('err_mapa_vectorial'));
        if (alternatiu) { posaMapaBase(alternatiu.id, false); pintaCapesSiCal(); }
        return;
      }
    } else {
      capa = capaRaster(m).addTo(E.mapa);
    }
    E.base = capa;
  }

  // Actualitza el selector de mapa de fons si ja està dibuixat
  function pintaCapesSiCal() {
    const r = document.querySelector(`input[name="mapa-base"][value="${CSS.escape(E.idBase)}"]`);
    if (r) r.checked = true;
  }

  // Delimitació de la Comunitat: el que queda fora es cobrix amb un vel semitransparent
  async function carregaLimit() {
    const c = E.cfg.limit;
    if (!c?.fitxer) return;
    try {
      const r = await fetch(c.fitxer, { cache: 'no-cache' });
      if (!r.ok) throw new Error(String(r.status));
      const gj = await r.json();
      const anells = [];
      for (const f of gj.features || []) {
        const g = f.geometry;
        const pols = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        for (const pol of pols) anells.push(pol[0].map(([x, y]) => [y, x]));
      E.limitLL = anells.map((a) => a.map(([y, x]) => [x, y]));
      }
      if (!anells.length) return;
      const mon = [[-89.9, -179.9], [89.9, -179.9], [89.9, 179.9], [-89.9, 179.9]];
      L.polygon([mon, ...anells], {
        pane: 'mascara', interactive: false,
        stroke: false, fillColor: c.colorFora || '#fff', fillOpacity: c.opacitatFora ?? 0.6,
      }).addTo(E.mapa);
      L.polygon(anells, {
        pane: 'mascara', interactive: false, fill: false,
        color: c.vora || '#30364B', weight: c.gruixVora ?? 1.5, opacity: c.opacitatVora ?? 0.7,
      }).addTo(E.mapa);
    } catch (e) {
      avis(t('err_fitxer', { f: c.fitxer, e: e.message }));
    }
  }

  const radiActual = () => { const z = E.mapa.getZoom(); return z <= 10 ? 3 : z <= 13 ? 4.5 : 6; };

  function estilLinia(o, hover = false) {
    const g = Number(E.cfg.serveis[o.servei]?.gruix) || 3;
    return {
      color: colorObjecte(o), weight: hover ? g + 2.5 : g, opacity: o.tipus === 'concessio' ? 0.85 : 0.95,
      lineJoin: 'round', ...tracEstat(o, g),
    };
  }

  // Les parades de fora de la Comunitat es mostren més suaus, com el tros de recorregut que hi va
  function estilParada(color, fora = false) {
    return { radius: E.radi, color, weight: E.radi < 4 ? 2 : 2.5, fillColor: '#ffffff', fillOpacity: fora ? 0.8 : 1, opacity: fora ? 0.5 : 1 };
  }

  function ajustaRadis() {
    const r = radiActual();
    if (r === E.radi) return;
    E.radi = r;
    if (E.parades) { const c = colorObjecte(E.sel); E.parades.eachLayer((m) => m.setStyle(estilParada(c, m.fora))); }
  }

  /* ---------- Etiquetes de codi sobre els traçats ---------- */

  let tempsEtiquetes = null;
  function programaEtiquetes() {
    clearTimeout(tempsEtiquetes);
    tempsEtiquetes = setTimeout(actualitzaEtiquetes, 60);
  }

  // A partir de «zoomEtiquetes» (config.json), cada línia o concessió visible porta, cada cert tros,
  // un requadre del seu color amb el codi. Es reparteixen per la pantalla sense trepitjar-se.
  function actualitzaEtiquetes() {
    if (!E.etiquetes) return;
    E.etiquetes.clearLayers();
    const zMin = Number(E.cfg.zoomEtiquetes) || 13;
    if (E.mapa.getZoom() < zMin) return;
    const vista = E.mapa.getBounds().pad(0.05);
    const mida = E.mapa.getSize();
    const PAS = 300; // píxels entre etiquetes d'un mateix traçat
    const MAX = 4; // etiquetes per element i pantalla
    const ocupat = new Set();
    // Ni davall del panell de capes ni de la fitxa
    const tapats = [$('.columna'), $('#fitxa.obert')].filter(Boolean).map((el) => el.getBoundingClientRect());
    const mapaR = E.mapa.getContainer().getBoundingClientRect();
    const tapat = (q) => tapats.some((r) => q.x + mapaR.left > r.left - 30 && q.x + mapaR.left < r.right + 30 && q.y + mapaR.top > r.top - 14 && q.y + mapaR.top < r.bottom + 14);
    const lliure = (pt) => {
      if (tapat(pt)) return false;
      const cx = Math.floor(pt.x / 56), cy = Math.floor(pt.y / 26);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (ocupat.has(`${cx + dx},${cy + dy}`)) return false;
      ocupat.add(`${cx},${cy}`);
      return true;
    };
    const objs = [...E.objectes.values()].filter((o) => o.tipus !== 'node' && o.f.properties.codi && esVisible(o) && o.capa.getBounds().intersects(vista));
    // Primer la selecció, després el ferrocarril i al final les concessions d'autobús
    objs.sort((a, b) => (b === E.sel) - (a === E.sel) || (a.tipus === 'linia' ? 0 : 1) - (b.tipus === 'linia' ? 0 : 1));
    for (const o of objs) {
      const c = colorObjecte(o);
      const html = `<span style="background:${c};color:${colorText(c)}">${esc(o.f.properties.codi)}</span>`;
      let n = 0;
      const parts = o.capa.getLatLngs();
      for (const part of (Array.isArray(parts[0]) ? parts : [parts])) {
        let acc = PAS / 2, prev = null;
        for (const ll of part) {
          const pt = E.mapa.latLngToContainerPoint(ll);
          if (prev) {
            const d = prev.distanceTo(pt);
            let r = acc;
            while (r <= d && n < MAX) {
              const t = r / d;
              const q = L.point(prev.x + (pt.x - prev.x) * t, prev.y + (pt.y - prev.y) * t);
              if (q.x > 20 && q.y > 12 && q.x < mida.x - 20 && q.y < mida.y - 12 && lliure(q)) {
                const m = L.marker(E.mapa.containerPointToLatLng(q), {
                  icon: L.divIcon({ className: 'etiqueta-codi', html, iconSize: null }),
                  pane: 'etiquetesCodi', keyboard: false, bubblingMouseEvents: false,
                });
                m.on('click', (e) => { if (E.bloqueig) return; L.DomEvent.stopPropagation(e); selecciona(o.id); });
                m.bindTooltip(esc(nomDe(o.f.properties)), { direction: 'top', className: 'etiqueta', offset: [0, -10] });
                E.etiquetes.addLayer(m);
                n++;
              }
              r += PAS;
            }
            acc = r - d;
          }
          prev = pt;
          if (n >= MAX) break;
        }
        if (n >= MAX) break;
      }
    }
  }

  /* ---------- Càrrega de dades ---------- */

  // Regles «origen» de config.json: un servei del visor pot agafar les línies d'un altre
  // servei de les dades (o només les que comencen per un prefix), com Rodalies o Renfe
  function preparaRegles() {
    E.regles = [];
    for (const [id, s] of Object.entries(E.cfg.serveis)) {
      for (const r of [].concat(s.origen || [])) E.regles.push({ ...r, desti: id });
    }
    // Els prefixos més llargs primer
    E.regles.sort((a, b) => (b.prefix || '').length - (a.prefix || '').length);
  }

  async function carregaGeojson(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(t('err_fitxer', { f: url, e: r.status }));
    let gj;
    try { gj = await r.json(); } catch { throw new Error(t('err_geojson', { f: url })); }
    for (const f of gj.features || []) afegeixObjecte(f);
  }

  function afegeixObjecte(f) {
    const p = f?.properties;
    const g = f?.geometry;
    if (!p || !g || !p.id || !['linia', 'concessio', 'estacio', 'node'].includes(p.tipus)) return;
    const id = String(p.id);

    if (p.tipus === 'estacio') {
      if (g.type !== 'Point' || E.estacions.has(id)) return;
      const [lon, lat] = g.coordinates;
      E.estacions.set(id, { id, f, latlng: L.latLng(lat, lon) });
      return;
    }
    if (E.objectes.has(id)) return;
    const o = { id, f, tipus: p.tipus, capa: null };
    const comu = { renderer: E.renderer, bubblingMouseEvents: false };

    if (o.tipus === 'node') {
      o.servei = p.subtipus === 'bus' ? 'nodes_bus' : 'nodes_adif';
      const [lon, lat] = g.coordinates;
      o.capa = L.marker([lat, lon], {
        icon: L.divIcon({ className: 'node-marca', html: SVG_NODE[p.subtipus] || SVG_NODE.ferrocarril, iconSize: [22, 22], iconAnchor: [11, 11] }),
        keyboard: true, riseOnHover: true, bubblingMouseEvents: false,
      });
      o.capa.on('add', () => {
        const el = o.capa.getElement();
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', nomDe(p));
        if (E.sel === o) el.classList.add('seleccionat');
      });
    } else {
      const regla = E.regles.find((r) => r.servei === p.servei && (!r.prefix || id.startsWith(r.prefix)));
      o.servei = regla ? regla.desti : p.servei;
      o.origen = regla || null;
      const prof = { LineString: 0, MultiLineString: 1 }[g.type];
      if (prof === undefined) return;
      o.capa = L.polyline(L.GeoJSON.coordsToLatLngs(g.coordinates, prof), { ...comu });
      o.capa.on('mouseover', () => { if (E.sel !== o) o.capa.setStyle(estilLinia(o, true)); });
      o.capa.on('mouseout', () => o.capa.setStyle(estilLinia(o, false)));
    }

    // Mentre una vista dibuixa sobre el mapa (E.bloqueig), els clics no seleccionen elements
    o.capa.on('click', (e) => { if (E.bloqueig) return; L.DomEvent.stopPropagation(e); selecciona(id); });
    o.capa.bindTooltip(esc(nomDe(p)), {
      sticky: o.tipus !== 'node', direction: 'top', className: 'etiqueta',
      offset: o.tipus === 'node' ? [0, -12] : [0, -4],
    });

    if (!E.perServei.has(o.servei)) E.perServei.set(o.servei, []);
    E.perServei.get(o.servei).push(o);
    E.objectes.set(id, o);
    if (p.id_avptp) E.alies.set(String(p.id_avptp), id);
  }

  // Ordre de les línies dins de cada servei, per a la llista de capes
  function ordenaServeis() {
    for (const [s, ls] of E.perServei) {
      const origens = [].concat(E.cfg.serveis[s]?.origen || []).map((r) => r.servei);
      ls.sort((a, b) => {
        const oa = origens.indexOf(a.origen?.servei), ob = origens.indexOf(b.origen?.servei);
        if (oa !== ob) return oa - ob;
        // Línies i concessions per codi (les que encara no en tenen, al principi) i després pel nom
        return ordre(a.f.properties.codi || '', b.f.properties.codi || '') || ordre(nomDe(a.f.properties), nomDe(b.f.properties));
      });
    }
  }

  /* ---------- Visibilitat i ordre ---------- */

  // Una vista pot decidir què es veu (visible); si no ho fa, valen les capes normals
  const esVisibleCapes = (o) => (E.vista?.visible ? E.vista.visible(o) || o === E.sel : E.actius.has(o.servei) && !E.ocults.has(o.id) && (o.tipus === 'node' || !E.estatsOcults.has(estatDe(o))));
  // Amb una zona triada a la cerca (municipi, comarca o província), només el que hi passa
  const enZona = (o) => !E.zona || E.zona.ids.has(o.id);
  const serveiZona = (s) => (E.perServei.get(s) || []).filter(enZona);
  // Amb un element aïllat, només es veu eixe element
  const esVisible = (o) => (E.aillat ? o === E.aillat : esVisibleCapes(o) && (E.vista || enZona(o) || o === E.sel));

  function aplicaVisibilitat() {
    let afegit = false;
    for (const o of E.objectes.values()) {
      const vis = esVisible(o);
      const hi = E.mapa.hasLayer(o.capa);
      if (vis && !hi) { o.capa.addTo(E.mapa); afegit = true; } else if (!vis && hi) o.capa.remove();
    }
    if (E.sel && !esVisible(E.sel)) tancaFitxa();
    if (afegit) reordena();
    programaEtiquetes();
  }

  // Concessions d'autobús al fons, línies de ferrocarril al mig i la selecció a sobre
  function reordena() {
    for (const o of E.objectes.values()) if (o.tipus === 'linia' && E.mapa.hasLayer(o.capa)) o.capa.bringToBack();
    if (E.halo && E.mapa.hasLayer(E.halo)) E.halo.bringToBack();
    for (const o of E.objectes.values()) if (o.tipus === 'concessio' && E.mapa.hasLayer(o.capa)) o.capa.bringToBack();
    if (E.sel) ordenaSeleccio(E.sel);
  }

  function ordenaSeleccio(o) {
    if (o.tipus === 'node') return;
    if (E.halo) E.halo.bringToFront();
    if (E.mapa.hasLayer(o.capa)) o.capa.bringToFront();
    if (E.parades) E.parades.eachLayer((c) => c.bringToFront());
  }

  // Parades de la línia seleccionada: només informatives (nom en passar-hi per damunt)
  function mostraParades(o) {
    if (E.parades) { E.parades.remove(); E.parades = null; }
    if (!o || o.tipus !== 'linia') return;
    const color = colorObjecte(o);
    const marques = [];
    for (const id of o.f.properties.parades || []) {
      const e = E.estacions.get(id);
      if (!e) continue;
      const fora = !!e.f.properties.fora_cv;
      const c = L.circleMarker(e.latlng, { renderer: E.renderer, bubblingMouseEvents: false, ...estilParada(color, fora) });
      c.fora = fora;
      c.on('click', (ev) => { L.DomEvent.stopPropagation(ev); c.openTooltip(); });
      c.bindTooltip(esc(nomDe(e.f.properties)), { direction: 'top', className: 'etiqueta', offset: [0, -6] });
      c.estacio = id;
      marques.push(c);
    }
    if (marques.length) E.parades = L.layerGroup(marques).addTo(E.mapa);
  }

  // Recorregut sencer d'una línia retallada al límit de la Comunitat (p. ex. les línies estatals)
  function mostraComplet(o) {
    if (E.complet) { E.complet.remove(); E.complet = null; }
    const g = o?.f.properties.complet;
    if (!g || !['LineString', 'MultiLineString'].includes(g.type)) return;
    const gr = Number(E.cfg.serveis[o.servei]?.gruix) || 3;
    E.complet = L.polyline(L.GeoJSON.coordsToLatLngs(g.coordinates, g.type === 'LineString' ? 0 : 1), {
      renderer: E.renderer, interactive: false, color: colorObjecte(o), weight: gr, opacity: 0.35,
      lineJoin: 'round', ...tracEstat(o, gr),
    }).addTo(E.mapa);
    E.complet.bringToBack();
  }

  function dibuixaHalo(o) {
    if (E.halo) { E.halo.remove(); E.halo = null; }
    document.querySelectorAll('.node-marca.seleccionat').forEach((el) => el.classList.remove('seleccionat'));
    if (o.tipus === 'node') { o.capa.getElement()?.classList.add('seleccionat'); return; }
    const g = Number(E.cfg.serveis[o.servei]?.gruix) || 3;
    E.halo = L.polyline(o.capa.getLatLngs(), {
      renderer: E.renderer, interactive: false,
      color: '#ffb75e', weight: g + 10, opacity: 0.8, lineCap: 'round', lineJoin: 'round',
    }).addTo(E.mapa);
    ordenaSeleccio(o);
  }

  /* ---------- Selecció ---------- */

  function resol(id) {
    if (E.objectes.has(id)) return E.objectes.get(id);
    return E.objectes.get(E.alies.get(id));
  }

  function selecciona(id, opcions = {}) {
    const o = resol(id);
    if (!o) {
      if (opcions.desDeEnllac) avis(t('err_enllac', { id }));
      return;
    }
    if (E.aillat) E.aillat = o;
    // Si l'element estava ocult a les capes, es torna a mostrar
    if (!esVisibleCapes(o)) {
      if (!E.actius.has(o.servei)) {
        E.actius.add(o.servei);
        for (const x of E.perServei.get(o.servei) || []) if (x !== o) E.ocults.add(x.id);
      }
      E.ocults.delete(o.id);
      if (o.tipus !== 'node') E.estatsOcults.delete(estatDe(o));
      aplicaVisibilitat();
      actualitzaChecks();
      const ce = $(`#capes-cos input[data-estat="${estatDe(o)}"]`);
      if (ce) ce.checked = true;
    }

    if (E.sel && E.sel !== o && E.sel.tipus !== 'node') E.sel.capa.setStyle(estilLinia(E.sel, false));
    E.sel = o;
    mostraComplet(o);
    mostraParades(o);
    dibuixaHalo(o);
    pintaFitxa(o);
    if (E.aillat || E.vista) aplicaVisibilitat();
    if (opcions.enfoca) enfoca(o);
    const hash = '#' + encodeURIComponent(o.id);
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
    if (opcions.focus) $('#fitxa-titol')?.focus({ preventScroll: true });
  }

  function tancaFitxa() {
    const fitxa = $('#fitxa');
    fitxa.classList.remove('obert', 'minimitzat');
    fitxa.setAttribute('aria-hidden', 'true');
    if (E.halo) { E.halo.remove(); E.halo = null; }
    if (E.parades) { E.parades.remove(); E.parades = null; }
    if (E.complet) { E.complet.remove(); E.complet = null; }
    document.querySelectorAll('.node-marca.seleccionat').forEach((el) => el.classList.remove('seleccionat'));
    E.sel = null;
    const eraAillat = !!E.aillat;
    E.aillat = null;
    if (eraAillat || E.vista) aplicaVisibilitat();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  // Minimitza la fitxa (només en queda la capçalera) sense perdre la selecció, per a vore millor el mapa
  function minimitzaFitxa(min) {
    const fitxa = $('#fitxa');
    const abans = fitxa.classList.contains('minimitzat');
    if (min === undefined) min = !abans;
    if (min === abans) return;
    fitxa.classList.toggle('minimitzat', min);
    const b = $('.minimitza', fitxa);
    if (b) {
      b.setAttribute('aria-expanded', String(!min));
      const txt = t(min ? 'maximitza' : 'minimitza');
      b.setAttribute('aria-label', txt);
      b.title = txt;
    }
  }

  // Aïlla l'element seleccionat: s'oculta la resta d'elements del mapa fins que es desactive o es tanque la fitxa
  function aillaElement(actiu) {
    if (!E.sel) return;
    if (actiu === undefined) actiu = !E.aillat;
    E.aillat = actiu ? E.sel : null;
    aplicaVisibilitat();
    estatBotoAillar();
    if (actiu) enfoca(E.sel);
  }

  function estatBotoAillar() {
    const b = $('#fitxa .aillar');
    if (!b) return;
    const actiu = !!E.aillat;
    const txt = t(actiu ? 'mostra_tot' : 'aillar');
    b.setAttribute('aria-pressed', String(actiu));
    b.setAttribute('aria-label', txt);
    b.title = txt;
  }

  // Marge del llenç on es dibuixen les línies. Un marge gran evita redibuixar en arrossegar,
  // però Safari (iPhone/iPad) deixa en blanc qualsevol llenç de més de 16,7 Mpx. Leaflet
  // dibuixa a doble resolució en pantalles retina i el llenç fa (1 + 2·marge) voltes la
  // pantalla per costat, així que es limita el marge perquè no passe de ~12 Mpx.
  function margeCanvas() {
    const r = (window.devicePixelRatio || 1) > 1 ? 2 : 1;
    // El costat més llarg al quadrat: així també val si es gira la pantalla
    const costat = Math.max(innerWidth, innerHeight, screen.width || 0, screen.height || 0);
    const area = costat * costat * r * r;
    const p = (Math.sqrt(12e6 / area) - 1) / 2;
    return Math.max(0, Math.min(0.5, Math.round(p * 100) / 100));
  }

  function marges() {
    const fitxa = $('#fitxa').getBoundingClientRect();
    const col = $('.columna').getBoundingClientRect();
    const obert = $('#fitxa').classList.contains('obert');
    const min = $('#fitxa').classList.contains('minimitzat');
    if (esMobil()) return { tl: [16, col.bottom + 12], br: [16, (obert ? fitxa.height : 0) + 16] };
    return { tl: [col.right + 16, 24], br: [(obert && !min ? fitxa.width + 14 : 0) + 24, 24] };
  }

  function centra(latlng, zMin) {
    const m = marges();
    const z = Math.max(E.mapa.getZoom(), zMin);
    const p = E.mapa.project(latlng, z).add([(m.br[0] - m.tl[0]) / 2, (m.br[1] - m.tl[1]) / 2]);
    E.mapa.setView(E.mapa.unproject(p, z), z);
  }

  function enfoca(o) {
    if (o.tipus === 'node') { centra(o.capa.getLatLng(), 15); return; }
    const m = marges();
    E.mapa.fitBounds(o.capa.getBounds(), { paddingTopLeft: m.tl, paddingBottomRight: m.br, maxZoom: 15 });
  }

  function etiquetaEstat(o) {
    if (o.tipus === 'node') return '';
    const e = estatDe(o);
    const text = o.f.properties.estat === 'licitat' ? t('estat_licitat') : t(`estat_${e}`);
    return `<span class="estat estat-${e}">${esc(text)}</span>`;
  }

  function codiLlegenda(o) {
    const p = o.f.properties;
    if (E.cfg.serveis[o.servei]?.codiLlegenda === false) return '';
    return o.tipus === 'concessio' && p.codi ? `[${p.codi}] ` : '';
  }

  // En triar una parada del recorregut, el mapa s'hi centra i en mostra el nom
  function enfocaParada(id) {
    const e = E.estacions.get(id);
    if (!e) return;
    centra(e.latlng, 14);
    E.parades?.eachLayer((c) => { if (c.estacio === id) c.openTooltip(); });
  }

  /* ---------- Territori: municipis, comarques i províncies ---------- */

  // Es carrega la primera vegada que cal (en escriure a la cerca o en una vista que el fa servir)
  let promTerritori = null;
  function carregaTerritori() {
    if (!E.cfg.territori) return Promise.resolve(null);
    if (!promTerritori) {
      promTerritori = fetch(E.cfg.territori, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .then((t) => { E.territori = t ? preparaTerritori(t) : null; return E.territori; })
        .catch(() => null);
    }
    return promTerritori;
  }

  const NOMS_TRADICIONALS = {
    ademuz: 'Ademús', alguena: "l'Alguenya", aspe: 'Asp', ayora: 'Aiora', bunol: 'Bunyol', chelva: 'Xelva', cheste: 'Xest', chiva: 'Xiva',
    enguera: 'Énguera', jerica: 'Xèrica', orihuela: 'Oriola', 'pilar-de-la-horadada': 'el Pilar de la Foradada', 'san-fulgencio': 'Sant Fulgenci',
    segorbe: 'Sogorb', torrevieja: 'Torrevella',
  };
  const COMARQUES_CASTELLA = {
    'el-baix-segura': 'Vega Baja', 'els-serrans': 'Los Serranos', 'l-alt-palancia': 'Alto Palancia', 'la-foia-de-bunyol': 'Hoya de Buñol',
    'el-raco-d-ademus': 'Rincón de Ademuz', 'la-vall-de-cofrents': 'Valle de Cofrentes', 'l-alt-millars': 'Alto Mijares', 'la-plana-baixa': 'Plana Baja',
  };

  function preparaTerritori(t) {
    const C = t.comarques, P = t.provincies, M = t.municipis;
    const llocs = [];
    M.forEach((m, i) => llocs.push({ tipus: 'municipi', id: m[0], nom: m[1], nom_es: m[2], i, comarca: C[m[3]][1], provincia: P[m[4]][1], anells: m[5] }));
    C.forEach((c, i) => llocs.push({ tipus: 'comarca', id: c[0], nom: c[1], i, provincia: P[c[2]][1], anells: c[3] }));
    P.forEach((p, i) => llocs.push({ tipus: 'provincia', id: p[0], nom: p[1], nom_es: p[2], i, anells: p[3] }));
    for (const l of llocs) {
      l.n = norm(l.nom);
      // nom en castellà o nom tradicional en valencià: no es mostren, però servixen per a buscar
      l.ne = norm(l.nom_es || (l.tipus === 'municipi' && NOMS_TRADICIONALS[l.id]) || (l.tipus === 'comarca' && COMARQUES_CASTELLA[l.id]) || '');
      // sense l'article, per a trobar «Horta Nord» o «Alcúdia»
      l.sa = l.n.replace(/^(el|la|els|les|los|las|l')\s*/, '');
    }
    // Elements per municipi (per a filtrar ràpidament)
    const perMunicipi = M.map(() => []);
    for (const [id, ms] of Object.entries(t.elements || {})) for (const i of ms) perMunicipi[i]?.push(id);
    return { ...t, llocs, perMunicipi };
  }

  function municipisDe(lloc) {
    const M = E.territori.municipis;
    if (lloc.tipus === 'municipi') return [lloc.i];
    const k = lloc.tipus === 'comarca' ? 3 : 4;
    return M.map((m, i) => (m[k] === lloc.i ? i : -1)).filter((i) => i >= 0);
  }

  function cercaLlocs(q) {
    if (!E.territori) return [];
    const nq = norm(q).trim();
    if (nq.length < 2) return [];
    const res = [];
    for (const l of E.territori.llocs) {
      let s = null;
      if (l.n === nq || l.sa === nq || l.ne === nq) s = 0;
      else if (l.n.startsWith(nq) || l.sa.startsWith(nq) || l.ne.startsWith(nq)) s = 1;
      else if (l.n.includes(nq) || l.ne.includes(nq)) s = 3;
      if (s === null) continue;
      res.push([s + (l.tipus === 'provincia' ? -0.2 : l.tipus === 'comarca' ? -0.1 : 0), l]);
    }
    res.sort((a, b) => a[0] - b[0] || a[1].nom.localeCompare(b[1].nom, 'ca'));
    return res.slice(0, 5).map((r) => r[1]);
  }

  function detallLloc(l) {
    if (l.tipus === 'municipi') return t('lloc_municipi', { c: l.comarca });
    if (l.tipus === 'comarca') return t('lloc_comarca', { p: l.provincia });
    return t('lloc_provincia');
  }

  // Municipis, comarques i províncies: denominació oficial, i la valenciana si és doble, en les dos llengües
  function nomLloc(l) { return l.nom; }

  /* Enllaç directe a un lloc: ?zona=aspe, ?zona=la-marina-alta, ?zona=comarca-valencia, ?zona=provincia-alacant.
   * El prefix del tipus només cal quan un municipi (o una comarca) té el mateix identificador;
   * sense prefix, té preferència el municipi, després la comarca i després la província. */
  function codiZona(lloc) {
    const primer = E.territori.llocs.find((l) => l.id === lloc.id);
    return primer === lloc ? lloc.id : `${lloc.tipus}-${lloc.id}`;
  }

  function llocDeCodi(codi) {
    const guions = (x) => norm(x).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const c = guions(codi);
    if (!c || !E.territori) return null;
    const L1 = E.territori.llocs;
    return L1.find((l) => l.id === c) || L1.find((l) => `${l.tipus}-${l.id}` === c)
      // També s'accepta el nom en castellà o sense l'article (?zona=marina-alta)
      || L1.find((l) => guions(l.nom) === c || guions(l.ne) === c || guions(l.sa) === c) || null;
  }

  // Posa a l'adreça la zona que es mostra (o la lleva), perquè es puga copiar i compartir
  function adrecaZona(codi) {
    const u = new URL(location.href);
    if (codi) u.searchParams.set('zona', codi); else u.searchParams.delete('zona');
    if (u.href !== location.href) history.replaceState(null, '', u);
  }

  function posaZona(lloc) {
    const ms = municipisDe(lloc);
    const ids = new Set();
    for (const i of ms) for (const id of E.territori.perMunicipi[i]) ids.add(id);
    // Els nodes i les estacions també compten si són dins de la zona
    E.zona = { lloc, ids };
    adrecaZona(codiZona(lloc));
    if (E.capaZona) E.capaZona.remove();
    E.capaZona = L.polygon(lloc.anells.map((r) => r.map((p) => [p[1], p[0]])), {
      pane: 'mascara', interactive: false, color: '#1d1d1b', weight: 2, opacity: 0.75, dashArray: '6 5',
      fillColor: '#1d1d1b', fillOpacity: 0.04,
    }).addTo(E.mapa);
    if (E.sel && !ids.has(E.sel.id)) tancaFitxa();
    aplicaVisibilitat();
    pintaCapes();
    const m = marges();
    E.mapa.fitBounds(E.capaZona.getBounds(), { paddingTopLeft: m.tl, paddingBottomRight: m.br, maxZoom: 13 });
  }

  function treuZona() {
    E.zona = null;
    adrecaZona(null);
    if (E.capaZona) { E.capaZona.remove(); E.capaZona = null; }
    aplicaVisibilitat();
    pintaCapes();
  }

  /* ---------- Novetats ---------- */

  // En obrir el visor es mostren les novetats que la persona encara no ha vist (una vegada per actualització)
  const CLAU_NOVETATS = 'visor-novetats-vistes';
  async function carregaNovetats() {
    if (!E.cfg.novetats) return;
    try {
      const r = await fetch(E.cfg.novetats, { cache: 'no-cache' });
      if (r.ok) E.novetats = ((await r.json()).novetats || []).filter((n) => n.id).sort((a, b) => (a.data < b.data ? 1 : -1));
    } catch { /* sense novetats */ }
  }

  function novetatsInicials() {
    const q = new URLSearchParams(location.search);
    if (!E.novetats?.length || E.vista || location.hash || q.has('zona') || q.has('sense-titol') || q.has('sense-novetats')) return;
    let vista = null;
    try { vista = localStorage.getItem(CLAU_NOVETATS); } catch { /* sense emmagatzematge */ }
    if (vista === E.novetats[0].id) return;
    mostraNovetats();
  }

  function mostraNovetats() {
    let dlg = $('#novetats');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'novetats';
      dlg.setAttribute('aria-labelledby', 'novetats-titol');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg || e.target.closest('[data-tanca-novetats]')) dlg.close();
      });
      dlg.addEventListener('close', () => { try { localStorage.setItem(CLAU_NOVETATS, E.novetats[0].id); } catch { /* res */ } });
    }
    // Només la darrera actualització: el que hi ha de nou i, a banda, els problemes que s'han solucionat
    function omple() {
      const n = E.novetats[0];
      const llista = (v) => `<ul>${(tx(v) || []).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
      dlg.innerHTML = `<div class="novetats-cos">
        <h2 id="novetats-titol">${esc(t('novetats'))}</h2>
        <p class="novetats-sub">${esc(t('novetats_sub'))}</p>
        ${(tx(n.canvis) || []).length ? llista(n.canvis) : ''}
        ${(tx(n.solucions) || []).length ? `<h3>${esc(t('novetats_solucions'))}</h3>${llista(n.solucions)}` : ''}
      </div>
      <div class="novetats-peu"><button type="button" class="boto-novetats" data-tanca-novetats autofocus>${esc(t('novetats_entesos'))}</button></div>`;
    }
    omple();
    if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
  }

  /* ---------- Fitxa ---------- */

  function etiquetaLinia(o) {
    const p = o.f.properties;
    return sistemaDe(p) || tx(o.origen?.etiqueta) || nomServei(o.servei);
  }

  function pintaFitxa(o) {
    const p = o.f.properties;
    const color = colorObjecte(o);
    const fitxa = $('#fitxa');
    fitxa.style.setProperty('--c', color);
    fitxa.style.setProperty('--ct', colorText(color));

    let etiqueta = '';
    if (o.tipus === 'linia') etiqueta = etiquetaLinia(o);
    else if (o.tipus === 'concessio') etiqueta = nomServei(o.servei);

    let cos = '';
    const sc = E.cfg.serveis[o.servei] || {};
    if (sc.logoFitxa) {
      cos += `<section class="marca-servei"><img src="${esc(sc.logoFitxa)}" alt="${esc(tx(sc.textLogoFitxa) || nomServei(o.servei))}">${sc.textFitxa ? `<p>${esc(tx(sc.textFitxa))}</p>` : ''}</section>`;
    }
    if (o.tipus === 'linia') cos += seccioRecorregut(o);
    if (o.tipus === 'concessio') cos += seccioConcessio(o);
    if (o.tipus === 'node') cos += seccioNode(o);
    cos += seccioObservacio(o);
    cos += seccioDocumentacio(o);
    if (!E.cfg.serveis[o.servei]?.senseDades) cos += seccioDades(o);

    fitxa.innerHTML = `
      <header class="fitxa-cap">
        <div class="fitxa-cap-fila">
          ${distintiu(o)}
          <div>
            <p class="fitxa-tipus">${esc(textTipus(o))}${etiqueta ? `<span class="fitxa-sistema">${esc(etiqueta)}</span>` : ''}${etiquetaEstat(o)}</p>
            <h2 id="fitxa-titol" tabindex="-1">${esc(nomDe(p))}</h2>
          </div>
        </div>
        <div class="fitxa-botons">
          <button type="button" class="aillar" aria-pressed="false" aria-label="${esc(t('aillar'))}" title="${esc(t('aillar'))}">${SVG_AILLAR}</button>
          <button type="button" class="minimitza" aria-expanded="true" aria-controls="fitxa-cos" aria-label="${esc(t('minimitza'))}" title="${esc(t('minimitza'))}">${SVG_MINIMITZA}</button>
          <button type="button" class="tanca" aria-label="${esc(t('tanca'))}" title="${esc(t('tanca'))}">${SVG_TANCA}</button>
        </div>
      </header>
      <div class="fitxa-cos" id="fitxa-cos">${cos}</div>`;
    fitxa.classList.remove('minimitzat');
    fitxa.classList.add('obert');
    estatBotoAillar();
    fitxa.setAttribute('aria-hidden', 'false');
    $('.fitxa-cos', fitxa).scrollTop = 0;
  }

  // El recorregut es mostra en el sentit del nom de la línia («Luceros – Benidorm» comença a Luceros)
  function orientaParades(o, parades) {
    if (parades.length < 2) return parades;
    const primer = norm(String(nomDe(o.f.properties)).split(/\s+[–-]\s+/)[0]).trim();
    if (!primer) return parades;
    const coincidix = (e) => { const n = norm(nomDe(e.f.properties)); return n.includes(primer) || primer.includes(n); };
    return !coincidix(parades[0]) && coincidix(parades[parades.length - 1]) ? [...parades].reverse() : parades;
  }

  function seccioRecorregut(o) {
    const parades = orientaParades(o, (o.f.properties.parades || []).map((id) => E.estacions.get(id)).filter(Boolean));
    if (!parades.length) return `<section><h3>${esc(t('recorregut'))}</h3><p class="buit">${esc(t('sense_parades'))}</p></section>`;
    const item = (e) => `<li class="${e.f.properties.fora_cv ? 'fora-cv' : ''}"><button type="button" class="boto-text" data-parada="${esc(e.id)}">${esc(nomDe(e.f.properties))}</button></li>`;
    let ramals = '';
    for (const r of o.f.properties.ramals || []) {
      const ps = (r.parades || []).map((id) => E.estacions.get(id)).filter(Boolean);
      if (ps.length) ramals += `<h4>${esc(t('ramal', { s: r.nom_es && E.idioma === 'es' ? r.nom_es : r.nom }))}</h4><ol class="recorregut">${ps.map(item).join('')}</ol>`;
    }
    const nota = parades.some((e) => e.f.properties.fora_cv) ? `<p class="nota-fora">${esc(t('parades_fora'))}</p>` : '';
    return `<section><h3>${esc(t('recorregut'))} <span class="n">${esc(t('parades_n', { n: parades.length }))}</span></h3>
      <ol class="recorregut">${parades.map(item).join('')}</ol>${ramals}${nota}</section>`;
  }

  function seccioConcessio(o) {
    const p = o.f.properties;
    const c = colorObjecte(o);
    const llista = (E.idioma === 'es' && p.linies_bus_es) || p.linies_bus || [];
    const linies = llista.map((l) => {
      const [codi, ...resta] = String(l).split(' ');
      return `<li><span class="bala" style="--c:${esc(c)};--ct:${colorText(c)}">${esc(codi)}</span><span>${esc(resta.join(' '))}</span></li>`;
    }).join('');
    let html = linies ? `<section><h3>${esc((!p.tipus_text && tx(E.cfg.serveis[o.servei]?.textLinies)) || t('linies_concessio'))} <span class="n">${llista.length}</span></h3>
      <ul class="llista-simple llista-bus">${linies}</ul></section>` : '';
    const extra = [];
    if (p.operador) extra.push(`<p>${esc(t('operador', { o: p.operador }))}</p>`);
    if (p.n_parades) extra.push(`<p class="buit">${esc(t('parades_n', { n: p.n_parades }))}</p>`);
    const web = urlSegura(p.web);
    if (web) extra.push(`<p><a class="enllac-extern" href="${esc(web)}" target="_blank" rel="noopener">${esc(t('web_operador'))}</a></p>`);
    if (extra.length) html += `<section>${extra.join('')}</section>`;
    return html;
  }

  // Observació sobre les dades (p. ex., un recorregut del GTFS que no es correspon amb el servici real)
  function seccioObservacio(o) {
    const text = tx(o.f.properties.observacio);
    return text ? `<section class="observacio"><h3>${esc(t('observacio'))}</h3><p>${esc(text)}</p></section>` : '';
  }

  // Què ens han acceptat de les al·legacions d'un document (dades/resolucions.json): botó al costat del PDF i finestra
  const ICONA_RES = {
    acceptat: '<circle cx="10" cy="10" r="9" fill="#1f7d85"/><path d="M5.8 10.300l2.900 2.900 5.500-6" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
    en_part: '<circle cx="10" cy="10" r="8" fill="#fff" stroke="#b86a00" stroke-width="2"/><path d="M10 2a8 8 0 0 0 0 16z" fill="#b86a00"/>',
    estudiara: '<circle cx="10" cy="10" r="8" fill="#fff" stroke="#2b4c9a" stroke-width="2"/><path d="M10 5.500V10l3 2" fill="none" stroke="#2b4c9a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    no_acceptat: '<circle cx="10" cy="10" r="9" fill="#30364b"/><path d="M6.700 6.700l6.600 6.600M13.300 6.700l-6.600 6.600" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/>',
    altres: '<circle cx="10" cy="10" r="8" fill="#fff" stroke="#586069" stroke-width="2"/><path d="M10 6v8M6 10h8" stroke="#586069" stroke-width="2" stroke-linecap="round"/>',
  };
  const icona = (k) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONA_RES[k]}</svg>`;

  function mostraResolucio(url, titol) {
    const r = E.resolucions?.documents?.[url];
    if (!r) return;
    let dlg = $('#resolucio');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'resolucio';
      dlg.setAttribute('aria-labelledby', 'resolucio-titol');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-tanca-resolucio]')) dlg.close(); });
    }
    const punts = [...(r.punts || []), ...(E.resolucions.comuns?.[r.comuns] || [])];
    const resposta = tx(r.resposta) || t('res_ara');
    const grup = (estat, n, cos, obert) => (n ? `<details class="res-grup"${obert ? ' open' : ''}><summary>${icona(estat)}<span>${esc(t(`res_${estat}`))}</span> <span class="n">${n}</span></summary>${cos}</details>` : '');
    const grups = ['acceptat', 'en_part', 'estudiara', 'no_acceptat'].map((estat) => {
      const l = punts.filter((x) => x.estat === estat);
      return grup(estat, l.length, `<ul class="res-llista">${l.map((x) => `<li><h3>${esc(tx(x.tema))}</h3><p><span>${esc(t('res_demanavem'))}</span> ${esc(tx(x.demanavem))}</p><p><strong>${esc(resposta)}</strong> ${esc(tx(x.ara))}</p></li>`).join('')}</ul>`, estat === 'acceptat');
    }).join('');
    const altres = r.altres || [];
    dlg.innerHTML = `<header class="res-cap"><div><h2 id="resolucio-titol">${esc(t('resolucio'))}</h2><p>${esc(titol)}</p></div>
      <button type="button" class="tanca" data-tanca-resolucio aria-label="${esc(t('tanca'))}" title="${esc(t('tanca'))}">${SVG_TANCA}</button></header>
      <div class="res-cos"><p class="res-intro">${esc(tx(r.intro) || t('res_intro'))}</p>${grups}${grup('altres', altres.length, `<ul class="res-llista">${altres.map((x) => `<li><p>${esc(tx(x))}</p></li>`).join('')}</ul>`)}</div>`;
    if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
    $('.res-cos', dlg).scrollTop = 0;
  }

  function liniesAgrupades(ids) {
    const perServei = new Map();
    for (const id of ids) {
      const l = E.objectes.get(id);
      if (!l) continue;
      if (!perServei.has(l.servei)) perServei.set(l.servei, []);
      perServei.get(l.servei).push(l);
    }
    const ordreServeis = E.cfg.grups.flatMap((g) => g.serveis);
    return [...perServei.entries()]
      .sort((a, b) => ordreServeis.indexOf(a[0]) - ordreServeis.indexOf(b[0]))
      .map(([s, ls]) => `<h4>${esc(nomServei(s))}</h4><div class="chips">${ls.sort((a, b) => ordre(a.f.properties.codi, b.f.properties.codi)).map((l) => botoLinia(l.id)).join('')}</div>`)
      .join('');
  }

  function seccioNode(o) {
    const p = o.f.properties;
    let html = '';
    const ids = new Set();
    for (const e of p.estacions || []) for (const l of E.estacions.get(e)?.f.properties.linies || []) ids.add(l);
    const linies = liniesAgrupades([...ids]);
    if (linies) html += `<section><h3>${esc(t('linies'))}</h3>${linies}</section>`;
    const conc = (p.concessions || []).map((id) => E.objectes.get(id)).filter(Boolean);
    if (conc.length) {
      html += `<section><h3>${esc(t('concessions_node'))} <span class="n">${conc.length}</span></h3>
        <ul class="llista-simple">${conc.sort((a, b) => ordre(nomDe(a.f.properties), nomDe(b.f.properties))).map(botoElement).join('')}</ul></section>`;
    }
    const nodes = (p.nodes || []).map((id) => E.objectes.get(id)).filter(Boolean);
    if (nodes.length) html += `<section><h3>${esc(t('connexions'))}</h3><ul class="llista-simple">${nodes.map(botoElement).join('')}</ul></section>`;
    return html;
  }

  // Tipus de fila de documentacio.csv que són aparicions als mitjans de comunicació
  const TIPUS_PREMSA = new Set(['premsa', 'prensa', 'mitjans', 'medios', 'noticia', 'notícia', 'entrevista', 'radio', 'ràdio', 'televisio', 'televisió', 'television', 'televisión']);
  const esPremsa = (d) => TIPUS_PREMSA.has(norm(d.tipus));

  function seccioDocumentacio(o) {
    const p = o.f.properties;
    const tots = [...(E.docs.get(o.id) || []), ...(p.id_avptp ? E.docs.get(String(p.id_avptp)) || [] : [])];
    const docs = tots.filter((d) => !esPremsa(d));
    // Als mitjans: de la més recent a la més antiga
    const premsa = tots.filter(esPremsa).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    let html = docs.length
      ? `<section><h3>${esc(t('documentacio'))}</h3><div class="docs">${docs.map(pintaDoc).join('')}</div></section>`
      : `<section><h3>${esc(t('documentacio'))}</h3><p class="buit">${esc(t('sense_docs'))}</p></section>`;
    if (premsa.length) html += `<section><h3>${esc(t('premsa'))} <span class="n">${premsa.length}</span></h3><div class="docs">${premsa.map(pintaDoc).join('')}</div></section>`;
    return html;
  }

  function pintaDoc(d) {
    const tipus = norm(d.tipus);
    const altre = E.idioma === 'es' ? 'ca' : 'es';
    const titol = d[`titol_${E.idioma}`] || d.titol || d[`titol_${altre}`] || '';
    const desc = d[`descripcio_${E.idioma}`] || d.descripcio || d[`descripcio_${altre}`] || '';
    const idiomaDoc = normIdioma(d.idioma);
    const meta = [];
    if (d.data) {
      const m = String(d.data).match(/^(\d{4})-(\d{2})-(\d{2})/);
      meta.push(`<span>${esc(m ? `${m[3]}/${m[2]}/${m[1]}` : d.data)}</span>`);
    }
    if (d.mitja) meta.unshift(`<span class="doc-mitja">${esc(d.mitja)}</span>`);
    if (idiomaDoc && idiomaDoc !== E.idioma) meta.push(`<span class="doc-idioma">${esc(TEXTOS[E.idioma].doc_en[idiomaDoc])}</span>`);
    const metaHtml = meta.length ? `<span class="doc-meta">${meta.join('')}</span>` : '';
    const url = urlSegura(d.url);
    if (tipus === 'text') return `<div class="doc-text">${titol ? `<h4>${esc(titol)}</h4>` : ''}<p>${esc(desc)}</p></div>`;
    if (!url) return '';
    if (['imatge', 'imagen', 'image'].includes(tipus)) {
      return `<figure class="doc-imatge"><a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${esc(titol || desc)}" loading="lazy"></a>
        ${titol ? `<figcaption>${esc(titol)}</figcaption>` : ''}</figure>`;
    }
    const esPdf = tipus === 'pdf' || /\.pdf($|[?#])/i.test(url);
    const premsa = esPremsa(d);
    const format = premsa ? t('format_premsa') : esPdf ? 'PDF' : 'Web';
    const enllac = `<a class="doc-enllac" href="${esc(url)}" target="_blank" rel="noopener">
      <span class="doc-format ${premsa ? 'premsa' : esPdf ? 'pdf' : ''}" aria-hidden="true">${esc(format)}</span>
      <span><strong>${esc(titol || url)}</strong>${metaHtml}${desc ? `<small>${esc(desc)}</small>` : ''}</span></a>`;
    if (!E.resolucions?.documents?.[d.url]) return enllac;
    return `<div class="doc-fila">${enllac}<button type="button" class="doc-resolucio" aria-haspopup="dialog" data-resolucio="${esc(d.url)}" data-titol="${esc(titol)}">${icona('acceptat')}<span>${esc(t('resolucio'))}</span></button></div>`;
  }

  // Dades addicionals de l'element. L'identificador (per a lligar-hi documentació al
  // full documentacio.csv) només es mostra en mode d'edició: index.html?editor
  function seccioDades(o) {
    const p = o.f.properties;
    const etiquetes = tx(E.cfg.etiquetesCamps) || {};
    const files = [];
    for (const [k, v] of Object.entries(p)) {
      if (INTERNES.has(k) || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
      files.push([etiquetes[k] || (k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ')), v]);
    }
    const valor = (v) => {
      if (Array.isArray(v)) return esc(v.join(', '));
      if (typeof v === 'object') return esc(JSON.stringify(v));
      const u = typeof v === 'string' && /^https?:\/\//i.test(v) ? urlSegura(v) : null;
      return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v);
    };
    let html = files.length ? `<h3>${esc(t('dades'))}</h3><dl class="dades">${files.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${valor(v)}</dd>`).join('')}</dl>` : '';
    if (E.editor) {
      const ids = [o.id, p.id_avptp].filter(Boolean);
      html += `<p class="identificador">${esc(t('identificador'))}:
        ${ids.map((i) => `<code>${esc(i)}</code><button type="button" class="copia" data-copia="${esc(i)}">${esc(t('copia'))}</button>`).join('')}</p>`;
    }
    return html ? `<section>${html}</section>` : '';
  }

  /* ---------- Cerca ---------- */

  const ORDRE_CERCA = { node: 0, linia: 1, concessio: 2 };

  function construeixIndex() {
    E.index = [...E.objectes.values()].map((o) => {
      const p = o.f.properties;
      // (el codi de la concessió ja forma part del text de cerca)
      const extra = [p.codi, sistemaDe(p), tx(o.origen?.etiqueta), nomServei(o.servei), p.nom, p.nom_es, E.editor ? p.id_avptp : ''].filter(Boolean).join(' ');
      return { o, n: norm(nomDe(p)), t: norm(`${nomDe(p)} ${extra}`) };
    });
  }

  function cerca(q) {
    const nq = norm(q).trim();
    const toks = nq.split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    const res = [];
    for (const it of E.index) {
      if (!toks.every((tk) => it.t.includes(tk))) continue;
      let s = ORDRE_CERCA[it.o.tipus];
      if (it.n.startsWith(toks[0])) s -= 10;
      else if (it.n.split(/[\s\-'’()/–]+/).some((w) => w.startsWith(toks[0]))) s -= 5;
      if (it.n === nq || norm(it.o.f.properties.codi) === nq) s -= 20;
      res.push([s, it]);
    }
    res.sort((a, b) => a[0] - b[0] || a[1].n.localeCompare(b[1].n, 'ca'));
    return res.slice(0, 12).map((r) => r[1].o);
  }

  function detallCerca(o) {
    if (o.tipus === 'linia') return t('detall_linia', { s: etiquetaLinia(o) });
    return textTipus(o);
  }

  function iniciaCerca() {
    const input = $('#cerca');
    const llista = $('#resultats');
    let actius = [], actiu = -1;
    const tanca = () => {
      llista.hidden = true; llista.innerHTML = ''; actius = []; actiu = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    };
    const marca = (i) => {
      actiu = i;
      [...llista.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
      if (i >= 0 && llista.children[i]) {
        input.setAttribute('aria-activedescendant', llista.children[i].id);
        llista.children[i].scrollIntoView({ block: 'nearest' });
      }
    };
    const tria = (o) => {
      tanca(); input.value = ''; input.blur();
      if (o.lloc) posaZona(o.lloc); else selecciona(o.id, { enfoca: true, focus: true });
    };
    // Municipis, comarques i províncies: es carreguen en començar a escriure
    input.addEventListener('focus', () => {
      if (!E.territori && !E.vista) carregaTerritori().then(() => { if (document.activeElement === input && input.value.trim()) input.dispatchEvent(new Event('input')); });
    });

    input.addEventListener('input', () => {
      if (!input.value.trim()) { tanca(); return; }
      const llocs = E.vista ? [] : cercaLlocs(input.value).map((l) => ({ lloc: l }));
      const elems = cerca(input.value);
      // Un lloc que coincideix exactament va primer; la resta, després dels elements que comencen igual
      const exactes = llocs.filter((x) => [x.lloc.n, x.lloc.sa, x.lloc.ne].includes(norm(input.value).trim()));
      const altres = llocs.filter((x) => !exactes.includes(x));
      actius = [...exactes, ...elems.slice(0, 6), ...altres, ...elems.slice(6)].slice(0, 14);
      llista.innerHTML = actius.length
        ? actius.map((o, i) => (o.lloc
          ? `<li id="res-${i}" role="option" aria-selected="false" data-i="${i}" class="res-lloc">
            <span class="distintiu">${SVG_LLOC}</span><span class="res-text"><span class="res-nom">${esc(nomLloc(o.lloc))}</span>
            <span class="res-detall">${esc(detallLloc(o.lloc))}</span></span></li>`
          : `<li id="res-${i}" role="option" aria-selected="false" data-i="${i}">
            <span class="distintiu">${distintiu(o)}</span><span class="res-text"><span class="res-nom">${esc(nomDe(o.f.properties))}</span>
            <span class="res-detall">${esc(detallCerca(o))}</span></span></li>`)).join('')
        : `<li class="res-buit" role="option" aria-disabled="true">${esc(t('cap_resultat'))}</li>`;
      llista.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      marca(actius.length ? 0 : -1);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && actius.length) { e.preventDefault(); marca((actiu + 1) % actius.length); }
      else if (e.key === 'ArrowUp' && actius.length) { e.preventDefault(); marca((actiu - 1 + actius.length) % actius.length); }
      else if (e.key === 'Enter' && actius[actiu]) { e.preventDefault(); tria(actius[actiu]); }
      else if (e.key === 'Escape') { input.value = ''; tanca(); }
    });
    llista.addEventListener('mousedown', (e) => e.preventDefault());
    llista.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-i]');
      if (li) tria(actius[Number(li.dataset.i)]);
    });
    input.addEventListener('blur', () => setTimeout(tanca, 150));
  }

  /* ---------- Capes ---------- */

  function iconaServei(s) {
    const logo = E.cfg.serveis[s]?.logo;   // ruta relativa (img/logos/…) o, al visor autònom, data:
    if (logo) return `<span class="logo-servei"><img src="${esc(logo)}" alt="" loading="lazy"></span>`;
    if (s === 'nodes_bus' || s === 'nodes_adif') return `<span class="logo-servei">${SVG_NODE[s === 'nodes_bus' ? 'bus' : 'ferrocarril']}</span>`;
    return `<span class="logo-servei"><span class="mostra" style="--c:${esc(E.cfg.serveis[s]?.color || '#999')}"></span></span>`;
  }

  function recompte(s) {
    const n = serveiZona(s).length;
    if (!n) return t('pendent');
    if (s.startsWith('nodes_')) return t('nodes_n', { n });
    if (E.cfg.serveis[s]?.recompte) return t(E.cfg.serveis[s].recompte, { n });
    if (serveiZona(s)[0]?.tipus === 'concessio') return t('concessions_n', { n });
    return t('linies_n', { n });
  }

  function itemLinia(o) {
    const p = o.f.properties;
    const marca = o.tipus === 'node' ? distintiu(o) : o.tipus === 'concessio'
      ? `<span class="punt-linia" style="--c:${esc(colorObjecte(o))}" aria-hidden="true"></span>` : distintiu(o);
    const proj = '';
    return `<li><label><input type="checkbox" data-linia="${esc(o.id)}">${marca}<span class="nom-linia">${esc(codiLlegenda(o) + nomDe(p))}${proj}</span></label></li>`;
  }

  // Un servei amb totes les línies en projecte porta l'etiqueta al nom, no a cada línia
  function serveiEnProjecte(s) {
    const ls = (E.perServei.get(s) || []).filter((o) => o.tipus !== 'node');
    return ls.length > 0 && ls.every((o) => estatDe(o) === 'projecte');
  }

  function llistaLinies(s) {
    const ls = serveiZona(s);
    const origens = [].concat(E.cfg.serveis[s]?.origen || []).filter((r) => r.etiqueta);
    if (origens.length < 2) return `<ul>${ls.map(itemLinia).join('')}</ul>`;
    // Servei que n'agrupa diversos (Renfe): un subapartat per a cadascun
    return origens.map((r) => {
      const sub = ls.filter((o) => o.origen?.servei === r.servei && (o.origen?.prefix || '') === (r.prefix || ''));
      return sub.length ? `<p class="subgrup">${esc(tx(r.etiqueta))}</p><ul>${sub.map(itemLinia).join('')}</ul>` : '';
    }).join('');
  }

  function pintaCapes() {
    // Amb una zona triada, només els grups i els servicis que hi passen
    const grups = E.cfg.grups.map((g, gi) => (E.zona && !g.serveis.some((s) => serveiZona(s).length) ? '' : `<section class="grup"><h3><label class="casella-grup"><input type="checkbox" data-grup="${gi}"
      aria-label="${esc(t('mostra_grup', { g: tx(g.nom) }))}">${esc(tx(g.nom))}</label></h3><ul class="serveis">${g.serveis.map((s) => {
      if (E.zona && !serveiZona(s).length) return '';
      const te = (E.perServei.get(s) || []).length > 0;
      const detall = tx(E.cfg.serveis[s]?.detall);
      const obert = E.desplegats.has(s);
      return `<li class="servei ${te ? '' : 'buida'}" data-servei="${esc(s)}">
        <div class="fila-servei">
          <label><input type="checkbox" data-servei="${esc(s)}" ${te ? '' : 'disabled'}>
            ${iconaServei(s)}<span class="nom-servei">${esc(nomServei(s))}${detall ? `<small>${esc(detall)}</small>` : ''}</span></label>
          ${te ? `<button type="button" class="desplega" data-desplega="${esc(s)}" aria-expanded="${obert}" aria-controls="linies-${esc(s)}"
              aria-label="${esc(t('mostra_linies', { s: nomServei(s) }))}"><span class="recompte">${esc(recompte(s))}</span>${SVG_FLETXA}</button>`
            : `<span class="recompte">${esc(recompte(s))}</span>`}
        </div>
        ${te ? `<div class="linies-servei" id="linies-${esc(s)}" ${obert ? '' : 'hidden'}>${llistaLinies(s)}</div>` : ''}
      </li>`;
    }).join('')}</ul></section>`)).join('');
    const filtreZona = E.zona ? `<div class="filtre-zona" role="status">${SVG_LLOC}<span>${t('zona_filtre', { z: `<strong>${esc(nomLloc(E.zona.lloc))}</strong>` })}
      <small>${esc(detallLloc(E.zona.lloc))}</small></span><button type="button" class="boto-text" data-treu-zona>${esc(t('treu_filtre'))}</button></div>` : '';

    const mapes = E.cfg.mapesBase.map((m) => `<label><input type="radio" name="mapa-base" value="${esc(m.id)}" ${m.id === E.idBase ? 'checked' : ''}>${esc(tx(m.nom))}</label>`).join('');

    const fonts = (E.cfg.fonts || []).map((f) => (f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(tx(f.nom))}</a>` : esc(tx(f.nom)))).join(' · ');
    let credits = fonts ? `<p>${esc(t('fonts'))}: ${fonts}</p>` : '';
    if (E.novetats?.length) credits += `<p><button type="button" class="boto-text enllac-novetats" data-novetats>${esc(t('novetats'))}</button></p>`;
    if (E.meta?.generat) {
      const [a, m, d] = E.meta.generat.slice(0, 10).split('-');
      credits = `<p>${esc(t('dades_actualitzades', { data: `${d}/${m}/${a}` }))}</p>` + credits;
    }
    const estats = ESTATS.map((e) => `<label><input type="checkbox" data-estat="${e}" ${E.estatsOcults.has(e) ? '' : 'checked'}>
      <span class="mostra-estat mostra-${e}" aria-hidden="true"></span>${esc(t(`estat_${e}`))}</label>`).join('');

    const blocMapes = `<div class="bloc"><h3>${esc(t('mapa_fons'))}</h3><div class="mapes-base" role="radiogroup" aria-label="${esc(t('mapa_fons'))}">${mapes}</div></div>`;
    if (E.vista) {
      // Fletxa per a tornar al visor complet, dalt de tot del panell
      $('#capes summary').innerHTML = `<span class="titol-vista"><a class="torna-vista" href="${esc(urlVista(null))}"
        aria-label="${esc(t('torna_visor'))}" title="${esc(t('torna_visor'))}">${SVG_TORNA}</a><span>${esc(E.vista.titol())}</span></span>`;
      $('#capes-cos').innerHTML = `<div class="vista-cos"></div>${blocMapes}<div class="credits">${credits}</div>`;
      E.vista.pinta($('#capes-cos .vista-cos'));
      return;
    }
    // Cada vista es presenta com una targeta amb una miniatura
    const vistes = Object.entries(E.cfg.vistes || {}).map(([id, v]) => `<li><a class="targeta-vista" href="${esc(urlVista(id))}">
      ${v.imatge ? `<img src="${esc(v.imatge)}" alt="" width="64" height="64" loading="lazy">` : ''}
      <span class="tv-text"><strong>${esc(tx(v.nom))}</strong>${v.detall ? `<small>${esc(tx(v.detall))}</small>` : ''}
      ${v.proves ? `<span class="en-proves">${esc(t('vista_proves'))}</span>` : ''}</span>
      <span class="tv-fletxa" aria-hidden="true">${SVG_FLETXA}</span></a></li>`).join('');

    $('#capes-cos').innerHTML = `${filtreZona}${grups || `<p class="buit">${esc(t('zona_buida'))}</p>`}
      <div class="bloc"><h3>${esc(t('estat'))}</h3><div class="estats">${estats}</div></div>
      <div class="bloc"><h3>${esc(t('mapa_fons'))}</h3><div class="mapes-base" role="radiogroup" aria-label="${esc(t('mapa_fons'))}">${mapes}</div></div>
      ${window.VisorInforme ? `<div class="bloc informe"><h3>${esc(t('inf_bloc'))}</h3>
        <button type="button" class="boto-informe" data-informe>${SVG_PDF}<span>${esc(t('inf_boto'))}</span></button>
        <p class="informe-estat" aria-live="polite"></p></div>` : ''}
      ${vistes ? `<div class="bloc vistes"><h3>${esc(t('vistes'))}</h3><ul>${vistes}</ul></div>` : ''}
      <div class="credits">${credits}</div>`;
    actualitzaChecks();
  }

  // Estat de les caselles: el servei queda a mitges si només se'n mostren algunes línies
  function actualitzaChecks() {
    const cos = $('#capes-cos');
    for (const [s, ls] of E.perServei) {
      const actiu = E.actius.has(s);
      const visibles = actiu ? ls.filter((o) => !E.ocults.has(o.id)).length : 0;
      const chk = cos.querySelector(`input[data-servei="${CSS.escape(s)}"]`);
      if (chk) {
        chk.checked = visibles > 0;
        chk.indeterminate = visibles > 0 && visibles < ls.length;
      }
      for (const o of ls) {
        const c = cos.querySelector(`input[data-linia="${CSS.escape(o.id)}"]`);
        if (c) c.checked = actiu && !E.ocults.has(o.id);
      }
    }
    // Casella del grup: marcada si se'n mostra alguna cosa, a mitges si no es mostra tot
    E.cfg.grups.forEach((g, gi) => {
      const chk = cos.querySelector(`input[data-grup="${gi}"]`);
      if (!chk) return;
      let total = 0, vis = 0;
      for (const s of g.serveis) {
        const ls = E.perServei.get(s) || [];
        total += ls.length;
        if (E.actius.has(s)) vis += ls.filter((o) => !E.ocults.has(o.id)).length;
      }
      chk.disabled = total === 0;
      chk.checked = vis > 0;
      chk.indeterminate = vis > 0 && vis < total;
    });
  }

  function canviaServei(s, mostra) {
    const ls = E.perServei.get(s) || [];
    if (mostra) { E.actius.add(s); ls.forEach((o) => E.ocults.delete(o.id)); }
    else E.actius.delete(s);
  }

  function canviaLinia(id, mostra) {
    const o = E.objectes.get(id);
    if (!o) return;
    const ls = E.perServei.get(o.servei) || [];
    if (mostra) {
      // Si el servei estava desactivat, només es mostra la línia triada
      if (!E.actius.has(o.servei)) { E.actius.add(o.servei); ls.forEach((x) => E.ocults.add(x.id)); }
      E.ocults.delete(id);
    } else {
      E.ocults.add(id);
      if (ls.every((x) => E.ocults.has(x.id))) canviaServei(o.servei, false);
    }
  }

  function iniciaCapes() {
    const cos = $('#capes-cos');
    cos.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.estat) { if (el.checked) E.estatsOcults.delete(el.dataset.estat); else E.estatsOcults.add(el.dataset.estat); }
      else if (el.dataset.grup) E.cfg.grups[+el.dataset.grup].serveis.forEach((s) => { if ((E.perServei.get(s) || []).length) canviaServei(s, el.checked); });
      else if (el.dataset.servei) canviaServei(el.dataset.servei, el.checked);
      else if (el.dataset.linia) canviaLinia(el.dataset.linia, el.checked);
      else if (el.name === 'mapa-base') { posaMapaBase(el.value); return; }
      else return;
      // Tocar les capes desfà l'aïllament
      if (E.aillat) { E.aillat = null; estatBotoAillar(); }
      aplicaVisibilitat();
      actualitzaChecks();
    });
    cos.addEventListener('click', (e) => {
      if (e.target.closest('[data-novetats]')) { mostraNovetats(); return; }
      if (e.target.closest('[data-treu-zona]')) { treuZona(); return; }
      if (E.vista && E.vista.clic(e)) return;
      const inf = e.target.closest('[data-informe]');
      if (inf) { descarregaInforme(inf); return; }
      const b = e.target.closest('[data-desplega]');
      if (!b) return;
      const s = b.dataset.desplega;
      const obert = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(obert));
      $(`#linies-${CSS.escape(s)}`).hidden = !obert;
      if (obert) E.desplegats.add(s); else E.desplegats.delete(s);
    });
  }

  /* ---------- Fitxes d'al·legacions i mitjans (PDF) ---------- */

  const MESOS = {
    ca: ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'],
    es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  };
  function dataLlarga(s) {
    const m = String(s || '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
    if (!m) return '';
    const mes = MESOS[E.idioma][+m[2] - 1];
    // Només el mes (AAAA-MM): «Novembre de 2026»
    if (!m[3]) return `${mes[0].toUpperCase()}${mes.slice(1)} de ${m[1]}`;
    const de = E.idioma === 'ca' && /^[aeiou]/.test(mes) ? 'd’' : 'de ';
    return `${+m[3]} ${de}${mes} de ${m[1]}`;
  }

  // Una fitxa per element; els elements de ferrocarril s'agrupen per servici
  function fitxesInforme(resums) {
    const ferro = new Set(E.cfg.grups.find((g) => g.id === 'ferrocarril')?.serveis || []);
    const ordreServei = E.cfg.grups.flatMap((g) => g.serveis);
    const coords = (g) => {
      if (!g) return [];
      if (g.type === 'LineString') return [g.coordinates];
      if (g.type === 'MultiLineString' || g.type === 'Polygon') return g.coordinates;
      if (g.type === 'MultiPolygon') return g.coordinates.flat();
      return [];
    };
    const nomEst = (i) => { const e = E.estacions.get(i); return e ? nomDe(e.f.properties) : i; };
    const coordEst = (i) => E.estacions.get(i)?.f.geometry.coordinates;
    const codiDe = (o) => String(o.f.properties.codi || '');
    const grupDe = (s) => tx(E.cfg.grups.find((g) => g.serveis.includes(s))?.nom);
    const logoDe = (s) => { const l = E.cfg.serveis[s]?.logo; return l ? new URL(l, location.href).href : ''; };

    const fitxes = new Map();
    for (const [id, docs] of E.docs) {
      const o = resol(id);
      if (!o) continue;
      const esFerro = ferro.has(o.servei);
      const clau = esFerro ? `servei:${o.servei}` : o.id;
      if (!fitxes.has(clau)) fitxes.set(clau, { clau, ferro: esFerro, servei: o.servei, o, ids: [], docsCsv: [] });
      const fx = fitxes.get(clau);
      if (!fx.ids.includes(o.id)) fx.ids.push(o.id);
      for (const d of docs) if (!fx.docsCsv.includes(d)) fx.docsCsv.push(d);
    }

    const resultat = [];
    for (const fx of fitxes.values()) {
      const s = fx.servei;
      const scfg = E.cfg.serveis[s] || {};
      const doc = (d) => {
        const altre = E.idioma === 'es' ? 'ca' : 'es';
        const idi = normIdioma(d.idioma);
        const afectats = String(d.id || d.ids || '').split(/[|\s]+/).filter(Boolean).map(resol).filter((x) => x && x.servei === s);
        const url = urlSegura(d.url) || '';
        return {
          premsa: esPremsa(d), url, titol: d[`titol_${E.idioma}`] || d.titol || d[`titol_${altre}`] || url,
          desc: d[`descripcio_${E.idioma}`] || d.descripcio || d[`descripcio_${altre}`] || '',
          tipus: norm(d.tipus) === 'pdf' || /\.pdf($|[?#])/i.test(url) ? 'PDF' : 'Web',
          data: dataLlarga(d.data), dataIso: d.data || '', mitja: d.mitja || '',
          idioma: idi ? (TEXTOS[E.idioma].doc_en[idi] || '') : '',
          afecta: fx.ferro ? afectats.map(codiDe).filter(Boolean).join(', ') : '',
          resum: resums[d.url] || resums[url] || null,
        };
      };
      const docs = fx.docsCsv.map(doc);
      const premsa = docs.filter((d) => d.premsa).sort((a, b) => b.dataIso.localeCompare(a.dataIso));
      const base = {
        ids: fx.ids, docs: [...docs.filter((d) => !d.premsa), ...premsa], grup: grupDe(s), logo: logoDe(s),
        _o: ordreServei.indexOf(s),
      };
      if (fx.ferro) {
        const membres = (E.perServei.get(s) || []).filter((o) => o.tipus === 'linia').slice()
          .sort((a, b) => ordre(codiDe(a), codiDe(b)) || ordre(nomDe(a.f.properties), nomDe(b.f.properties)));
        const doc_ = (o) => fx.ids.includes(o.id);
        resultat.push({
          ...base, ferro: true, titol: nomServei(s), sub: '', codi: '', estat: '', color: scfg.color || '#30364B',
          membres: membres.map((o) => ({ codi: codiDe(o), nom: nomDe(o.f.properties), color: colorObjecte(o), doc: doc_(o) })),
          capes: [
            { linies: membres.filter((o) => !doc_(o)).flatMap((o) => coords(o.f.geometry)), color: '#98a3a9', gruix: 2.4 },
            ...membres.filter(doc_).map((o) => ({ linies: coords(o.f.geometry), color: colorObjecte(o), gruix: 4.5 })),
          ],
          punts: [], _c: '',
        });
      } else {
        const o = fx.o, p = o.f.properties;
        const color = colorObjecte(o);
        const est = estatDe(o);
        const linies = (E.idioma === 'es' && p.linies_bus_es) || p.linies_bus || [];
        const totes = [...(p.parades || []), ...(p.ramals || []).flatMap((r) => r.parades || [])];
        const capes = [];
        if (p.complet) capes.push({ linies: coords(p.complet), color, gruix: 2, alpha: 0.35, guions: [10, 8], fora: true });
        capes.push({ linies: coords(o.f.geometry), color, gruix: 3, guions: est === 'projecte' ? [14, 9] : est === 'proposta' ? [16, 12, 0.1, 12] : null });
        resultat.push({
          ...base, ferro: false, titol: nomDe(p), sub: tx(scfg.detall), color,
          codi: scfg.codiLlegenda === false ? '' : codiDe(o),
          estat: p.estat ? t(`estat_${est}`) : '',
          linies: Array.isArray(linies) ? linies : [], nParades: p.n_parades || new Set(totes).size, longitud: p.longitud || '',
          parades: (p.parades || []).map(nomEst),
          ramals: (p.ramals || []).map((r) => ({ nom: r.nom, parades: (r.parades || []).filter((x) => !(p.parades || []).includes(x)).map(nomEst) })),
          capes, punts: totes.length && totes.length <= 80 ? totes.map(coordEst).filter(Boolean) : [], _c: codiDe(o),
        });
      }
    }
    resultat.sort((a, b) => (a._o - b._o) || ordre(a._c, b._c) || ordre(a.titol, b.titol));
    return resultat;
  }

  async function descarregaInforme(boto) {
    if (boto.disabled) return;
    const estat = boto.parentElement.querySelector('.informe-estat');
    const posa = (s) => { if (estat) estat.textContent = s; };
    // La finestra s'obri ara, dins del clic, perquè el navegador no la bloquege
    const fin = window.open('', '_blank');
    boto.disabled = true;
    boto.setAttribute('aria-busy', 'true');
    posa(t('inf_preparant'));
    try {
      let resums = {};
      if (E.cfg.resums) {
        try { const r = await fetch(E.cfg.resums, { cache: 'no-cache' }); if (r.ok) resums = await r.json(); } catch (e) { /* sense resums */ }
      }
      const avui = new Date();
      const iso = `${avui.getFullYear()}-${String(avui.getMonth() + 1).padStart(2, '0')}-${String(avui.getDate()).padStart(2, '0')}`;
      const gris = E.cfg.mapesBase.find((m) => m.id === 'gris') || E.cfg.mapesBase.find((m) => m.tipus === 'vectorial');
      await window.VisorInforme.genera({
        idioma: E.idioma, fitxes: fitxesInforme(resums), limit: E.limitLL || [], mapaGris: gris, carregaMaplibre,
        logo: new URL($('.logo img')?.getAttribute('src') || 'img/avptp-blanc.svg', location.href).href,
        avui: dataLlarga(iso), generat: dataLlarga(E.meta?.generat || iso),
        urlVisor: E.cfg.urlVisor || location.href.split('#')[0],
      }, fin, (i, n) => posa(t('inf_progres', { i, n })));
      posa(fin ? '' : t('inf_bloquejada'));
    } catch (e) {
      posa(t('inf_error', { e: e.message }));
    } finally {
      boto.disabled = false;
      boto.removeAttribute('aria-busy');
    }
  }

  /* ---------- Inici ---------- */

  /* ---------- Vistes específiques (?vista=…) ---------- */

  function urlVista(id) {
    const u = new URL(location.href);
    u.hash = '';
    u.searchParams.delete('zona'); // les vistes no filtren per zona
    if (id) u.searchParams.set('vista', id); else u.searchParams.delete('vista');
    return u.pathname + u.search;
  }

  function carregaScript(src) {
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => ko(new Error(src));
      document.head.appendChild(s);
    });
  }

  // Carrega el mòdul i les dades de la vista. Si falla, el visor continua com sempre.
  async function iniciaVista(id) {
    const cfg = E.cfg.vistes?.[id];
    if (!cfg) { avis(t('err_vista')); return; }
    try {
      // La versió a l'adreça evita que el navegador faça servir un mòdul vell de la memòria cau
      if (!window.VISOR_VISTES?.[id]) await carregaScript(cfg.script + (E.cfg.versio ? `?v=${encodeURIComponent(E.cfg.versio)}` : ''));
      let dades = {};
      if (cfg.dades) {
        const r = await fetch(cfg.dades, { cache: 'no-cache' });
        if (!r.ok) throw new Error(cfg.dades);
        dades = await r.json();
      }
      const api = {
        idioma: () => E.idioma, esc,
        objecte: (oid) => resol(oid) || null,
        estat: estatDe,
        selecciona: (oid) => selecciona(oid, { enfoca: true }),
        enfocaCapes: (capes) => {
          const m = marges();
          E.mapa.fitBounds(L.featureGroup(capes).getBounds(), { paddingTopLeft: m.tl, paddingBottomRight: m.br });
        },
        actualitza: (colors = false) => {
          // Amb colors=true es tornen a pintar les línies (quan la vista canvia el color que els dona)
          if (colors) for (const o of E.objectes.values()) if ((o.tipus === 'linia' || o.tipus === 'concessio') && o.capa?.setStyle && o !== E.sel) o.capa.setStyle(estilLinia(o));
          aplicaVisibilitat(); programaEtiquetes();
        },
        urlGeneral: () => urlVista(null),
        // Per a vistes que dibuixen o envien coses
        mapa: E.mapa,
        bloquejaSeleccio: (b) => { E.bloqueig = !!b; E.mapa.getContainer().classList.toggle('dibuixant', !!b); },
        cerca: (q) => cerca(q),
        nom: (o) => nomDe(o.f.properties),
        codi: (o) => o.f.properties.codi || '',
        tipusText: (o) => nomServei(o.servei) || '',
        color: (o) => colorObjecte(o),
        linies: (o) => {
          const g = o.f.geometry || {};
          if (g.type === 'LineString') return [g.coordinates];
          if (g.type === 'MultiLineString') return g.coordinates;
          return [];
        },
        punt: (o) => (o.f.geometry?.type === 'Point' ? o.f.geometry.coordinates : null),
        correu: E.cfg.comentaris?.correu || '',
        imatge: (fx) => window.VisorInforme.imatge({
          idioma: E.idioma, limit: E.limitLL || [], carregaMaplibre,
          mapaGris: E.cfg.mapesBase.find((m) => m.id === 'gris') || E.cfg.mapesBase.find((m) => m.tipus === 'vectorial'),
        }, fx),
        url: () => location.href,
        // Municipis, comarques i províncies, i per quins municipis passa cada element
        territori: () => carregaTerritori(),
        objectes: () => [...E.objectes.values()],
        nomServei: (o) => nomServei(o.servei),
        ordreServeis: () => E.cfg.grups.flatMap((g) => g.serveis),
      };
      E.vista = window.VISOR_VISTES[id].crea(api, dades);
      document.documentElement.classList.add('amb-vista');
    } catch (err) {
      console.error('Vista', id, err);
      E.vista = null;
      avis(t('err_vista'));
    }
  }

  async function inici() {
    const q = new URLSearchParams(location.search);
    if (q.has('sense-titol')) document.documentElement.classList.add('sense-titol');
    E.editor = q.has('editor');
    E.idioma = idiomaInicial();
    posaIdioma(E.idioma);
    if (location.protocol === 'file:' && !window.VISOR_FITXERS) { $('#carregant').hidden = true; avis(t('err_file')); return; }
    try {
      const r = await fetch('dades/config.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error();
      E.cfg = await r.json();
    } catch {
      $('#carregant').hidden = true;
      avis(t('err_config'));
      return;
    }
    posaIdioma(E.idioma);
    preparaRegles();
    creaMapa();
    E.radi = radiActual();

    const [resultats] = await Promise.all([
      Promise.allSettled((E.cfg.fitxers || []).map(carregaGeojson)),
      carregaDocs(E.cfg.documentacio),
      E.cfg.resolucions && fetch(E.cfg.resolucions, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((r) => { E.resolucions = r; }).catch(() => { /* sense resolucions */ }),
      carregaLimit(),
      carregaNovetats(),
      E.cfg.metadades ? fetch(E.cfg.metadades, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((m) => { E.meta = m; }).catch(() => {}) : null,
    ]);
    resultats.filter((r) => r.status === 'rejected').forEach((r) => avis(r.reason.message));

    ordenaServeis();
    for (const s of E.perServei.keys()) if (E.cfg.serveis[s]?.actiu !== false) E.actius.add(s);
    if (q.get('vista')) await iniciaVista(q.get('vista'));
    for (const o of E.objectes.values()) if (o.tipus !== 'node') o.capa.setStyle(estilLinia(o));
    construeixIndex();
    pintaCapes();
    iniciaCapes();
    iniciaCerca();
    aplicaVisibilitat();
    reordena();
    $('#capes').open = !esMobil();
    // Enllaç directe a un municipi, comarca o província (?zona=…)
    if (q.get('zona') && !E.vista) {
      await carregaTerritori();
      const lloc = llocDeCodi(q.get('zona'));
      if (lloc) posaZona(lloc); else { avis(t('err_zona', { z: q.get('zona') })); adrecaZona(null); }
    }
    $('#carregant').hidden = true;
    if (E.vista && !location.hash) E.vista.enfoca();
    novetatsInicials();

    document.querySelectorAll('.idiomes button').forEach((b) => b.addEventListener('click', () => posaIdioma(b.dataset.idioma, true)));
    $('#fitxa').addEventListener('click', (e) => {
      if (e.target.closest('.tanca')) { tancaFitxa(); return; }
      if (e.target.closest('.minimitza')) { minimitzaFitxa(); return; }
      if (e.target.closest('.aillar')) { aillaElement(); return; }
      // Amb la fitxa minimitzada, tocar la capçalera la torna a obrir
      if (e.target.closest('.fitxa-cap') && $('#fitxa').classList.contains('minimitzat')) { minimitzaFitxa(false); return; }
      const copia = e.target.closest('[data-copia]');
      if (copia) {
        navigator.clipboard?.writeText(copia.dataset.copia).then(() => {
          copia.textContent = t('copiat');
          setTimeout(() => { copia.textContent = t('copia'); }, 1500);
        });
        return;
      }
      const parada = e.target.closest('[data-parada]');
      if (parada) { enfocaParada(parada.dataset.parada); return; }
      const res = e.target.closest('[data-resolucio]');
      if (res) { mostraResolucio(res.dataset.resolucio, res.dataset.titol); return; }
      const b = e.target.closest('[data-id]');
      if (b) selecciona(b.dataset.id, { enfoca: true });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && E.sel && !$('dialog[open]') && document.activeElement !== $('#cerca')) tancaFitxa();
    });
    const obreHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id) selecciona(id, { enfoca: true, desDeEnllac: true });
    };
    window.addEventListener('hashchange', obreHash);
    obreHash();
  }

  inici();
})();

