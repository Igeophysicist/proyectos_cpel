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

  function destroy(key) {
    if (instances[key]) {
      instances[key].destroy();
      delete instances[key];
    }
  }

  function countBy(projects, keyFn) {
    const map = new Map();
    projects.forEach((p) => {
      const k = keyFn(p) || "Sin dato";
      map.set(k, (map.get(k) || 0) + 1);
    });
    return map;
  }

  /** Texto alternativo de la gráfica (lectores de pantalla): sus números. */
  function describir(canvas, titulo, partes) {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${titulo}: ${partes.length ? partes.join("; ") : "sin datos"}.`);
  }
  const proyectos = (n) => `${n} proyecto${n === 1 ? "" : "s"}`;

  function renderGrupoChart(canvasId, projects) {
    destroy(canvasId);
    const counts = { A: 0, B: 0, C: 0 };
    projects.forEach((p) => {
      if (counts[p.grupo] !== undefined) counts[p.grupo]++;
    });
    const ctx = document.getElementById(canvasId);
    describir(ctx, "Distribución por grupo de atención", ["A", "B", "C"].map((g) => `Grupo ${g}, ${proyectos(counts[g])}`));
    instances[canvasId] = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: ["A", "B", "C"].map((g) => `Grupo ${g}`),
        datasets: [
          {
            data: [counts.A, counts.B, counts.C],
            backgroundColor: [GRUPO_INFO.A.color, GRUPO_INFO.B.color, GRUPO_INFO.C.color],
            borderWidth: 0,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { display: false }, // leyenda propia en una sola fila (abajo)
          // Muestra el número dentro de cada segmento de forma permanente.
          datalabels: {
            color: "#ffffff",
            font: { weight: "700", size: 13 },
            formatter: (value) => (value > 0 ? value : ""),
          },
        },
      },
    });
    leyendaGrupos(ctx, counts);
  }

  /**
   * Leyenda de la rueda en una sola fila: "■ A · 8  ■ B · 11  ■ C · 21"
   * (en pantallas amplias, "Grupo A · 8"). Va debajo de la gráfica.
   */
  function leyendaGrupos(canvas, counts) {
    const wrap = canvas.parentElement;
    let el = wrap.nextElementSibling;
    if (!el || !el.classList.contains("dona-leyenda")) {
      el = document.createElement("div");
      el.className = "dona-leyenda";
      el.setAttribute("aria-hidden", "true"); // los números ya están en la descripción de la gráfica
      wrap.after(el);
    }
    el.innerHTML = ["A", "B", "C"]
      .map((g) => `<span class="dona-leyenda__item"><i style="background:${GRUPO_INFO[g].color}"></i><span class="dona-leyenda__g">Grupo </span>${g} · ${counts[g]}</span>`)
      .join("");
  }

  // "FV - Fotovoltaica" -> "FV" para el eje (la tarjeta es angosta); el
  // nombre completo sale al tocar la barra.
  const corto = (tecnologia) => String(tecnologia).split(" - ")[0].trim() || tecnologia;

  function renderTecnologiaChart(canvasId, projects) {
    destroy(canvasId);
    const counts = countBy(projects, (p) => p.tecnologia);
    const labels = Array.from(counts.keys());
    const data = Array.from(counts.values());
    const ctx = document.getElementById(canvasId);
    describir(ctx, "Proyectos por tecnología", labels.map((l, i) => `${l}, ${proyectos(data[i])}`));
    instances[canvasId] = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels.map(corto),
        datasets: [{ data, backgroundColor: "#2e534f", borderRadius: 4, maxBarThickness: 34 }],
      },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { top: 18 } },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: (items) => labels[items[0].dataIndex] } },
          // Muestra el número al final de cada barra de forma permanente.
          datalabels: {
            anchor: "end",
            align: "end",
            clamp: true,
            color: "#3d4a47",
            font: { weight: "700", size: 11.5 },
            formatter: (value) => value,
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: "#eef1f0" } },
        },
      },
    });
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

  // ------------------------------------------------ MW por proyecto
  /** Nombre corto para el eje: el de "name_BD" del Excel (p. ej. "Concepción Mendizábal M. - Fase I"). */
  const nombreCorto = (p) => {
    const t = String((p.raw && p.raw.name_BD) || p.nombre)
      .replace(/\s*\(\*+\)\s*$/, "")
      .replace(/^Energías Renovables /i, "E. R. ")
      .replace(/^Concepción Mendizábal M\./i, "C. Mendizábal")
      .replace(/^(Planta Solar|Energía Limpia el) /i, "")
      .trim();
    const max = global.innerWidth < 600 ? 24 : 34; // en celular el eje es angosto
    return t.length > max ? t.slice(0, max - 1) + "…" : t;
  };
  const bessMw = (p) => {
    const n = parseFloat(String(p.bessMw || p.bess || "").replace(",", ""));
    return Number.isFinite(n) ? n : 0;
  };
  const mw = (n) => `${Number(n.toFixed(1)).toLocaleString("es-MX")} MW`;
  /** Tono claro de un color (para el BESS). */
  const claro = (hex) => hex + "66";

  function renderMwChart(canvasId, projects, onSelect) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    destroy(canvasId);
    const lista = projects.filter((p) => Number.isFinite(p.capacidadNum)).sort((a, b) => b.capacidadNum - a.capacidadNum);
    ctx.parentElement.style.height = `${Math.max(120, lista.length * 22 + 40)}px`;
    const color = (p) => (GRUPO_INFO[p.grupo] || {}).color || "#2e534f";
    const total = lista.reduce((s, p) => s + p.capacidadNum, 0);
    const totalBess = lista.reduce((s, p) => s + bessMw(p), 0);
    describir(ctx, "Capacidad por proyecto", lista.map((p) => `${p.nombre}, ${mw(p.capacidadNum)}${bessMw(p) ? ` más ${mw(bessMw(p))} de almacenamiento` : ""}`));
    const resumen = document.getElementById(canvasId + "-total");
    const ronda2 = lista.filter((p) => p.prioridad === "2RDA");
    if (resumen)
      resumen.textContent = `${mw(total)} en ${proyectos(lista.length)} · ${mw(totalBess)} de almacenamiento (BESS)${
        ronda2.length ? ` · incluye ${mw(ronda2.reduce((s, p) => s + p.capacidadNum, 0))} de 2da ronda` : ""
      }`;
    instances[canvasId] = new Chart(ctx, {
      type: "bar",
      data: {
        labels: lista.map(nombreCorto),
        datasets: [
          { label: "Capacidad", data: lista.map((p) => p.capacidadNum), backgroundColor: lista.map(color), borderRadius: 3, stack: "mw", barThickness: 14 },
          { label: "Almacenamiento (BESS)", data: lista.map(bessMw), backgroundColor: lista.map((p) => claro(color(p))), borderRadius: 3, stack: "mw", barThickness: 14 },
        ],
      },
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        layout: { padding: { right: 64 } },
        onClick: (e, els) => {
          if (els.length && onSelect) onSelect(lista[els[0].index].id);
        },
        onHover: (e, els) => (e.native.target.style.cursor = els.length ? "pointer" : "default"),
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => lista[items[0].dataIndex].nombre,
              label: (item) => `${item.dataset.label}: ${mw(item.raw)}`,
              footer: (items) => `Grupo ${lista[items[0].dataIndex].grupo || "—"}`,
            },
          },
          datalabels: {
            display: (c) => c.datasetIndex === 1,
            anchor: "end",
            align: "end",
            clamp: true,
            color: "#3d4a47",
            font: { weight: "700", size: 10.5 },
            formatter: (v, c) => {
              const p = lista[c.dataIndex];
              return `${Number(p.capacidadNum.toFixed(1))}${v ? ` + ${Number(v.toFixed(1))}` : ""}`;
            },
          },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: "#eef1f0" }, ticks: { callback: (v) => `${v}` }, title: { display: true, text: "MW", color: "#6b7a77", font: { size: 11 } } },
          y: { stacked: true, grid: { display: false }, ticks: { autoSkip: false, font: { size: 10.5 } } },
        },
      },
    });
  }

  // ------------------------------------ MW que entran en operación por año
  function renderCodChart(canvasId, projects) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    destroy(canvasId);
    const porAnio = new Map();
    let sinFecha = 0;
    projects.forEach((p) => {
      if (!Number.isFinite(p.capacidadNum)) return;
      if (!p.codAnio) return void sinFecha++;
      const x = porAnio.get(p.codAnio) || { mw: 0, n: 0, nombres: [] };
      x.mw += p.capacidadNum;
      x.n++;
      x.nombres.push(p.nombre);
      porAnio.set(p.codAnio, x);
    });
    const anios = Array.from(porAnio.keys()).sort();
    let acum = 0;
    const acumulado = anios.map((a) => (acum += porAnio.get(a).mw));
    describir(ctx, "Capacidad que entra en operación por año (fin de construcción)", anios.map((a, i) => `${a}: ${mw(porAnio.get(a).mw)} de ${proyectos(porAnio.get(a).n)}, ${mw(acumulado[i])} acumulados`));
    const nota = document.getElementById(canvasId + "-nota");
    if (nota) nota.textContent = sinFecha ? `${proyectos(sinFecha)} sin fecha de fin de construcción no se cuentan.` : "";
    instances[canvasId] = new Chart(ctx, {
      data: {
        labels: anios,
        datasets: [
          { type: "bar", label: "MW del año", data: anios.map((a) => porAnio.get(a).mw), backgroundColor: "#2e534f", borderRadius: 4, maxBarThickness: 48, order: 2 },
          {
            type: "line", label: "MW acumulados", data: acumulado, borderColor: "#b6893a", backgroundColor: "#b6893a",
            pointRadius: 4, tension: 0.25, order: 1,
            // Sin etiqueta en el primer año: coincide con la de la barra.
            datalabels: { display: (c) => c.dataIndex > 0, align: "top", color: "#6b5119", formatter: (v) => Math.round(v).toLocaleString("es-MX") },
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        plugins: {
          legend: { display: true, position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: (item) => `${item.dataset.label}: ${mw(item.raw)}`,
              footer: (items) => (items[0].datasetIndex === 0 ? proyectos(porAnio.get(anios[items[0].dataIndex]).n) : ""),
            },
          },
          datalabels: {
            anchor: "end",
            align: "end",
            clamp: true,
            color: "#3d4a47",
            font: { weight: "700", size: 11 },
            formatter: (v) => Math.round(v).toLocaleString("es-MX"),
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grid: { color: "#eef1f0" }, title: { display: true, text: "MW", color: "#6b7a77", font: { size: 11 } } },
        },
      },
    });
  }

  // ------------------------------------------------ estatus de trámites
  const ESTATUS_GRAF = [
    { id: "liberado", nombre: "Liberado", color: "#7fae4f" },
    { id: "na", nombre: "N/A", color: "#c4d4a8" },
    { id: "evaluacion", nombre: "En evaluación", color: "#e3c84a" },
    { id: "actualizacion", nombre: "En actualización", color: "#6f9fd8" },
    { id: "elaboracion", nombre: "En elaboración", color: "#d96b6b" },
    { id: "otro", nombre: "Otro (concluida, iniciada, sin estatus)", color: "#c9cfcd" },
  ];
  function categoriaSimple(it) {
    const c = global.AppConsulta ? global.AppConsulta.categoria(it, "p") : "otro";
    return ESTATUS_GRAF.some((e) => e.id === c) ? c : "otro";
  }

  function renderTramitesChart(canvasId, projects) {
    const ctx = document.getElementById(canvasId);
    if (!ctx || !global.AppTramites) return;
    destroy(canvasId);
    const T = global.AppTramites.TRAMITES;
    const conteo = T.map((t) => {
      const c = Object.fromEntries(ESTATUS_GRAF.map((e) => [e.id, 0]));
      projects.forEach((p) => {
        const it = p.tramites && p.tramites.find((x) => x.id === t.id);
        if (it) c[categoriaSimple(it)]++;
      });
      return c;
    });
    const usados = ESTATUS_GRAF.filter((e) => conteo.some((c) => c[e.id]));
    describir(ctx, "Estatus de los trámites en la central", T.map((t, i) => `${t.nombre}: ${usados.map((e) => `${e.nombre} ${conteo[i][e.id]}`).join(", ")}`));
    instances[canvasId] = new Chart(ctx, {
      type: "bar",
      data: {
        labels: T.map((t) => t.nombre),
        datasets: usados.map((e) => ({ label: e.nombre, data: conteo.map((c) => c[e.id]), backgroundColor: e.color, stack: "t", barThickness: 18, estatus: e.id })),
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
          legend: { display: true, position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${proyectos(item.raw)}` } },
          datalabels: { color: "#1d2a27", font: { weight: "700", size: 10.5 }, formatter: (v) => (v >= 2 ? v : "") },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: "#eef1f0" }, ticks: { precision: 0 } },
          y: { stacked: true, grid: { display: false }, ticks: { font: { size: 11 } } },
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
    instances[avanceId] = new Chart(ca, {
      type: "line",
      // (espacio a la derecha para la etiqueta del último corte)
      data: {
        labels,
        datasets: [
          { label: "Parque", data: s.map((x) => x.parque), borderColor: "#2e534f", backgroundColor: "#2e534f", pointRadius: 3, tension: 0.25 },
          { label: "LT", data: s.map((x) => x.lt), borderColor: "#b6893a", backgroundColor: "#b6893a", pointRadius: 3, tension: 0.25 },
        ],
      },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { right: 40, top: 6 } },
        plugins: {
          legend: { display: true, position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: { callbacks: { label: (item) => `${item.dataset.label}: ${formatPct(item.raw)}`, footer: (items) => proyectos(s[items[0].dataIndex].n) } },
          datalabels: { display: (c) => c.dataIndex === s.length - 1, align: "top", color: (c) => c.dataset.borderColor, font: { weight: "700", size: 10.5 }, formatter: (v) => formatPct(v) },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 10.5 }, maxRotation: 0, autoSkip: true } },
          y: { grid: { color: "#eef1f0" }, ticks: { callback: (v) => `${v}%` }, suggestedMin: 40, suggestedMax: 100 },
        },
      },
    });
    instances[gruposId] = new Chart(cg, {
      type: "bar",
      data: {
        labels,
        datasets: ["A", "B", "C"].map((g) => ({ label: `Grupo ${g}`, data: s.map((x) => x.grupos[g]), backgroundColor: GRUPO_INFO[g].color, stack: "g", maxBarThickness: 26 })),
      },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          datalabels: { color: "#ffffff", font: { weight: "700", size: 10 }, formatter: (v) => (v >= 2 ? v : "") },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { font: { size: 10.5 }, maxRotation: 0, autoSkip: true } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: "#eef1f0" } },
        },
      },
    });
  }

  global.AppCharts = { renderGrupoChart, renderTecnologiaChart, renderRanking, renderMwChart, renderCodChart, renderTramitesChart, renderEvolucionCharts, serieEvolucion };
})(window);
