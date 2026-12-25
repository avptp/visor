#!/usr/bin/env python3
"""Llibre d'estil dels noms de lloc del visor.

1. Municipis: denominació oficial (Orihuela, Torrevieja, Segorbe, Murcia, Zaragoza…). Si l'oficial és
   doble, valencià i castellà, només la valenciana (Alacant, Elx, Sagunt, Borriana…). Val per a les dos
   llengües del visor.
2. Comarques i províncies: sempre en valencià, també en la versió en castellà.
3. Noms dels corredors, de les concessions i dels servicis de tren: es traduïxen («Corredor València –
   Alacant – Múrcia», «València – Sagunt – Terol – Saragossa»). Ací no es toquen.
4. Els noms propis que porten el d'un municipi (Universidad de Alicante, Aeropuerto de Castellón, Avenida
   de Alicante…) tampoc no es toquen.

`completa_dades.py` l'aplica al final, sobre els fitxers de dades/. Es pot tornar a passar sense que canvie res.
"""
import json
import re

# Noms propis que no s'han de tocar encara que porten el nom d'un municipi
PROTEGITS = [
    r"Universidad de Alicante", r"Universitat (?:d['’])?Alacant", r"Aeropuerto de Castellón", r"Aeroport de Castelló",
    r"Avenida de Alicante", r"Avinguda d['’]Alacant", r"C/ Alacant", r"Parque (?:de )?Elche", r"Parc d['’]Elx",
    r"Cala Villajoyosa", r"Hospital de (?:San|Sant) (?:Vicente|Vicent)", r"(?:Playa|Platja) de (?:T|t)avernes",
    r"L Altet Alacant-Elx",
]

