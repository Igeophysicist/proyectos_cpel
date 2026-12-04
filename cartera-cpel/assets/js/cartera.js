/**
 * cartera.js
 * Pinta la ficha del proyecto seleccionado. Los datos se editan en
 * data/datos_proyectos.xlsx (primera hoja); la página lee
 * data/datos_proyectos.json, que se genera y valida automáticamente a
 * partir del Excel (ver scripts/build-data.js y el README).
 *
 * FICHA TÉCNICA POR TECNOLOGÍA
 * ---------------------------------------------------------------
 * La Ficha técnica ya no es una sola lista fija: se elige según el
 * texto de la columna "tecnologia" de cada proyecto. TECH_SPECS (abajo)
 * es el catálogo de tecnologías conocidas — cada una con su propio
 * prefijo de columna en el Excel y su propio agrupamiento de campos:
 *   - Fotovoltaica   → columnas que empiezan con "ft_"
 *   - Hidroeléctrica → columnas que empiezan con "ht_"
 * "match" detecta la tecnología buscando una palabra clave dentro del
 * texto de la celda (sin importar mayúsculas ni el resto de la frase),
 * así "Fotovoltaico", "Solar Fotovoltaica", "Equipamiento
 * Hidroeléctrico" o "Hidroeléctrica" caen todas en su grupo correcto
 * sin tener que escribir el texto exacto en el Excel.
 *
 * Para agregar una tecnología nueva (p. ej. eólica): 1) agrega sus
 * columnas al Excel con un prefijo propio (ej. "eo_"), 2) copia uno de
 * los bloques de TECH_SPECS de abajo, cambia "match" por la palabra
 * clave de esa tecnología y "campos" por sus columnas.
 *
 * Para agregar/quitar campos de los Avances particulares, edita la
 * lista PARTICULARES: cada entrada es [columna del Excel, etiqueta].
 *
 * HITOS DE PAGO: salen de data/hitos.json (Excel aparte,
 * data/HITOS_CARTERA_CPEL.xlsx); ver hitos.js.
 *
 * ENLACE DIRECTO: la dirección lleva el proyecto seleccionado
 * (?proyecto=ph-chicoasen-ii, a partir de la columna "nombre"), así que
 * se puede compartir copiando la dirección. Si el nombre cambia en el Excel, el enlace viejo abre el
 * primer proyecto.
 *
 * FECHA DE LOS DATOS: se muestra la fecha en que se guardó por última
 * vez el Excel (propiedad del propio archivo); no hay que capturarla.
 *
 * CURVA DE AVANCE: el tercer botón de la barra inferior abre la curva del
 * proyecto (ver curva.js y data/historial.json).
 *
 * Requiere: shared/text-utils.js, shared/dialog.js, map.js, curva.js e hitos.js.
 */
