/**
 * ui.js
 * Renderizado de todas las piezas de interfaz que no son mapa ni charts:
 * KPIs, lista/tarjetas de proyectos, panel de detalle y hoja de filtros.
 */
(function (global) {
  const GRUPO_INFO = global.AppData.GRUPO_INFO;
  const { esc, formatPct, formatPts, textoHtml, slugify } = global.TextUtils;
  const fmtInt = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
  const fmtMw = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }); // "6,202.2"; sin ".0" si es entero
  // CAPEX en millones de dólares, con comas en los miles: "8,112.9 M"
  // (la moneda va en el título de la tarjeta).
  const fmtMillones = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // ---------------------------------------------------------------- KPIs
  let kpisAnimados = false;
  function renderKPIs(elId, todos) {
    // Los de CIM pendiente y 2da ronda se ven en la lista y el mapa, pero no cuentan (kpis.js).
    const projects = global.AppKpis.cuentan(todos);
    const total = projects.length;
    const geolocalizados = projects.filter((p) => p.geo).length;
    const { capacidad: capacidadTotal, capex: capexTotal, avancePromedio } = global.AppKpis.totales(projects);
    const excluidos = todos.length - projects.length;
    const firmados = excluidos ? " (con CIM firmado)" : "";
    const enRiesgo = projects.filter((p) => p.grupo === "C").length;

    const cards = [
      { label: "Proyectos", value: fmtInt.format(total), meta: `${geolocalizados} de ${total} en mapa${firmados}`, cls: "" },
      {
        label: "Capacidad total",
        value: capacidadTotal ? `${fmtMw.format(capacidadTotal)} MW` : "—",
        meta: "Suma reportada" + firmados,
        cls: "accent",
      },
      {
        label: "CAPEX total (USD)",
        value: capexTotal ? `${fmtMillones.format(capexTotal / 1e6)} M` : "—",
        meta: "Suma reportada" + firmados,
        cls: "accent",
      },
      {
        label: "Avance global promedio",
        value: formatPct(avancePromedio),
        meta: "Trámites y permisos" + firmados,
        cls: "",
      },
      {
        label: "Trámites finalizados",
        value: fmtInt.format(projects.filter((p) => p.finalizado).length),
        meta: "Parque y LT al 100 %",
        cls: "fin",
      },
      {
        label: "Proyectos en Grupo C",
        value: fmtInt.format(enRiesgo),
        meta: `Parque menor a ${global.AppGrupo.LIMITES.B}%`,
        cls: "risk",
      },
    ];

    document.getElementById(elId).innerHTML = cards
      .map(
        (c) => `
      <div class="kpi ${c.cls ? "kpi--" + c.cls : ""}">
        <div class="kpi__label">${c.label}</div>
        <div class="kpi__value tabular">${c.value}</div>
        <div class="kpi__meta">${c.meta}</div>
      </div>`
      )
      .join("");
    // La primera vez, las cifras suben hasta su valor (shared/contador.js).
    if (!kpisAnimados && global.Contador) {
      kpisAnimados = true;
      global.Contador.animar(document.querySelectorAll(`#${elId} .kpi__value`));
    }
  }

  // --------------------------------------------------------- Lista/tarjetas
  // grupo: la barra de Parque toma el color de su grupo de atención (A, B, C),
  // como en el ranking y el mapa; LT y Global se quedan en verde oscuro.
  function progressRow(label, pct, grupo) {
    if (pct === null || pct === undefined) return "";
    const info = grupo && GRUPO_INFO[grupo];
    // "--pct" (en vez de un "width" fijo) es lo que permite que la barra
    // se anime creciendo desde 0 al pintarse (ver @keyframes bar-grow en
    // styles.css) en lugar de aparecer ya llena.
    return `
      <div class="pbar">
        <span class="pbar__label">${esc(label)}</span>
        <span class="pbar__track"><span class="pbar__fill${info ? ` pbar__fill--${info.css}` : ""}" style="--pct:${Math.min(pct, 100)}%"></span></span>
        <span class="pbar__val tabular">${formatPct(pct)}</span>
      </div>`;
  }

  /**
   * Barra de avance de la ficha, con el mismo diseño que Cartera CPEL:
   * nombre y porcentaje arriba, barra de 8 px abajo. Parque lleva el color
   * de su grupo de atención; LT y Global, el verde azulado de la marca.
   */
  function detailProgress(label, pct, grupo) {
    if (pct === null || pct === undefined) return "";
    const info = grupo && GRUPO_INFO[grupo];
    return `
      <div class="dprog${info ? ` dprog--${info.css}` : ""}">
        <div class="dprog__info"><span>${esc(label)}</span><span class="tabular">${formatPct(pct)}</span></div>
        <span class="dprog__track"><span class="dprog__fill" style="--pct:${Math.min(pct, 100)}%"></span></span>
      </div>`;
  }

  const EVO_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 3v18h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 15l4-4 3 3 6-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const MAPA_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="2"/></svg>`;
  const TRAM_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5h11M9 12h11M9 19h11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M3.5 5l1.2 1.2L7 4M3.5 12l1.2 1.2L7 11M3.5 19l1.2 1.2L7 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const PPTX_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const tieneEvolucion = (p) => global.AppEvolucion && global.AppEvolucion.tieneDatos(p);

  // Etiqueta de la columna PRIORI en la tarjeta: ★ Prioritario, CIM pendiente o 2da ronda.
  // Cada tipo con su color (styles.css): .pcard--cimp, .prio-chip--2rda…
  // "P" usa el estilo base; CIMP y 2RDA agregan su modificador (p. ej. "pcard--cimp").
  const prioClase = (p, base) => (p.prioridad === "P" ? "" : ` ${base}--${p.prioridad.toLowerCase()}`);
  const prioChip = (p) =>
    p.destacado ? `<span class="prio-chip${prioClase(p, "prio-chip")}">${esc(global.AppPrioridad.etiqueta(p.prioridad))}</span>` : "";
  // Trámites finalizados (Parque y LT al 100 %): tarjeta dorada con su etiqueta
  // en una línea propia (arriba de prioridad y grupo); su color manda sobre el
  // de la prioridad. Los datos y las barras van en la mitad izquierda (sin el
  // monto) y la mitad derecha lleva los logos de CFE y CPEL y, debajo, el del socio.
  const FIN_ETIQUETA = "✓ Trámites finalizados";
  const finChip = (p) => (p.finalizado ? `<div class="pcard__fin-etq"><span class="prio-chip prio-chip--fin">${FIN_ETIQUETA}</span></div>` : "");
  // Logo de cada socio: assets/img/socios/<socio>.png, con el nombre del socio en
  // minúsculas, sin acentos y con guiones (ver el README de esa carpeta). Si el
  // archivo no existe, la imagen se quita sola y queda solo el logo de la DIPI.
  const logoSocio = (socio) => (socio ? `assets/img/socios/${slugify(socio)}.png` : "");
  document.addEventListener(
    "error",
    (e) => {
      if (e.target instanceof HTMLImageElement && e.target.classList.contains("pcard__logo--socio")) e.target.remove();
    },
    true
  );
  function logosFin(p) {
    const socio = logoSocio(p.socio);
    return `
          <div class="pcard__logos">
            <div class="pcard__logos-cfe">
              <img class="pcard__logo" src="../assets/img/logo-cfe.png" alt="CFE" loading="lazy">
              <img class="pcard__logo" src="../assets/img/logo-cpel.png" alt="CPEL" loading="lazy">
            </div>
            <div class="pcard__logos-fila">
              ${socio ? `<img class="pcard__logo pcard__logo--socio" src="${socio}" alt="${esc(p.socio)}" loading="lazy">` : ""}
              <img class="pcard__logo pcard__logo--dipi" src="assets/img/logo-dipi-casco.png" alt="En la DIPI tenemos el casco bien puesto" loading="lazy">
            </div>
          </div>`;
  }
  const tarjetaClase = (p) =>
    p.finalizado ? " pcard--prio pcard--fin" : p.destacado ? ` pcard--prio${prioClase(p, "pcard")}` : "";
  const COMENTARIO_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

  // ---------------------------------------------- Trámites (panel de la ficha)
  const fmtPct = formatPct;
  const estadoTramite = (v) => (v === null ? "" : v >= 100 ? "ok" : v <= 0 ? "cero" : "medio");

  /**
   * Avance (0–100) de un lado (Parque, LT o ambos): etiqueta y número
   * arriba, barra abajo y, si el Excel lo trae (Mixtos 2da Ronda), el
   * estatus del trámite con el color de la hoja REGLAS.
   */
  function miniBarra(v, etiqueta, est) {
    const pct = v === null ? 0 : Math.max(0, Math.min(v, 100));
    return `<div class="tram-bar tram-bar--${estadoTramite(v)}">
        <div class="tram-bar__info"><span class="tram-bar__tag">${esc(etiqueta)}</span><span class="tram-bar__val tabular">${fmtPct(v)}</span></div>
        <span class="tram-bar__track"><span class="tram-bar__fill" style="--pct:${pct}%"></span></span>
        ${est ? `<span class="tram-est" style="--est:${esc(est.color)}">${esc(est.nombre)}</span>` : ""}
      </div>`;
  }

  /**
   * Trámites por grupo (Ambientales, Social, Dependencias, Derechos
   * inmobiliarios e Interconexión; orden de tramites.js), cada uno en una
   * tarjeta pequeña de la cuadrícula: nombre y peso, y el avance de Parque
   * y de LT (los que cuentan igual para los dos, una sola barra). Los
   * terminados se marcan en verde.
   */
  function filasTramites(items, { conPeso = true } = {}) {
    let grupo = null;
    return items
      .map((t) => {
        const encabezado = t.grupo !== grupo ? `<li class="tram-grupo">${esc(t.grupo)}</li>` : "";
        grupo = t.grupo;
        const peso = conPeso ? `<span class="tram-peso" title="Peso en el avance">${t.peso}%</span>` : "";
        const barras = t.compartido
          ? miniBarra(t.avParque, "Parque y LT", t.estParque)
          : `${miniBarra(t.avParque, "Parque", t.estParque)}${miniBarra(t.avLt, "LT", t.estLt)}`;
        const lados = t.compartido ? [t.avParque] : [t.avParque, t.avLt];
        const listo = lados.every((v) => v !== null && v >= 100);
        // Con columnas de comentarios (Mixtos), la tarjeta se toca para verlos.
        const conObs = t.obsParque !== null && t.obsParque !== undefined;
        const hayObs = conObs && [t.obsParque, t.compartido ? "" : t.obsLt].some(Boolean);
        const abre = conObs
          ? `<button type="button" class="tram-card__abrir" data-tramite="${esc(t.id)}" aria-label="Ver comentarios de ${esc(t.nombre)}"></button>`
          : "";
        const marca = hayObs ? `<span class="tram-obs-marca" title="Tiene comentarios" aria-hidden="true">${COMENTARIO_ICON}</span>` : "";
        return `${encabezado}<li class="tram-card${listo ? " tram-card--ok" : ""}${conObs ? " tram-card--clic" : ""}">
            <div class="tram-card__top"><span class="tram-name">${esc(t.nombre)}</span>${marca}${peso}</div>
            ${barras}
            ${abre}
          </li>`;
      })
      .join("");
  }

  function seccionTramites(p) {
    const T = global.AppTramites;
    if (!T || !p.tramites) return "";
    const falta = (lado) => {
      const lista = T.faltantes(p.tramites, lado).slice(0, 4);
      if (!lista.length) return "completo";
      const total = T.faltantes(p.tramites, lado).reduce((s, f) => s + f.pts, 0);
      return `faltan ${formatPts(total)} pts: ` + lista.map((f) => `${esc(f.nombre)} ${formatPts(f.pts)}`).join(" · ");
    };
    return `
      <ul class="tram-list">${filasTramites(p.tramites)}</ul>
      <div class="tram-falta"><b>Parque</b> ${falta("parque")}</div>
      <div class="tram-falta"><b>LT</b> ${falta("lt")}</div>`;
  }

  /**
   * Valor del Excel con lo que falta en gris y minúsculas, para que no
   * compita con los datos reales: "SIN DATO", "… (POR CONFIRMAR)" y
   * "VER FASE II" (el dato está en otra fase del proyecto).
   */
  function datoHtml(value) {
    const t = String(value).trim();
    if (/^sin dato$/i.test(t)) return `<span class="dato-falta">Sin dato</span>`;
    const fase = /^ver\s+fase\s+([ivx\d]+)$/i.exec(t);
    if (fase) return `<span class="dato-falta">ver Fase ${esc(fase[1].toUpperCase())}</span>`;
    const m = /^(.*?)\s*\(\s*por confirmar\s*\)?$/i.exec(t);
    if (m) return `${esc(m[1])} <span class="dato-falta">por confirmar</span>`;
    return esc(t);
  }

  function projectCardHtml(p) {
    const grupoInfo = GRUPO_INFO[p.grupo];
    return `
      <div class="pcard${tarjetaClase(p)}${p.geo ? "" : " pcard--nogeo"}" data-id="${esc(p.id)}">
        ${p.finalizado ? `<div class="pcard__fin"><div class="pcard__fin-datos">` : ""}
        <div class="pcard__top">
          <h2 class="pcard__title"><button type="button" class="pcard__open" data-id="${esc(p.id)}">${esc(p.nombre)}</button></h2>
          ${finChip(p)}
          ${
            p.destacado || grupoInfo
              ? `<div class="pcard__chips">${prioChip(p)}${grupoInfo ? `<span class="badge badge--${grupoInfo.css}">${grupoInfo.label}</span>` : ""}</div>`
              : ""
          }
          <div class="pcard__sub">${esc([p.socio, p.ubicacion].filter(Boolean).join(" · "))}</div>
        </div>
        <div class="pcard__meta">
          ${p.tecnologia ? `<span><b>${datoHtml(p.tecnologia)}</b></span>` : ""}
          ${p.capacidad ? `<span>${datoHtml(p.capacidad)}</span>` : ""}
          ${p.capex && !p.finalizado ? `<span>${datoHtml(p.capex)}</span>` : ""}
        </div>
        <div class="pcard__bars">
          ${progressRow("Parque", p.parquePct, p.grupo)}
          ${progressRow("LT", p.ltPct)}
          ${progressRow("Global", p.globalPct)}
        </div>
        ${p.finalizado ? `</div>${logosFin(p)}</div>` : ""}
        ${!p.geo ? `<div class="geo-flag">Sin ubicación vinculada en el KML</div>` : ""}
      </div>`;
  }

  function renderProjectList(elId, countElId, projects, onSelect) {
    const container = document.getElementById(elId);
    const cuentan = global.AppKpis ? global.AppKpis.cuentan(projects).length : projects.length;
    const fuera = projects.length - cuentan;
    document.getElementById(countElId).textContent = `${cuentan} proyecto${cuentan === 1 ? "" : "s"}${
      fuera ? ` + ${fuera} de CIM pendiente o 2da ronda (no cuenta${fuera === 1 ? "" : "n"})` : ""
    }`;

    if (!projects.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__title">Sin resultados</div>
          <div>Ajusta o limpia los filtros para ver proyectos.</div>
        </div>`;
      return;
    }

    container.innerHTML = projects.map(projectCardHtml).join("");
    // El nombre es el botón que abre la ficha; cubre toda la tarjeta (ver
    // .pcard__open::after en styles.css), así que se puede tocar en
    // cualquier parte. "Evolución" y "Trámites" están dentro de la ficha.
    container.querySelectorAll(".pcard__open").forEach((btn) => {
      btn.addEventListener("click", () => onSelect(btn.getAttribute("data-id"), btn.closest(".pcard")));
    });
  }

  // ------------------------------------------------------------ Detalle
  const DETAIL_FIELDS = [
    { section: "Datos generales", items: [
      ["socio", "Socio"], ["tecnologia", "Tecnología"], ["ubicacion", "Ubicación"], ["region", "Región"],
      ["capacidad", "Capacidad"], ["idVupe", "ID VUPE"],
    ]},
    { section: "Almacenamiento", items: [
      // Mixtos: "Almacenamiento (BESS)" y horas; 2da Ronda: porcentaje, MW, horas y MWh.
      ["bess", "Almacenamiento (BESS)"], ["bessPct", "Porcentaje BESS"], ["bessMw", "Almacenamiento BESS"],
      ["horasAlmacenamiento", "Horas de almacenamiento"], ["energiaHoras", "Energía por horas"],
    ]},
    { section: "Programa", items: [
      ["inicioInversion", "Inicio de inversión"], ["inversionComprometida", "Inicio de inversión (comprometida)"],
      ["inicioConstruccion", "Inicio de construcción"], ["finConstruccion", "COD"], ["firmaContrato", "Firma de contrato"],
    ]},
    { section: "Financiero", items: [
      ["capex", "CAPEX (USD)"],
    ]},
    // Montos de CENACE (columnas MONTO_INTERCONEXIÓN, MONTO_REFUERZO y
    // TOTAL_CENACE), en pesos; sin datos, el apartado no aparece.
    { section: "CENACE", items: [
      ["montoInterconexion", "Monto de obras de interconexión (MXN)"],
      ["montoRefuerzo", "Monto de obras de refuerzo (MXN)"],
      ["totalCenace", "Monto total de obras de interconexión y de refuerzo CENACE (MXN)"],
    ]},
  ];

  function detailField(p, key, label) {
    const value = p[key];
    if (value === null || value === undefined || value === "") return "";
    return `<div><div class="detail-field__label">${esc(label)}</div><div class="detail-field__value">${datoHtml(value)}</div></div>`;
  }

  function renderDetail(elId, p) {
    const grupoInfo = GRUPO_INFO[p.grupo];
    const acciones = [
      p.geo ? `<button class="detail__mapbtn" data-view-on-map="${esc(p.id)}" aria-label="Ver en el mapa">${MAPA_ICON}Mapa</button>` : "",
      tieneEvolucion(p) ? `<button class="detail__mapbtn" data-open-evolucion>${EVO_ICON}Evolución</button>` : "",
      p.tramites ? `<button class="detail__mapbtn" data-open-tramites>${TRAM_ICON}Trámites</button>` : "",
      global.AppPowerPoint ? `<button class="detail__mapbtn" data-pptx aria-label="Descargar ficha en PowerPoint">${PPTX_ICON}<span>PowerPoint</span></button>` : "",
    ].join("");
    const sections = DETAIL_FIELDS.map((sec) => {
      const fields = sec.items.map(([key, label]) => detailField(p, key, label)).filter(Boolean).join("");
      return fields ? `<div class="detail__section-title">${sec.section}</div><div class="detail-grid">${fields}</div>` : "";
    }).join("");

    document.getElementById(elId).innerHTML = `
      <div class="detail__head">
        <button class="detail__close" data-close-detail aria-label="Cerrar">&times;</button>
        <div class="detail__title" id="detail-title">${esc(p.nombre)}</div>
        <div class="detail__linea">
        ${p.finalizado ? `<span class="detail__badge detail__badge--fin">${FIN_ETIQUETA}</span>` : ""}
        ${grupoInfo ? `<span class="detail__badge badge--${grupoInfo.css}">${grupoInfo.label}</span>` : ""}
        ${p.destacado ? `<span class="detail__badge detail__badge--prio${prioClase(p, "detail__badge")}">${esc(global.AppPrioridad.etiqueta(p.prioridad))}</span>` : ""}
        <span class="detail__sub">${esc([p.socio, p.ubicacion].filter(Boolean).join(" · "))}</span>
        </div>
      </div>
      <div class="detail__body">
        <div class="detail-progress" role="group" aria-label="Avance">
          ${detailProgress("Parque", p.parquePct, p.grupo)}
          ${detailProgress("LT", p.ltPct)}
          ${detailProgress("Global", p.globalPct)}
        </div>
        ${acciones ? `<div class="detail__actions">${acciones}</div>` : ""}
        ${sections}
      </div>`;
  }

  // ------------------------------------------------------------ Filtros
  function renderFilterOptions(elId, options, state, onToggle) {
    const LABELS = {
      prioridad: "Prioridad",
      tecnologia: "Tecnología",
      region: "Región",
      estado: "Estado",
      socio: "Socio",
      grupo: "Grupo de atención",
      codAnio: "Año de COD",
    };
    const VALUE_LABELS = {
      grupo: { A: "Grupo A", B: "Grupo B", C: "Grupo C" },
      prioridad: { P: "★ Prioritario", CIMP: "CIM pendiente", "2RDA": "2da ronda", NoP: "No prioritario" },
    };

    const groups = Object.keys(options).map((field) => {
      const chips = options[field]
        .map((value) => {
          const active = state[field].has(value);
          const text = (VALUE_LABELS[field] || {})[value] || value;
          return `<button class="chip ${active ? "is-active" : ""}" data-field="${esc(field)}" data-value="${esc(value)}" aria-pressed="${active}">${esc(text)}</button>`;
        })
        .join("");
      return `
        <div class="filter-group">
          <div class="filter-group__title">${esc(LABELS[field] || field)}</div>
          <div class="chip-row">${chips}</div>
        </div>`;
    });

    document.getElementById(elId).innerHTML = groups.join("");
    document.getElementById(elId).querySelectorAll(".chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        onToggle(chip.getAttribute("data-field"), chip.getAttribute("data-value"));
      });
    });
  }

  function showToast(elId, message) {
    const el = document.getElementById(elId);
    el.textContent = message;
    el.classList.add("is-visible");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("is-visible"), 4000);
  }



  /** Panel "Trámites" de un proyecto (se abre encima de la ficha). */
  function abrirTramites(p) {
    if (!p || !p.tramites) return;
    tramitesDe = p;
    document.getElementById("tramites-body").innerHTML = `
      <div class="detail__head">
        <button class="detail__close" data-close-tramites aria-label="Cerrar">&times;</button>
        <div class="detail__title" id="tramites-title">Trámites</div>
        <div class="detail__sub">${esc(p.nombre)}</div>
      </div>
      <div class="detail__body" tabindex="0">${seccionTramites(p)}</div>`; // tabindex: se desplaza con el teclado (en 2da Ronda no tiene botones)
    global.Dialog.open(document.getElementById("tramites"));
  }
  let tramitesDe = null; // proyecto de la ventana Trámites abierta

  /**
   * Ventana con los comentarios de un trámite (columnas <col>_OBS del
   * Excel de Mixtos), encima de Trámites. Se crea la primera vez.
   */
  function ventanaObs() {
    let el = document.getElementById("tramite-obs");
    if (el) return el;
    el = document.createElement("div");
    el.className = "detail detail--evolucion detail--obs";
    el.id = "tramite-obs";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<div class="detail__scrim" data-close-obs></div>
      <div class="detail__panel" id="tramite-obs-body" role="dialog" aria-modal="true" aria-labelledby="tramite-obs-title"></div>`;
    document.body.appendChild(el);
    return el;
  }

  function abrirObs(p, id) {
    const t = p && p.tramites && p.tramites.find((x) => x.id === id);
    if (!t) return;
    const lado = (etiqueta, av, est, obs) => `
      <section class="obs-lado">
        <div class="obs-lado__top">
          <span class="tram-bar__tag">${esc(etiqueta)}</span>
          <span class="tram-bar__val tabular">${formatPct(av)}</span>
          ${est ? `<span class="tram-est" style="--est:${esc(est.color)}">${esc(est.nombre)}</span>` : ""}
        </div>
        <div class="obs-texto">${obs ? textoHtml(obs) : `<p class="obs-vacio">Sin comentarios por ahora.</p>`}</div>
      </section>`;
    const lados = t.compartido
      ? lado("Parque y LT", t.avParque, t.estParque, t.obsParque)
      : lado("Parque", t.avParque, t.estParque, t.obsParque) + lado("LT", t.avLt, t.estLt, t.obsLt);
    const el = ventanaObs();
    el.querySelector("#tramite-obs-body").innerHTML = `
      <div class="detail__head">
        <button class="detail__close" data-close-obs aria-label="Cerrar">&times;</button>
        <div class="detail__title" id="tramite-obs-title">${esc(t.nombre)}</div>
        <div class="detail__sub">${esc(p.nombre)} · Comentarios</div>
      </div>
      <div class="detail__body" tabindex="0">${lados}</div>`;
    global.Dialog.open(el);
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-tramites]")) global.Dialog.close(document.getElementById("tramites"));
    if (e.target.closest("[data-close-obs]")) global.Dialog.close(document.getElementById("tramite-obs"));
    const tarjeta = e.target.closest("#tramites [data-tramite]");
    if (tarjeta) abrirObs(tramitesDe, tarjeta.dataset.tramite);
  });

  global.AppUI = { abrirTramites, renderKPIs, renderProjectList, renderDetail, renderFilterOptions, showToast };
})(window);