# (patró, nom que es posa) a les rutes de les línies d'autobús
MUNICIPIS = [
    # Fora de la Comunitat
    (r"Múrcia", "Murcia"), (r"Saragossa", "Zaragoza"), (r"Terol", "Teruel"), (r"Conca", "Cuenca"),
    (r"Màlaga", "Málaga"), (r"Almeria", "Almería"), (r"Irún", "Irun"), (r"(?<!/ )San Sebastián", "Donostia / San Sebastián"),
    (r"Donostia(?! /)", "Donostia / San Sebastián"),
    # Oficials només en castellà
    (r"Oriola", "Orihuela"), (r"Torrevella", "Torrevieja"), (r"Sogorb", "Segorbe"), (r"Villagordo", "Villargordo del Cabriel"),
    (r"Monforte(?! del Cid)", "Monforte del Cid"), (r"Guardamar(?! de)", "Guardamar del Segura"),
    (r"Puebla de san Miguel", "Puebla de San Miguel"), (r"(?<=– )Algimia(?= –)", "Algimia de Almonacid"),
    # Oficials en valencià, o dobles
    (r"Moncada", "Montcada"), (r"Alfarp", "Alfarb"),
    (r"Alicante", "Alacant"), (r"Elche", "Elx"), (r"Valencia|Valéncia", "València"),
    (r"Castellón de la Plana", "Castelló de la Plana"), (r"Castelló(?:n)?(?! de (?:la Plana|Rugat))", "Castelló de la Plana"),
    (r"Muro (?:de Alco[iy]|(?=[–(]))", "Muro d’Alcoi "), (r"Alcoy", "Alcoi"), (r"Alboraya", "Alboraia"),
    (r"Sagunto", "Sagunt"), (r"Villarreal|Vila-Real", "Vila-real"), (r"Burriana", "Borriana"), (r"Almazora", "Almassora"),
    (r"Monóvar", "Monòver"), (r"(?<!El )Pinoso", "El Pinós"), (r"Jijona", "Xixona"), (r"Jávea", "Xàbia"), (r"Calpe", "Calp"),
    (r"Denia|Dènia", "Dénia"), (r"Villajoyosa", "La Vila Joiosa"), (r"Oropesa(?: del Mar)?", "Orpesa"), (r"Benicasim", "Benicàssim"),
    (r"Peñíscola", "Peníscola"), (r"Vinarós", "Vinaròs"), (r"Lucena del Cid", "Llucena"), (r"Lorcha", "L’Orxa"),
    (r"Vil(?:l)?afranca del Cid", "Vilafranca"), (r"Rosell", "Rossell"), (r"Herbés", "Herbers"), (r"Benasal", "Benassal"),
    (r"(?<!Les )Useras", "Les Useres"), (r"Las Pobla Tornesa", "La Pobla Tornesa"), (r"Xátiva", "Xàtiva"),
    (r"Bélgida", "Bèlgida"), (r"Carricola", "Carrícola"), (r"Font d['’]En Carròs", "Font d’en Carròs"),
    (r"(?<!La )Torre d['’]En Besora", "La Torre d’en Besora"), (r"(?<!La )Torre de les Maçanes", "La Torre de les Maçanes"),
    (r"(?<!La )Pobla de Benifassà", "La Pobla de Benifassà"), (r"(?<!La )Pobla del Duc", "La Pobla del Duc"),
    (r"(?<!El )Real de Gandia", "El Real de Gandia"), (r"(?<!La )Granja de la Costera", "La Granja de la Costera"),
    (r"(?<!La )(?<!la )Vall de Laguar", "La Vall de Laguar"), (r"(?<!La )Serratella", "La Serratella"),
    (r"(?<![’'])Alcora", "L’Alcora"), (r"Banyeres(?! de Mariola)", "Banyeres de Mariola"),
    (r"Simat(?! de la)", "Simat de la Valldigna"), (r"Tavernes(?! de la| Blanques)", "Tavernes de la Valldigna"),
    (r"Vistabella(?! del)", "Vistabella del Maestrat"), (r"Atzeneta(?! d)", "Atzeneta del Maestrat"),
    (r"Caudete(?= – Utiel)", "Caudete de las Fuentes"),
    (r"Alcalà(?= –)", "Alcalà de Xivert"), (r"Albalat(?= – Hospital)", "Albalat de la Ribera"),
    (r"(?<!Castell de )Guadalest", "El Castell de Guadalest"),
    (r"(?<=Alcoi – )(?:San Vicente|Sant Vicent)(?= –)", "Sant Vicent del Raspeig"), (r"San Vicente del Raspeig", "Sant Vicent del Raspeig"),
    (r"per Alcudia i Alquería d['’] Asnar", "per l’Alcúdia i l’Alqueria d’Asnar"), (r"l’Alcúdia i l’Alqueria(?=\))", "l’Alcúdia i l’Alqueria d’Asnar"),
    (r"por Alcudia y Alquería(?=\))", "por L’Alcúdia y L’Alqueria d’Asnar"),
]
_PROT = re.compile('|'.join(PROTEGITS))
_MUN = [(re.compile(r'(?<!\w)(?:' + p + r')(?!\w)' if not p.startswith('Muro') else r'(?<!\w)' + p), s) for p, s in MUNICIPIS]


def ruta(text):
    """Aplica la norma dels municipis al nom d'una ruta."""
    guardats = []

    def guarda(m):
        guardats.append(m[0])
        return f'\x00{len(guardats) - 1}\x00'
    t = _PROT.sub(guarda, text)
    for p, s in _MUN:
        t = p.sub(s, t)
    t = re.sub(r'\x00(\d+)\x00', lambda m: guardats[int(m[1])], t)
    return re.sub(r'  +', ' ', t).strip()


