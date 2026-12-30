/**
 * reporte.js (Mixtos I)
 * Botón "Reporte": genera el PDF "Estado de trámites y permisos de
 * proyectos Mixtos, primera ronda" con el formato de la pestaña
 * "Proyectos ok" del Excel de Estado de Proyectos.
 *
 *  - Hoja oficio horizontal (1008 x 612 pt), dibujada directamente con
 *    jsPDF (texto y tablas en vector, no una captura de pantalla).
 *  - Solo proyectos de los grupos A y B, de mayor a menor avance de Parque.
 *  - Dos hojas con los mismos proyectos y orden: la 1 con los trámites del
 *    Parque (central) y la 2 con los de la LT y su avance.
 *  - Trámites con el color de su estatus (COLORES_MIXTOS de
 *    tramites.js, los mismos de la ficha).
 *  - Las marcas (*) y (**) ya vienen en el nombre del proyecto (name_BD).
 *
 * Lo que es fijo del formato está aquí: la revisión (REV; para una nueva
 * revisión solo se cambia el número), los títulos y las notas.
 *
 * El reporte se abre primero en el visor de la presentación (presentacion.js),
 * con su botón "Descargar PDF".
 *
 * jsPDF (~360 KB) se descarga solo la primera vez que se genera el reporte.
 *
 * Expone: window.AppReporte.init({ proyectos: () => [...], fecha: Date })
 *         (filas() y textos de celda también en module.exports para pruebas)
 */
