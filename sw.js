/**
 * sw.js — Service Worker del portal CPEL (modo app instalable).
 *
 * OBJETIVO: que el sitio se pueda instalar como app y abra aunque no
 * haya conexión, pero SIEMPRE mostrando la versión más reciente cuando
 * sí la hay.
 *
 * Estrategia por tipo de archivo:
 *   - Páginas, CSS, JS e imágenes del sitio: RED PRIMERO. Siempre se
 *     pide la versión actual al servidor; la copia guardada solo se usa
 *     si no hay conexión. Nunca se muestra una versión vieja estando en
 *     línea.
 *   - Librerías (Leaflet, Chart.js, PDF.js…, en assets/vendor/): CACHÉ
 *     PRIMERO. Su carpeta lleva la versión (p. ej. leaflet@1.9.4), así
 *     que el archivo de esa ruta nunca cambia; para actualizar una
 *     librería se copia en una carpeta nueva y se cambia la ruta.
 *   - Datos (todo lo que esté en una carpeta /data/: Excel, KML, JSON)
 *     y la presentación de Mixtos (PDF y PowerPoint, que pesan mucho):
 *     NUNCA se guardan; siempre van directo a la red.
 *   - Imágenes de los mapas (Esri, OpenStreetMap): CACHÉ PRIMERO, solo
 *     las zonas que ya se vieron. Duran 30 días y se guardan hasta 1500
 *     (unos 30 MB); al pasarse se borran las más antiguas. No se descargan
 *     zonas por adelantado: los dos servicios lo prohíben.
 *   - Pantalla de contraseña (/__login, /__logout): no se toca.
 *   - Respuestas de error, de "sin sesión" (401) o redirecciones nunca
 *     se guardan, así que el caché no puede saltarse la contraseña.
 *
 * No hace falta cambiar VERSION en cada publicación (la red manda).
 * Solo cámbiala si cambias la lógica de este archivo y quieres borrar
 * lo guardado por la versión anterior.
 */
const VERSION = "cpel-v3"; // v3: librerías propias (assets/vendor/) en lugar de CDN
const SITE_CACHE = `${VERSION}-sitio`;
const LIB_CACHE = `${VERSION}-librerias`;
const MAPA_CACHE = `${VERSION}-mapas`;
const MAPA = /^https:\/\/(server\.arcgisonline\.com\/ArcGIS\/rest\/services\/|[abc]\.tile\.openstreetmap\.org\/)/;
const MAPA_MAX = 1500; // imágenes
const MAPA_VIGENCIA = 30 * 24 * 60 * 60 * 1000; // 30 días
const MAPA_FECHA = "x-guardada"; // encabezado propio: cuándo se guardó
const LIBRERIA = /\/assets\/vendor\/[^/]+@[^/]+\//; // carpeta con versión

self.addEventListener("install", () => {
  // Activa la versión nueva de inmediato, sin esperar a que se cierren
  // todas las pestañas.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !n.startsWith(VERSION + "-")).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

function isCacheable(response) {
  return response && response.ok && !response.redirected && (response.type === "basic" || response.type === "cors");
}

function offlinePage() {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Sin conexión</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;
background:#F3F3F3;color:#1a2422;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;text-align:center}
h1{font-size:18px;color:#1b332f;margin:0 0 6px}p{font-size:14px;color:#6b7572;margin:0}</style></head>
<body><div><h1>Sin conexión</h1><p>Esta página aún no se había abierto en este dispositivo.<br>Conéctate a internet e inténtalo de nuevo.</p></div></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** Red primero; si no hay conexión, la última copia guardada. */
async function networkFirst(event) {
  const { request } = event;
  const isNavigation = request.mode === "navigate";
  try {
    // Navegaciones: tal cual (el navegador maneja las redirecciones).
    // Resto: "no-cache" obliga a confirmar con el servidor que el
    // archivo no cambió, aunque el navegador tenga una copia reciente.
    const response = isNavigation ? await fetch(request) : await fetch(request, { cache: "no-cache" });
    if (isCacheable(response)) {
      const copy = response.clone();
      event.waitUntil(caches.open(SITE_CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  } catch {
    // Sin conexión: última copia guardada.
    const cached = await findCached(request);
    if (cached) return cached;
    return isNavigation ? offlinePage() : Response.error();
  }
}

/**
 * Busca la copia guardada. Cloudflare Pages redirige ".../index.html"
 * a ".../", así que se prueban ambas formas de la dirección.
 */
async function findCached(request) {
  const cache = await caches.open(SITE_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const url = new URL(request.url);
  if (url.pathname.endsWith("/index.html")) url.pathname = url.pathname.slice(0, -"index.html".length);
  else if (url.pathname.endsWith("/")) url.pathname += "index.html";
  else return undefined;
  return cache.match(url.href);
}

/** Caché primero para librerías versionadas (assets/vendor/<librería>@<versión>/). */
async function cacheFirst(event) {
  const { request } = event;
  const cached = await caches.match(request, { cacheName: LIB_CACHE });
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    const copy = response.clone();
    event.waitUntil(caches.open(LIB_CACHE).then((cache) => cache.put(request, copy)));
  }
  return response;
}

/** Imagen de mapa: la guardada si tiene menos de 30 días; si no, la red. */
async function imagenMapa(event) {
  const { request } = event;
  const cache = await caches.open(MAPA_CACHE).catch(() => null);
  const guardada = cache && (await cache.match(request.url));
  if (guardada && Date.now() - Number(guardada.headers.get(MAPA_FECHA)) < MAPA_VIGENCIA) return guardada;
  try {
    // Con CORS se sabe si la respuesta es buena y cuánto pesa (sin él, el
    // navegador la cuenta como de varios MB).
    const response = await fetch(request.url, { mode: "cors", credentials: "omit", referrer: request.referrer, signal: request.signal });
    if (cache && response.ok && /^image\//.test(response.headers.get("Content-Type") || "")) {
      event.waitUntil(guardarImagen(cache, request.url, response.clone()).catch(() => {})); // sin espacio: se sigue sin guardar
    }
    return response;
  } catch {
    // Sin conexión: la vencida sirve. Si no hay, se pide como antes.
    return guardada || fetch(request);
  }
}

let porRevisar = 0; // cuenta regresiva para revisar el límite (no en cada imagen)
async function guardarImagen(cache, url, response) {
  const headers = { "Content-Type": response.headers.get("Content-Type"), [MAPA_FECHA]: String(Date.now()) };
  const cuerpo = await response.blob();
  await cache.delete(url); // al renovarse pasa al final de la fila
  await cache.put(url, new Response(cuerpo, { headers }));
  if (porRevisar-- > 0) return;
  porRevisar = 50;
  const claves = await cache.keys(); // de la más antigua a la más nueva
  await Promise.all(claves.slice(0, Math.max(0, claves.length - MAPA_MAX)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.includes("/data/") || /\.(pdf|pptx)$/i.test(url.pathname) || url.pathname.endsWith("/proyectos_mixtos.json") || /\/__(login|logout)$/.test(url.pathname)) return;
    event.respondWith(LIBRERIA.test(url.pathname) ? cacheFirst(event) : networkFirst(event));
    return;
  }
  if (MAPA.test(url.href)) {
    event.respondWith(imagenMapa(event));
    return;
  }
  // Cualquier otro origen (video, clima): sin intervenir.
});