# Estacions i nodes: id → nom (o nom i nom en castellà)
ESTACIONS = {
    'mv:35': 'Montcada - Alfara',
    'adif:65308': 'Alcalà de Xivert', 'adif:60911': 'Alacant Terminal', 'adif:65311': 'Benicarló-Peníscola',
    'adif:65207': 'Borriana-Les Alqueries', 'adif:65204': 'Xilxes', 'adif:62101': 'Crevillent',
    'adif:62102': 'Elx Carrús', 'adif:62103': 'Elx Parc', 'adif:69001': 'El Genovés', 'adif:64007': "L'Ènova-Manuel",
    'adif:66209': 'Loriguilla-Reva', 'adif:69004': 'Montaverner', 'adif:65206': 'Nules-La Vilavella', 'adif:65208': 'Vila-real',
    'node:bus-valencia': (None, 'Estación de Autobuses de València'), 'node:bus-alacant': (None, 'Estación de Autobuses de Alacant'),
    'node:bus-castello': ('Estació Intermodal de Castelló de la Plana', 'Estación Intermodal de Castelló de la Plana'),
    'node:bus-elx': (None, 'Estación de Autobuses de Elx'), 'node:bus-alcoi': (None, 'Estación de Autobuses de Alcoi'),
    'node:bus-oriola': ("Estació Intermodal d'Orihuela", 'Estación Intermodal de Orihuela'),
    'node:adif-oriola': ('Orihuela-Miguel Hernández', 'Orihuela-Miguel Hernández'),
    'node:adif-valencia-nord': (None, 'València Nord'), 'node:adif-joaquin-sorolla': (None, 'València Joaquín Sorolla'),
    'node:adif-alacant': (None, 'Alacant Terminal'), 'node:adif-castello': (None, 'Castelló de la Plana'),
    'node:adif-elx-av': (None, 'Elx AV'), 'node:adif-elx-parc': (None, 'Elx Parque'), 'node:adif-sagunt': (None, 'Sagunt'),
    'node:adif-alcoi': (None, 'Alcoi'), 'node:adif-benicarlo': (None, 'Benicarló-Peníscola'),
}

# Concessions i línies de tren: es mantenen traduïdes; ací només s'arreglen les que venien a mitges o amb faltes
SERVICIS = {
    'bus:1980348601': "L'Alt Palància - Sagunt - València", 'bus:2545579951': 'Els Serrans - València',
    'bus:5213': 'Tavernes de la Valldigna - València', 'bus:5102': 'Castelló de la Plana-València amb prolongació a Vinaròs',
    'bus:5107': 'Vilafranca-València', 'bus:5013': 'Benidoleig-Dénia amb prolongació a Benimaurell',
    'bus:5003': 'Callosa de Segura-Hospital comarcal-Orihuela', 'bus:5904': 'Canal de Navarrés - Xàtiva i València',
    'avant:murcia-alacant': 'Alacant – Elx AV – Orihuela – Múrcia',
    'rodalies:valencia:C3': 'València Nord – Buñol', 'rodalies:valencia:C5': 'Caudiel – València Nord',
}


def _urba(p):
    """«Autobús urbà de …»: el municipi, amb la denominació oficial."""
    for k in ('nom', 'nom_es'):
        if p.get(k):
            n = ruta(p[k])
            p[k] = re.sub(r"\bde Orihuela", "d'Orihuela", n) if k == 'nom' else n


def aplica(dades):
    canvis = 0
    for cami in sorted(dades.glob('*.geojson')):
        if cami.name == 'limit_cv.geojson':
            continue
        gj = json.loads(cami.read_text(encoding='utf-8'))
        abans = json.dumps(gj, ensure_ascii=False)
        for f in gj['features']:
            p = f['properties']
            # A les xarxes de València, Alacant i Castelló, els noms de municipi de les línies són de carrers i instal·lacions
            if cami.name not in ('emt_valencia.geojson', 'urba_alacant.geojson', 'urba_castello.geojson'):
                for k in ('linies_bus', 'linies_bus_es'):
                    if p.get(k):
                        p[k] = [ruta(x) if isinstance(x, str) else x for x in p[k]]
            if cami.name in ('urbans_municipis.geojson', 'urba_alacant.geojson', 'urba_castello.geojson'):
                _urba(p)
            n = ESTACIONS.get(p.get('id'))
            if n:
                ca, es = n if isinstance(n, tuple) else (n, None)
                if ca:
                    p['nom'] = ca
                if es:
                    p['nom_es'] = es
            if p.get('sistema') == 'Rodalies Alacant-Murcia':
                p['sistema'] = 'Rodalies Alacant-Múrcia'
            if p.get('id') in SERVICIS:
                p['nom'] = SERVICIS[p['id']]
        if json.dumps(gj, ensure_ascii=False) != abans:
            canvis += 1
            cami.write_text(json.dumps(gj, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'  llibre d\'estil dels noms: {canvis} fitxers amb canvis')
