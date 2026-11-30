"""Municipis, comarques i províncies per a la cerca del visor i per a la vista d'integració tarifària.

Llig scripts/fonts/municipis.geojson (límits municipals amb la comarca i la província) i
scripts/fonts/comarques.geojson (comarques i províncies ja dissoltes) i escriu dades/territori.json:

  municipis   [id, nom, nom_es, índex de comarca, índex de província, anells del límit]
  comarques   [id, nom, índex de província, anells]
  provincies  [id, nom, nom_es, anells]
  elements    {id d'element: [índexs dels municipis per on passa o on té parada]}
  parades     {id d'element: [índexs dels municipis on té parada]}, només quan és diferent
              d'«elements» (concessions amb les parades conegudes, «parades_punts»)

Per a les línies de ferrocarril i tramvia es fan servir les estacions on paren; per a les
concessions i xarxes d'autobús, el traçat (un municipi compta si el recorregut hi fa almenys
uns 300 m, per a no comptar els que només toca de passada). Es crida des de completa_dades.py.
"""
import json
import math
from pathlib import Path

ARREL = Path(__file__).resolve().parent.parent
FONTS = ARREL / 'scripts' / 'fonts'
KX = math.cos(math.radians(39.3))   # graus de longitud → distància a la latitud de la Comunitat
MIN_KM = 0.3                        # recorregut mínim dins d'un municipi per a comptar-lo
PAS_KM = 0.1                        # densificació del traçat


def llig(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def dp(pts, tol):
    """Douglas-Peucker (en graus)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    pila = [(0, len(pts) - 1)]
    while pila:
        a, b = pila.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        L = dx * dx + dy * dy
        md, mi = 0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            t = ((x - x1) * dx + (y - y1) * dy) / L if L else 0
            t = max(0, min(1, t))
            d = (x1 + t * dx - x) ** 2 + (y1 + t * dy - y) ** 2
            if d > md:
                md, mi = d, i
        if md > tol * tol:
            keep[mi] = True
            pila += [(a, mi), (mi, b)]
    return [p for p, k in zip(pts, keep) if k]


class Municipis:
    def __init__(self, feats):
        self.f = feats
        self.anells = []
        self.bbox = []
        for f in feats:
            rs = [r[0] if isinstance(r[0][0], list) else r for r in f['geometry']['coordinates']]
            self.anells.append(rs)
            xs = [p[0] for r in rs for p in r]
            ys = [p[1] for r in rs for p in r]
            self.bbox.append((min(xs), min(ys), max(xs), max(ys)))
        self.ultim = 0

    def _dins(self, i, x, y):
        b = self.bbox[i]
        if not (b[0] <= x <= b[2] and b[1] <= y <= b[3]):
            return False
        c = False
        for r in self.anells[i]:   # parell-senar entre tots els anells (respecta els enclavaments)
            for (x1, y1), (x2, y2) in zip(r, r[1:]):
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    c = not c
        return c

    def de(self, x, y):
        if self._dins(self.ultim, x, y):
            return self.ultim
        for i in range(len(self.f)):
            if self._dins(i, x, y):
                self.ultim = i
                return i
        return None


def linies_de(geom):
    if not geom:
        return []
    t, c = geom['type'], geom['coordinates']
    if t == 'LineString':
        return [c]
    if t == 'MultiLineString':
        return c
    return []


def municipis_tracat(M, geom):
    km = {}
    for l in linies_de(geom):
        for (x1, y1), (x2, y2) in zip(l, l[1:]):
            d = math.hypot((x2 - x1) * KX, y2 - y1) * 111.2
            n = max(1, int(d / PAS_KM))
            for k in range(n):
                t = (k + 0.5) / n
                i = M.de(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
                if i is not None:
                    km[i] = km.get(i, 0) + d / n
    return sorted(i for i, v in km.items() if v >= MIN_KM)


def genera(dades, fitxers):
    mun = llig(FONTS / 'municipis.geojson')['features']
    cp = llig(FONTS / 'comarques.geojson')['features']
    M = Municipis(mun)
    comarques = [f for f in cp if f['properties']['tipus'] == 'comarca']
    provincies = [f for f in cp if f['properties']['tipus'] == 'provincia']
    ic = {f['properties']['nom'].lower(): i for i, f in enumerate(comarques)}
    ip = {f['properties']['nom']: i for i, f in enumerate(provincies)}

    def anells(f, tol):
        out = []
        for pol in f['geometry']['coordinates']:
            r = pol[0] if isinstance(pol[0][0], list) else pol
            s = [[round(x, 4), round(y, 4)] for x, y in dp([tuple(p) for p in r], tol)]
            if len(s) >= 4:
                out.append(s)
        return out

    # Estacions → municipi (i línies que hi paren)
    estacions = {}
    perlinia = {}
    elements = {}
    parades = {}
    objs = []
    for fx in fitxers:
        p = dades / fx
        if p.exists():
            objs += llig(p)['features']
    for f in objs:
        pr = f['properties']
        g = f.get('geometry') or {}
        if g.get('type') == 'Point':
            i = M.de(*g['coordinates'][:2])
            if i is not None:
                elements[pr['id']] = [i]
                if pr.get('tipus') == 'estacio':
                    for l in pr.get('linies') or []:
                        perlinia.setdefault(l, set()).add(i)
    for f in objs:
        pr = f['properties']
        if pr['id'] in elements or pr.get('tipus') not in ('linia', 'concessio'):
            continue
        if pr.get('tipus') == 'linia' and perlinia.get(pr['id']):
            elements[pr['id']] = sorted(perlinia[pr['id']])
        else:
            ms = municipis_tracat(M, f.get('geometry'))
            if ms:
                elements[pr['id']] = ms
        if pr.get('parades_punts'):
            ps = sorted({i for i in (M.de(x, y) for x, y in pr['parades_punts']) if i is not None})
            if ps:
                parades[pr['id']] = ps

    out = {
        'municipis': [[f['properties']['id'], f['properties']['nom'], f['properties'].get('nom_es'),
                       ic[f['properties']['comarca'].lower()], ip[f['properties']['provincia']], anells(f, 0.0004)] for f in mun],
        'comarques': [[f['properties']['id'], f['properties']['nom'], ip[f['properties']['provincia']], anells(f, 0.0006)] for f in comarques],
        'provincies': [[f['properties']['id'], f['properties']['nom'], f['properties'].get('nom_es'), anells(f, 0.0008)] for f in provincies],
        'elements': elements,
        'parades': parades,
    }
    with open(dades / 'territori.json', 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
    return out


if __name__ == '__main__':
    cfg = llig(ARREL / 'dades' / 'config.json')
    fx = [Path(f).name for f in cfg['fitxers']]
    r = genera(ARREL / 'dades', fx)
    print(len(r['municipis']), 'municipis,', len(r['elements']), 'elements')
