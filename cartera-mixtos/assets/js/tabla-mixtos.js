/**
 * tabla-mixtos.js
 * Columnas de la tabla comparativa de Mixtos ("Ver como: Tabla" en el
 * listado). La tabla en sí es assets/js/shared/tabla.js.
 *
 * Requiere: shared/text-utils.js y prioridad.js.
 * Expone: window.AppTablaMixtos = { columnas, ORDEN_INICIAL }
 */
(function (global) {
  const { esc, formatPct } = global.TextUtils;
  const fmtInt = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
  const fmtMillones = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const tiempo = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null);
  const fecha = (d) =>
    d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" }).replace(/\./g, "");
  const pct = (v) => `<span class="tablac__pct">${formatPct(v)}</span>`;

  const columnas = [
    { id: "proyecto", titulo: "Proyecto", tipo: "texto", nombre: true, valor: (p) => p.nombre, celda: (p) => esc(p.nombre) },
    { id: "grupo", titulo: "Grupo", tipo: "texto", valor: (p) => p.grupo || null, celda: (p) => `<span class="tablac__chip tablac__chip--${p.grupo.toLowerCase()}">${esc(p.grupo)}</span>` },
    {
      id: "prioridad",
      titulo: "Prioridad",
      tipo: "texto",
      // P, CIM pendiente, 2da ronda y No prioritario, en ese orden (prioridad.js).
      valor: (p) => (p.prioridad ? global.AppPrioridad.CODIGOS.indexOf(p.prioridad) + 1 + "" : null),
      celda: (p) => esc(global.AppPrioridad.etiqueta(p.prioridad)),
    },
    { id: "parque", titulo: "Parque", tipo: "num", valor: (p) => p.parquePct, celda: (p) => pct(p.parquePct) },
    { id: "lt", titulo: "LT", tipo: "num", valor: (p) => p.ltPct, celda: (p) => pct(p.ltPct) },
    { id: "global", titulo: "Global", tipo: "num", valor: (p) => p.globalPct, celda: (p) => pct(p.globalPct) },
    { id: "tecnologia", titulo: "Tecnología", tipo: "texto", valor: (p) => p.tecnologia || null, celda: (p) => esc(p.tecnologia) },
    { id: "capacidad", titulo: "Capacidad (MW)", tipo: "num", valor: (p) => p.capacidadNum, celda: (p) => fmtInt.format(p.capacidadNum) },
    { id: "capex", titulo: "CAPEX (M USD)", tipo: "num", valor: (p) => p.capexNum, celda: (p) => fmtMillones.format(p.capexNum / 1e6) },
    { id: "socio", titulo: "Socio", tipo: "texto", valor: (p) => p.socio || null, celda: (p) => esc(p.socio) },
    { id: "estado", titulo: "Estado", tipo: "texto", valor: (p) => p.estado || null, celda: (p) => esc(p.estado) },
    { id: "inversion", titulo: "Inicio de inversión", tipo: "num", dir: "asc", valor: (p) => tiempo(p.inicioInversionFecha), celda: (p) => fecha(p.inicioInversionFecha) },
    { id: "cod", titulo: "COD", tipo: "num", dir: "asc", valor: (p) => tiempo(p.finConstruccionFecha), celda: (p) => fecha(p.finConstruccionFecha) },
  ];

  global.AppTablaMixtos = { columnas, ORDEN_INICIAL: { col: "global", dir: "desc" } };
})(window);
