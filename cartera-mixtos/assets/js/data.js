/**
 * data.js
 * Carga los proyectos y el/los KML, los vincula por nombre normalizado
 * y expone un arreglo único de proyectos enriquecidos.
 *
 * DE DÓNDE VIENEN LOS DATOS
 * ---------------------------------------------------------------
 * Se editan en data/DATOS_MIXTOS.xlsx (hoja "CAPEX"). La página lee
 * data/DATOS_MIXTOS.json, que scripts/build-data.js genera y valida a
 * partir del Excel (automáticamente en GitHub Actions). Cada fila es un
 * objeto con la fila 1 (encabezados) como claves — por eso los
 * encabezados deben coincidir EXACTAMENTE con los nombres de columna que
 * este archivo espera; la validación avisa si falta alguno.
 *
 * ESTRATEGIA DE VINCULACIÓN EXCEL <-> KML
 * ---------------------------------------------------------------
 * Cada fila del Excel tiene "TÍTULO 2" (y "TÍTULO 1" como respaldo: se
 * usa si TÍTULO 2 viene vacío o si no coincide con ningún Placemark).
 * Cada Placemark del KML tiene <name>. Se vinculan comparando ambos
 * valores normalizados (mayúsculas, sin acentos, sin espacios/puntuación
 * redundante). Esto es intencional: así el Excel sigue siendo la única
 * fuente de verdad para los datos ejecutivos, y el KML sólo aporta
 * geometría. Mientras el nombre del proyecto coincida (aunque sea con
 * acentos/mayúsculas distintas) entre ambos archivos, la vinculación es
 * automática — no se requiere mantener IDs paralelos.
 *
 * Para agregar más archivos KML en el futuro, súmalos a KML_SOURCES.
 *
 * MIXTOS 2DA RONDA (cartera-mixtos-2) usa esta misma página: su <body>
 * dice qué archivos leer (data-datos, data-kml separados por comas). Sus
 * puntos del KML se llaman como el ID_VUPE del proyecto, así que si la
 * fila trae ID_VUPE se busca primero por él (el nombre que se muestra
 * sigue siendo el del Excel).
 *
 * Requiere: shared/text-utils.js y shared/kml-parser.js.
 */
