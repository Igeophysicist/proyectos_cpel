const test = require("node:test");
const assert = require("node:assert/strict");
const Prioridad = require("../cartera-mixtos/assets/js/prioridad.js");

test("prioridad: normaliza los valores de PRIORI (sin importar mayúsculas ni espacios)", () => {
  assert.equal(Prioridad.codigo(" p "), "P");
  assert.equal(Prioridad.codigo("nop"), "NoP");
  assert.equal(Prioridad.codigo("cimp"), "CIMP");
  assert.equal(Prioridad.codigo("2rda"), "2RDA");
  assert.equal(Prioridad.codigo("Si"), null);
  assert.equal(Prioridad.codigo(""), null);
  assert.equal(Prioridad.codigo(undefined), null);
});

test("prioridad: etiqueta y destacado (P, CIMP y 2RDA se destacan; NoP no)", () => {
  assert.equal(Prioridad.etiqueta("P"), "★ Prioritario");
  assert.equal(Prioridad.etiqueta("CIMP"), "CIM pendiente");
  assert.equal(Prioridad.etiqueta("2RDA"), "2da ronda");
  assert.equal(Prioridad.etiqueta("NoP"), "No prioritario");
  assert.equal(Prioridad.etiqueta("otro"), "");
  assert.deepEqual(["P", "CIMP", "2RDA", "NoP", "x"].map(Prioridad.destacado), [true, true, true, false, false]);
  assert.deepEqual(Prioridad.CODIGOS, ["P", "CIMP", "2RDA", "NoP"]);
});
