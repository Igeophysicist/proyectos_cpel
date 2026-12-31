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

  // ------------------------------------------------ estilo "relieve"
  // Degradado, sombra debajo y centro elevado: lo comparten todas las
  // gráficas del Resumen.
  const FUENTE = "Inter, system-ui, sans-serif";
  /** Acerca un color #rrggbb a blanco (hacia = 255) o a negro (hacia = 0). */
  function mezcla(hex, k, hacia) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return `rgb(${c.map((v) => Math.round(v + (hacia - v) * k)).join(",")})`;
  }
  /** Color de cada segmento de una rueda: oscuro hacia el centro, claro hacia afuera. */
  const radial = (colores) => (c) => {
    const color = colores[c.dataIndex];
    const a = c.chart.chartArea;
    if (!color || !a) return color;
    const x = (a.left + a.right) / 2;
    const y = (a.top + a.bottom) / 2;
    const r = Math.max(1, Math.min(a.right - a.left, a.bottom - a.top) / 2);
    const g = c.chart.ctx.createRadialGradient(x, y, r * 0.5, x, y, r);
    g.addColorStop(0, mezcla(color, 0.2, 0));
    g.addColorStop(0.45, color);
    g.addColorStop(1, mezcla(color, 0.16, 255));
    return g;
  };
  /** Sombra debajo de cada serie (las sombras del canvas no escalan solas con la pantalla). */
  const sombra = (opacidad, difuso, baja) => ({
    id: "sombra",
    beforeDatasetDraw(chart) {
      const c = chart.ctx;
      const dpr = chart.currentDevicePixelRatio || 1;
      c.save();
      c.shadowColor = `rgba(20,40,36,${opacidad})`;
      c.shadowBlur = difuso * dpr;
      c.shadowOffsetY = baja * dpr;
    },
    afterDatasetDraw(chart) {
      chart.ctx.restore();
    },
  });
  /** Brillo de las barras: claro en un borde y oscuro en el otro, a lo grueso de la barra. */
  const brilloBarras = {
    id: "brilloBarras",
    afterDatasetDraw(chart, args) {
      const c = chart.ctx;
      args.meta.data.forEach((b) => {
        const { x, y, base, width, height, horizontal } = b.getProps(["x", "y", "base", "width", "height", "horizontal"]);
        const [l, t, w, h] = horizontal ? [Math.min(x, base), y - height / 2, Math.abs(x - base), height] : [x - width / 2, Math.min(y, base), width, Math.abs(y - base)];
        if (!(w > 1 && h > 1)) return;
        const g = horizontal ? c.createLinearGradient(0, t, 0, t + h) : c.createLinearGradient(l, 0, l + w, 0);
        g.addColorStop(0, "rgba(255,255,255,.26)");
        g.addColorStop(0.5, "rgba(255,255,255,0)");
        g.addColorStop(1, "rgba(0,0,0,.16)");
        c.save();
        c.fillStyle = g;
        c.beginPath();
        if (c.roundRect) c.roundRect(l, t, w, h, Math.min(RADIO_BARRA, w / 2, h / 2));
        else c.rect(l, t, w, h);
        c.fill();
        c.restore();
      });
    },
  };
  const RADIO_BARRA = 4;
  const RELIEVE_BARRAS = { borderRadius: RADIO_BARRA, borderSkipped: false };
  const RELIEVE_RUEDA = { borderWidth: 0, spacing: 3, borderRadius: 5 };
  const HUECO_RUEDA = "48%";
  const MARGEN_RUEDA = { top: 6, left: 9, right: 9, bottom: 14 }; // para que la sombra no se corte

  /** Disco blanco elevado al centro de la rueda, con el total. */
  const centro = (total, unidad, dec = 0) => ({
    id: "centro",
    beforeDraw(chart) {
      const arco = chart.getDatasetMeta(0).data[0];
      if (!arco || !(arco.innerRadius > 6)) return;
      const { ctx: c, chartArea: a } = chart;
      const dpr = chart.currentDevicePixelRatio || 1;
      c.save();
      c.beginPath();
      c.arc((a.left + a.right) / 2, (a.top + a.bottom) / 2, arco.innerRadius - 5, 0, Math.PI * 2);
      c.fillStyle = "#ffffff";
      c.shadowColor = "rgba(20,40,36,.2)";
      c.shadowBlur = 9 * dpr;
      c.shadowOffsetY = 2 * dpr;
      c.fill();
      c.restore();
    },
    afterDraw(chart) {
      const { ctx: c, chartArea: a } = chart;
      const x = (a.left + a.right) / 2;
      const y = (a.top + a.bottom) / 2;
      c.save();
      c.textAlign = "center";
      c.fillStyle = "#1d2a27";
      const texto = total.toLocaleString("es-MX", { maximumFractionDigits: dec });
      c.font = `800 ${texto.length > 6 ? 13 : 15}px ${FUENTE}`;
      c.fillText(texto, x, y + 3);
      c.fillStyle = "#5f6966";
      c.font = `600 10.5px ${FUENTE}`;
      c.fillText(unidad, x, y + 17);
      c.restore();
    },
  });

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
            backgroundColor: radial(["A", "B", "C"].map((g) => GRUPO_INFO[g].color)),
            ...RELIEVE_RUEDA,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        cutout: HUECO_RUEDA,
        layout: { padding: MARGEN_RUEDA },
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
      plugins: [sombra(0.38, 12, 5), centro(counts.A + counts.B + counts.C, "proy.")],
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
        datasets: [{ data, backgroundColor: "#2e534f", ...RELIEVE_BARRAS, maxBarThickness: 34 }],
      },
      plugins: [sombra(0.32, 8, 3), brilloBarras],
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

  // ------------------------------------------------ MW y CAPEX (ruedas)
  // Qué suma cada par de ruedas: MW, o CAPEX en millones de dólares.
  const MEDIDAS = {
    mw: { titulo: "Capacidad (MW)", unidad: "MW", dec: 1, valor: (p) => p.capacidadNum },
    capex: { titulo: "CAPEX (millones de dólares)", unidad: "M USD", dec: 0, valor: (p) => (p.capexNum === null ? NaN : p.capexNum / 1e6) },
  };
  const cifra = (n, medida) => n.toLocaleString("es-MX", { maximumFractionDigits: medida.dec });
  const conUnidad = (n, medida) => `${cifra(n, medida)} ${medida.unidad}`;
  const COLORES_TEC = ["#2e534f", "#b6893a", "#6f9fd8", "#9b6bb5", "#d96b6b", "#7fae4f"];

  /** Rueda de MW o CAPEX: valor dentro, total al centro y porcentaje en la leyenda ("■ A · 31%"). */
  function rueda(canvasId, titulo, partes, medida) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    destroy(canvasId);
    const total = partes.reduce((s, x) => s + x.valor, 0);
    describir(ctx, titulo, partes.map((x) => `${x.nombre}, ${conUnidad(x.valor, medida)} (${proyectos(x.n)})`));
    instances[canvasId] = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: partes.map((x) => x.nombre),
        datasets: [{ data: partes.map((x) => x.valor), backgroundColor: radial(partes.map((x) => x.color)), ...RELIEVE_RUEDA }],
      },
      options: {
        maintainAspectRatio: false,
        cutout: HUECO_RUEDA,
        layout: { padding: MARGEN_RUEDA },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (item) => `${conUnidad(item.raw, medida)} · ${proyectos(partes[item.dataIndex].n)}` } },
          datalabels: {
            color: "#ffffff",
            // Letra más chica si la cifra (con decimal) no cabe en lo grueso del anillo.
            font: (c) => {
              const a = c.chart.chartArea;
              const anillo = a ? (Math.min(a.right - a.left, a.bottom - a.top) / 2) * 0.52 : 40;
              const largo = Math.max(...partes.map((x) => cifra(x.valor, medida).length));
              return { weight: "700", size: Math.max(8.5, Math.min(10.5, (anillo - 1) / (largo * 0.53))) };
            },
            // Valor dentro del segmento (si cabe); el porcentaje va en la leyenda.
            formatter: (v) => (total && v / total >= 0.07 ? cifra(v, medida) : ""),
          },
        },
      },
      plugins: [sombra(0.38, 12, 5), centro(total, medida.unidad, medida.dec)],
    });
    const wrap = ctx.parentElement;
    let el = wrap.nextElementSibling;
    if (!el || !el.classList.contains("dona-leyenda")) {
      el = document.createElement("div");
      el.className = "dona-leyenda dona-leyenda--mw"; // con MW no cabe en una fila: se acomoda en varias
      el.setAttribute("aria-hidden", "true");
      wrap.after(el);
    }
    const pct = (v) => (total ? `${Math.round((v / total) * 100)}%` : "—");
    el.innerHTML = partes.map((x) => `<span class="dona-leyenda__item"><i style="background:${x.color}"></i>${esc(x.corto || x.nombre)} · ${pct(x.valor)}</span>`).join("");
  }

  /** Ruedas de una medida por grupo y por tecnología. Devuelve { total, n } de los proyectos con dato. */
  function ruedasDe(medida, grupoId, tecId, projects) {
    const con = projects.filter((p) => Number.isFinite(medida.valor(p)));
    const suma = (l) => l.reduce((s, p) => s + medida.valor(p), 0);
    const porGrupo = ["A", "B", "C"].map((g) => {
      const l = con.filter((p) => p.grupo === g);
      return { nombre: `Grupo ${g}`, corto: g, color: GRUPO_INFO[g].color, valor: suma(l), n: l.length };
    });
    const tecs = new Map();
    con.forEach((p) => {
      const k = p.tecnologia || "Sin dato";
      tecs.set(k, [...(tecs.get(k) || []), p]);
    });
    const porTec = Array.from(tecs, ([k, l]) => ({ nombre: k, corto: corto(k), valor: suma(l), n: l.length }))
      .sort((a, b) => b.valor - a.valor)
      .map((x, i) => ({ ...x, color: COLORES_TEC[i % COLORES_TEC.length] }));
    rueda(grupoId, `${medida.titulo} por grupo de atención`, porGrupo.filter((x) => x.n), medida);
    rueda(tecId, `${medida.titulo} por tecnología`, porTec, medida);
    return { total: suma(con), n: con.length };
  }

  function renderMwCharts(grupoId, tecId, projects) {
    const { total, n } = ruedasDe(MEDIDAS.mw, grupoId, tecId, projects);
    const hint = document.getElementById("chart-mw-total");
    if (hint) hint.textContent = `${conUnidad(total, MEDIDAS.mw)} en ${proyectos(n)} (con CIM firmado)`;
  }

  /**
   * CAPEX. "VER FASE II" en el Excel = el monto está completo en esa fase:
   * cuenta en el grupo de esa fase y se avisa en la nota, igual que los
   * proyectos sin dato.
   */
  function renderCapexCharts(grupoId, tecId, projects) {
    if (!document.getElementById(grupoId)) return;
    const { total } = ruedasDe(MEDIDAS.capex, grupoId, tecId, projects);
    const enOtra = projects.filter((p) => p.capexNum === null && /^ver\s+fase/i.test(String(p.capex).trim()));
    const sinDato = projects.filter((p) => p.capexNum === null).length - enOtra.length;
    const nDato = projects.length - sinDato;
    document.getElementById("chart-capex-total").textContent = `${conUnidad(total, MEDIDAS.capex)} en ${proyectos(nDato)} (con CIM firmado)`;
    const notas = [];
    if (sinDato) notas.push(`${proyectos(sinDato)} sin dato de CAPEX no se ${sinDato === 1 ? "suma" : "suman"}.`);
    if (enOtra.length) {
      const fase = String(enOtra[0].capex).trim().split(/\s+/).pop().toUpperCase();
      notas.push(`El monto de todas las fases de Concepción Mendizábal está en la Fase ${fase} y cuenta en el grupo de esa fase.`);
    }
    document.getElementById("chart-capex-nota").textContent = notas.join(" ");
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
        datasets: usados.map((e) => ({ label: e.nombre, data: conteo.map((c) => c[e.id]), backgroundColor: e.color, ...RELIEVE_BARRAS, stack: "t", barThickness: 18, estatus: e.id })),
      },
      plugins: [sombra(0.24, 5, 2), brilloBarras],
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        onClick: (ev, els) => {
          if (!els.length || !global.AppConsulta || !global.AppConsulta.abrirCon) return;
          const est = usados[els[0].datasetIndex].id;
          if (est === "otro") return;
          global.AppConsulta.abrirCon({ t: [T[els[0].index].id], a: "central", e: [est], p: ["P", "NoP"] }); // sin CIM pendiente, como la gráfica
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

  /** Línea con puntos blancos y relleno transparente que se desvanece hacia abajo. */
  const area = (color) => ({
    backgroundColor: (c) => {
      const a = c.chart.chartArea;
      if (!a) return "transparent";
      const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
      g.addColorStop(0, `${color}38`);
      g.addColorStop(1, `${color}00`);
      return g;
    },
    fill: "start",
    borderWidth: 2.5,
    pointRadius: 3,
    pointBackgroundColor: "#ffffff",
    pointBorderWidth: 2,
    tension: 0.25,
  });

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
          { label: "Parque", data: s.map((x) => x.parque), borderColor: "#2e534f", ...area("#2e534f") },
          { label: "LT", data: s.map((x) => x.lt), borderColor: "#b6893a", ...area("#b6893a") },
        ],
      },
      plugins: [sombra(0.3, 6, 3)],
      options: {
        maintainAspectRatio: false,
        layout: { padding: { right: 40, top: 6 } },
        plugins: {
          legend: { display: true, position: "bottom", labels: { usePointStyle: true, pointStyle: "line", font: { size: 11 } } },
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
        datasets: ["A", "B", "C"].map((g) => ({ label: `Grupo ${g}`, data: s.map((x) => x.grupos[g]), backgroundColor: GRUPO_INFO[g].color, ...RELIEVE_BARRAS, stack: "g", maxBarThickness: 26 })),
      },
      plugins: [sombra(0.24, 5, 2), brilloBarras],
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

  global.AppCharts = { renderGrupoChart, renderTecnologiaChart, renderRanking, renderMwCharts, renderCapexCharts, renderTramitesChart, renderEvolucionCharts, serieEvolucion };
})(window);
