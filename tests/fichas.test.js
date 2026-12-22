// Hojas FICHA y TRAMITES del Excel de Mixtos (scripts/fichas.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const XLSX = require("xlsx");
const { leerFichas, leerFecha, CAMPOS_FICHA, CAMPOS_FECHA, COL_CORTA } = require("../scripts/fichas.js");
const { TRAMITES, colEstatus, colObs } = require("../cartera-mixtos/assets/js/tramites.js");

const AFAC = TRAMITES.find((t) => t.id === "afac");
const proyecto = (obs = "Observación completa") => ({ "TÍTULO 2": "SOL UNO", [colEstatus(AFAC.parque)]: "En evaluación", [colObs(AFAC.parque)]: obs });
function libro({ ficha = {}, tramites = [], sinHojas = false } = {}) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["x"]]), "CAPEX");
  if (sinHojas) return wb;
  const fila = { Proyecto: "Sol Uno", ...Object.fromEntries(Object.keys(CAMPOS_FICHA).map((c) => [c, ""])), ...ficha };
  const base = { Proyecto: "SOL UNO", "Trámite": AFAC.nombre, Lado: "Central", ...Object.fromEntries(Object.keys(CAMPOS_FECHA).map((c) => [c, ""])), [COL_CORTA]: "" };
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([fila]), "FICHA");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((tramites.length ? tramites : [{}]).map((t) => ({ ...base, ...t }))), "TRAMITES");
  return wb;
}
const leer = (o, obs, previo) => leerFichas(libro(o), XLSX, [proyecto(obs)], previo);

test("fechas: de Excel, dd/mm/aaaa, incompletas e inválidas", () => {
  assert.equal(leerFecha(46295, XLSX), "2026-09-30");
  assert.equal(leerFecha("30/09/2026", XLSX), "2026-09-30");
  assert.equal(leerFecha("ene-2027", XLSX), "ene-2027");
  assert.equal(leerFecha(2025, XLSX), "2025");
  assert.equal(leerFecha("", XLSX), "");
  assert.equal(leerFecha("31/02/2026", XLSX), null);
  assert.equal(leerFecha("pronto", XLSX), null);
});

test("une las hojas con CAPEX por nombre", () => {
  const r = leer({ ficha: { Plazas: 1200 }, tramites: [{ "Fecha de inicio": "14/10/2026" }] });
  assert.deepEqual(r.errors, []);
  assert.equal(r.datos.fichas["sol-uno"].plazas, "1,200");
  assert.equal(r.datos.fichas["sol-uno"].tramites[AFAC.parque].inicio, "2026-10-14");
});

test("sin las hojas avisa y no devuelve datos (se conservan los anteriores)", () => {
  const r = leer({ sinHojas: true });
  assert.deepEqual(r.errors, []);
  assert.equal(r.datos, null);
  assert.match(r.warnings[0], /FICHA y TRAMITES/);
});

test("proyecto, trámite, lado o fecha que no existen son errores con su fila", () => {
  const error = (t) => leer({ tramites: [t] }).errors.join();
  assert.match(error({ Proyecto: "SOL DOS" }), /fila 2.*SOL DOS/);
  assert.match(error({ "Trámite": "XYZ" }), /XYZ/);
  assert.match(error({ Lado: "Norte" }), /Lado/);
  assert.match(error({ "Fecha de inicio": "pronto" }), /pronto/);
  assert.match(leer({ tramites: [{}, {}] }).errors.join(), /repetido/);
});

test("la observación corta se vence cuando cambia la completa", () => {
  const o = { tramites: [{ [COL_CORTA]: "Corta" }] };
  const antes = leer(o, "Versión 1").datos;
  const igual = leer(o, "Versión 1", antes).datos.fichas["sol-uno"].tramites[AFAC.parque].corta;
  assert.equal(igual.vencida, undefined);
  const r = leer(o, "Versión 2", antes);
  assert.equal(r.datos.fichas["sol-uno"].tramites[AFAC.parque].corta.vencida, true);
  assert.match(r.warnings.join(), /cambió en CAPEX/);
  // Al reescribir la corta vuelve a valer.
  const nueva = leer({ tramites: [{ [COL_CORTA]: "Otra" }] }, "Versión 2", r.datos);
  assert.equal(nueva.datos.fichas["sol-uno"].tramites[AFAC.parque].corta.vencida, undefined);
});
