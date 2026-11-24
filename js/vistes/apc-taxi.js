/* Vista «Àrees de prestació conjunta del taxi»
 *
 * S'obri amb ?vista=apc-taxi. Dibuixa les àrees de prestació conjunta (APC) del taxi de la
 * Generalitat: dins de cada àrea, els trajectes en taxi entre els seus municipis es consideren
 * urbans i es cobren amb tarifa urbana, no interurbana. Les dades són a dades/apc_taxi.json.
 */
'use strict';

(() => {
  const TXT = {
    ca: {
      titol: 'Àrees de prestació conjunta del taxi',
      sub: 'Dins de cada àrea, els trajectes en taxi d’un municipi a un altre es consideren urbans: es cobren amb tarifa urbana, i no amb tarifa interurbana.',
      kpi: 'municipis tenen tarifa urbana de taxi amb la resta de la seua àrea',
      kpi_detall: '{n} àrees de prestació conjunta',
      arees: 'Àrees',
      municipis_n: ['{n} municipi', '{n} municipis'],
      mostra_municipis: 'Mostra els municipis',
      amaga_municipis: 'Amaga els municipis',
      enfoca: 'Mostra-les totes al mapa',
      fora: 'Fora de les àrees, un trajecte en taxi entre dos municipis es cobra amb tarifa interurbana.',
      font: 'Font: {f}',
      actualitzat: 'Dades revisades {d}',
      mesos: ['al gener', 'al febrer', 'al març', 'a l’abril', 'al maig', 'al juny', 'al juliol', 'a l’agost', 'al setembre', 'a l’octubre', 'al novembre', 'al desembre'],
      area: 'Àrea de {a}',
    },
    es: {
      titol: 'Áreas de prestación conjunta del taxi',
      sub: 'Dentro de cada área, los trayectos en taxi de un municipio a otro se consideran urbanos: se cobran con tarifa urbana, y no con tarifa interurbana.',
      kpi: 'municipios tienen tarifa urbana de taxi con el resto de su área',
      kpi_detall: '{n} áreas de prestación conjunta',
      arees: 'Áreas',
      municipis_n: ['{n} municipio', '{n} municipios'],
      mostra_municipis: 'Mostrar los municipios',
      amaga_municipis: 'Ocultar los municipios',
      enfoca: 'Mostrarlas todas en el mapa',
      fora: 'Fuera de las áreas, un trayecto en taxi entre dos municipios se cobra con tarifa interurbana.',
      font: 'Fuente: {f}',
      actualitzat: 'Datos revisados {d}',
      mesos: ['en enero', 'en febrero', 'en marzo', 'en abril', 'en mayo', 'en junio', 'en julio', 'en agosto', 'en septiembre', 'en octubre', 'en noviembre', 'en diciembre'],
      area: 'Área de {a}',
    },
  };

  function crea(api, dades) {
    const { esc } = api;
    const T = () => TXT[api.idioma()] || TXT.ca;
    const tt = (k, v = {}) => {
      let s = T()[k] ?? TXT.ca[k] ?? k;
      if (Array.isArray(s)) s = s[v.n === 1 ? 0 : 1];
      return String(s).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
    };
    const tx = (o) => (o && typeof o === 'object' ? (o[api.idioma()] ?? o.ca ?? '') : (o ?? ''));
    const nom = (a) => (api.idioma() === 'es' ? a.nom_es || a.nom : a.nom);
    const mesAny = (s) => {
      const m = String(s || '').match(/^(\d{4})-(\d{2})/);
      return m ? `${T().mesos[+m[2] - 1]} de ${m[1]}` : String(s || '');
    };
    const ll = (p) => [p[1], p[0]];

    const apcs = dades.apcs || [];
    const mapa = api.mapa;
    // Per davall de les etiquetes i de les línies seleccionades, però damunt del mapa de fons
    const pane = mapa.getPane('apcTaxi') || mapa.createPane('apcTaxi');
    pane.style.zIndex = 390;
    const capa = L.layerGroup().addTo(mapa);
    const perId = new Map();
    let actiu = null;
    const oberts = new Set();
    let el = null;

    for (const a of apcs) {
      const g = L.featureGroup().addTo(capa);
      const munis = a.municipis.map((m) => L.polygon(m.geom.map((r) => r.map(ll)), {
        pane: 'apcTaxi', color: '#fff', weight: 0.8, opacity: 0.9, fillColor: a.color, fillOpacity: 0.28, interactive: true,
      }).bindTooltip(`<strong>${esc(m.nom)}</strong><br>${esc(tt('area', { a: nom(a) }))}`, { sticky: true, direction: 'top', offset: [0, -6] })
        .on('click', (e) => { L.DomEvent.stop(e); tria(a.id, false); })
        .addTo(g));
      const contorn = L.polygon(a.contorn.map((p) => p.map((r) => r.map(ll))), {
        pane: 'apcTaxi', color: a.color, weight: 2.4, opacity: 1, fill: false, interactive: false,
      }).addTo(g);
      perId.set(a.id, { a, g, munis, contorn });
    }

    function estil() {
      for (const { a, munis, contorn } of perId.values()) {
        const apagat = actiu && actiu !== a.id;
        munis.forEach((m) => m.setStyle({ fillOpacity: apagat ? 0.08 : actiu === a.id ? 0.4 : 0.28, opacity: apagat ? 0.4 : 0.9 }));
        contorn.setStyle({ opacity: apagat ? 0.35 : 1, weight: actiu === a.id ? 3.2 : 2.4 });
      }
    }

    function tria(id, enfocar = true) {
      actiu = actiu === id && !enfocar ? null : id;
      estil();
      if (enfocar && actiu) enfocaGrup([perId.get(actiu).g]);
      pinta();
    }

    function enfocaGrup(grups) {
      const b = L.latLngBounds([]);
      grups.forEach((g) => b.extend(g.getBounds()));
      if (b.isValid()) api.enfocaCapes([L.rectangle(b)]);
    }

    function pinta(cont) {
      if (cont) el = cont;
      if (!el) return;
      const nMun = apcs.reduce((s, a) => s + a.municipis.length, 0);
      const llista = apcs.map((a) => {
        const obert = oberts.has(a.id);
        const n = a.municipis.length;
        return `<li class="apc-item${actiu === a.id ? ' actiu' : ''}">
          <button type="button" class="vc-conc" data-apc="${esc(a.id)}" aria-pressed="${actiu === a.id}">
            <span class="apc-mostra" style="--c:${a.color}"></span>
            <span class="vc-nom">${esc(nom(a))}<small>${esc(tt('municipis_n', { n }))}</small></span>
          </button>
          <button type="button" class="apc-desplega" data-apc-munis="${esc(a.id)}" aria-expanded="${obert}"
            aria-label="${esc(tt(obert ? 'amaga_municipis' : 'mostra_municipis'))}" title="${esc(tt(obert ? 'amaga_municipis' : 'mostra_municipis'))}">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          ${obert ? `<p class="apc-munis">${a.municipis.map((m) => esc(m.nom)).join(' · ')}</p>` : ''}
        </li>`;
      }).join('');
      const font = tx(dades.font);
      el.innerHTML = `<div class="vc">
        <p class="vc-sub">${esc(tt('sub'))}</p>
        <div class="vc-kpi"><strong class="apc-kpi">${nMun}</strong>
          <span>${esc(tt('kpi'))}<small>${esc(tt('kpi_detall', { n: apcs.length }))}</small></span></div>
        <button type="button" class="vc-enfoca" data-apc-enfoca>${esc(tt('enfoca'))}</button>
        <h3>${esc(tt('arees'))}</h3><ul class="vc-llista apc-llista">${llista}</ul>
        <p class="vc-nota">${esc(tt('fora'))}</p>
        <p class="vc-nota">${font ? (dades.web ? `<a href="${esc(dades.web)}" target="_blank" rel="noopener">${esc(tt('font', { f: font }))}</a>` : esc(tt('font', { f: font }))) : ''}${dades.actualitzat ? `. ${esc(tt('actualitzat', { d: mesAny(dades.actualitzat) }))}.` : ''}</p>
      </div>`;
    }

    function enfoca() { enfocaGrup([...perId.values()].map((x) => x.g)); }

    function clic(e) {
      const b = e.target.closest('[data-apc]');
      if (b) { tria(b.dataset.apc); return true; }
      const d = e.target.closest('[data-apc-munis]');
      if (d) {
        const id = d.dataset.apcMunis;
        if (oberts.has(id)) oberts.delete(id); else oberts.add(id);
        pinta();
        return true;
      }
      if (e.target.closest('[data-apc-enfoca]')) { actiu = null; estil(); enfoca(); pinta(); return true; }
      return false;
    }

    // En triar un municipi fora de les àrees (clic al mapa) es desfà la selecció
    mapa.on('click', () => { if (actiu) { actiu = null; estil(); pinta(); } });

    return {
      titol: () => tt('titol'),
      // Les capes de transport no es mostren: només les àrees (i allò que se seleccione des de la cerca)
      visible: () => false,
      pinta, clic, enfoca,
    };
  }

  (window.VISOR_VISTES = window.VISOR_VISTES || {})['apc-taxi'] = { crea };
})();
