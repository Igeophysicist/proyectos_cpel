/**
 * kpis.js
 * Qué proyectos suman en el Resumen de Mixtos: solo los de CIM firmado.
 * Los de CIM pendiente (PRIORI = "CIMP") y los de segunda ronda (con
 * "(2DA RONDA)" en el nombre) se siguen viendo (tarjeta, ficha y mapa),
 * pero NO cuentan en los indicadores ni en las gráficas.
 *
 * Funciones puras (se prueban en tests/kpis.test.js).
 * Expone: window.AppKpis (o module.exports en Node)
 */
(function (global) {
  const esSegundaRonda = (nombre) => /\(\s*2\s*DA\.?\s+RONDA\s*\)/i.test(String(nombre || ""));

  const cuenta = (p) => !esSegundaRonda(p.nombre) && p.prioridad !== "CIMP";
  /** Proyectos que suman en los indicadores y las gráficas del Resumen. */
  const cuentan = (projects) => projects.filter(cuenta);
  /** Proyectos de la Consulta: también los de CIM pendiente, que ahí tienen su filtro. */
  const sinSegundaRonda = (projects) => projects.filter((p) => !esSegundaRonda(p.nombre));

  /** { capacidad, capex, avancePromedio, excluidos } de los proyectos dados. */
  function totales(projects) {
    const suman = cuentan(projects);
    const avances = suman.map((p) => p.globalPct).filter((v) => Number.isFinite(v));
    return {
      capacidad: suman.reduce((s, p) => s + (p.capacidadNum || 0), 0),
      capex: suman.reduce((s, p) => s + (p.capexNum || 0), 0),
      avancePromedio: avances.length ? avances.reduce((a, b) => a + b, 0) / avances.length : null,
      excluidos: projects.length - suman.length,
    };
  }

  const api = { esSegundaRonda, totales, cuentan, sinSegundaRonda };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AppKpis = api;
})(typeof window !== "undefined" ? window : globalThis);
