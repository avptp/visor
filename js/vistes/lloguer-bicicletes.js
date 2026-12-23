/* Vista «Sistemes de lloguer de bicicletes»
 *
 * S'obri amb ?vista=lloguer-bicicletes. Mostra els municipis amb un sistema públic de lloguer de
 * bicicletes, pintats segons l'operador, i el repartiment entre operadors per nombre de municipis o
 * d'estacions fixes. Les dades són a dades/lloguer_bicicletes.json.
 */
'use strict';

(() => {
  const TXT = {
    ca: {
      titol: 'Sistemes de lloguer de bicicletes',
      sub: 'Municipis amb un sistema públic de lloguer de bicicletes, segons l’operador que el gestiona.',
      kpi: 'municipis tenen un sistema públic en servici',
      kpi_detall: '{s} sistemes i {e} estacions fixes conegudes',
      enfoca: 'Mostra’ls tots al mapa',
      repartiment: 'Repartiment per operador',
      compta: 'Compta per',
      m_municipis: 'Municipis', m_estacions: 'Estacions',
      n_municipis: ['{n} municipi', '{n} municipis'],
      n_estacions: ['{n} estació fixa', '{n} estacions fixes'],
      n_virtuals: ['{n} virtual', '{n} virtuals'],
      sense_dada: 'estacions fixes: sense dada',
      operador: 'Operador: {o}',
      operador_no: 'Operador: sense dada',
      web: 'Web o font de {m}',
    },
    es: {
      titol: 'Sistemas de alquiler de bicicletas',
      sub: 'Municipios con un sistema público de alquiler de bicicletas, según el operador que lo gestiona.',
      kpi: 'municipios tienen un sistema público en servicio',
      kpi_detall: '{s} sistemas y {e} estaciones fijas conocidas',
      enfoca: 'Mostrarlos todos en el mapa',
      repartiment: 'Reparto por operador',
      compta: 'Contar por',
      m_municipis: 'Municipios', m_estacions: 'Estaciones',
      n_municipis: ['{n} municipio', '{n} municipios'],
      n_estacions: ['{n} estación fija', '{n} estaciones fijas'],
      n_virtuals: ['{n} virtual', '{n} virtuales'],
      sense_dada: 'estaciones fijas: sin dato',
      operador: 'Operador: {o}',
      operador_no: 'Operador: sin dato',
      web: 'Web o fuente de {m}',
    },
  };
  const METRIQUES = ['municipis', 'estacions'];

  function crea(api, dades) {
    const { esc } = api;
    const T = () => TXT[api.idioma()] || TXT.ca;
    const tt = (k, v = {}) => {
      let s = T()[k] ?? TXT.ca[k] ?? k;
      if (Array.isArray(s)) s = s[v.n === 1 ? 0 : 1];
      return String(s).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
    };
    const tx = (o) => (o && typeof o === 'object' ? (o[api.idioma()] ?? o.ca ?? '') : (o ?? ''));
    const nomMun = (m) => (api.idioma() === 'es' ? m.nom_es || m.nom : m.nom);
    const ll = (p) => [p[1], p[0]];
    const suma = (l) => l.reduce((a, b) => a + b, 0);

    const sistemes = dades.sistemes || [];
    const estDe = (s) => (s.municipis.some((m) => m.est == null) ? null : suma(s.municipis.map((m) => m.est)));
    const operadors = (dades.operadors || []).map((o) => {
      const ss = sistemes.filter((s) => s.operador === o.id);
      return { ...o, ss, municipis: suma(ss.map((s) => s.municipis.length)), estacions: suma(ss.map((s) => estDe(s) || 0)) };
    }).filter((o) => o.ss.length);
    const totals = Object.fromEntries(METRIQUES.map((m) => [m, suma(operadors.map((o) => o[m]))]));
    const opDe = (s) => (dades.operadors || []).find((o) => o.id === s.operador);
    const colorDe = (s) => opDe(s)?.color || '#6b7780';

    const mapa = api.mapa;
    // Per davall de les etiquetes, però damunt del mapa de fons
    const pane = mapa.getPane('bicis') || mapa.createPane('bicis');
    pane.style.zIndex = 390;
    const paneP = mapa.getPane('bicisPunts') || mapa.createPane('bicisPunts');
    paneP.style.zIndex = 610;
    const capa = L.layerGroup().addTo(mapa);
    const perId = new Map();
    let actiu = null;       // { tipus: 'operador' | 'sistema', id }
    let metrica = 'municipis';
    let el = null;

    const textEst = (m) => (m == null ? tt('sense_dada') : tt('n_estacions', { n: m }));
    const rotul = (s, m) => {
      const op = opDe(s);
      return `<strong>${esc(nomMun(m))}</strong><br>${esc(s.marca)}<br>${esc(op ? tt('operador', { o: tx(op.nom) }) : tt('operador_no'))}<br>${esc(textEst(m.est))}`;
    };

    // Primer els sistemes grans, perquè els cercles menuts queden damunt
    for (const s of [...sistemes].sort((a, b) => (estDe(b) || 0) - (estDe(a) || 0))) {
      const g = L.featureGroup().addTo(capa);
      const color = colorDe(s);
      const munis = []; const punts = [];
      for (const m of s.municipis) {
        const tria1 = (e) => { L.DomEvent.stop(e); tria('sistema', s.id, false); };
        munis.push(L.polygon(m.geom.map((r) => [r.map(ll)]), {
          pane: 'bicis', color, weight: 1.8, opacity: 1, fillColor: color, fillOpacity: 0.3,
        }).bindTooltip(() => rotul(s, m), { sticky: true, direction: 'top', offset: [0, -6] }).on('click', tria1).addTo(g));
        const mida = Math.round(20 + Math.min(16, 1.2 * Math.sqrt(m.est || 0)));
        punts.push(L.marker(ll(m.centre), {
          pane: 'bicisPunts', keyboard: false, zIndexOffset: m.est >= 50 ? 1000 : 0,
          icon: L.divIcon({ className: `bici-punt${m.est >= 50 ? ' gran' : ''}`, iconSize: [mida, mida], html: `<span style="--c:${color}">${m.est ?? '?'}</span>` }),
        }).bindTooltip(() => rotul(s, m), { direction: 'top', offset: [0, -mida / 2] }).on('click', tria1).addTo(g));
      }
      perId.set(s.id, { s, g, munis, punts });
    }

    // Amb el mapa lluny, els cercles dels sistemes de poques estacions es fan menuts i sense número
    const zoom = () => mapa.getContainer().classList.toggle('bicis-lluny', mapa.getZoom() < 10.5);
    mapa.on('zoomend', zoom);
    zoom();

    const triat = (s) => !actiu || (actiu.tipus === 'sistema' ? actiu.id === s.id : s.operador === actiu.id);

    function estil() {
      for (const { s, munis, punts } of perId.values()) {
        const si = triat(s);
        munis.forEach((m) => m.setStyle({ fillOpacity: !si ? 0.06 : actiu ? 0.45 : 0.3, opacity: si ? 1 : 0.3, weight: si && actiu ? 2.6 : 1.8 }));
        punts.forEach((p) => p.setOpacity(si ? 1 : 0.25));
      }
    }

    function tria(tipus, id, enfocar = true) {
      const igual = actiu && actiu.tipus === tipus && actiu.id === id;
      actiu = igual ? null : { tipus, id };
      estil();
      if (enfocar && actiu) enfocaGrup([...perId.values()].filter((x) => triat(x.s)));
      pinta();
    }

    function enfocaGrup(xs) {
      const b = L.latLngBounds([]);
      xs.forEach((x) => x.munis.forEach((m) => b.extend(m.getBounds())));
      if (b.isValid()) api.enfocaCapes([L.rectangle(b)]);
    }

    function filaSistema(s) {
      const e = estDe(s);
      const on = actiu?.tipus === 'sistema' && actiu.id === s.id;
      const est = [textEst(e), s.virtuals ? tt('n_virtuals', { n: s.virtuals }) : ''].filter(Boolean).join(' + ');
      return `<li class="bici-sis${on ? ' actiu' : ''}">
        <button type="button" class="vc-conc" data-bici-sis="${esc(s.id)}" aria-pressed="${on}">
          <span class="vc-nom"><strong>${esc(s.marca)}</strong> · ${s.municipis.map((m) => esc(nomMun(m))).join(', ')}
            <small>${esc(est)}</small>${s.nota ? `<small>${esc(tx(s.nota))}</small>` : ''}</span>
        </button>
        ${s.web ? `<a class="bici-web" href="${esc(s.web)}" target="_blank" rel="noopener" aria-label="${esc(tt('web', { m: s.marca }))}" title="${esc(tt('web', { m: s.marca }))}"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}
      </li>`;
    }

    function pinta(cont) {
      if (cont) el = cont;
      if (!el) return;
      const tot = totals[metrica];
      const ordenats = [...operadors].sort((a, b) => b[metrica] - a[metrica] || b.estacions - a.estacions);
      const barra = ordenats.filter((o) => o[metrica]).map((o) => `<span style="--c:${o.color};flex:${o[metrica]}" title="${esc(tx(o.nom))}"></span>`).join('');
      const pct = (o) => {
        if (metrica === 'estacions' && o.ss.every((s) => estDe(s) == null)) return '–';
        const p = 100 * o[metrica] / tot;
        return `${p > 0 && p < 1 ? '<1' : Math.round(p)} %`;
      };
      const llista = ordenats.map((o) => {
        const on = actiu?.tipus === 'operador' && actiu.id === o.id;
        const sense = o.ss.some((s) => estDe(s) == null);
        const detall = [tt('n_municipis', { n: o.municipis }), sense ? tt('sense_dada') : tt('n_estacions', { n: o.estacions })].join(' · ');
        return `<li class="bici-op${on ? ' actiu' : ''}">
          <button type="button" class="vc-conc" data-bici-op="${esc(o.id)}" aria-pressed="${on}">
            <span class="apc-mostra" style="--c:${o.color}"></span>
            <span class="vc-nom"><strong>${esc(tx(o.nom))}</strong><small>${esc(detall)}</small></span>
            <span class="bici-pct">${esc(pct(o))}</span>
          </button>
          <ul class="vc-llista bici-sistemes">${o.ss.map(filaSistema).join('')}</ul>
          ${o.nota ? `<p class="bici-nota">${esc(tx(o.nota))}</p>` : ''}
        </li>`;
      }).join('');
      el.innerHTML = `<div class="vc">
        <p class="vc-sub">${esc(tt('sub'))}</p>
        <div class="vc-kpi"><strong class="apc-kpi">${totals.municipis}</strong>
          <span>${esc(tt('kpi'))}<small>${esc(tt('kpi_detall', { s: sistemes.length, e: totals.estacions }))}</small></span></div>
        <button type="button" class="vc-enfoca" data-bici-enfoca>${esc(tt('enfoca'))}</button>
        <h3>${esc(tt('repartiment'))}</h3>
        <div class="bici-metrica" role="group" aria-label="${esc(tt('compta'))}">${METRIQUES.map((m) => `<button type="button" data-bici-metrica="${m}" aria-pressed="${m === metrica}">${esc(tt(`m_${m}`))}</button>`).join('')}</div>
        <div class="vc-barra gran" aria-hidden="true">${barra}</div>
        <ul class="vc-llista bici-llista">${llista}</ul>
      </div>`;
    }

    function enfoca() { enfocaGrup([...perId.values()]); }

    function clic(e) {
      const o = e.target.closest('[data-bici-op]');
      if (o) { tria('operador', o.dataset.biciOp); return true; }
      const s = e.target.closest('[data-bici-sis]');
      if (s) { tria('sistema', s.dataset.biciSis); return true; }
      const m = e.target.closest('[data-bici-metrica]');
      if (m) { metrica = m.dataset.biciMetrica; pinta(); el.querySelector(`[data-bici-metrica="${metrica}"]`)?.focus(); return true; }
      if (e.target.closest('[data-bici-enfoca]')) { actiu = null; estil(); enfoca(); pinta(); return true; }
      return false;
    }

    // En clicar fora dels municipis es desfà la selecció
    mapa.on('click', () => { if (actiu) { actiu = null; estil(); pinta(); } });

    return {
      titol: () => tt('titol'),
      // Les capes de transport no es mostren (només allò que se seleccione des de la cerca)
      visible: () => false,
      pinta, clic, enfoca,
    };
  }

  (window.VISOR_VISTES = window.VISOR_VISTES || {})['lloguer-bicicletes'] = { crea };
})();
