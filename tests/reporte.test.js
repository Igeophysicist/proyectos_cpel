const test = require("node:test");
const assert = require("node:assert/strict");
globalThis.AppTramites = require("../cartera-mixtos/assets/js/tramites.js");
globalThis.AppGrupo = require("../cartera-mixtos/assets/js/grupo.js");
const Reporte = require("../cartera-mixtos/assets/js/reporte.js");

test("reporte: capacidad con el % de BESS", () => {
  assert.equal(Reporte.capacidad("80 MW", "24 MW / 72 MWh"), "80 MW + 30% BESS");
  assert.equal(Reporte.capacidad("19.2 MW", "6.1 MW / 18.9 MWh"), "19.2 MW + 31.77% BESS");
  assert.equal(Reporte.capacidad("117 MW (POR CONFIRMAR)", "35.1 MW / 105.3 MWh (POR CONFIRMAR)"), "117 MW + 30% BESS");
  assert.equal(Reporte.capacidad("90 MW", ""), "90 MW");
  assert.equal(Reporte.capacidad("SIN DATO", ""), "SIN DATO");
});

test("reporte: municipio, estado y fechas", () => {
  assert.deepEqual(Reporte.municipioEstado("Los Cabos, Baja California Sur"), ["Los Cabos", "Baja California Sur"]);
  assert.deepEqual(Reporte.municipioEstado("Huamantla / Xaloztoc, Tlaxcala"), ["Huamantla / Xaloztoc", "Tlaxcala"]);
  assert.equal(Reporte.fechaCorta(new Date(2027, 2, 1), "x"), "01/03/2027");
  assert.equal(Reporte.fechaCorta(null, "SIN DATO"), "SIN DATO");
  assert.equal(Reporte.fechaEncabezado(new Date(2026, 11, 3)), "03-dic-26");
});

test("reporte: solo grupos A y B, de mayor a menor Parque, con el color del estatus", () => {
  const p = (nombre, parquePct, grupo, raw = {}) => ({
    nombre, parquePct, grupo, socio: "S", tecnologia: "Eólica", ubicacion: "M, E",
    capacidad: "100 MW", bess: "30 MW", raw: { name_BD: nombre, ...raw },
  });
  const filas = Reporte.filas([
    p("Bajo", 70, "C"),
    p("Medio", 80, "B", { DI_P_ESTATUS: "En elaboración" }),
    p("Alto", 90, "A", { DI_P_ESTATUS: "Liberado", S_CONS_ESTATUS: "Concluida" }),
  ]);
  assert.deepEqual(filas.map((f) => [f.n, f.proyecto, f.grupo]), [[1, "Alto", "A"], [2, "Medio", "B"]]);
  assert.equal(filas[0].tramites.length, 10);
  assert.deepEqual(filas[0].tramites[0], { nombre: "Liberado", avance: null, color: "#D8E4BC" });
  assert.equal(filas[0].tramites[5].nombre, "Concluida");
  assert.equal(filas[0].tramites[1], null);
  assert.equal(filas[1].tramites[0].color, "#E79999");
});
