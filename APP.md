# Aplicació per a mòbil

El visor es pot instal·lar com a aplicació, sense passar per cap botiga. S'obri a pantalla completa, amb la icona de l'AVPTP i el nom «Visor AVPTP». És el mateix visor de `https://visor.avptp.org`: no cal cap altra adreça ni cap altre repositori.

## Com s'instal·la

- **Android i ordinadors (Chrome, Edge, Samsung Internet):** en obrir el visor ix un avís a baix amb el botó «Instal·la». També es pot fer des del menú del navegador.
- **iPhone i iPad (Safari):** l'avís explica com fer-ho: botó Compartir → «Afegeix a la pantalla d'inici».

L'avís no torna a eixir en 30 dies si es tanca, ni quan el visor ja s'ha obert com a aplicació o està incrustat en una altra pàgina.

## Com funciona

- L'aplicació mostra sempre la versió publicada. Per a publicar canvis en el visor o en les dades no cal fer res especial.
- Sense connexió, s'obri amb les dades de l'última visita. Del mapa de fons només es veuen les zones ja consultades.

## Fitxers

```
manifest.webmanifest   nom, colors i icona de l'aplicació
sw.js                  funcionament sense connexió (service worker)
js/app.js              avís per a instal·lar-la (textos en valencià i castellà)
img/icones/           icona (icona.svg és l'original; les PNG en són còpies)
```

L'acció de publicació (`.github/workflows/publica.yml`) també publica `manifest.webmanifest` i `sw.js`. Si es canvia `sw.js`, cal pujar-hi el valor de `VERSIO`.

Si es canvia la icona, cal tornar a crear les PNG a partir de `icona.svg`:

```
for s in 192 512; do rsvg-convert -w $s -h $s img/icones/icona.svg -o img/icones/icona-$s.png; done
rsvg-convert -w 180 -h 180 img/icones/icona.svg -o img/icones/apple-touch-icon.png
```

El fitxer autònom (`scripts/genera_autonom.py`) no inclou la part d'aplicació, perquè no funciona en un fitxer obert amb doble clic.
