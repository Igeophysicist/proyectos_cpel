// Pruebas de functions/_middleware.js (contraseña única en Cloudflare
// Pages). Node 22 trae las mismas APIs web que el runtime de Cloudflare
// (Request, Response, crypto.subtle), así que se prueba sin emularlo.
const test = require("node:test");
const assert = require("node:assert/strict");

const PASSWORD = "frase de prueba larga";
const BASE = "https://cpel.pages.dev";

let onRequest;
test.before(async () => {
  ({ onRequest } = await import("../functions/_middleware.js"));
});

/** Ejecuta el middleware; "next" simula el archivo estático solicitado. */
async function run(path, { method = "GET", accept = "text/html", cookie, body, env } = {}) {
  const headers = { Accept: accept };
  if (cookie) headers.Cookie = cookie;
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  let served = false;
  const response = await onRequest({
    request: new Request(BASE + path, { method, headers, body }),
    env: env || { SITE_PASSWORD: PASSWORD },
    next: async () => {
      served = true;
      return new Response("contenido protegido", { headers: { "Cache-Control": "public, max-age=600" } });
    },
  });
  return { response, served };
}

async function login(next = "/") {
  const body = new URLSearchParams({ password: PASSWORD, next }).toString();
  const { response } = await run("/__login", { method: "POST", body });
  const cookies = response.headers.getSetCookie();
  const session = cookies.find((c) => c.startsWith("cpel_session=")).split(";")[0];
  return { response, cookies, session };
}

test("sin SITE_PASSWORD el sitio queda cerrado", async () => {
  const { response, served } = await run("/", { env: {} });
  assert.equal(response.status, 503);
  assert.equal(served, false);
});

test("sin sesión: páginas muestran el formulario y los datos no se entregan", async () => {
  const page = await run("/cartera-mixtos/index.html?x=1");
  assert.equal(page.response.status, 401);
  assert.equal(page.served, false);
  const html = await page.response.text();
  assert.match(html, /<form[^>]+action="\/__login"/);
  assert.match(html, /name="next" value="\/cartera-mixtos\/index.html\?x=1"/);

  const data = await run("/cartera-mixtos/data/DATOS_MIXTOS.xlsx", { accept: "*/*" });
  assert.equal(data.response.status, 401);
  assert.equal(data.served, false);
});

test("los recursos de la pantalla de acceso y del modo app son públicos", async () => {
  for (const path of ["/assets/img/logo-cpel.png", "/manifest.json", "/assets/img/icon-192.png"]) {
    const { served } = await run(path, { accept: "*/*" });
    assert.equal(served, true, path);
  }
  // sw.js sigue protegido: solo se registra desde páginas con sesión.
  assert.equal((await run("/sw.js", { accept: "*/*" })).served, false);
});

test("contraseña correcta: crea la sesión y redirige", async () => {
  const { response, cookies } = await login("/cartera-cpel/index.html");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/cartera-cpel/index.html");
  const session = cookies.find((c) => c.startsWith("cpel_session="));
  assert.match(session, /HttpOnly/);
  assert.match(session, /Secure/);
  assert.match(session, /Max-Age=2592000/);
  assert.ok(cookies.some((c) => c.startsWith("cpel_auth=1")));
});

test("con sesión se entrega el contenido sin caché compartido", async () => {
  const { session } = await login();
  const { response, served } = await run("/cartera-mixtos/data/DATOS_MIXTOS.xlsx", { accept: "*/*", cookie: session });
  assert.equal(served, true);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-cache");
  assert.equal(response.headers.getSetCookie().length, 0, "sesión nueva: no hace falta renovarla");
});

test("contraseña incorrecta: vuelve a pedirla, sin sesión", async () => {
  const body = new URLSearchParams({ password: "otra", next: "/" }).toString();
  const started = Date.now();
  const { response } = await run("/__login", { method: "POST", body });
  assert.equal(response.status, 401);
  assert.ok(Date.now() - started >= 1400, "espera tras el intento fallido");
  assert.match(await response.text(), /Contraseña incorrecta/);
  assert.equal(response.headers.getSetCookie().length, 0);
});

test("no redirige a otros sitios", async () => {
  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
    const { response } = await login(next);
    assert.equal(response.headers.get("Location"), "/", next);
  }
});

