/**
 * prioridad.js (Mixtos)
 * Valores de la columna PRIORI del Excel y cómo se muestran:
 *   P    → "★ Prioritario" (ranking del Resumen y tarjeta destacada)
 *   CIMP → "CIM pendiente" (tarjeta destacada, fuera del ranking)
 *   2RDA → "2da ronda"     (tarjeta destacada, fuera del ranking)
 *   NoP  → "No prioritario"
 * Lo usan la página (data.js, filtros y tarjetas) y la validación del
 * Excel (scripts/data-rules.js); se prueba en tests/prioridad.test.js.
 *
 * Expone: window.AppPrioridad (o module.exports en Node)
 */
(function (global) {
  "use strict";

  // En el orden en que aparecen en el filtro.
  const VALORES = {
    P: { etiqueta: "★ Prioritario", destacado: true },
    CIMP: { etiqueta: "CIM pendiente", destacado: true },
    "2RDA": { etiqueta: "2da ronda", destacado: true },
    NOP: { etiqueta: "No prioritario", destacado: false },
  };
  const CODIGOS = ["P", "CIMP", "2RDA", "NoP"];

  /** Código normalizado ("P", "CIMP", "2RDA", "NoP") o null si no es válido. */
  function codigo(valor) {
    const v = String(valor ?? "").trim().toUpperCase();
    if (!VALORES[v]) return null;
    return v === "NOP" ? "NoP" : v;
  }

  const info = (valor) => VALORES[String(codigo(valor) || "").toUpperCase()] || null;

  const api = {
    CODIGOS,
    codigo,
    etiqueta: (valor) => (info(valor) ? info(valor).etiqueta : ""),
    destacado: (valor) => Boolean(info(valor) && info(valor).destacado),
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AppPrioridad = api;
})(typeof window !== "undefined" ? window : globalThis);
