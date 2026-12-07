const test = require("node:test");
const assert = require("node:assert/strict");
const { nivelDe, NIVELES } = require("../scripts/niveles-estudio.js");

test("niveles de estudio: cinco, en orden", () => {
  assert.deepEqual(
    NIVELES.map((x) => [x.n, x.nombre]),
    [[1, "Gran Visión"], [2, "Prefactibilidad"], [3, "Factibilidad"], [4, "Evaluación financiera"], [5, "Paquete de concurso"]]
  );
});

test("niveles de estudio: reconoce el nombre sin importar mayúsculas ni acentos", () => {
  assert.deepEqual(nivelDe("Gran Vision"), { n: 1, nombre: "Gran Visión" });
  assert.deepEqual(nivelDe(" PREFACTIBILIDAD "), { n: 2, nombre: "Prefactibilidad" });
  assert.deepEqual(nivelDe("factibilidad"), { n: 3, nombre: "Factibilidad" });
  assert.deepEqual(nivelDe("Evaluación financiera"), { n: 4, nombre: "Evaluación financiera" });
  assert.deepEqual(nivelDe("Paquete de concurso"), { n: 5, nombre: "Paquete de concurso" });
});

test("niveles de estudio: también el nombre largo de PLAZOS; lo demás no es nivel", () => {
  assert.equal(nivelDe("Prefactibilidad (análisis a nivel sitio)").n, 2);
  assert.equal(nivelDe("Factibilidad e ingeniería básica").n, 3);
  assert.equal(nivelDe("Evaluación Financiera y Caso de Negocio").n, 4);
  assert.equal(nivelDe("Evaluación económica-financiera y Caso de Negocio").n, 4);
  assert.equal(nivelDe("Especificaciones y paquete de concurso").n, 5);
  assert.equal(nivelDe("Ingeniería Básica, especificaciones y paquete de concurso").n, 5);
  assert.equal(nivelDe("3"), null);
  assert.equal(nivelDe("Conceptual"), null);
  assert.equal(nivelDe(""), null);
});
