# Librerías de terceros (`assets/vendor/`)

Copias exactas de los archivos publicados en npm, servidas desde el
propio sitio (antes se cargaban de unpkg.com / cdn.jsdelivr.net). Así el
sitio no depende de un CDN externo y la política de seguridad
(`Content-Security-Policy` en `functions/_middleware.js`) solo permite
scripts del mismo sitio.

| Carpeta | Uso | Licencia |
|---|---|---|
| `leaflet@1.9.4` | Mapas (todas las carteras) | BSD-2-Clause |
| `chart.js@4.4.4` | Gráficas (Mixtos, curva de avance) | MIT |
| `chartjs-plugin-datalabels@2.2.0` | Etiquetas de las gráficas de Mixtos | MIT |
| `html2canvas@1.4.1` | PDF de la ficha (Cartera CPEL, Anteproyectos) | MIT |
| `jspdf@2.5.2` | PDF de la ficha | MIT |
| `pdfjs-dist@3.11.174` | Visor de la presentación de Mixtos | Apache-2.0 |
| `barlow-semi-condensed@5.3.1` | Tipografía de títulos y cifras del portal (`@fontsource`, woff2 latin 500/600/700) | OFL-1.1 |

Cada carpeta lleva la versión en el nombre y conserva la estructura del
paquete (`dist/…`, `build/…`) y su `LICENSE`.

**Integridad:** el HTML/JS sigue cargando cada archivo con su huella SRI
(`integrity="sha384-…"`), la misma que tenía en el CDN; si un archivo
cambiara, el navegador no lo ejecuta.

**Actualizar una librería:**
1. `npm pack <paquete>@<versión>` (o descargarlo) y copiar los mismos
   archivos en una carpeta nueva `<paquete>@<versión>/`.
2. Calcular la huella: `openssl dgst -sha384 -binary archivo | base64`
   y ponerla como `sha384-…` en el `integrity` correspondiente.
3. Cambiar la ruta en el HTML/JS y borrar la carpeta anterior.