(function () {
  // Generado desde data/datos_proyectos.xlsx por scripts/build-data.js.
  const DATA_FILE_PATH = "data/datos_proyectos.json";
  // Generado desde data/HITOS_CARTERA_CPEL.xlsx (sin montos).
  const HITOS_FILE_PATH = "data/hitos.json";

  // Avances particulares: [sufijo de columna, etiqueta]. Lee prog<Sufijo> y real<Sufijo>.
  const PARTICULARES = [
    ["Ing", "INGENIERÍA"],
    ["Sum", "SUMINISTROS"],
    ["Cons", "CONSTRUCCIÓN"],
    ["Pps", "PUESTA EN SERVICIO"],
  ];

  // Catálogo de fichas técnicas por tecnología. Se evalúan en orden y
  // se usa la primera cuyo "match" encuentre la palabra clave dentro de
  // la columna "tecnologia" del proyecto.
  const TECH_SPECS = [
    {
      match: (tecnologia) => /fotovolt/i.test(tecnologia),
      grupos: [
        {
          grupo: "Generales",
          campos: [
            ["ft_potencia", "Potencia [MWac]"],
            ["ft_factor_planta", "Factor de planta [%]"],
            ["ft_factor_rend", "Factor de rendimiento [%]"],
            ["ft_irradiacion", "Irradiación horizontal [kWh/m², día]"],
            ["ft_area", "Área [ha]"],
            ["ft_densidad", "Densidad de potencia [MW/ha]"],
          ],
        },
        {
          grupo: "Módulos fotovoltaicos",
          campos: [
            ["ft_mod_tipo", "Tipo de módulos"],
            ["ft_mod_capacidad", "Capacidad por módulo [Wp]"],
            ["ft_mod_eficiencia", "Eficiencia del módulo [%]"],
            ["ft_mod_cantidad", "Cantidad de módulos [uds]"],
          ],
        },
        {
          grupo: "Inversores",
          campos: [
            ["ft_inv_capacidad", "Capacidad [MVA]"],
            ["ft_inv_tipo", "Tipo"],
          ],
        },
        {
          grupo: "Estructura",
          campos: [["ft_estructura", "Tipo de estructura"]],
        },
        {
          grupo: "Almacenamiento (SAE)",
          campos: [["ft_sae", "30% [MWac] / 3 hr respaldo [MWh]"]],
        },
      ],
    },
    {
      match: (tecnologia) => /hidro/i.test(tecnologia),
      grupos: [
        {
          grupo: "Generales",
          campos: [
            ["ht_potencia", "Potencia instalada [MW]"],
            ["ht_generacion_media", "Generación media anual [GWh]"],
            ["ht_factor_planta", "Factor de planta [%]"],
          ],
        },
        {
          grupo: "Casa de máquinas",
          campos: [
            ["ht_num_unidades", "Número de unidades"],
            ["ht_tipo_turbina", "Tipo de turbina"],
            ["ht_caida_neta", "Caída neta [m]"],
            ["ht_caudal_diseno", "Caudal de diseño [m³/s]"],
          ],
        },
        {
          grupo: "Obra civil (cortina)",
          campos: [
            ["ht_tipo_cortina", "Tipo de cortina/presa"],
            ["ht_altura_cortina", "Altura de la cortina [m]"],
          ],
        },
        {
          grupo: "Embalse",
          campos: [
            ["ht_volumen_embalse", "Volumen del embalse [Mm³]"],
            ["ht_area_cuenca", "Área de la cuenca [km²]"],
          ],
        },
      ],
    },
  ];

  /** Devuelve el catálogo de campos de Ficha técnica para un proyecto */
  function fichaParaProyecto(p) {
    const tecnologia = String(p.tecnologia || "");
    const encontrada = TECH_SPECS.find((t) => t.match(tecnologia));
    return encontrada ? encontrada.grupos : null;
  }

  // Fechas clave del cronograma (ventana Plazos)
  const PLAZOS_TIMELINE = [
    ["plazo_inicio_fecha", "Inicio"],
    ["plazo_pruebas_fecha", "Inicio de pruebas"],
    ["plazo_aceptacion_fecha", "Aceptación"],
    ["plazo_operacion_fecha", "Operación"],
  ];

  const { esc, parseNumber, parseDate, slugify, formatDateShort, textoHtml } = window.TextUtils;

  let proyectos = [];
  let hitos = {}; // por proyecto (slug del nombre), de hitos.json
  let contratoHitos = 0; // pestaña abierta en "Ver todos los hitos"
  let actual = null; // proyecto mostrado (para la curva de avance)
  let video = null; // botón y visor del video del proyecto (video.js)
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------- utilidades
  function texto(value, fallback = "—") {
    const s = String(value ?? "").trim();
    return s === "" ? fallback : s;
  }

  // ------------------------------------------------------------- plazos
  /** Día corrido (UTC) de una fecha del Excel (dd/mm/aaaa) o ISO; null si no hay. */
  function diaDe(value) {
    const d = parseDate(String(value ?? ""));
    return d ? Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) : null;
  }
  const fechaCorta = (n) => formatDateShort(new Date(n * 86400000 + new Date(n * 86400000).getTimezoneOffset() * 60000));
  const enDias = (n) => `${n} día${n === 1 ? "" : "s"}`;
  /** Duración legible: 1126 -> "≈ 3 años y 1 mes", 75 -> "≈ 2 meses". */
  function duracion(dias) {
    const meses = Math.round(dias / 30.44);
    const a = Math.floor(meses / 12);
    const m = meses % 12;
    const txt = [a ? `${a} año${a === 1 ? "" : "s"}` : "", m ? `${m} mes${m === 1 ? "" : "es"}` : ""].filter(Boolean).join(" y ");
    return `≈ ${txt || "1 mes"}`;
  }
  /** "Aceptación" -> "la aceptación", "Inicio de pruebas" -> "el inicio de pruebas". */
  const conArticulo = (label) => `${/ción\b/i.test(label.split(" ")[0]) ? "la" : "el"} ${label.toLowerCase()}`;

  /**
   * Ventana Plazos: resumen del contrato, tiempo transcurrido y los hitos
   * del cronograma (Inicio, Inicio de pruebas, Aceptación, Operación) como
   * línea de tiempo: cada hito muestra el tramo desde el anterior, su
   * estado según la fecha de hoy y la marca de Hoy (misma vista que los
   * Plazos de Cartera Anteproyectos).
   */
  function plazosHtml(p, hoyIso = window.CarteraHitos ? window.CarteraHitos.hoyMexico() : null) {
    const hoy = diaDe(hoyIso) ?? Math.round(Date.now() / 86400000);
    const hitos = PLAZOS_TIMELINE.map(([col, label]) => ({ label, dia: diaDe(p[col]) })).filter((h) => h.dia !== null);
    const resumen = `
      <div class="plazo-summary">
        <div class="plazo-summary__item">
          <div class="plazo-summary__label">Plazo de ejecución</div>
          <div class="plazo-summary__value">${esc(texto(p.plazo_dias))} días</div>
        </div>
        <div class="plazo-summary__item">
          <div class="plazo-summary__label">Firma de contrato</div>
          <div class="plazo-summary__value">${esc(texto(p.plazo_firmado))}</div>
        </div>
        <div class="plazo-summary__item plazo-summary__item--wide">
          <div class="plazo-summary__label">Contrato</div>
          <div class="plazo-summary__value">${esc(texto(p.plazo_contrato))}</div>
        </div>
      </div>`;
    if (hitos.length < 2) return resumen + `<div class="state-msg">Sin fechas del cronograma para este proyecto.</div>`;

    // Tiempo transcurrido: del inicio a la operación según las fechas del cronograma.
    const inicio = hitos[0].dia;
    const operacion = hitos[hitos.length - 1];
    const total = Math.max(1, operacion.dia - inicio);
    const transcurrido = Math.max(0, Math.min(total, hoy - inicio));
    const pctT = Math.round((transcurrido / total) * 100);
    const falta = operacion.dia - hoy;
    // Próximo hito: el primero con fecha después de hoy (-1: ya pasaron todos).
    // Un hito con fecha de hoy se marca "Hoy" y ocupa el lugar de la fila Hoy.
    const iProx = hitos.findIndex((h) => h.dia > hoy);
    const hayHitoHoy = hitos.some((h) => h.dia === hoy);
    const estado = (i) => (hitos[i].dia < hoy ? "pasado" : hitos[i].dia === hoy ? "hoy" : i === iProx ? "proximo" : "futuro");
    const etiqueta = { pasado: "Ya pasó", hoy: "Hoy", proximo: "Próximo", futuro: "Por venir" };
    const relativo = (n) => (n === hoy ? "hoy" : n < hoy ? `hace ${enDias(hoy - n)}` : `en ${enDias(n - hoy)}`);
    const CHECK = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    // Fila "Hoy": va justo antes del próximo hito (o al final si ya pasaron todos).
    const filaHoy = () => {
      const prev = iProx > 0 ? hitos[iProx - 1] : iProx === -1 ? operacion : null;
      const sig = iProx === -1 ? null : hitos[iProx];
      const tramo = prev && sig ? sig.dia - prev.dia : 0;
      const avance = tramo > 0 ? Math.round(((hoy - prev.dia) / tramo) * 100) : null;
      const detalle = sig
        ? `Faltan ${enDias(sig.dia - hoy)} para ${esc(conArticulo(sig.label))}${avance !== null ? ` · llevas ${avance}% de este tramo` : ""}`
        : `Ya pasaron todas las fechas del cronograma`;
      return `
        <li class="tl__fila tl__hoy">
          <span class="tl__fecha">${esc(fechaCorta(hoy))}</span>
          <span class="tl__punto" aria-hidden="true"></span>
          <div class="tl__cuerpo">
            <div class="tl__nombre">Hoy</div>
            <div class="tl__rel">${detalle}</div>
            ${avance !== null ? `<div class="tl__mini" aria-hidden="true"><i style="width:${avance}%"></i></div>` : ""}
          </div>
        </li>`;
    };

    const filas = [];
    hitos.forEach((h, i) => {
      if (i) {
        const tramo = h.dia - hitos[i - 1].dia;
        const pasado = h.dia <= hoy; // el tramo ya se recorrió completo
        filas.push(`
        <li class="tl__fila tl__tramo${pasado ? " tl__tramo--pasado" : hitos[i - 1].dia < hoy ? " tl__tramo--curso" : ""}">
          <span class="tl__fecha"></span>
          <span class="tl__punto" aria-hidden="true"></span>
          <div class="tl__cuerpo">${tramo ? `${enDias(tramo)}${tramo >= 60 ? ` <span>(${esc(duracion(tramo))})</span>` : ""}` : "El mismo día"}</div>
        </li>`);
      }
      if (i === iProx && !hayHitoHoy) filas.push(filaHoy());
      const est = estado(i);
      filas.push(`
        <li class="tl__fila tl__hito tl__hito--${est}">
          <span class="tl__fecha">${esc(fechaCorta(h.dia))}</span>
          <span class="tl__punto" aria-hidden="true">${est === "pasado" ? CHECK : i + 1}</span>
          <div class="tl__cuerpo">
            <div class="tl__nombre">${esc(h.label)} <span class="tl__estado">${etiqueta[est]}</span></div>
            <div class="tl__rel">${i ? "" : "Arranque del contrato · "}${esc(relativo(h.dia))}</div>
          </div>
        </li>`);
    });
    if (iProx === -1 && !hayHitoHoy) filas.push(filaHoy());

    return `${resumen}
      <div class="plazo-avance">
        <div class="plazo-avance__fila">
          <span>Tiempo transcurrido</span>
          <b>${pctT}%</b>
        </div>
        <div class="plazo-avance__barra" aria-hidden="true"><i style="width:${pctT}%"></i></div>
        <div class="plazo-avance__nota">Día ${Math.max(0, hoy - inicio)} de ${total}${
          falta > 0 ? ` · faltan ${enDias(falta)} para ${esc(operacion.label.toLowerCase())}` : falta === 0 ? ` · ${esc(operacion.label.toLowerCase())} hoy` : ` · la fecha de ${esc(operacion.label.toLowerCase())} ya pasó`
        }</div>
      </div>
      <h3 class="tl__titulo">Línea de tiempo</h3>
      <ol class="tl">${filas.join("")}
      </ol>`;
  }

  /** Columnas de la tabla comparativa de la pantalla de proyectos (shared/tabla.js). */
  function columnasTabla() {
    const { formatPct, formatPts } = window.TextUtils;
    const A = window.CarteraAvance;
    const num = (v) => parseNumber(v);
    const dif = (p) => (Number.isFinite(num(p.avanceReal)) && Number.isFinite(num(p.avanceProg)) ? Math.round((num(p.avanceReal) - num(p.avanceProg)) * 100) / 100 : null);
    const fechaDe = (v) => {
      const d = parseDate(String(v ?? ""));
      return d ? d.getTime() : null;
    };
    const fecha = (v) => esc(formatDateShort(parseDate(String(v ?? ""))));
    const pctCol = (id, titulo, campo) => ({ id, titulo, tipo: "num", valor: (p) => num(p[campo]), celda: (p) => `<span class="tablac__pct">${formatPct(num(p[campo]))}</span>` });
    return [
      { id: "proyecto", titulo: "Proyecto", tipo: "texto", nombre: true, valor: (p) => p.nombre, celda: (p) => esc(p.nombre) },
      pctCol("prog", "Programado", "avanceProg"),
      pctCol("real", "Real", "avanceReal"),
      {
        id: "dif",
        titulo: "Diferencia",
        tipo: "num",
        dir: "asc", // primero el mayor atraso
        valor: dif,
        celda: (p) => {
          const d = dif(p);
          return `<span class="tablac__chip tablac__chip--${A.semaforo(d)}">${d > 0 ? "+" : d < 0 ? "−" : ""}${formatPts(Math.abs(d))} pts</span>`;
        },
      },
      pctCol("finProg", "Financiero prog.", "avanfinProg"),
      pctCol("finReal", "Financiero real", "avanfinReal"),
      { id: "tecnologia", titulo: "Tecnología", tipo: "texto", valor: (p) => p.tecnologia || null, celda: (p) => esc(p.tecnologia) },
      { id: "ubicacion", titulo: "Ubicación", tipo: "texto", valor: (p) => p.ubicacion || null, celda: (p) => esc(p.ubicacion) },
      { id: "inicio", titulo: "Inicio", tipo: "num", dir: "asc", valor: (p) => fechaDe(p.plazo_inicio_fecha), celda: (p) => fecha(p.plazo_inicio_fecha) },
      { id: "operacion", titulo: "Operación", tipo: "num", dir: "asc", valor: (p) => fechaDe(p.plazo_operacion_fecha), celda: (p) => fecha(p.plazo_operacion_fecha) },
    ];
  }

  /** Porcentaje redondeado a 2 decimales ("30.764" o "30.764%" -> 30.76). */
  function pct(value) {
    const n = parseNumber(value);
    return n === null ? 0 : Math.round(n * 100) / 100;
  }

  /** Hitos de pago (si no cargan, la ficha dice que no hay y el resto sigue igual). */
  async function cargarHitos() {
    try {
      const res = await fetch(HITOS_FILE_PATH, { cache: "no-store" });
      if (res.ok) hitos = (await res.json()).proyectos || {};
    } catch (err) {
      console.error(err);
    }
  }

  // ------------------------------------------------------------- carga
  async function cargarExcel() {
    // El KML y el historial no dependen de los datos: se piden en paralelo.
    const kmlListo = window.CarteraMap ? window.CarteraMap.cargarKML() : Promise.resolve(false);
    if (window.CarteraCurva) window.CarteraCurva.cargar();
    const hitosListos = cargarHitos();
    try {
      const res = await fetch(DATA_FILE_PATH, { cache: "no-store" });
      if (!res.ok) throw new Error(`No se pudo cargar ${DATA_FILE_PATH} (HTTP ${res.status})`);
      const datos = await res.json();
      proyectos = (datos.proyectos || []).filter((p) => String(p.nombre || "").trim() !== ""); // descarta filas vacías

      if (!proyectos.length) throw new Error("El Excel no tiene proyectos.");
      mostrarFechaDatos(datos.excelModificado ? new Date(datos.excelModificado) : null);
      poblarSelector();
      await Promise.all([kmlListo, hitosListos]);
      // Pantalla previa para elegir el proyecto, o la ficha si la dirección trae ?proyecto= (vista.js).
      window.CarteraVista.instalar({
        titulo: "Cartera CPEL",
        proyectos: () => proyectos,
        abrir: seleccionar,
        cerrar: cerrarTodas,
        tabla: { columnas: columnasTabla(), orden: { col: "dif", dir: "asc" } },
      }).iniciar();
    } catch (err) {
      console.error(err);
      // Copia vieja de la página con scripts nuevos (app instalada): recarga una vez.
      if (window.PWA && window.PWA.recargarSiHayRed()) return;
      document.body.classList.remove("modo-vista", "vista-cargando"); // el mensaje va en la ficha
      $("projectSelect").innerHTML = "<option>Error al cargar datos</option>";
      $("cartera").innerHTML = `<div class="state-msg">No se pudieron cargar los datos. Detalle: ${esc(err.message)}</div>`;
    }
  }

  function poblarSelector() {
    $("projectSelect").innerHTML = proyectos
      .map((p, i) => `<option value="${i}">${esc(p.nombre)}</option>`)
      .join("");
  }

  function mostrarFechaDatos(fecha) {
    const texto = formatDateShort(fecha instanceof Date ? fecha : new Date(fecha));
    $("dataDate").textContent = texto ? `Datos al ${texto}` : "";
    $("dataDate").hidden = !texto;
  }

  // ----------------------------------------------------- enlace directo
  /** Muestra el proyecto i y deja su enlace directo en la dirección. */
  function seleccionar(i) {
    const p = proyectos[i];
    if (!p) return;
    actual = p;
    $("projectSelect").value = String(i);
    mostrarProyecto(p);
    window.CarteraHero.reanimar($("cartera")); // las tarjetas vuelven a entrar al cambiar de proyecto
    const url = new URL(window.location.href);
    url.searchParams.set("proyecto", slugify(p.nombre));
    window.history.replaceState(window.history.state, "", url); // conserva si se llegó desde la pantalla previa
    document.title = `${texto(p.nombre, "Proyecto")} — Cartera CPEL`;
  }

  // ------------------------------------------------------------ render
  function mostrarProyecto(p) {
    // Encabezado
    const img = $("projectImg");
    img.alt = texto(p.nombre, "");
    // Sin foto (o si no carga): fondo con el ícono de su tecnología (hero.js)
    window.CarteraHero.foto(document.querySelector(".hero-card"), img, String(p.imagen || "").trim(), p.tecnologia);
    if (video) video.mostrar(p); // botón de video, solo si el proyecto tiene (video.js)
    $("projectName").textContent = texto(p.nombre, "Sin nombre");
    $("projectLocation").textContent = texto(p.ubicacion, "Sin ubicación");
    const tech = $("projectTech");
    tech.textContent = texto(p.tecnologia, "");
    tech.hidden = !String(p.tecnologia || "").trim();
    document.querySelectorAll("[data-project-name]").forEach((el) => (el.textContent = texto(p.nombre, "")));

    // Avance general: físico (avanceProg/avanceReal) a la izquierda y
    // financiero (avanfinProg/avanfinReal) a la derecha, cada uno con
    // Programado, Real y cambio desde el corte anterior; el semáforo
    // (atraso / al día) solo en el físico (ver avance.js). Sin datos financieros, solo el físico a todo lo ancho.
    const A = window.CarteraAvance;
    const historial = window.CarteraCurva ? window.CarteraCurva.cargar() : null;
    const vigente = () => actual === p;
    const finReal = pct(p.avanfinReal);
    const finProg = pct(p.avanfinProg);
    if (finReal === null && finProg === null) {
      $("generalBody").innerHTML = A.generalHtml(pct(p.avanceReal), pct(p.avanceProg));
      A.pintarSemana($("generalBody"), historial, slugify(p.nombre), vigente);
    } else {
      $("generalBody").innerHTML = `
        <div class="avance-doble">
          <div class="avance-mitad" data-avance="fisico">
            <h3 class="avance-mitad__titulo">Físico</h3>
            ${A.generalHtml(pct(p.avanceReal), pct(p.avanceProg), { compacto: true })}
          </div>
          <div class="avance-mitad" data-avance="financiero">
            <h3 class="avance-mitad__titulo">Financiero</h3>
            ${A.generalHtml(finReal, finProg, { compacto: true, semaforo: false })}
          </div>
        </div>`;
      const mitad = (cual) => $("generalBody").querySelector(`[data-avance="${cual}"]`);
      A.pintarSemana(mitad("fisico"), historial, slugify(p.nombre), vigente);
      A.pintarSemana(mitad("financiero"), historial, slugify(p.nombre), vigente, "finReal");
    }

    // Avances particulares
    $("particularGrid").innerHTML = PARTICULARES.map(
      ([key, label]) => `
        <div class="particular">
          <div class="particular__title">${label}</div>
          ${A.miniHtml(pct(p[`real${key}`]), pct(p[`prog${key}`]), { diferencia: true })}
        </div>`
    ).join("");

    // Hitos de pago: anterior, actual y próximo (ver hitos.js)
    contratoHitos = 0;
    mostrarHitos(p);

    // Información general
    $("devVal").textContent = texto(p.desarrollador);
    $("invVal").textContent = texto(p.inversion);
    $("srcVal").textContent = texto(p.fuenteRecursos);

    // Eventos importantes (texto libre)
    $("eventosVal").innerHTML = textoHtml(p.eventos_importantes) || "<p>Sin eventos registrados para este proyecto.</p>";
    window.Plegable.aplicar($("eventosVal"));

    // Ubicación en el mapa
    if (window.CarteraMap) window.CarteraMap.mostrarProyecto(p);

    // Ficha técnica (según tecnología del proyecto)
    const grupos = fichaParaProyecto(p);
    $("fichaBody").innerHTML = grupos
      ? grupos.map(({ grupo, campos }) => `
      <div class="spec-group">
        <div class="spec-group__title">${grupo}</div>
        <table class="spec"><tbody>
          ${campos.map(([col, label]) => `
            <tr><td class="spec__name">${label}</td><td class="spec__val">${esc(texto(p[col]))}</td></tr>`).join("")}
        </tbody></table>
      </div>`).join("")
      : `<div class="state-msg">No hay una ficha técnica configurada para la tecnología "${esc(texto(p.tecnologia, "sin especificar"))}".</div>`;

    $("plazosBody").innerHTML = plazosHtml(p);
  }

  function mostrarHitos(p) {
    const H = window.CarteraHitos;
    const hoy = H.hoyMexico();
    const datos = hitos[slugify(p.nombre)];
    $("hitosCard").innerHTML = H.tarjeta(datos, hoy);
    $("hitosBody").innerHTML = H.ventana(datos, hoy, contratoHitos);
  }

  // ----------------------------------------------------------- ventanas
  function abrir(id) {
    window.Dialog.open($(id));
    if (id === "sheetCurva" && actual && window.CarteraCurva) window.CarteraCurva.mostrar(actual);
  }

  function cerrarTodas() {
    document.querySelectorAll(".sheet.is-open").forEach((el) => window.Dialog.close(el));
  }

  // ------------------------------------------------------------ eventos
  document.addEventListener("DOMContentLoaded", () => {
    $("projectSelect").addEventListener("change", (e) => {
      seleccionar(Number(e.target.value));
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Botón "PDF" (ver pdf.js).
    if (window.CarteraPdf) window.CarteraPdf.init({ nombre: () => (actual ? actual.nombre : "") });

    // Delegado: "Ver todos los hitos" se vuelve a pintar con cada proyecto.
    document.addEventListener("click", (e) => {
      const abre = e.target.closest("[data-open-sheet]");
      if (abre) return abrir(abre.dataset.openSheet);
      if (e.target.closest("[data-close-sheet]")) return cerrarTodas();
      const pestana = e.target.closest("[data-contrato]");
      if (pestana && actual) {
        contratoHitos = Number(pestana.dataset.contrato);
        mostrarHitos(actual);
        const activa = $("hitosBody").querySelector(`[data-contrato="${contratoHitos}"]`);
        if (activa) activa.focus();
      }
    });

    if (window.CarteraMap) window.CarteraMap.initMap("mapaProyecto");
    if (window.CarteraVideo) video = window.CarteraVideo.instalar({ proyecto: () => actual });

    cargarExcel();
  });
})();
