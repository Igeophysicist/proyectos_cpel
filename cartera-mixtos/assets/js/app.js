/**
 * app.js
 * Orquesta la carga de datos y conecta filtros, mapa, gráficos, lista
 * y panel de detalle. Es el único archivo que conoce la aplicación
 * completa; los demás módulos son independientes entre sí.
 *
 * La vista actual (filtros, búsqueda, pestaña y ficha abierta) se
 * guarda en la dirección (ver url-state.js) para poder compartirla
 * copiando el enlace.
 *
 * Requiere: shared/text-utils.js, shared/dialog.js y el resto de
 * módulos de assets/js (data, map, charts, filters, ui, url-state).
 */
(function () {
  let allProjects = [];
  let projectsById = new Map();
  let currentTab = "proyectos";
  let openProjectSlug = null; // ficha abierta (para la dirección)
  let orden = window.AppOrden.POR_DEFECTO; // "Ordenar por" del listado (ver orden.js)
  const { slugify, formatDateShort } = window.TextUtils;

  const els = {
    loader: document.getElementById("loader"),
    loaderText: document.getElementById("loader-text"),
    search: document.getElementById("search-input"),
    filterBtn: document.getElementById("filter-btn"),
    filterCount: document.getElementById("filter-count"),
    filters: document.getElementById("filters"),
    filterOptions: document.getElementById("filter-options"),
    filterClear: document.getElementById("filter-clear"),
    filterApply: document.getElementById("filter-apply"),
    detail: document.getElementById("detail"),
    detailBody: document.getElementById("detail-body"),
    mapEmpty: document.getElementById("map-empty"),
    tabbarBtns: Array.from(document.querySelectorAll(".tabbar__btn[data-tab]")),
    toast: document.getElementById("toast"),
    rankingHint: document.getElementById("ranking-hint"),
    dataDate: document.getElementById("data-date"),
    sortSelect: document.getElementById("sort-select"),
    lista: document.getElementById("project-list"),
  };

  // Espera tras la última tecla antes de volver a filtrar y redibujar
  // (gráficas, mapa y lista se reconstruyen en cada render).
  const SEARCH_DEBOUNCE_MS = 150;

  function render() {
    const filtered = window.AppFilters.apply(allProjects);

    window.AppUI.renderKPIs("kpis", filtered);
    // Gráficas solo con los de CIM firmado (los demás siguen en la lista y el mapa).
    const cuentan = window.AppKpis.cuentan(filtered);
    window.AppCharts.renderGrupoChart("chart-grupo", cuentan);
    window.AppCharts.renderTecnologiaChart("chart-tecnologia", cuentan);
    const prioritarios = window.AppCharts.renderRanking("ranking", cuentan, openDetail);
    window.AppCharts.renderMwCharts("chart-mw-grupo", "chart-mw-tecnologia", cuentan);
    window.AppCharts.renderCapexCharts("chart-capex-grupo", "chart-capex-tecnologia", cuentan);
    window.AppCharts.renderTramitesChart("chart-tramites", cuentan);
    window.AppCharts.renderEvolucionCharts("chart-evol-avance", "chart-evol-grupos", cuentan);
    els.rankingHint.textContent = `${prioritarios} proyecto${prioritarios === 1 ? "" : "s"}`;
    const moverLista = window.TransicionLista.preparar(els.lista);
    window.AppUI.renderProjectList("project-list", "list-count", window.AppOrden.ordenar(filtered, orden), (id, tarjeta) => openDetail(id, tarjeta));
    window.AppMap.renderProjects(filtered);

    const geoCount = filtered.filter((p) => p.geo).length;
    els.mapEmpty.style.display = geoCount === 0 ? "block" : "none";
    els.mapEmpty.textContent =
      geoCount === 0
        ? "Ningún proyecto filtrado tiene ubicación vinculada en el KML."
        : "";

    const count = window.AppFilters.activeCount();
    els.filterCount.textContent = count;
    els.filterCount.style.display = count ? "inline-flex" : "none";
    syncUrl();
    moverLista(); // al final, con la página ya acomodada
    window.BrilloFinalizado.observar(els.lista);
  }

  /** Deja en la dirección la vista actual (ver url-state.js). */
  function syncUrl() {
    window.AppUrlState.write({
      search: els.search.value,
      state: window.AppFilters.state,
      tab: currentTab,
      proyecto: openProjectSlug,
      orden,
    });
  }

  /**
   * Aplica la vista pedida en la dirección al abrir la página. Los
   * valores de filtro que ya no existen en los datos se ignoran.
   */
  function applyUrlState() {
    const view = window.AppUrlState.read();
    if (view.search) {
      els.search.value = view.search;
      window.AppFilters.setSearch(view.search);
    }
    const options = window.AppFilters.buildFilterOptions(allProjects);
    Object.entries(view.filters).forEach(([field, values]) => {
      values
        .filter((v) => (options[field] || []).includes(v))
        .forEach((v) => window.AppFilters.toggle(field, v));
    });
    if (view.tab) switchTab(view.tab);
    orden = window.AppOrden.valida(view.orden);
    els.sortSelect.value = orden;
    return view;
  }

  function openProjectBySlug(slug) {
    const wanted = slugify(slug);
    const project = allProjects.find((p) => slugify(p.nombre) === wanted);
    if (project) openDetail(project.id);
  }

  /** Tarjeta del proyecto en el listado (null si el filtro la quitó). */
  const tarjetaDe = (id) =>
    Array.from(document.querySelectorAll("#project-list .pcard__open")).find((b) => b.dataset.id === String(id))?.closest(".pcard") || null;

  /** "tarjeta": la del listado que se tocó; sin ella la ficha entra como panel. */
  function openDetail(projectId, tarjeta) {
    const project = projectsById.get(projectId);
    if (!project) return;
    let volverA = tarjeta ? () => tarjetaDe(projectId) : () => null;
    window.TransicionFicha.cancelar(els.detail);
    window.AppUI.renderDetail("detail-body", project);
    openProjectSlug = slugify(project.nombre);
    window.Dialog.open(els.detail, {
      onClose: () => {
        openProjectSlug = null;
        syncUrl();
        window.TransicionFicha.cerrar(els.detail, volverA());
      },
    });
    window.TransicionFicha.abrir(els.detail, tarjeta);
    syncUrl();

    const evoBtn = els.detailBody.querySelector("[data-open-evolucion]");
    if (evoBtn) evoBtn.addEventListener("click", () => openEvolucion(projectId));
    const tramBtn = els.detailBody.querySelector("[data-open-tramites]");
    if (tramBtn) tramBtn.addEventListener("click", () => window.AppUI.abrirTramites(project));
    const pptxBtn = els.detailBody.querySelector("[data-pptx]");
    if (pptxBtn) pptxBtn.addEventListener("click", () => window.AppPowerPoint.descargar(pptxBtn, project));

    const mapBtn = els.detailBody.querySelector("[data-view-on-map]");
    if (mapBtn) {
      mapBtn.addEventListener("click", () => {
        volverA = () => null; // se va al mapa, no de vuelta al listado
        closeDetail();
        switchTab("mapa");
        setTimeout(() => window.AppMap.highlight(projectId), 250);
      });
    }
  }

  /** Panel "Evolución por corte" (desde el botón de la ficha). */
  function openEvolucion(projectId) {
    const project = projectsById.get(projectId);
    if (project) window.AppEvolucion.abrir(project);
  }

  function closeDetail() {
    window.Dialog.close(els.detail);
  }

  /** Redibuja los chips de filtro; "focus" = {field, value} a re-enfocar. */
  function renderFilters(focus) {
    window.AppUI.renderFilterOptions(
      "filter-options",
      window.AppFilters.buildFilterOptions(allProjects),
      window.AppFilters.state,
      (field, value) => {
        window.AppFilters.toggle(field, value);
        renderFilters({ field, value }); // chips con el nuevo estado activo
        render();
      }
    );
    // Al redibujar se pierde el chip enfocado; se recupera para que quien
    // usa teclado no salga despedido al inicio de la página.
    if (focus) {
      const chip = Array.from(els.filterOptions.querySelectorAll(".chip")).find(
        (c) => c.dataset.field === focus.field && c.dataset.value === focus.value
      );
      if (chip) chip.focus();
    }
  }

  function openFilters() {
    renderFilters();
    // En celular y tablet la ventana tapa la lista: se mueve al cerrarla.
    if (window.matchMedia("(max-width: 899px)").matches) window.TransicionLista.pausar(els.lista);
    window.Dialog.open(els.filters, { onClose: () => window.TransicionLista.reanudar(els.lista) });
  }

  function closeFilters() {
    window.Dialog.close(els.filters);
  }

  function switchTab(name) {
    currentTab = name;
    document.body.dataset.tab = name; // en celular, la pestaña Mapa oculta el pie de página (styles.css)
    document.querySelectorAll(".tabgroup").forEach((el) => el.classList.remove("is-active"));
    document.getElementById("group-" + name).classList.add("is-active");
    els.tabbarBtns.forEach((btn) => btn.classList.toggle("is-active", btn.dataset.tab === name));
    if (name === "mapa") {
      setTimeout(() => window.AppMap.refit(), 50);
    }
    syncUrl();
  }

  function wireEvents() {
    const renderDebounced = window.TextUtils.debounce(render, SEARCH_DEBOUNCE_MS);
    // Texto de ayuda del buscador: en pantallas angostas solo "Buscar" (el
    // completo no cabe y se veía cortado); aria-label sigue completo.
    const angosta = window.matchMedia("(max-width: 600px)");
    const ayudaBuscador = () => (els.search.placeholder = angosta.matches ? "Buscar" : "Buscar proyecto, socio o ubicación");
    ayudaBuscador();
    angosta.addEventListener("change", ayudaBuscador);

    els.search.addEventListener("input", (e) => {
      window.AppFilters.setSearch(e.target.value);
      renderDebounced();
    });

    els.sortSelect.innerHTML = Object.entries(window.AppOrden.ORDENES)
      .map(([clave, o]) => `<option value="${clave}">${o.etiqueta}</option>`)
      .join("");
    els.sortSelect.addEventListener("change", () => {
      orden = window.AppOrden.valida(els.sortSelect.value);
      render();
    });

    els.filterBtn.addEventListener("click", openFilters);
    els.filters.querySelector(".filters__scrim").addEventListener("click", closeFilters);
    els.filterApply.addEventListener("click", closeFilters);
    els.filterClear.addEventListener("click", () => {
      window.AppFilters.clearAll();
      els.search.value = "";
      renderFilters();
      render();
    });

    els.detail.querySelector(".detail__scrim").addEventListener("click", closeDetail);
    els.detailBody.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-detail]")) closeDetail();
    });

    els.tabbarBtns.forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    window.AppMap.setOnMarkerSelect(openDetail);

    window.addEventListener("resize", () => window.AppMap.invalidateSize());
  }

  async function bootstrap() {
    try {
      window.AppMap.initMap("map");
      wireEvents();

      const { projects, warnings, dataDate } = await window.AppData.loadDataset();
      allProjects = projects;
      projectsById = new Map(projects.map((p) => [p.id, p]));

      const fecha = formatDateShort(dataDate);
      if (fecha) els.dataDate.textContent = `Datos al ${fecha}`;

      // Ranking de prioritarios: se oculta si la cartera aún no tiene
      // ninguno (Mixtos 2da Ronda, todo "NoP"); aparece solo al marcar "P".
      document.getElementById("ranking").closest(".section").hidden = !projects.some((p) => p.prioritario);

      // Botón "Reporte" (solo Mixtos I carga reporte.js).
      // El Reporte quita por su cuenta los de CIM pendiente y 2da ronda; la Consulta, solo los de 2da ronda.
      const consultables = () => window.AppKpis.sinSegundaRonda(allProjects);
      if (window.AppReporte) window.AppReporte.init({ proyectos: () => allProjects, fecha: dataDate });
      // Consulta de trámites (solo Mixtos I la carga).
      if (window.AppConsulta) window.AppConsulta.init({ proyectos: consultables, fecha: dataDate });

      const view = applyUrlState();
      render();
      els.loader.classList.add("is-hidden");
      document.getElementById("project-list").removeAttribute("aria-hidden");
      if (view.proyecto) openProjectBySlug(view.proyecto);
      // Asegura un encuadre correcto también en escritorio (el mapa ya es
      // visible desde el inicio ahí, pero por si el layout se asienta
      // después de la primera pintura).
      setTimeout(() => window.AppMap.refit(), 100);

      // Los avisos de vinculación quedan en la consola para diagnóstico;
      // el toast visible sigue desactivado a propósito.
      if (warnings.length) {
        console.warn("Avisos de vinculación Excel ↔ KML:\n" + warnings.join("\n"));
      }
      //if (warnings.length) {
      //  window.AppUI.showToast(
      //    "toast",
      //    `${warnings.length} proyecto(s) sin vínculo geográfico exacto. Ver consola para detalle.`
      //  );
      //}
    } catch (err) {
      console.error(err);
      // Copia vieja de la página con scripts nuevos (app instalada): recarga una vez.
      if (window.PWA && window.PWA.recargarSiHayRed()) {
        els.loaderText.textContent = "Actualizando…";
        return;
      }
      els.loader.classList.add("is-error");
      els.loaderText.textContent =
        `No se pudieron cargar los datos. Verifica que ${window.AppData.DATA_FILE} y los KML estén publicados junto a este HTML. Detalle: ` +
        err.message;
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
