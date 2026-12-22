// Presentación en PowerPoint (scripts/presentacion/): casos mínimo, promedio
// y extenso, y que la revisión sí detecta lo que debe.
// Tarda ~15 s: no corre con "npm test" (por eso no termina en .test.js), sino
// con "npm run presentacion:pruebas" y en el flujo manual presentacion.yml.
const test = require("node:test");
const assert = require("node:assert/strict");
const { DOMParser } = require("@xmldom/xmldom");
const { armar, cargarModelo } = require("../scripts/presentacion/generar.js");
const { revisarArchivo, revisarFicha, ordenDiapositivas } = require("../scripts/presentacion/revisar.js");
const { caja, objetos, todos } = require("../scripts/presentacion/dibujo.js");
const { recortar, TAMANO_MIN, MARCA } = require("../scripts/presentacion/distribucion.js");
const { ficha, inversion } = require("../scripts/presentacion/modelo.js");
const { leerPalabras, revisarPagina } = require("../scripts/presentacion/render.js");
const { TRAMITES, colEstatus, colObs } = require("../cartera-mixtos/assets/js/tramites.js");

const PARRAFO = "El socio informa que el 21 de octubre recibió un requerimiento adicional de la autoridad para el cruce. Se prevé ingresar la respuesta en enero de 2027. ";
/** Proyecto inventado con el mismo texto en todos los trámites. */
function proyecto(nombre, obs, extra = {}) {
  const p = { "TÍTULO 2": nombre, PRIORI: "P", ...extra };
  TRAMITES.forEach((t) =>
    [t.parque, t.lt].forEach((c, i) => {
      p[colEstatus(c)] = i ? "En elaboración" : "En evaluación";
      p[colObs(c)] = obs && `${obs}${i ? "LT." : ""}`;
    })
  );
  return p;
}
const uno = (p, f) => ({ corte: "2026-12-22", grupos: [{ titulo: "Prueba", fichas: [ficha(p, f, null, "2026-12-22")] }] });
async function generar(m) {
  const r = await armar(m);
  return { ...r, revision: await revisarArchivo(r.zip, r.fichas) };
}
const leer = async (zip, n) => new DOMParser().parseFromString(await zip.file((await ordenDiapositivas(zip))[n - 1]).async("string"), "text/xml");

test("mínimo: un proyecto sin ningún dato opcional sale completo y dice que falta", async () => {
  const { zip, fichas, revision } = await generar(uno(proyecto("VACÍO", "")));
  assert.deepEqual(revision.errores, []);
  const textos = todos(await leer(zip, fichas[0].numero), "a:t").map((t) => t.textContent);
  assert.ok(textos.includes("Plazas: sin dato"));
  assert.ok(textos.includes("Por definir"));
});

test("extenso: 34 observaciones largas caben en una diapositiva, resumidas y avisadas", async () => {
  const { fichas, revision } = await generar(uno(proyecto("PROYECTO CON UN NOMBRE MUY LARGO PARA LA DIAPOSITIVA FASE III", PARRAFO.repeat(5))));
  assert.deepEqual(revision.errores, []);
  const { plan, limite } = fichas[0];
  assert.ok(plan.fin <= limite + 0.01);
  assert.equal(plan.size, TAMANO_MIN);
  assert.ok(plan.resumidas.length > 0);
  plan.resumidas.forEach((c) => assert.ok(plan.obs[c].endsWith(MARCA)));
});

test("la observación corta se usa solo si la completa no cabe", () => {
  const { acomodar } = require("../scripts/presentacion/distribucion.js");
  const l = (col, obs) => ({ col, nombre: "Central", estatus: "Liberado", inicio: "", previsto: "", obtencion: "", obs, corta: "Corta.", detalle: "" });
  const r = (obs) => [{ nombre: "X", autoridad: "Y", lados: [l("A", obs)] }];
  const cols = [104, 128, 62, 62, 400];
  const m = { x: 8, y: 3 };
  assert.equal(acomodar(r("Completa."), cols, m, 100).obs.A, "Completa.");
  assert.equal(acomodar(r(PARRAFO.repeat(20)), cols, m, 60).obs.A, "Corta.");
});

test("al resumir se quitan frases completas y se conserva lo importante", () => {
  const t = recortar("El socio comenta que hubo lluvia. El 21 de octubre recibió un requerimiento.");
  assert.equal(t, "El 21 de octubre recibió un requerimiento." + MARCA);
  assert.equal(recortar("Muy breve."), null);
});

test("inversión: si la fecha ya pasó se muestra la comprometida posterior", () => {
  const p = (a, b) => ({ "Inicio de Inversión": a, "Inicio de Inversión (Comprometida)": b });
  assert.equal(inversion(p("01/11/2026", "30/04/2027"), "2026-12-22"), "2027-04-30");
  assert.equal(inversion(p("01/01/2027", "30/04/2027"), "2026-12-22"), "2027-01-01");
});

test("datos publicados: todas las fichas pasan la revisión, una diapositiva por proyecto", async () => {
  const m = cargarModelo();
  const { zip, indice, fichas, revision } = await generar(m);
  assert.deepEqual(revision.errores, []);
  const mixtos = require("../cartera-mixtos/data/DATOS_MIXTOS.json");
  assert.equal(indice.length, mixtos.proyectos.length);
  assert.equal((await ordenDiapositivas(zip)).length, 1 + m.grupos.length + indice.length);

  // La revisión detecta fallas provocadas a propósito.
  const doc = () => leer(zip, fichas[0].numero);
  const con = async (f) => {
    const d = await doc();
    f(d, objetos(d));
    return revisarFicha(d).join("\n");
  };
  const mover = (el, a, v) => todos(el, "a:off")[0].setAttribute(a, String(v * 12700));
  assert.equal(await con(() => {}), "");
  assert.match(await con((d, o) => mover(o.get("ruta"), "y", 530)), /se sale/);
  assert.match(await con((d, o) => mover(o.get("socio"), "y", caja(o.get("ubicacion")).y)), /enciman/);
  assert.match(await con((d) => todos(d, "a:tr")[3].setAttribute("h", String(200 * 12700))), /invade|no coincide/);
  assert.match(await con((d) => todos(todos(d, "a:tbl")[0], "a:rPr")[9].setAttribute("sz", "500")), /menor al mínimo/);
  assert.match(await con((d) => todos(d, "p:cNvPr").forEach((c) => c.setAttribute("id", "7"))), /repetidos/);
});

test("revisión en imagen: detecta palabras encimadas y fuera de la hoja", () => {
  const w = (x0, y0, x1, y1, t) => `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
  const pag = (...ws) => revisarPagina(leerPalabras(`<page width="960.0" height="540.0">${ws.join("\n")}</page>`)[0]);
  assert.deepEqual(pag(w(10, 10, 50, 20, "Hola"), w(53, 10, 90, 20, "mundo"), w(10, 19, 50, 29, "abajo")), []);
  assert.match(pag(w(10, 10, 50, 20, "Hola"), w(20, 12, 60, 22, "mundo"))[0], /enciman/);
  assert.match(pag(w(940, 10, 990, 20, "Hola"))[0], /se sale/);
});