(function (global) {
  // tramites.js y grupo.js (en Node, las pruebas los ponen en globalThis).
  const T = () => global.AppTramites;

  const REV = 4;

  const JSPDF = {
    src: "../assets/vendor/jspdf@2.5.2/dist/jspdf.umd.min.js",
    integrity: "sha384-en/ztfPSRkGfME4KIm05joYXynqzUgbsG5nMrj/xEFAHXkeZfO3yMK8QQ+mP7p1/",
  };
  const LOGO = "assets/img/logo-gob-cfe.png"; // logos del Excel (594 x 97 px)

  const GRUPOS = ["A", "B"]; // grupos que entran al reporte

  // Trámites del Parque, en el orden del formato.
  const TRAMITES = [
    { titulo: "Derechos\ninmobiliarios", col: "DI_P", nota: "Tenencia de la tierra" },
    { titulo: "Estudios\nInterconexión", col: "ES_INT", nota: "Estudios de Interconexión" },
    { titulo: "MIA / DTU", col: "A_MIA_P", nota: "Manifestación de Impacto Ambiental" },
    { titulo: "ETJ", col: "A_ETJ_P", nota: "Estudio Técnico Justificativo" },
    { titulo: "MISSE / EVIS", col: "S_MISSE_C", nota: "Manifestación de Impacto Social" },
    { titulo: "Consulta\nIndígena", col: "S_CONS", nota: "Consulta Indígena" },
    { titulo: "PEMEX", col: "PEMEX_C", nota: "Petróleos Mexicanos" },
    { titulo: "INAH", col: "INAH_C", nota: "Instituto Nacional de Antropología e Historia" },
    { titulo: "CONAGUA", col: "CONA_C", nota: "Comisión Nacional del Agua" },
    { titulo: "AFAC", col: "AFAC_C", nota: "Agencia Federal de Aviación Civil" },
  ];

  /** Columna de la LT del mismo trámite (Consulta e Interconexión son una sola para los dos). */
  const colLt = (col) => T().TRAMITES.find((t) => t.parque === col).lt;

  const COLOR_GRUPO = { A: "#00B050", B: "#FFFF00", C: "#FF0000" };
  const GRIS = "#808080";
  const LINEA = "#A6A6A6";

  // ------------------------------------------------------------ datos
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const dos = (n) => String(n).padStart(2, "0");

  /** Date -> "01/03/2027"; sin fecha, el texto del Excel ("SIN DATO"). */
  function fechaCorta(fecha, texto) {
    if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
      return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()}`;
    }
    return String(texto || "").trim();
  }

  /** Date -> "03-dic-26" (fecha del encabezado). */
  function fechaEncabezado(fecha) {
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) return "";
    return `${dos(fecha.getDate())}-${MESES[fecha.getMonth()]}-${String(fecha.getFullYear()).slice(-2)}`;
  }

  const primerNumero = (t) => {
    const m = String(t || "").match(/\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  };
  const sinCeros = (n) => String(Number(n.toFixed(2)));

  /** "80 MW" y "24 MW / 72 MWh" -> "80 MW + 30% BESS". */
  function capacidad(capTexto, bessTexto) {
    const mw = primerNumero(capTexto);
    if (!Number.isFinite(mw)) return String(capTexto || "").trim();
    const bess = primerNumero(bessTexto);
    if (!Number.isFinite(bess) || mw <= 0) return `${sinCeros(mw)} MW`;
    return `${sinCeros(mw)} MW + ${sinCeros((bess / mw) * 100)}% BESS`;
  }

  /** "Los Cabos, Baja California Sur" -> ["Los Cabos", "Baja California Sur"]. */
  function municipioEstado(ubicacion) {
    const t = String(ubicacion || "");
    const i = t.lastIndexOf(",");
    if (i < 0) return [t.trim(), ""];
    return [t.slice(0, i).trim(), t.slice(i + 1).trim()];
  }

  /** Filas del reporte: grupos A y B, de mayor a menor Parque. */
  function filas(proyectos) {
    return proyectos
      .map((p) => ({ p, grupo: p.grupo || global.AppGrupo.grupoPorParque(p.parquePct) || "" }))
      .filter((x) => GRUPOS.includes(x.grupo))
      .sort((a, b) => b.p.parquePct - a.p.parquePct) // sort estable: empates en el orden del Excel
      .map(({ p, grupo }, i) => {
        const raw = p.raw || {};
        const [municipio, estado] = municipioEstado(p.ubicacion);
        return {
          n: i + 1,
          socio: String(p.socio || "").trim(),
          proyecto: String(raw.name_BD || p.nombre || "").trim(),
          municipio,
          estado,
          tipo: String(p.tecnologia || "").trim(),
          capacidad: capacidad(p.capacidad, p.bess),
          inicio: fechaCorta(p.inicioInversionFecha, p.inicioInversion),
          cod: fechaCorta(p.finConstruccionFecha, p.finConstruccion),
          tramites: TRAMITES.map((t) => T().estatusMostrado(raw[T().colEstatus(t.col)], "mixtos")),
          tramitesLt: TRAMITES.map((t) => T().estatusMostrado(raw[T().colEstatus(colLt(t.col))], "mixtos")),
          avanceLt: Number.isFinite(p.ltPct) ? `${p.ltPct.toFixed(2)}%` : "",
          grupo,
        };
      });
  }

  // -------------------------------------------------------------- PDF
  const PAGE = { w: 1008, h: 612, m: 22 };
  // Columnas fijas (pt); los trámites reparten el resto.
  const COLS = [
    { clave: "n", titulo: "", w: 12, alinear: "right" },
    { clave: "socio", titulo: "Socio", w: 74 },
    { clave: "proyecto", titulo: "Proyecto", w: 132 },
    { clave: "municipio", titulo: "Municipio", w: 78 },
    { clave: "estado", titulo: "Estado", w: 58 },
    { clave: "tipo", titulo: "Tipo", w: 40 },
    { clave: "capacidad", titulo: "Capacidad", w: 66, alinear: "center" },
    { clave: "inicio", titulo: "Fecha de Inicio de inversión", w: 38, alinear: "center" },
    { clave: "cod", titulo: "COD", w: 38, alinear: "center" },
  ];
  const ANCHO_GRUPO = 34;
  const SEPARACION_GRUPO = 4;
  const ANCHO_AVANCE = 30; // columna "Avance LT" (solo en la hoja de la LT)
  // Lo que cambia entre las dos hojas.
  const HOJAS = {
    parque: { clave: "tramites", encabezado: "Trámites y Permisos del Parque", titulo: "", avance: 0 },
    lt: { clave: "tramitesLt", encabezado: "Trámites y Permisos de la Línea de Transmisión (LT)", titulo: " (LÍNEA DE TRANSMISIÓN)", avance: ANCHO_AVANCE },
  };

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function dibujante(pdf) {
    const relleno = (x, y, w, h, color, borde) => {
      pdf.setFillColor(...rgb(color));
      if (borde) pdf.setDrawColor(...rgb(borde));
      pdf.rect(x, y, w, h, borde ? "FD" : "F");
    };
    const caja = (x, y, w, h, color = LINEA, grosor = 0.4) => {
      pdf.setDrawColor(...rgb(color));
      pdf.setLineWidth(grosor);
      pdf.rect(x, y, w, h, "S");
    };
    /** Texto en una línea dentro de w: reduce la letra hasta "min" y, si aún no cabe, lo corta con "…". */
    const texto = (t, x, y, w, h, { size = 6, min = 4.6, bold = false, alinear = "left", color = "#000000", pad = 2 } = {}) => {
      let s = String(t ?? "");
      if (!s) return;
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setTextColor(...rgb(color));
      const ancho = w - 2 * pad;
      let tam = size;
      pdf.setFontSize(tam);
      while (pdf.getTextWidth(s) > ancho && tam > min) {
        tam = Math.max(min, tam - 0.2);
        pdf.setFontSize(tam);
      }
      if (pdf.getTextWidth(s) > ancho) {
        while (s.length > 1 && pdf.getTextWidth(s + "…") > ancho) s = s.slice(0, -1);
        s = s.trimEnd() + "…";
      }
      const tx = alinear === "center" ? x + w / 2 : alinear === "right" ? x + w - pad : x + pad;
      pdf.text(s, tx, y + h / 2, { align: alinear, baseline: "middle" });
    };
    /** Texto en varias líneas, centrado en la celda. */
    const parrafo = (t, x, y, w, h, { size = 6.5, bold = true, color = "#FFFFFF", alinear = "center", pad = 2 } = {}) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setTextColor(...rgb(color));
      // Letra más chica si alguna palabra no cabe completa en el ancho.
      const palabras = String(t).split(/\s+/);
      while (size > 4.5 && palabras.some((p) => pdf.setFontSize(size).getTextWidth(p) > w - 2 * pad)) size -= 0.2;
      pdf.setFontSize(size);
      const lineas = pdf.splitTextToSize(String(t), w - 2 * pad);
      const alto = size * 1.15;
      const y0 = y + h / 2 - ((lineas.length - 1) * alto) / 2;
      const tx = alinear === "center" ? x + w / 2 : x + pad;
      lineas.forEach((l, i) => pdf.text(l, tx, y0 + i * alto, { align: alinear, baseline: "middle" }));
    };
    return { relleno, caja, texto, parrafo };
  }

  function encabezado(pdf, d, { x, y, w, logo, fecha, anchoLogo, hoja }) {
    const h = 54;
    const anchoRev = 44;
    const barra = 13;
    // Logos
    if (logo) {
      const lh = 30;
      const lw = (594 / 97) * lh;
      pdf.addImage(logo, "PNG", x + (anchoLogo - lw) / 2, y + (h - lh) / 2, lw, lh);
    }
    // Títulos
    const cx = x + anchoLogo;
    const cw = w - anchoLogo - anchoRev;
    ["COMISIÓN FEDERAL DE ELECTRICIDAD", "COORDINACIÓN DE PROYECTOS DE ENERGÍAS LIMPIAS", "GERENCIA DE CONSTRUCCIÓN"].forEach(
      (t, i) => d.texto(t, cx, y + 4 + i * 11, cw, 11, { size: 8, bold: true, alinear: "center" })
    );
    d.relleno(cx, y + h - barra, cw, barra, GRIS);
    d.texto(`ESTADO DE TRÁMITES Y PERMISOS DE PROYECTOS MIXTOS, PRIMERA RONDA${hoja.titulo}`, cx, y + h - barra, cw, barra, {
      size: 8,
      bold: true,
      alinear: "center",
      color: "#FFFFFF",
    });
    // Revisión y fecha
    const rx = cx + cw;
    d.texto("Rev", rx, y + 4, anchoRev, 11, { size: 6.5, bold: true, alinear: "right" });
    d.texto(String(REV), rx, y + 15, anchoRev, 11, { size: 6.5, bold: true, alinear: "right" });
    d.texto(fecha, rx, y + 26, anchoRev, 11, { size: 6.5, bold: true, alinear: "right" });
    d.relleno(rx, y + h - barra, anchoRev, barra, GRIS);
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.8);
    pdf.line(cx, y, cx, y + h);
    pdf.line(rx, y, rx, y + h - barra);
    d.caja(x, y, w, h, "#000000", 1);
    return h;
  }

  /** Dibuja la tabla; devuelve el alto usado. */
  function tabla(pdf, d, filasReporte, { x, y, w, altoFila, hoja }) {
    const anchoFijo = COLS.reduce((s, c) => s + c.w, 0);
    const anchoTramites = w - anchoFijo - hoja.avance - ANCHO_GRUPO - SEPARACION_GRUPO;
    const anchoTramite = anchoTramites / TRAMITES.length;
    const xGrupo = x + w - ANCHO_GRUPO;
    const h1 = 13;
    const h2 = 18;
    const hEnc = h1 + h2;

    // Encabezados
    let cx = x;
    COLS.forEach((c) => {
      d.relleno(cx, y, c.w, hEnc, GRIS, "#FFFFFF");
      if (c.titulo) d.parrafo(c.titulo, cx, y, c.w, hEnc, { size: c.titulo.length > 12 ? 5.6 : 7 });
      cx += c.w;
    });
    d.relleno(cx, y, anchoTramites, h1, GRIS, "#FFFFFF");
    d.parrafo(hoja.encabezado, cx, y, anchoTramites, h1, { size: 6.5 });
    TRAMITES.forEach((t, i) => {
      const tx = cx + i * anchoTramite;
      d.relleno(tx, y + h1, anchoTramite, h2, GRIS, "#FFFFFF");
      d.parrafo(t.titulo, tx, y + h1, anchoTramite, h2, { size: 5.6 });
    });
    if (hoja.avance) {
      d.relleno(cx + anchoTramites, y, hoja.avance, hEnc, GRIS, "#FFFFFF");
      d.parrafo("Avance LT", cx + anchoTramites, y, hoja.avance, hEnc, { size: 6.2 });
    }
    d.relleno(xGrupo, y, ANCHO_GRUPO, hEnc, GRIS, "#FFFFFF");
    d.parrafo("Grupo de Atención", xGrupo, y, ANCHO_GRUPO, hEnc, { size: 6.2 });

    // Filas
    const tam = Math.min(6, Math.max(4.6, altoFila * 0.48));
    filasReporte.forEach((f, i) => {
      const fy = y + hEnc + i * altoFila;
      let fx = x;
      COLS.forEach((c) => {
        d.caja(fx, fy, c.w, altoFila);
        d.texto(f[c.clave], fx, fy, c.w, altoFila, {
          size: c.clave === "n" ? tam - 1 : tam,
          alinear: c.alinear || "left",
        });
        fx += c.w;
      });
      f[hoja.clave].forEach((e, j) => {
        const tx = fx + j * anchoTramite;
        if (e) d.relleno(tx, fy, anchoTramite, altoFila, e.color);
        d.caja(tx, fy, anchoTramite, altoFila);
        if (e) d.texto(e.nombre, tx, fy, anchoTramite, altoFila, { size: tam, min: 4.3, alinear: "center", pad: 1 });
      });
      if (hoja.avance) {
        const ax = fx + anchoTramites;
        d.caja(ax, fy, hoja.avance, altoFila);
        d.texto(f.avanceLt, ax, fy, hoja.avance, altoFila, { size: tam, bold: true, alinear: "center" });
      }
      d.relleno(xGrupo, fy, ANCHO_GRUPO, altoFila, COLOR_GRUPO[f.grupo] || "#FFFFFF");
      d.caja(xGrupo, fy, ANCHO_GRUPO, altoFila);
      d.texto(f.grupo, xGrupo, fy, ANCHO_GRUPO, altoFila, { size: tam + 0.5, bold: true, alinear: "center" });
    });
    const alto = hEnc + filasReporte.length * altoFila;
    // Marco exterior de la tabla y de la columna de grupo
    d.caja(x, y, anchoFijo + anchoTramites + hoja.avance, alto, "#000000", 1);
    d.caja(xGrupo, y, ANCHO_GRUPO, alto, "#000000", 1);
    return alto;
  }

  const ALTO_NOTAS = 136;

  function notas(pdf, d, { x, y, w }) {
    const barra = 12;
    const linea = 11;
    d.relleno(x, y, w, barra, GRIS);
    d.texto("NOTAS Y SIMBOLOGÍA", x, y, w, barra, { size: 7, bold: true, alinear: "center", color: "#FFFFFF" });
    const top = y + barra;
    const etiqueta = 92;
    const bloque1 = 270;
    const bloque2 = 340;
    const bloque3 = w - bloque1 - bloque2;

    const rotulo = (t, bx, by, bh) => {
      d.relleno(bx, by, etiqueta, bh, GRIS, "#FFFFFF");
      d.parrafo(t, bx, by, etiqueta, bh, { size: 6.5, alinear: "center" });
    };
    const renglones = (lineas, bx, by, bw, { punteado = false } = {}) => {
      lineas.forEach((l, i) => {
        const ly = by + i * linea;
        if (l.color) d.relleno(bx, ly, bw, linea, l.color);
        if (punteado) {
          pdf.setLineDashPattern([0.8, 0.8], 0);
          pdf.setDrawColor(0, 0, 0);
          pdf.setLineWidth(0.3);
          pdf.line(bx, ly + linea, bx + bw, ly + linea);
          pdf.setLineDashPattern([], 0);
        }
        if (l.negrita) {
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(5.8);
          const anchoNegrita = pdf.getTextWidth(l.negrita + " ");
          d.texto(l.negrita, bx, ly, anchoNegrita + 4, linea, { size: 5.8, bold: true, color: l.tinta || "#000000" });
          d.texto(l.t, bx + anchoNegrita, ly, bw - anchoNegrita, linea, { size: 5.8, color: l.tinta || "#000000" });
        } else {
          d.texto(l.t, bx, ly, bw, linea, { size: 5.8, color: l.tinta || "#000000" });
        }
      });
    };

    // Bloque 1: premisas, grupos y marcas
    let by = top;
    rotulo("Premisas y supuestos de análisis", x, by, 3 * linea);
    renglones(
      [{ t: "Se analizan por separado el Parque y la LT" }, { t: "Parque (pondera 80%)" }, { t: "LT (pondera 20%)" }],
      x + etiqueta,
      by,
      bloque1 - etiqueta
    );
    by += 3 * linea;
    rotulo("Código de colores (Grupo)", x, by, 3 * linea);
    renglones(
      [
        { negrita: "Verde:", t: "De un 85.00% a un 100%", color: COLOR_GRUPO.A },
        { negrita: "Amarillo:", t: "De un 76.00% a un 84.99%", color: COLOR_GRUPO.B },
        { negrita: "Rojo:", t: "Menos de 76.00%", color: COLOR_GRUPO.C, tinta: "#FFFFFF" },
      ],
      x + etiqueta,
      by,
      bloque1 - etiqueta
    );
    by += 3 * linea;
    const altoMarcas = ALTO_NOTAS - barra - 6 * linea;
    d.relleno(x, by, etiqueta, altoMarcas, GRIS);
    d.texto("(*)", x, by, etiqueta, linea + 2, { size: 6.5, bold: true, alinear: "right", color: "#FFFFFF" });
    d.texto("(**)", x, by + linea + 2, etiqueta, linea + 2, { size: 6.5, bold: true, alinear: "right", color: "#FFFFFF" });
    d.texto("Proyecto en segunda ronda de Proyectos Mixtos", x + etiqueta, by, bloque1 - etiqueta, linea + 2, { size: 5.8 });
    d.parrafo(
      "Proyecto que no puede ser ingresado al SEN sin que entren obras de refuerzo por un tercero; según CENACE",
      x + etiqueta,
      by + linea + 2,
      bloque1 - etiqueta,
      2 * linea,
      { size: 5.8, bold: false, color: "#000000", alinear: "left" }
    );
    d.caja(x, top, bloque1, ALTO_NOTAS - barra, "#000000", 0.8);

    // Bloque 2: trámites y su peso
    const x2 = x + bloque1;
    rotulo("Trámites y/o Permisos que se incluyen en el presente análisis", x2, top, ALTO_NOTAS - barra);
    const pesos = Object.fromEntries(T().TRAMITES.map((t) => [t.parque, t.peso]));
    renglones(
      TRAMITES.map((t) => ({ t: `${t.nota} (pondera ${pesos[t.col] ?? "?"}%)` })),
      x2 + etiqueta,
      top + 3,
      bloque2 - etiqueta,
      { punteado: true }
    );
    d.caja(x2, top, bloque2, ALTO_NOTAS - barra, "#000000", 0.8);

    // Bloque 3: colores de las celdas
    const x3 = x2 + bloque2;
    const c = T().COLORES_MIXTOS;
    const altoColores = 6 * linea;
    rotulo("Código de colores (CELDAS)", x3, top, altoColores);
    renglones(
      [
        { negrita: "Celdas en color verde claro:", t: "N/A y Liberado = listo a un 100 %", color: c["liberado"] },
        { negrita: "Celdas color rojo:", t: "En elaboración por parte del socio", color: c["en elaboracion"] },
        {
          negrita: "Celdas azules:",
          t: "En actualización, la autoridad pidió al socio información adicional o precisiones",
          color: c["en actualizacion"],
        },
        { negrita: "Celdas amarillas:", t: "En evaluación, en espera de respuesta por la autoridad", color: c["en evaluacion"] },
        { negrita: "Celdas naranjas:", t: "Concluida, Consulta concluida por parte de SENER, en espera de liberación", color: c["concluida"] },
        { negrita: "Celdas grises:", t: "Iniciada, Consulta Iniciada por parte de SENER", color: c["iniciada"] },
      ],
      x3 + etiqueta,
      top,
      bloque3 - etiqueta
    );
    d.caja(x3, top, bloque3, ALTO_NOTAS - barra, "#000000", 0.8);
    d.caja(x, y, w, ALTO_NOTAS, "#000000", 1);
  }

  /** Arma el PDF (jsPDF ya cargado). */
  function crearPdf(jsPDF, filasReporte, { logo, fecha }) {
    const pdf = new jsPDF({ unit: "pt", format: "legal", orientation: "landscape" });
    pdf.setProperties({ title: "Estado de trámites y permisos de proyectos Mixtos, primera ronda" });
    const d = dibujante(pdf);
    const x = PAGE.m;
    const w = PAGE.w - 2 * PAGE.m;
    const anchoLogo = COLS.slice(0, 3).reduce((s, c) => s + c.w, 0);
    const n = Math.max(1, filasReporte.length);
    const hEnc = 31;
    let notasAparte = false;

    [HOJAS.parque, HOJAS.lt].forEach((hoja, i) => {
      if (i) pdf.addPage("legal", "landscape");
      let y = PAGE.m;
      y += encabezado(pdf, d, { x, y, w, logo, fecha: fechaEncabezado(fecha), anchoLogo, hoja });
      y += 8;

      // Alto de fila: el que quepa con las notas en la misma hoja (entre 8 y 13 pt);
      // si son demasiados proyectos, las notas pasan a una hoja aparte, al final.
      const libre = PAGE.h - PAGE.m - y - hEnc - 10 - ALTO_NOTAS;
      let altoFila = Math.min(13, libre / n);
      if (altoFila < 8) {
        notasAparte = true;
        altoFila = Math.min(13, Math.max(7, (PAGE.h - PAGE.m - y - hEnc) / n));
      }
      y += tabla(pdf, d, filasReporte, { x, y, w, altoFila, hoja });
      if (!notasAparte) notas(pdf, d, { x, y: y + 10, w });
    });
    if (notasAparte) {
      pdf.addPage("legal", "landscape");
      notas(pdf, d, { x, y: PAGE.m, w });
    }
    return pdf;
  }

  // ------------------------------------------------------------ página
  let jspdfPromise = null;
  function cargarJsPdf() {
    if (global.jspdf) return Promise.resolve(global.jspdf.jsPDF);
    if (!jspdfPromise) {
      jspdfPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = JSPDF.src;
        s.integrity = JSPDF.integrity;
        s.crossOrigin = "anonymous";
        s.onload = () => resolve(global.jspdf.jsPDF);
        s.onerror = () => reject(new Error("No se pudo cargar " + JSPDF.src));
        document.head.appendChild(s);
      }).catch((err) => {
        jspdfPromise = null; // permite reintentar
        throw err;
      });
    }
    return jspdfPromise;
  }

  async function cargarLogo() {
    try {
      const res = await fetch(LOGO);
      if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => resolve(null);
        fr.readAsDataURL(blob);
      });
    } catch {
      return null; // sin logo el reporte sale igual
    }
  }

  // Dirección del último reporte generado (se libera al generar otro).
  let urlAnterior = null;

  /**
   * Muestra el reporte en el visor de la presentación (presentacion.js), que
   * trae el botón "Descargar PDF" (en celular, el menú de compartir). Sin
   * visor, se descarga directo.
   */
  async function mostrar(file, { titulo = "Estado de trámites y permisos", sub = "Proyectos Mixtos, primera ronda" } = {}) {
    if (urlAnterior) URL.revokeObjectURL(urlAnterior);
    const url = (urlAnterior = URL.createObjectURL(file));
    if (global.MixtosVisor) {
      return global.MixtosVisor.abrir({
        datos: await file.arrayBuffer(),
        url,
        titulo,
        sub,
        nombre: file.name,
        unidad: ["página", "páginas"],
        cargando: "Preparando el reporte…",
      });
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function init({ proyectos, fecha }) {
    // El de la barra superior (computadora) y el de la barra de abajo (celular).
    const botones = Array.from(document.querySelectorAll("[data-reporte]"));
    const generando = (si) =>
      botones.forEach((b) => {
        b.disabled = si;
        b.classList.toggle("is-generando", si); // el ícono se vuelve un círculo girando
        b.querySelector("span:last-child").textContent = si ? "Generando…" : "Reporte";
      });
    const generar = async () => {
      generando(true);
      try {
        const [jsPDF, logo] = await Promise.all([cargarJsPdf(), cargarLogo()]);
        const pdf = crearPdf(jsPDF, filas(proyectos()), { logo, fecha });
        const d = new Date();
        const nombre = `Estado_Tramites_Mixtos_Rev${REV}_${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}.pdf`;
        await mostrar(new File([pdf.output("blob")], nombre, { type: "application/pdf" }));
      } catch (err) {
        console.error(err);
        global.alert("No se pudo generar el reporte. Revisa tu conexión e inténtalo de nuevo.");
      } finally {
        generando(false);
      }
    };
    botones.forEach((b) => {
      b.disabled = false;
      b.addEventListener("click", generar);
    });
  }

  const api = { init, filas, crearPdf, capacidad, municipioEstado, fechaCorta, fechaEncabezado, REV, TRAMITES, cargarJsPdf, cargarLogo, dibujante, rgb, mostrar };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AppReporte = api;
})(typeof window !== "undefined" ? window : globalThis);
