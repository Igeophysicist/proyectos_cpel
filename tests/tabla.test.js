const test = require("node:test");
const assert = require("node:assert/strict");
const { ordenar, alternar } = require("../assets/js/shared/tabla.js");

const filas = [
  { nombre: "B", v: 20, t: "pera" },
  { nombre: "A", v: null, t: "" },
  { nombre: "C", v: 5, t: "Árbol" },
  { nombre: "D", v: 20, t: "manzana" },
];
const num = { id: "v", tipo: "num", valor: (f) => f.v };
const txt = { id: "t", tipo: "texto", valor: (f) => f.t };

test("tabla: ordena números en ambas direcciones; vacíos siempre al final; empates por nombre", () => {
  assert.deepEqual(ordenar(filas, num, "asc").map((f) => f.nombre), ["C", "B", "D", "A"]);
  assert.deepEqual(ordenar(filas, num, "desc").map((f) => f.nombre), ["B", "D", "C", "A"]);
});

test("tabla: ordena textos en español (sin importar acentos ni mayúsculas); vacíos al final", () => {
  assert.deepEqual(ordenar(filas, txt, "asc").map((f) => f.nombre), ["C", "D", "B", "A"]);
  assert.deepEqual(ordenar(filas, txt, "desc").map((f) => f.nombre), ["B", "D", "C", "A"]);
});

test("tabla: no modifica el arreglo original", () => {
  const copia = filas.slice();
  ordenar(filas, num, "desc");
  assert.deepEqual(filas, copia);
});

test("tabla: tocar el encabezado alterna la dirección; una columna nueva empieza en su dirección natural", () => {
  assert.deepEqual(alternar({ col: "v", dir: "desc" }, num), { col: "v", dir: "asc" });
  assert.deepEqual(alternar({ col: "v", dir: "asc" }, num), { col: "v", dir: "desc" });
  assert.deepEqual(alternar({ col: "v", dir: "asc" }, txt), { col: "t", dir: "asc" }); // texto: A-Z
  assert.deepEqual(alternar({ col: "t", dir: "asc" }, num), { col: "v", dir: "desc" }); // número: mayor primero
  assert.deepEqual(alternar(null, { id: "f", tipo: "num", dir: "asc" }), { col: "f", dir: "asc" }); // dirección propia
});