test("cookie alterada o firmada con otra contraseña no sirve", async () => {
  const { session } = await login();
  const [exp, sig] = session.split("=")[1].split(".");
  const tampered = `cpel_session=${Number(exp) + 999999}.${sig}`;
  assert.equal((await run("/", { cookie: tampered })).served, false);
  // Cambiar la contraseña cierra todas las sesiones.
  const otherEnv = { SITE_PASSWORD: "contraseña nueva" };
  assert.equal((await run("/", { cookie: session, env: otherEnv })).served, false);
});

test("sesión vencida no sirve y una próxima a vencer se renueva", async (t) => {
  const { session } = await login();
  const realNow = Date.now;
  t.after(() => (Date.now = realNow));

  Date.now = () => realNow() + 20 * 24 * 3600 * 1000; // faltan 10 días
  const renewed = await run("/", { cookie: session });
  assert.equal(renewed.served, true);
  assert.ok(renewed.response.headers.getSetCookie().some((c) => c.startsWith("cpel_session=")));

  Date.now = () => realNow() + 31 * 24 * 3600 * 1000; // vencida
  assert.equal((await run("/", { cookie: session })).served, false);
});

test("salir borra la sesión", async () => {
  const { response } = await run("/__logout");
  assert.equal(response.status, 303);
  const cookies = response.headers.getSetCookie();
  assert.ok(cookies.some((c) => /^cpel_session=;.*Max-Age=0/.test(c)));
  assert.ok(cookies.some((c) => /^cpel_auth=;.*Max-Age=0/.test(c)));
});

// ------------------------------------------------ encabezados de seguridad
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

test("encabezados de seguridad en toda respuesta: contenido, contraseña, 401 y redirecciones", async () => {
  const sesion = await (async () => {
    const { response } = await run("/__login", { method: "POST", body: "password=" + encodeURIComponent(PASSWORD) + "&next=%2F" });
    return response.headers.getSetCookie().find((c) => c.startsWith("cpel_session=")).split(";")[0];
  })();
  const casos = [
    ["contenido", await run("/cartera-cpel/", { cookie: sesion })],
    ["pantalla de contraseña", await run("/cartera-cpel/")],
    ["401", await run("/cartera-cpel/data/datos_proyectos.json", { accept: "application/json" })],
    ["redirección", await run("/__logout")],
  ];
  for (const [nombre, { response }] of casos) {
    const h = response.headers;
    assert.match(h.get("Content-Security-Policy") || "", /default-src 'self'/, nombre);
    assert.match(h.get("Content-Security-Policy"), /object-src 'none'/, nombre);
    assert.match(h.get("Content-Security-Policy"), /frame-ancestors 'self'/, nombre);
    assert.equal(h.get("X-Content-Type-Options"), "nosniff", nombre);
    assert.equal(h.get("X-Frame-Options"), "SAMEORIGIN", nombre);
    assert.equal(h.get("Referrer-Policy"), "strict-origin-when-cross-origin", nombre);
    assert.ok(h.get("Strict-Transport-Security"), nombre);
    assert.ok(h.get("Permissions-Policy"), nombre);
  }
  // El contenido protegido conserva su Cache-Control privado.
  assert.equal(casos[0][1].response.headers.get("Cache-Control"), "private, no-cache");
});

test("CSP: solo scripts del sitio (sin CDN) y la huella de cada script en línea de las páginas", async () => {
  const { response } = await run("/cartera-cpel/");
  const csp = response.headers.get("Content-Security-Policy");
  const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src "));
  assert.doesNotMatch(scriptSrc, /https?:|unsafe-inline|unsafe-eval/);
  // Cada <script> en línea de los HTML del sitio debe estar permitido por su huella.
  const raiz = path.join(__dirname, "..");
  const htmls = ["index.html", ...fs.readdirSync(raiz).filter((d) => fs.existsSync(path.join(raiz, d, "index.html"))).map((d) => path.join(d, "index.html"))];
  let enLinea = 0;
  for (const f of htmls) {
    const html = fs.readFileSync(path.join(raiz, f), "utf8");
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      enLinea++;
      const huella = "sha256-" + crypto.createHash("sha256").update(m[1]).digest("base64");
      assert.ok(scriptSrc.includes(`'${huella}'`), `${f}: falta '${huella}' en script-src (¿se editó el script en línea?)`);
    }
  }
  assert.ok(enLinea > 0);
});