(function (global) {
  const { normalizeText, parseNumber, parseDate, slugify } = global.TextUtils;

  const config = document.body.dataset;
  // Generado desde data/DATOS_MIXTOS.xlsx por scripts/build-data.js.
  const DATA_FILE = config.datos || "data/DATOS_MIXTOS.json";
  // Cortes semanales (Parque/LT/Global) para la evolución en la ficha.
  const HISTORIAL_FILE = "data/historial.json";
  // Registro de actualizaciones (cambios de Parque y grupo), solo Mixtos.
  const ACTUALIZACIONES_FILE = "data/actualizaciones.json";

  const KML_SOURCES = config.kml ? config.kml.split(",").map((k) => k.trim()) : [
    "data/ENTRADA_PROYECTOS.kml",
    // Para agregar una capa KML adicional (p. ej. polígonos de referencia
    // por proyecto), solo súmala aquí. Si sus Placemark usan el mismo
    // <name> que un proyecto, se vincula automáticamente y se dibuja junto
    // al punto de ese proyecto (ver "geoAreas" más abajo).
    "data/AREAS_REFERENCIA.kml",
  ];

  const GRUPO_INFO = {
    A: { label: "Grupo A", short: "A", css: "a", color: "#1e7a52" },
    B: { label: "Grupo B", short: "B", css: "b", color: "#a3781a" },
    C: { label: "Grupo C", short: "C", css: "c", color: "#b83b3b" },
  };

  function parsePercent(value) {
    return parseNumber(value); // los % ya vienen como texto "81.6%"
  }

  /**
   * La columna "Ubicación" del Excel viene como "Municipio, Estado"
   * (p. ej. "Los Cabos, Baja California Sur"). Esto separa el Estado (lo
   * que va después de la ÚLTIMA coma) para poder filtrar por él sin tocar
   * el texto original que se sigue mostrando tal cual en las tarjetas.
   */
  function extractEstado(ubicacion) {
    const partes = String(ubicacion || "").split(",");
    if (partes.length < 2) return "";
    return partes[partes.length - 1].trim();
  }

  /**
   * Filas del Excel ya convertidas a JSON. Los valores llegan como texto
   * tal como se ven en Excel (p. ej. "Parque" = "92%", no 0.92).
   * "modified" = fecha de último guardado del Excel ("Datos al ...").
   */
  async function fetchDataRows(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`No se pudo cargar ${url} (HTTP ${res.status})`);
    const datos = await res.json();
    return { rows: datos.proyectos || [], modified: datos.excelModificado ? new Date(datos.excelModificado) : null };
  }

  async function fetchText(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`No se pudo cargar ${url} (HTTP ${res.status})`);
    return res.text();
  }

  /**
   * Construye un índice normalizado nombre -> [placemarks] a partir de
   * varios KML. Un mismo nombre de proyecto puede tener MÁS DE UN
   * placemark si aparece en distintos archivos KML — típicamente un punto
   * (ubicación) en uno y un polígono (área de referencia) en otro. Por eso
   * el índice guarda un arreglo por nombre en vez de un solo placemark.
   */
  async function buildGeoIndex(kmlUrls) {
    const index = new Map();
    const warnings = [];

    // Se descargan todos los KML en paralelo; el índice se arma después en
    // el orden de KML_SOURCES para que el resultado no dependa de cuál
    // termine primero.
    const results = await Promise.allSettled(
      kmlUrls.map(async (url) => global.KMLParser.parse(await fetchText(url)))
    );

    results.forEach((result, i) => {
      if (result.status === "rejected") {
        warnings.push(`No se pudo leer ${kmlUrls[i]}: ${result.reason.message}`);
        return;
      }
      result.value.forEach((pm) => {
        const key = normalizeText(pm.name);
        if (!key) return;
        const existing = index.get(key) || [];
        // Solo se avisa si hay dos geometrías del MISMO tipo con el mismo
        // nombre (eso sí es un duplicado real y ambiguo). Un punto + un
        // polígono compartiendo nombre es el caso esperado, no un error.
        if (existing.some((p) => p.type === pm.type)) {
          warnings.push(`Geometría "${pm.type}" duplicada en KML para "${pm.name}".`);
        }
        existing.push(pm);
        index.set(key, existing);
      });
    });

    return { index, warnings };
  }

  /** Carga y ensambla todo el dataset de la aplicación */
  /** Historial de cortes; es opcional (sin él solo no se muestra la evolución). */
  async function fetchHistorial(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      return res.ok ? await res.json() : { cortes: [] };
    } catch {
      return { cortes: [] };
    }
  }

  /** { parque, lt, global }: [{ t, fecha, v }] del proyecto, por corte semanal. */
  function historialDe(cortes, slug) {
    const out = { parque: [], lt: [], global: [] };
    cortes.forEach((c) => {
      const v = c.proyectos[slug];
      if (!v) return;
      Object.keys(out).forEach((k) => {
        if (Number.isFinite(v[k])) out[k].push(global.Trend.cortePoint(c.fecha, v[k]));
      });
    });
    return out;
  }

  /**
   * Cambios de grupo de la semana de la última actualización (registro de
   * data/actualizaciones.json, solo Mixtos): slug -> { antes, ahora }. Es la
   * misma semana que muestra el portal en "Últimas actualizaciones". Opcional.
   */
  async function fetchCambiosGrupo() {
    if (config.datos) return new Map(); // Mixtos 2da Ronda no lleva este registro
    try {
      const res = await fetch(ACTUALIZACIONES_FILE, { cache: "no-store" });
      if (!res.ok) return new Map();
      const { registros = [] } = await res.json();
      if (!registros.length) return new Map();
      const ultimo = registros.reduce((a, b) => (b.excel > a.excel ? b : a));
      const [y, m, d] = ultimo.fecha.split("-").map(Number);
      const dom = new Date(Date.UTC(y, m - 1, d - new Date(Date.UTC(y, m - 1, d)).getUTCDay()));
      const ini = dom.toISOString().slice(0, 10);
      const fin = new Date(dom.getTime() + 6 * 86400000).toISOString().slice(0, 10);
      const porSlug = new Map();
      registros
        .filter((r) => r.fecha >= ini && r.fecha <= fin)
        .sort((a, b) => (a.excel < b.excel ? -1 : 1))
        .forEach((r) =>
          r.cambios.forEach((c) => {
            const prev = porSlug.get(c.slug);
            porSlug.set(c.slug, { antes: prev ? prev.antes : c.antes.grupo, ahora: c.ahora.grupo });
          })
        );
      porSlug.forEach((v, k) => {
        if (!v.antes || !v.ahora || v.antes === v.ahora) porSlug.delete(k);
      });
      return porSlug;
    } catch {
      return new Map();
    }
  }

  async function loadDataset() {
    const [{ rows: rawRows, modified }, geo, historial, cambiosGrupo] = await Promise.all([
      fetchDataRows(DATA_FILE),
      buildGeoIndex(KML_SOURCES),
      fetchHistorial(HISTORIAL_FILE),
      fetchCambiosGrupo(),
    ]);
    const cortes = historial.cortes || [];

    const warnings = [...geo.warnings];
    const projects = rawRows
      // descarta filas totalmente vacías (p. ej. al final de la hoja)
      .filter((raw) => String(raw["TÍTULO 2"] || raw["TÍTULO 1"] || "").trim() !== "")
      .map((raw, index) => {
        const id = String(index);
        const nombre = raw["TÍTULO 2"] || raw["TÍTULO 1"] || `Proyecto ${id}`;
        // Se busca primero por ID_VUPE (Mixtos 2da Ronda), luego por
        // TÍTULO 2 y, si no hay geometría con ese nombre, por TÍTULO 1.
        const matches =
          (raw.ID_VUPE && geo.index.get(normalizeText(raw.ID_VUPE))) ||
          geo.index.get(normalizeText(raw["TÍTULO 2"])) ||
          geo.index.get(normalizeText(raw["TÍTULO 1"])) ||
          [];
        const finConstruccionFecha = parseDate(raw["Fin de Construcción"]);

        // Geometría principal: preferimos el punto (marcador + etiqueta del
        // nombre); si el proyecto solo tiene un polígono, ese se usa como
        // principal. El resto de geometrías (p. ej. un polígono adicional
        // de referencia) se guarda aparte en "geoAreas" y se dibuja también
        // en el mapa, pero sin duplicar el marcador/etiqueta principal.
        const primary = matches.find((m) => m.type === "point") || matches[0] || null;
        const areas = matches.filter((m) => m !== primary);

        if (!primary) {
          warnings.push(`Sin geometría en KML para el proyecto "${nombre}".`);
        }

        return {
          id,
          raw,
          nombre,
          socio: raw["Socio"] || "",
          tecnologia: raw["Tecnología"] || "",
          ubicacion: raw["Ubicación"] || "",
          estado: extractEstado(raw["Ubicación"]),
          // Solo Mixtos 2da Ronda: región de la red y clave del proyecto.
          region: raw["Región"] || "",
          idVupe: raw.ID_VUPE || "",
          capacidad: raw["Capacidad"] || "",
          capacidadNum: parseNumber(raw["Capacidad"]),
          bess: raw["Almacenamiento (BESS)"] || "",
          // Solo Mixtos 2da Ronda: los cuatro datos de almacenamiento por separado.
          bessPct: raw["Porcentaje BESS"] || "",
          bessMw: raw["Almacenamiento BESS"] || "",
          energiaHoras: raw["Energía por horas"] || "",
          horasAlmacenamiento: raw["Horas de Almacenamiento"] ?? null,
          inicioInversion: raw["Inicio de Inversión"] || "",
          inicioInversionFecha: parseDate(raw["Inicio de Inversión"]),
          // Opcionales (Mixtos); pueden venir vacías mientras se llenan.
          inversionComprometida: raw["Inicio de Inversión (Comprometida)"] || "",
          inversionComprometidaFecha: parseDate(raw["Inicio de Inversión (Comprometida)"]),
          inicioConstruccion: raw["Fecha de inicio de construcción"] || "",
          inicioConstruccionFecha: parseDate(raw["Fecha de inicio de construcción"]),
          finConstruccion: raw["Fin de Construcción"] || "",
          finConstruccionFecha,
          // Año de COD derivado de la fecha ya parseada, usado para el
          // filtro simple por chips (en vez de un selector de calendario).
          codAnio: finConstruccionFecha ? String(finConstruccionFecha.getFullYear()) : "",
          firmaContrato: raw["Fecha firma de contrato"] || "",
          firmaContratoFecha: parseDate(raw["Fecha firma de contrato"]),
          capex: raw["CAPEX"] || "",
          capexNum: parseNumber(raw["CAPEX"]),
          // Montos de CENACE (opcionales; solo Mixtos): apartado "CENACE" de la ficha.
          montoInterconexion: raw["MONTO_INTERCONEXIÓN"] || "",
          montoRefuerzo: raw["MONTO_REFUERZO"] || "",
          totalCenace: raw["TOTAL_CENACE"] || "",
          parque: raw["Parque"] || "",
          parquePct: parsePercent(raw["Parque"]),
          lt: raw["LT"] || "",
          ltPct: parsePercent(raw["LT"]),
          global: raw["Global"] || "",
          globalPct: parsePercent(raw["Global"]),
          // Grupo de atención según el avance de Parque (ver grupo.js).
          grupo: global.AppGrupo.grupoPorParque(parsePercent(raw["Parque"])) || "",
          // Cambió de grupo en la semana de la última actualización: { antes, ahora } o null.
          grupoCambio: (() => {
            const c = cambiosGrupo.get(slugify(nombre));
            const g = global.AppGrupo.grupoPorParque(parsePercent(raw["Parque"]));
            return c && c.ahora === g ? c : null;
          })(),
          // Columna PRIORI: "P" = prioritario (ranking del Resumen), "CIMP" =
          // CIM pendiente, "2RDA" = 2da ronda (los tres con tarjeta destacada
          // y su etiqueta), "NoP" = no prioritario. Ver prioridad.js.
          prioridad: global.AppPrioridad.codigo(raw["PRIORI"]),
          prioritario: global.AppPrioridad.codigo(raw["PRIORI"]) === "P",
          destacado: global.AppPrioridad.destacado(raw["PRIORI"]),
          // Desglose de trámites y permisos (ver tramites.js); null si el
          // Excel no lo trae.
          // Colores del estatus: los de Mixtos, o los de REGLAS en 2da Ronda (data-estatus).
          tramites: global.AppTramites ? global.AppTramites.desglose(raw, { paleta: config.estatus }) : null,
          geo: primary
            ? { type: primary.type, latlngs: primary.latlngs, folderPath: primary.folderPath }
            : null,
          geoAreas: areas.map((a) => ({ type: a.type, latlngs: a.latlngs, folderPath: a.folderPath })),
          historial: historialDe(cortes, slugify(nombre)),
        };
      });

    return { projects, warnings, dataDate: modified };
  }

  global.AppData = {
    loadDataset,
    DATA_FILE,
    GRUPO_INFO,
  };
})(window);
