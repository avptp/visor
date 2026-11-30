/* Vista «Integració tarifària»
 *
 * S'obri amb ?vista=integracio-tarifaria. Per a cada sistema tarifari (SUMA a València, TAM a
 * Alacant i l'abonament únic de l'Estat) pinta en verd les línies i concessions integrades i en
 * roig les que, sense estar integrades, tenen parada en algun municipi on ja n'hi ha d'integrades
 * (només les que estan en servici). També dibuixa les zones tarifàries, si n'hi ha, i calcula el
 * grau d'integració. Les dades són a dades/integracio_tarifaria.json; els municipis de cada
 * element, a dades/territori.json (estacions per al ferrocarril i traçat per a l'autobús).
 */
'use strict';

(() => {
  const TXT = {
    ca: {
      titol: 'Integració tarifària',
      sub: 'Línies i concessions en servici que es poden fer amb un mateix títol de transport, i les que encara no, als municipis on ja n’hi ha d’integrades.',
      sistema: 'Sistema tarifari',
      kpi: 'de les línies amb parada a l’àmbit del sistema estan integrades',
      kpi_detall: '{i} integrades i {n} sense integrar',
      integrada: 'Integrades', parcial: 'Integració parcial', no_integrada: 'Sense integrar',
      no_integrada_llarg: 'Sense integrar, amb parada en un municipi amb integració',
      zones: 'Zones tarifàries',
      sense_zones: 'Este sistema no té zones: el títol val igual en tots els servicis integrats.',
      amaga: 'Amaga «{e}» al mapa', mostra: 'Mostra «{e}» al mapa',
      enfoca: 'Mostra-ho tot al mapa',
      carregant: 'Calculant la integració…',
      municipis: ['{n} municipi amb integració', '{n} municipis amb integració'],
      metode: 'Una línia té parada en un municipi si hi té estació (ferrocarril i tramvia) o si el recorregut hi passa (autobús). Les línies en projecte no compten.',
      mes_info: 'Més informació',
      actualitzat: 'Dades revisades {d}',
      mesos: ['al gener', 'al febrer', 'al març', 'a l’abril', 'al maig', 'al juny', 'al juliol', 'a l’agost', 'al setembre', 'a l’octubre', 'al novembre', 'al desembre'],
      zona: 'Zona {z}',
    },
    es: {
      titol: 'Integración tarifaria',
      sub: 'Líneas y concesiones en servicio que se pueden usar con un mismo título de transporte, y las que todavía no, en los municipios donde ya hay integradas.',
      sistema: 'Sistema tarifario',
      kpi: 'de las líneas con parada en el ámbito del sistema están integradas',
      kpi_detall: '{i} integradas y {n} sin integrar',
      integrada: 'Integradas', parcial: 'Integración parcial', no_integrada: 'Sin integrar',
      no_integrada_llarg: 'Sin integrar, con parada en un municipio con integración',
      zones: 'Zonas tarifarias',
      sense_zones: 'Este sistema no tiene zonas: el título vale igual en todos los servicios integrados.',
      amaga: 'Ocultar «{e}» en el mapa', mostra: 'Mostrar «{e}» en el mapa',
      enfoca: 'Mostrarlo todo en el mapa',
      carregant: 'Calculando la integración…',
      municipis: ['{n} municipio con integración', '{n} municipios con integración'],
      metode: 'Una línea tiene parada en un municipio si tiene estación (ferrocarril y tranvía) o si el recorrido pasa por él (autobús). Las líneas en proyecto no cuentan.',
      mes_info: 'Más información',
      actualitzat: 'Datos revisados {d}',
      mesos: ['en enero', 'en febrero', 'en marzo', 'en abril', 'en mayo', 'en junio', 'en julio', 'en agosto', 'en septiembre', 'en octubre', 'en noviembre', 'en diciembre'],
      zona: 'Zona {z}',
    },
  };
  const COLORS = { integrada: '#2E7D32', parcial: '#7CB342', no_integrada: '#C62828' };
  const CLASSES = ['integrada', 'parcial', 'no_integrada'];

  function crea(api, dades) {
    const { esc } = api;
    const T = () => TXT[api.idioma()] || TXT.ca;
    const tt = (k, v = {}) => {
      let s = T()[k] ?? TXT.ca[k] ?? k;
      if (Array.isArray(s)) s = s[v.n === 1 ? 0 : 1];
      return String(s).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
    };
    const tx = (o) => (o && typeof o === 'object' ? (o[api.idioma()] ?? o.ca ?? '') : (o ?? ''));
    const mesAny = (s) => {
      const m = String(s || '').match(/^(\d{4})-(\d{2})/);
      return m ? `${T().mesos[+m[2] - 1]} de ${m[1]}` : String(s || '');
    };
    const ll = (p) => [p[1], p[0]];

    const sistemes = dades.sistemes || [];
    let actiu = sistemes[0]?.id;
    try { const d = sessionStorage.getItem('visor-integracio'); if (sistemes.some((s) => s.id === d)) actiu = d; } catch { /* res */ }
    const ocults = new Set();
    let zonesVisibles = true;
    let el = null;
    let territori = null;
    const calc = {};   // per sistema: Map objecte → classe, municipis amb integració

    const mapa = api.mapa;
    const pane = mapa.getPane('zonesTarifaries') || mapa.createPane('zonesTarifaries');
    pane.style.zIndex = 380;
    pane.style.pointerEvents = 'none';
    const capaZones = L.layerGroup().addTo(mapa);

    const sis = () => sistemes.find((s) => s.id === actiu) || sistemes[0];
    const calcActiu = () => (territori ? (calc[sis().id] || (calc[sis().id] = calcula(sis()))) : null);

    function calcula(s) {
      const parades = (id) => territori?.parades?.[id] || territori?.elements?.[id] || [];
      const cls = new Map();
      const munis = new Set();
      const integ = [...(s.integrats || []), ...Object.keys(s.parcials || {})];
      // Una línia integrada només en part compta només als municipis de les zones del sistema
      const idx = new Map((territori?.municipis || []).map((m, i) => [m[0], i]));
      const deZones = new Set((s.zones || []).flatMap((z) => z.municipis || []).map((m) => idx.get(m)).filter((i) => i !== undefined));
      for (const id of integ) {
        const o = api.objecte(id);
        if (!o || api.estat(o) !== 'servei') continue;
        const parcial = !!s.parcials?.[id];
        cls.set(o, parcial ? 'parcial' : 'integrada');
        parades(o.id).forEach((i) => { if (!parcial || !deZones.size || deZones.has(i)) munis.add(i); });
      }
      for (const o of (api.objectes ? api.objectes() : [])) {
        if (cls.has(o) || !['linia', 'concessio'].includes(o.tipus) || api.estat(o) !== 'servei') continue;
        if (parades(o.id).some((i) => munis.has(i))) cls.set(o, 'no_integrada');
      }
      return { cls, munis };
    }

    function dibuixaZones() {
      capaZones.clearLayers();
      const s = sis();
      if (!zonesVisibles) return;
      for (const z of s.zones || []) {
        const estil = { pane: 'zonesTarifaries', interactive: false, color: z.color, weight: 2, opacity: 0.9, fillColor: z.color, fillOpacity: 0.13 };
        // Una zona pot ser un cercle al voltant d'una parada (la zona + de l'Aeroport)
        const pol = z.cercle
          ? L.circle([z.cercle[1], z.cercle[0]], { ...estil, radius: z.cercle[2] || 800, fillOpacity: 0.3 }).addTo(capaZones)
          : L.polygon(z.contorn.map((r) => r.map(ll)), estil).addTo(capaZones);
        // Etiqueta amb la lletra de la zona al tros més gran
        const gran = z.cercle ? [] : z.contorn.reduce((a, r) => (r.length > a.length ? r : a), []);
        if (gran.length || z.cercle) {
          const c = z.cercle ? L.latLng(z.cercle[1], z.cercle[0]) : L.polygon(gran.map(ll)).getBounds().getCenter();
          L.marker(c, {
            pane: 'zonesTarifaries', interactive: false, keyboard: false,
            icon: L.divIcon({ className: 'it-zona-etiqueta', html: `<span style="--c:${z.color}">${esc(z.nom)}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
          }).addTo(capaZones);
        }
        void pol;
      }
    }

    function nomServeiOrdre(o) {
      const ordre = api.ordreServeis ? api.ordreServeis() : [];
      return ordre.indexOf(o.servei);
    }

    function llista(c, classes) {
      const ls = [...c.cls].filter(([, k]) => classes.includes(k)).map(([o]) => o)
        .sort((a, b) => nomServeiOrdre(a) - nomServeiOrdre(b) || api.codi(a).localeCompare(api.codi(b), 'ca', { numeric: true }) || api.nom(a).localeCompare(api.nom(b), 'ca'));
      let grup = null;
      return ls.map((o) => {
        const g = api.nomServei ? api.nomServei(o) : api.tipusText(o);
        const cap = g !== grup ? `<li class="vc-subgrup">${esc(g)}</li>` : '';
        grup = g;
        const k = c.cls.get(o);
        const nota = k === 'parcial' ? tx(sis().parcials?.[o.id]) : '';
        const codi = api.codi(o);
        return `${cap}<li><button type="button" class="vc-conc" data-it-id="${esc(o.id)}">
          <span class="vc-codi" style="--c:${COLORS[k]}">${esc(codi || '·')}</span>
          <span class="vc-nom">${esc(api.nom(o))}${nota ? `<small>${esc(nota)}</small>` : ''}</span></button></li>`;
      }).join('');
    }

    function pinta(cont) {
      if (cont) el = cont;
      if (!el) return;
      const s = sis();
      const selector = `<div class="it-sistemes" role="radiogroup" aria-label="${esc(tt('sistema'))}">${sistemes.map((x) => `<button type="button" role="radio"
        aria-checked="${x.id === actiu}" data-it-sistema="${esc(x.id)}">${esc(tx(x.nom))}</button>`).join('')}</div>`;
      if (!territori) {
        el.innerHTML = `<div class="vc"><p class="vc-sub">${esc(tt('sub'))}</p>${selector}<p class="vc-nota">${esc(tt('carregant'))}</p></div>`;
        return;
      }
      const c = calcActiu();
      const n = (k) => [...c.cls.values()].filter((v) => v === k).length;
      const ni = n('integrada') + n('parcial'), nn = n('no_integrada');
      const pct = ni + nn ? Math.round((ni / (ni + nn)) * 100) : 0;
      const estats = CLASSES.filter((k) => n(k) || k !== 'parcial').map((k) => {
        const amagat = ocults.has(k);
        return `<li><button type="button" class="vc-estat" data-it-classe="${k}" aria-pressed="${!amagat}"
          aria-label="${esc(tt(amagat ? 'mostra' : 'amaga', { e: tt(k) }))}">
          <span class="vc-mostra" style="--c:${COLORS[k]}"></span><span>${esc(tt(k))}</span><strong>${n(k)}</strong></button></li>`;
      }).join('');
      const zones = (s.zones || []).length
        ? `<button type="button" class="it-zones-boto" data-it-zones aria-pressed="${zonesVisibles}">${(s.zones || []).map((z) => `<span class="it-zona" style="--c:${z.color}"${z.nom_llarg ? ` title="${esc(tx(z.nom_llarg))}"` : ''}>${esc(z.nom)}</span>`).join('')}
            <span>${esc(tt(zonesVisibles ? 'amaga' : 'mostra', { e: tt('zones') }))}</span></button>
          ${s.nota_zones ? `<p class="vc-nota">${esc(tx(s.nota_zones))}</p>` : ''}`
        : `<p class="vc-nota">${esc(tt('sense_zones'))}</p>`;
      el.innerHTML = `<div class="vc it">
        <p class="vc-sub">${esc(tt('sub'))}</p>
        ${selector}
        <p class="it-descripcio"><strong>${esc(tx(s.titol))}</strong>${s.ambit ? `<br>${esc(tx(s.ambit))}` : ''}</p>
        ${s.imatge ? `<img class="it-imatge" src="${esc(s.imatge)}" alt="${esc(tx(s.imatge_alt))}" loading="lazy">` : ''}
        <div class="vc-kpi"><strong>${pct}<small>%</small></strong>
          <span>${esc(tt('kpi'))}<small>${esc(tt('kpi_detall', { i: ni, n: nn }))} · ${esc(tt('municipis', { n: c.munis.size }))}</small></span></div>
        <div class="vc-barra gran" aria-hidden="true">${CLASSES.map((k) => (n(k) ? `<span style="--c:${COLORS[k]};flex:${n(k)}"></span>` : '')).join('')}</div>
        <ul class="vc-estats">${estats}</ul>
        <button type="button" class="vc-enfoca" data-it-enfoca>${esc(tt('enfoca'))}</button>
        <h3>${esc(tt('zones'))}</h3>${zones}
        <h3>${esc(tt('integrada'))} <span class="n">${ni}</span></h3><ul class="vc-llista">${llista(c, ['integrada', 'parcial'])}</ul>
        ${nn ? `<h3>${esc(tt('no_integrada_llarg'))} <span class="n">${nn}</span></h3><ul class="vc-llista">${llista(c, ['no_integrada'])}</ul>` : ''}
        <p class="vc-nota">${esc(tt('metode'))}</p>
        ${dades.actualitzat ? `<p class="vc-nota">${esc(tt('actualitzat', { d: mesAny(dades.actualitzat) }))}.</p>` : ''}
      </div>`;
    }

    function enfoca() {
      const c = calcActiu();
      const capes = [];
      if (c) for (const [o, k] of c.cls) if (!ocults.has(k) && o.capa) capes.push(o.capa);
      if (zonesVisibles) capaZones.eachLayer((l) => { if (l.getBounds) capes.push(l); });
      if (capes.length) api.enfocaCapes(capes);
    }

    function canviaSistema(id) {
      actiu = id;
      try { sessionStorage.setItem('visor-integracio', id); } catch { /* res */ }
      dibuixaZones();
      api.actualitza(true);
      alFront();
      pinta();
      enfoca();
    }

    function clic(e) {
      const sb = e.target.closest('[data-it-sistema]');
      if (sb) { if (sb.dataset.itSistema !== actiu) canviaSistema(sb.dataset.itSistema); return true; }
      const b = e.target.closest('[data-it-classe]');
      if (b) {
        const k = b.dataset.itClasse;
        if (ocults.has(k)) ocults.delete(k); else ocults.add(k);
        api.actualitza();
        alFront();
        pinta();
        return true;
      }
      if (e.target.closest('[data-it-zones]')) { zonesVisibles = !zonesVisibles; dibuixaZones(); pinta(); return true; }
      const c = e.target.closest('[data-it-id]');
      if (c) { api.selecciona(c.dataset.itId); return true; }
      if (e.target.closest('[data-it-enfoca]')) { enfoca(); return true; }
      return false;
    }

    // Els municipis de cada element es carreguen a banda (si el visor és d'una versió anterior, directament)
    const promTerritori = api.territori ? api.territori()
      : fetch('dades/territori.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    promTerritori.then((t) => {
      territori = t || { elements: {}, parades: {} };
      api.actualitza(true);
      alFront();
      pinta();
      enfoca();
    });
    dibuixaZones();

    const classe = (o) => calcActiu()?.cls.get(o);
    // Les integrades, damunt de les que no ho estan
    function alFront() {
      const c = calcActiu();
      if (c) for (const [o, k] of c.cls) if (k !== 'no_integrada' && o.capa && mapa.hasLayer(o.capa) && o.capa.bringToFront) o.capa.bringToFront();
    }
    return {
      titol: () => tt('titol'),
      visible: (o) => { const k = classe(o); return !!k && !ocults.has(k); },
      color: (o) => { const k = classe(o); return k ? COLORS[k] : null; },
      pinta, clic, enfoca,
    };
  }

  (window.VISOR_VISTES = window.VISOR_VISTES || {})['integracio-tarifaria'] = { crea };
})();
