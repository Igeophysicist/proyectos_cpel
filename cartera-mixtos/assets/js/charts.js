/**
 * charts.js
 * Gráficos ejecutivos del panel de resumen, construidos con Chart.js.
 * Cada función recibe el arreglo de proyectos YA FILTRADO y redibuja.
 */
(function (global) {
  const instances = {};
  const GRUPO_INFO = global.AppData.GRUPO_INFO;
  const { esc, formatPct } = global.TextUtils;

  // Registra el plugin que dibuja los valores directamente sobre el
  // gráfico (rueda y barras), para que sean visibles siempre y no solo
  // al tocar/hacer clic. Si el script del CDN no cargó por algún motivo,
  // los gráficos siguen funcionando, solo sin las etiquetas fijas.
  if (global.ChartDataLabels) {
    Chart.register(global.ChartDataLabels);
  }

  // Misma letra y tinta que el resto de la página.
  Chart.defaults.font.family = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "Inter, system-ui, sans-serif";
  Chart.defaults.color = "#5f6966";

  // Línea vertical en el corte señalado (gráficas de evolución).
  const guia = {
    id: "guia",
    beforeDatasetsDraw(chart) {
      const activo = chart.getActiveElements()[0];
      if (!activo) return;
      const { ctx, chartArea: a } = chart;
      ctx.save();
      ctx.strokeStyle = "#aab3af";
      ctx.beginPath();
      ctx.moveTo(activo.element.x, a.top);
      ctx.lineTo(activo.element.x, a.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  function destroy(key) {
    if (instances[key]) {
      instances[key].destroy();
      delete instances[key];
    }
  }

  /** Texto alternativo de la gráfica (lectores de pantalla): sus números. */
  function describir(canvas, titulo, partes) {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${titulo}: ${partes.length ? partes.join("; ") : "sin datos"}.`);
  }
  const proyectos = (n) => `${n} proyecto${n === 1 ? "" : "s"}`;

  // "FV - Fotovoltaica" -> "FV" para la leyenda.
  const corto = (tecnologia) => String(tecnologia).split(" - ")[0].trim() || tecnologia;
  // Color fijo por tecnología (no depende de cuál va primero): así no
  // cambia al filtrar ni se confunde con el dorado del Grupo B.
  const COLOR_TEC = { fotovoltaica: "#2e534f", eolica: "#4a86c5" };
  const colorTec = (t) => COLOR_TEC[Object.keys(COLOR_TEC).find((k) => sinAcentos(t).includes(k))] || "#8b9693";
  const sinAcentos = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const entero = (n) => Math.round(n).toLocaleString("es-MX");

  /**
   * Rueda con el valor dentro de cada segmento, el total al centro y el
   * porcentaje en la leyenda ("■ A 45%").
   * partes: [{ nombre, corto, color, valor, detalle }]
   */
  function rueda(canvasId, titulo, partes, unidad) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    destroy(canvasId);
    const total = partes.reduce((s, x) => s + x.valor, 0);
    const pct = (v) => (total ? `${Math.round((v / total) * 100)}%` : "—");
    describir(ctx, titulo, partes.map((x) => `${x.nombre}, ${x.detalle}`));
    instances[canvasId] = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: partes.map((x) => x.nombre),
        datasets: [
          {
            data: partes.map((x) => x.valor),
            backgroundColor: partes.map((x) => x.color),
            // Separación blanca entre segmentos (si hay más de uno).
            borderColor: "#ffffff",
            borderWidth: partes.filter((x) => x.valor).length > 1 ? 2 : 0,
            hoverBorderColor: "#ffffff",
            hoverOffset: 5,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        cutout: "54%",
        layout: { padding: 4 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (item) => `${partes[item.dataIndex].detalle} · ${pct(item.raw)}` } },
          datalabels: {
            color: "#ffffff",
            font: { weight: "700", size: total >= 1000 ? 11 : 12 },
            // Solo si cabe en el segmento; si no, se lee al tocarlo.
            formatter: (v) => (total && v / total >= 0.07 ? entero(v) : ""),
          },
        },
      },
      plugins: [
        {
          id: "totalCentro",
          afterDraw(chart) {
            const { ctx: c, chartArea: a } = chart;
            const x = (a.left + a.right) / 2;
            const y = (a.top + a.bottom) / 2;
            // En ruedas chicas (celular angosto) el texto se reduce para caber.
            const arco = chart.getDatasetMeta(0).data[0];
            const k = arco ? Math.min(1, arco.innerRadius / 34) : 1;
            c.save();
            c.textAlign = "center";
            c.fillStyle = "#1a2422";
            c.font = `700 ${19 * k}px ${Chart.defaults.font.family}`;
            c.fillText(entero(total), x, y + 3 * k);
            c.fillStyle = "#5f6966";
            c.font = `600 ${11 * k}px ${Chart.defaults.font.family}`;
            c.fillText(unidad, x, y + 18 * k);
            c.restore();
          },
        },
      ],
    });
    const wrap = ctx.parentElement;
    let el = wrap.nextElementSibling;
    if (!el || !el.classList.contains("dona-leyenda")) {
      el = document.createElement("div");
      el.className = "dona-leyenda";
      el.setAttribute("aria-hidden", "true"); // los números ya están en la descripción de la gráfica
      wrap.after(el);
    }
    el.innerHTML = partes
      .map((x) => `<span class="dona-leyenda__item"><i style="background:${x.color}"></i>${x.prefijo ? `<span class="dona-leyenda__g">${x.prefijo} </span>` : ""}${esc(x.corto)} ${pct(x.valor)}</span>`)
      .join("");
  }

  const partesGrupo = (projects, valor, detalle) =>
    ["A", "B", "C"].map((g) => {
      const l = projects.filter((p) => p.grupo === g);
      return { nombre: `Grupo ${g}`, prefijo: "Grupo", corto: g, color: GRUPO_INFO[g].color, valor: valor(l), detalle: detalle(l) };
    });
  function partesTecnologia(projects, valor, detalle) {
    const tecs = new Map();
    projects.forEach((p) => {
      const k = p.tecnologia || "Sin dato";
      tecs.set(k, [...(tecs.get(k) || []), p]);
    });
    return Array.from(tecs, ([k, l]) => ({ nombre: k, corto: corto(k), color: colorTec(k), valor: valor(l), detalle: detalle(l) })).sort((a, b) => b.valor - a.valor);
  }
  const cuenta = (l) => l.length;
  const cuentaTexto = (l) => proyectos(l.length);

  function renderGrupoChart(canvasId, projects) {
    rueda(canvasId, "Distribución por grupo de atención", partesGrupo(projects, cuenta, cuentaTexto), "proyectos");
  }
  function renderTecnologiaChart(canvasId, projects) {
    rueda(canvasId, "Proyectos por tecnología", partesTecnologia(projects, cuenta, cuentaTexto), "proyectos");
  }

  /**
   * Ranking de los proyectos prioritarios (columna PRIORI = "P") de los
   * filtrados, de mayor a menor avance de Parque. Devuelve cuántos son.
   */
  function renderRanking(listId, projects, onSelect) {
    const list = document.getElementById(listId);
    const top = projects
      .filter((p) => p.prioritario && p.parquePct !== null)
      .sort((a, b) => b.parquePct - a.parquePct);

    if (!top.length) {
      list.innerHTML = `<li style="color:var(--ink-500); font-size:13px;">Ningún proyecto prioritario con avance${
        projects.some((p) => p.prioritario) ? "" : " entre los proyectos mostrados"
      }.</li>`;
      return 0;
    }

    list.innerHTML = top
      .map(
        // "--pct" deja que la barra crezca desde 0 al pintarse (ver
        // @keyframes bar-grow en styles.css) en vez de aparecer ya llena.
        (p, i) => `
      <li><button type="button" class="ranking__btn" data-id="${esc(p.id)}">
        <span class="ranking__rank">${i + 1}</span>
        <span class="ranking__name">${esc(p.nombre)}</span>
        <span class="ranking__bar"><span style="--pct:${Math.min(p.parquePct, 100)}%; background:${
          (GRUPO_INFO[p.grupo] || {}).color || "#2e534f"
        }"></span></span>
        <span class="ranking__pct tabular">${formatPct(p.parquePct)}</span>
      </button></li>`
      )
      .join("");

    list.querySelectorAll(".ranking__btn").forEach((btn) => {
      btn.addEventListener("click", () => onSelect(btn.getAttribute("data-id")));
    });
    return top.length;
  }

  // ------------------------------------------------ MW (ruedas)
  const mw = (n) => `${entero(n)} MW`;
  const sumaMw = (l) => l.reduce((s, p) => s + p.capacidadNum, 0);
  const mwTexto = (l) => `${mw(sumaMw(l))} (${proyectos(l.length)})`;

  function renderMwCharts(grupoId, tecId, projects) {
    const con = projects.filter((p) => Number.isFinite(p.capacidadNum));
    rueda(grupoId, "Capacidad (MW) por grupo de atención", partesGrupo(con, sumaMw, mwTexto).filter((x) => x.valor), "MW");
    rueda(tecId, "Capacidad (MW) por tecnología", partesTecnologia(con, sumaMw, mwTexto), "MW");
    const hint = document.getElementById("chart-mw-total");
    if (hint) hint.textContent = `${mw(sumaMw(con))} en ${proyectos(con.length)} (sin 2da ronda)`;
  }

  const LEYENDA = { display: true, position: "bottom", onClick: null, labels: { boxWidth: 11, boxHeight: 11, useBorderRadius: true, borderRadius: 2, padding: 12, color: "#3d4a47", font: { size: 11.5 } } };

  // ------------------------------------------------ estatus de trámites
  // Del más avanzado al que más falta. Los colores siguen el código de la
  // app (verde, amarillo, azul, rojo; morado para la consulta), en tonos que se distinguen
  // entre vecinos también con daltonismo.
  const ESTATUS_GRAF = [
    { id: "liberado", nombre: "Liberado", color: "#5a9a4a" },
    { id: "na", nombre: "N/A", color: "#b9d3a8" },
    { id: "concluida", nombre: "Consulta concluida", color: "#8f6bb0" },
    { id: "iniciada", nombre: "Consulta iniciada", color: "#c9cfcd" },
    { id: "evaluacion", nombre: "En evaluación", color: "#dba91a" },
    { id: "actualizacion", nombre: "En actualización", color: "#4f86cc" },
    { id: "elaboracion", nombre: "En elaboración", color: "#cf5b57" },
    { id: "otro", nombre: "Sin estatus", color: "#e7ebea" },
  ];
  function categoriaSimple(it) {
    const c = global.AppConsulta ? global.AppConsulta.categoria(it, "p") : "otro";
    return ESTATUS_GRAF.some((e) => e.id === c) ? c : "otro";
  }

  function renderTramitesChart(canvasId, projects) {
    const ctx = document.getElementById(canvasId);
    if (!ctx || !global.AppTramites) return;
    destroy(canvasId);
    const contar = (t) => {
      const c = Object.fromEntries(ESTATUS_GRAF.map((e) => [e.id, 0]));
      projects.forEach((p) => {
        const it = p.tramites && p.tramites.find((x) => x.id === t.id);
        if (it) c[categoriaSimple(it)]++;
      });
      return c;
    };
    // Primero el trámite con más proyectos pendientes; si empatan, el de más peso.
    const filas = global.AppTramites.TRAMITES.map((t) => ({ t, c: contar(t) }));
    const listos = (f) => f.c.liberado + f.c.na;
    filas.sort((a, b) => listos(a) - listos(b) || b.t.peso - a.t.peso);
    const T = filas.map((f) => f.t);
    const conteo = filas.map((f) => f.c);
    const usados = ESTATUS_GRAF.filter((e) => conteo.some((c) => c[e.id]));
    describir(ctx, "Estatus de los trámites en la central", T.map((t, i) => `${t.nombre}: ${usados.map((e) => `${e.nombre} ${conteo[i][e.id]}`).join(", ")}`));
    instances[canvasId] = new Chart(ctx, {
      type: "bar",
      data: {
        labels: T.map((t) => t.nombre),
        datasets: usados.map((e) => ({ label: e.nombre, data: conteo.map((c) => c[e.id]), backgroundColor: e.color, stack: "t", maxBarThickness: 24, categoryPercentage: 0.9, barPercentage: 0.9, borderColor: "#ffffff", borderWidth: { right: 2 }, borderSkipped: false, borderRadius: 3 })),
      },
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        onClick: (ev, els) => {
          if (!els.length || !global.AppConsulta || !global.AppConsulta.abrirCon) return;
          const est = usados[els[0].datasetIndex].id;
          if (est === "otro") return;
          global.AppConsulta.abrirCon({ t: [T[els[0].index].id], a: "central", e: [est] });
        },
        onHover: (e, els) => (e.native.target.style.cursor = els.length && global.AppConsulta ? "pointer" : "default"),
        plugins: {
          legend: LEYENDA,
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${proyectos(item.raw)} de ${projects.length}` } },
          datalabels: {
            color: (c) => (["actualizacion", "elaboracion", "liberado", "concluida"].includes(usados[c.datasetIndex].id) ? "#ffffff" : "#1a2422"),
            font: { weight: "700", size: 11.5 },
            formatter: (v) => (v / projects.length >= 0.05 ? v : ""),
          },
        },
        scales: {
          // Sin eje de números: cada tramo trae el suyo y la barra completa es el total.
          x: { stacked: true, display: false, max: projects.length || 1 },
          y: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: "#3d4a47", font: { size: 11.5 } } },
        },
      },
    });
  }

  // ------------------------------------------------- evolución semanal
  function serieEvolucion(projects) {
    const porFecha = new Map();
    const grupoDe = (v) => (global.AppGrupo ? global.AppGrupo.grupoPorParque(v) : null);
    projects.forEach((p) => {
      const h = p.historial || {};
      (h.parque || []).forEach((pt) => {
        const x = porFecha.get(pt.t) || { parque: [], lt: [], grupos: { A: 0, B: 0, C: 0 } };
        x.parque.push(pt.v);
        const g = grupoDe(pt.v);
        if (x.grupos[g] !== undefined) x.grupos[g]++;
        porFecha.set(pt.t, x);
      });
      (h.lt || []).forEach((pt) => {
        const x = porFecha.get(pt.t);
        if (x) x.lt.push(pt.v);
      });
    });
    const prom = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
    return Array.from(porFecha.keys())
      .sort((a, b) => a - b)
      .map((t) => ({ t, parque: prom(porFecha.get(t).parque), lt: prom(porFecha.get(t).lt), grupos: porFecha.get(t).grupos, n: porFecha.get(t).parque.length }));
  }
  const fechaCorte = (t) => new Date(t).toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(/\./g, "");

  function renderEvolucionCharts(avanceId, gruposId, projects) {
    const ca = document.getElementById(avanceId);
    const cg = document.getElementById(gruposId);
    if (!ca || !cg) return;
    destroy(avanceId);
    destroy(gruposId);
    const s = serieEvolucion(projects);
    const labels = s.map((x) => fechaCorte(x.t));
    describir(ca, "Avance promedio por corte semanal", s.map((x, i) => `${labels[i]}: Parque ${formatPct(x.parque)}, LT ${formatPct(x.lt)}`));
    describir(cg, "Proyectos por grupo en cada corte semanal", s.map((x, i) => `${labels[i]}: A ${x.grupos.A}, B ${x.grupos.B}, C ${x.grupos.C}`));
    const u = s.length - 1;
    const hint = document.getElementById("chart-evol-cambio");
    if (hint) {
      const dif = (k) => {
        const d = s[u][k] - s[0][k];
        return `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(1)}`;
      };
      const hay = u > 0 && [s[0], s[u]].every((x) => x.parque !== null && x.lt !== null);
      hint.textContent = hay ? `Desde el ${labels[0]}: Parque ${dif("parque")} y LT ${dif("lt")} puntos` : "";
    }
    const serie = (label, k, color) => ({
      label,
      data: s.map((x) => x[k]),
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      // Puntos solo al inicio y al final; los demás salen al tocar la línea.
      pointRadius: (c) => (c.dataIndex === 0 || c.dataIndex === u ? 4 : 0),
      pointHoverRadius: 5,
      pointBorderColor: "#ffffff",
      pointBorderWidth: 2,
    });
    const indice = { mode: "index", intersect: false };
    instances[avanceId] = new Chart(ca, {
      type: "line",
      plugins: [guia],
      // (espacio a la derecha para la etiqueta del último corte)
      data: {
        labels,
        datasets: [
          serie("Parque", "parque", "#2e534f"),
          serie("LT", "lt", "#4a86c5"),
        ],
      },
      options: {
        maintainAspectRatio: false,
        interaction: indice,
        layout: { padding: { right: 62, top: 6 } },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${formatPct(item.raw)}`, footer: (items) => proyectos(s[items[0].dataIndex].n) } },
// El nombre y el valor van al final de cada línea (no hace falta leyenda).
          datalabels: {
            display: (c) => c.dataIndex === u,
            align: "right",
            offset: 6,
            clip: false,
            textAlign: "left",
            color: "#1a2422",
            font: { weight: "700", size: 11.5 },
            formatter: (v, c) => `${c.dataset.label}\n${v === null ? "" : `${v.toFixed(1)}%`}`,
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 11 }, maxRotation: 0, autoSkip: true } },
          y: { grid: { color: "#eef1f0" }, ticks: { callback: (v) => `${v}%` }, suggestedMin: 40, suggestedMax: 100 },
        },
      },
    });
    instances[gruposId] = new Chart(cg, {
      type: "bar",
      data: {
        labels,
        datasets: ["A", "B", "C"].map((g) => ({ label: `Grupo ${g}`, data: s.map((x) => x.grupos[g]), backgroundColor: GRUPO_INFO[g].color, stack: "g", maxBarThickness: 28, categoryPercentage: 0.92, barPercentage: 0.92, borderColor: "#ffffff", borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 3 })),
      },
      options: {
        maintainAspectRatio: false,
        interaction: indice,
        plugins: {
          legend: LEYENDA,
          datalabels: { color: "#ffffff", font: { weight: "700", size: 11 }, formatter: (v) => (s[u] && v / s[u].n >= 0.1 ? v : "") },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { font: { size: 11 }, maxRotation: 0, autoSkip: true } },
          y: { stacked: true, display: false, max: Math.max(1, ...s.map((x) => x.n)) },
        },
      },
    });
  }

  global.AppCharts = { renderGrupoChart, renderTecnologiaChart, renderRanking, renderMwCharts, renderTramitesChart, renderEvolucionCharts, serieEvolucion };
})(window);
