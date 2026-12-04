/**
 * resumen-calc.js
 * Cálculos del "Resumen" del portal (index.html): indicadores de Mixtos y
 * Cartera CPEL, fechas clave de los próximos días y lo que requiere
 * atención. Lee los mismos JSON que las carteras; no hay que capturar nada.
 *
 * Funciones puras (se prueban en tests/resumen-calc.test.js).
 * Requiere (navegador): shared/text-utils.js, cartera-mixtos/assets/js/
 * grupo.js, tramites.js y kpis.js, cartera-cpel/assets/js/avance.js.
 * Expone: window.ResumenCalc (o module.exports en Node)
 */
(function (global) {
  // En el navegador los módulos ya están en window; en Node (pruebas) se cargan con require.
  // eslint-disable-next-line no-undef
  const req = (nombre, archivo) => (typeof module !== "undefined" && module.exports ? require(archivo) : global[nombre]);
  const TU = req("TextUtils", "./shared/text-utils.js");
  if (!global.TextUtils) global.TextUtils = TU; // avance.js lo toma de global (en Node)
  const Grupo = req("AppGrupo", "../../cartera-mixtos/assets/js/grupo.js");
  const Tramites = req("AppTramites", "../../cartera-mixtos/assets/js/tramites.js");
  const Kpis = req("AppKpis", "../../cartera-mixtos/assets/js/kpis.js");
  const Avance = req("CarteraAvance", "../../cartera-cpel/assets/js/avance.js");

  const nombreMixtos = (r) => String(r["TÍTULO 2"] || r["TÍTULO 1"] || "").trim();
  /** Fecha (Date local) -> "AAAA-MM-DD". */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const isoDe = (valor) => {
    const d = TU.parseDate(String(valor ?? ""));
    return d ? iso(d) : null;
  };
  /** "AAAA-MM-DD" + n días. */
  function sumarDias(isoHoy, n) {
    const [y, m, d] = isoHoy.split("-").map(Number);
    return iso(new Date(y, m - 1, d + n));
  }

  // ------------------------------------------------------------ Mixtos
  /** { proyectos, avancePromedio, grupos: {A,B,C}, tramites: {liberados, aplicables} } */
  function mixtos(filas) {
    const proyectos = filas.filter((r) => nombreMixtos(r));
    const avance = Kpis.totales(
      proyectos.map((r) => ({ nombre: nombreMixtos(r), globalPct: TU.parseNumber(r.Global) }))
    ).avancePromedio;
    const grupos = { A: 0, B: 0, C: 0 };
    proyectos.forEach((r) => {
      const g = Grupo.grupoPorParque(TU.parseNumber(r.Parque));
      if (g) grupos[g]++;
    });
    let liberados = 0;
    let aplicables = 0;
    proyectos.forEach((r) =>
      Tramites.COLUMNAS.forEach((c) => {
        const est = String(r[`${c}_ESTATUS`] || "").trim().toLowerCase();
        if (!est || est === "n/a") return; // no aplica: fuera del total
        aplicables++;
        if (est === "liberado") liberados++;
      })
    );
    return { proyectos: proyectos.length, avancePromedio: avance, grupos, tramites: { liberados, aplicables } };
  }

  // ------------------------------------------------------- Cartera CPEL
  /** { proyectos, real, prog, atrasos: [{nombre, real, prog, diff, semaforo}] (del mayor al menor) } */
  function cartera(proyectos) {
    const ps = proyectos.filter((p) => String(p.nombre || "").trim());
    const num = (v) => TU.parseNumber(v);
    const prom = (k) => {
      const v = ps.map((p) => num(p[k])).filter(Number.isFinite);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const atrasos = ps
      .map((p) => {
        const real = num(p.avanceReal);
        const prog = num(p.avanceProg);
        const diff = Number.isFinite(real) && Number.isFinite(prog) ? Math.round((real - prog) * 100) / 100 : null;
        return { nombre: String(p.nombre).trim(), real, prog, diff, semaforo: Avance.semaforo(diff) };
      })
      .filter((x) => x.diff !== null && x.diff < 0)
      .sort((a, b) => a.diff - b.diff);
    return { proyectos: ps.length, real: prom("avanceReal"), prog: prom("avanceProg"), atrasos };
  }

  // ---------------------------------------------------------- agenda
  const FECHAS_MIXTOS = [
    ["Fecha firma de contrato", "Firma de contrato"],
    ["Inicio de Inversión", "Inicio de inversión"],
    ["Inicio de Inversión (Comprometida)", "Inversión comprometida"],
    ["Fecha de inicio de construcción", "Inicio de construcción"],
    ["Fin de Construcción", "COD"],
  ];
  const FECHAS_CARTERA = [
    ["plazo_pruebas_fecha", "Inicio de pruebas"],
    ["plazo_aceptacion_fecha", "Aceptación"],
    ["plazo_operacion_fecha", "Operación"],
  ];

  /**
   * Fechas clave entre hoy y hoy + dias (incluidos), ordenadas:
   * [{ fecha: "AAAA-MM-DD", cartera: "mixtos"|"cartera", proyecto, evento }]
   */
  function agenda({ mixtos: filasM = [], cartera: filasC = [], hitos = {} }, hoy, dias = 30) {
    const hasta = sumarDias(hoy, dias);
    const dentro = (f) => f && f >= hoy && f <= hasta;
    const ev = [];
    filasM.forEach((r) => {
      const proyecto = nombreMixtos(r);
      if (!proyecto) return;
      FECHAS_MIXTOS.forEach(([col, evento]) => {
        const f = isoDe(r[col]);
        if (dentro(f)) ev.push({ fecha: f, cartera: "mixtos", proyecto, evento });
      });
    });
    filasC.forEach((p) => {
      const proyecto = String(p.nombre || "").trim();
      if (!proyecto) return;
      FECHAS_CARTERA.forEach(([col, evento]) => {
        const f = isoDe(p[col]);
        if (dentro(f)) ev.push({ fecha: f, cartera: "cartera", proyecto, evento });
      });
    });
    Object.values(hitos).forEach((p) =>
      (p.contratos || []).forEach((c) =>
        (c.hitos || []).forEach((h) => {
          if (h.estatus === "pagado" || !dentro(h.programada)) return;
          ev.push({ fecha: h.programada, cartera: "cartera", proyecto: p.nombre, evento: `Hito de pago ${h.num}` });
        })
      )
    );
    return ev.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.proyecto.localeCompare(b.proyecto, "es"));
  }

  /** Hitos de pago con fecha programada vencida y sin pagar, por proyecto: [{proyecto, vencidos}] */
  function hitosVencidos(hitos, hoy) {
    return Object.values(hitos || {})
      .map((p) => ({
        proyecto: p.nombre,
        vencidos: (p.contratos || [])
          .flatMap((c) => c.hitos || [])
          .filter((h) => h.estatus !== "pagado" && h.estatus !== "transito" && h.programada && h.programada < hoy).length,
      }))
      .filter((x) => x.vencidos > 0)
      .sort((a, b) => b.vencidos - a.vencidos);
  }

  const api = { mixtos, cartera, agenda, hitosVencidos, sumarDias };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.ResumenCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
