// sw.js: las imágenes de los mapas se guardan al verse, vencen y tienen tope.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const CODIGO = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/5/13/";
const DIA = 24 * 60 * 60 * 1000;

function montar() {
  const guardado = new Map();
  const cache = {
    match: async (u) => guardado.get(u)?.clone(),
    put: async (u, r) => void guardado.set(u, r),
    delete: async (u) => guardado.delete(u),
    keys: async () => [...guardado.keys()],
  };
  const m = { guardado, pedidas: [], ahora: 1e12, red: () => new Response("img", { headers: { "Content-Type": "image/jpeg" } }) };
  const eventos = {};
  class Fecha extends Date {
    static now() {
      return m.ahora;
    }
  }
  vm.runInNewContext(CODIGO, {
    URL, Response, Date: Fecha,
    caches: { open: async () => cache, match: async () => undefined, keys: async () => [] },
    fetch: async (r) => {
      m.pedidas.push(typeof r === "string" ? r : r.url);
      return m.red();
    },
    self: { location: { origin: "https://sitio.test" }, addEventListener: (n, f) => (eventos[n] = f) },
  });
  m.pedir = async (url) => {
    let respuesta;
    const pendientes = [];
    eventos.fetch({ request: { url, method: "GET", mode: "no-cors" }, respondWith: (p) => (respuesta = p), waitUntil: (p) => pendientes.push(p) });
    const r = respuesta && (await respuesta);
    await Promise.all(pendientes);
    return r;
  };
  return m;
}

test("una imagen ya vista no se vuelve a descargar", async () => {
  const m = montar();
  await m.pedir(ESRI + "7");
  assert.equal(await (await m.pedir(ESRI + "7")).text(), "img");
  assert.equal(m.pedidas.length, 1);
  await m.pedir("https://a.tile.openstreetmap.org/5/7/13.png");
  assert.equal(m.guardado.size, 2);
});

test("a los 30 días se renueva; sin conexión sirve la vencida", async () => {
  const m = montar();
  await m.pedir(ESRI + "7");
  m.ahora += 31 * DIA;
  const buena = m.red;
  m.red = () => {
    throw new TypeError("sin conexión");
  };
  assert.equal(await (await m.pedir(ESRI + "7")).text(), "img");
  m.red = buena;
  await m.pedir(ESRI + "7");
  const antes = m.pedidas.length;
  await m.pedir(ESRI + "7");
  assert.equal(m.pedidas.length, antes); // ya renovada
});

test("no se guardan errores ni respuestas que no son imagen", async () => {
  const m = montar();
  m.red = () => new Response("no", { status: 404, headers: { "Content-Type": "image/png" } });
  assert.equal((await m.pedir(ESRI + "1")).status, 404);
  m.red = () => new Response("<html>", { headers: { "Content-Type": "text/html" } });
  await m.pedir(ESRI + "2");
  assert.equal(m.guardado.size, 0);
});

test("el tope borra las más antiguas", async () => {
  const m = montar();
  for (let i = 0; i < 1700; i++) await m.pedir(ESRI + i);
  assert.ok(m.guardado.size >= 1500 && m.guardado.size <= 1551, String(m.guardado.size));
  assert.ok(!m.guardado.has(ESRI + "0") && m.guardado.has(ESRI + "1699"));
});

test("otros sitios (clima) no se tocan", async () => {
  const m = montar();
  assert.equal(await m.pedir("https://api.open-meteo.com/v1/forecast"), undefined);
});
