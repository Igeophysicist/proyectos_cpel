/**
 * anteproyectos.js
 * Lee el Excel de Cartera Anteproyectos
 * (cartera-anteproyectos/data/datos_anteproyectos.xlsx) y lo convierte en
 * los datos de la página (data/anteproyectos.json). Lo usa
 * scripts/build-data.js; las funciones son puras (reciben el libro ya
 * abierto con SheetJS) y se prueban en tests/anteproyectos.test.js.
 *
 * HOJAS (los campos pueden aumentar o disminuir sin tocar el código):
 *   PRES   Presentación: No., Proyecto, Tecnología, Ubicación, Imagen y
 *          Nivel de estudio (va sobre la foto con su color; ver
 *          niveles-estudio.js); columnas extra se muestran
 *          como datos adicionales.
 *   DESC   Descripción técnica: No., Proyecto, Descripción (texto).
 *   RTA    Red de Transmisión Propuesta: fila de grupos ("Especificaciones
 *          del sistema", "Justificación de la ruta", "Componentes", "Punto
 *          de Interconexión (POI)"...), fila de encabezados (con "No." y
 *          "Proyecto", o con "No." en la fila de grupos) y, debajo, las
 *          filas de cada proyecto. Una fila pertenece al proyecto cuyo No.
 *          la cubre (celda combinada o escrita solo en su primera fila).
 *          Los componentes ocupan una fila cada uno.
 *   FICHA_<TIPO>  Ficha técnica: No., Proyecto y una columna por dato.
 *   AVAN_<TIPO>   Avance: No., Proyecto, Tipo de avance (Real /
 *          Programado), GENERAL, "1. …", "1.1 …", "2. …"… y notas
 *          ("NOTA TOTAL", "NOTA (1.2)"). Se muestran tal cual, sin recalcular.
 *          Puede tener varias tablas, una debajo de otra (cada una con su
 *          fila de encabezados que empieza con "No."), cuando los
 *          proyectos de la misma tecnología tienen ponderados distintos:
 *          cada proyecto usa los encabezados de la tabla en la que está.
 *   PLAZOS (opcional) No., Proyecto, Etapa, Plazos y Fechas: tres filas
 *          por etapa (Total "6 meses", Inicio y Final "julio 2026").
 *          Las etapas y su número salen de la hoja.
 *   TIPOS  (opcional) Tecnología | Sufijo, para tecnologías nuevas.
 *   CALENDARIO (opcional) Calendario de eventos (botón "Calendario SDEP"):
 *          Proyectos | No. | Hito | Fecha | Periodo | Tipo. "Proyectos" es
 *          el No. de PRES de cada proyecto al que aplica, separados por coma
 *          ("6, 7"); Fecha dd/mm/aaaa; Periodo agrupa los hitos (p. ej.
 *          "Diciembre 2026"; vacío = mes y año de la fecha); Tipo opcional:
 *          "Clave" (dorado) u "Obra" (rojo).
 *
 * <TIPO> sale de la tecnología de PRES: Fotovoltaico -> FOTOV, Termosolar
 * -> TERSOL, Eólico -> EO, Equipamiento Hidroeléctrico -> EQUIHIDRO,
 * Hidroeléctrico -> HIDRO, Proyecto de Acumulación de Energía por Bombeo
 * -> PAEB (o lo que diga la hoja TIPOS).
 *
 * Los proyectos se relacionan entre hojas por el No. (y si falta, por el
 * nombre). Se limpian los caracteres invisibles que deja copiar desde
 * PowerPoint y los asteriscos de notas al pie en los encabezados.
 */
const { normalizeText, parseNumber, slugify, parseDate } = require("../assets/js/shared/text-utils.js");
const { nivelDe, NIVELES } = require("./niveles-estudio.js");

// Tecnología (texto de PRES) -> sufijo de sus hojas. El orden importa:
// "Equipamiento Hidroeléctrico" antes que "Hidroeléctrico".
const TIPOS_BASE = [
  [/ACUMULACION.*BOMBEO|\bPAEB\b/, "PAEB"],
  [/EQUIPAMIENTO.*HIDRO/, "EQUIHIDRO"],
  [/HIDRO/, "HIDRO"],
  [/FOTOVOLT/, "FOTOV"],
  [/TERMOSOL|SOLAR TERM/, "TERSOL"],
  [/EOLIC/, "EO"],
];

// Erratas conocidas en encabezados.
const ERRATAS = { COMPONETES: "Componentes" };

/** Índice de columna (0) -> letra de Excel ("A", …, "Z", "AA"). */
function colExcel(c) {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const vacio = (v) => v === null || v === undefined || String(v).trim() === "";

/** Texto limpio: sin invisibles, espacios simples por línea, párrafos separados por una línea en blanco. */
function limpiar(v) {
  if (vacio(v)) return "";
  return String(v)
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Encabezado limpio: sin asteriscos de nota al pie y con erratas corregidas. */
function encabezado(v) {
  const t = limpiar(v).replace(/\s*\*+\s*$/, "").replace(/\s+/g, " ");
  return ERRATAS[normalizeText(t)] || t;
}

/** Hoja -> filas de texto (tal como se ven en Excel) y función para leer celdas combinadas. */
function tabla(ws, XLSX) {
  if (!ws || !ws["!ref"]) return { filas: [], valor: () => "" };
  const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", blankrows: true });
  const merges = ws["!merges"] || [];
  // Valor de una celda; si está dentro de una combinación, el de su esquina superior izquierda.
  const valor = (r, c) => {
    const m = merges.find((g) => r >= g.s.r && r <= g.e.r && c >= g.s.c && c <= g.e.c);
    const f = m ? filas[m.s.r] : filas[r];
    return f ? f[m ? m.s.c : c] ?? "" : "";
  };
  return { filas, valor };
}

/** Sufijo de hojas de una tecnología, o null. */
function sufijoDe(tecnologia, tipos = []) {
  const t = normalizeText(tecnologia);
  if (!t) return null;
  const propio = tipos.find((x) => normalizeText(x.tecnologia) === t);
  if (propio) return propio.sufijo;
  const directo = [...tipos.map((x) => x.sufijo), ...TIPOS_BASE.map(([, s]) => s)].find((s) => normalizeText(s) === t);
  if (directo) return directo;
  const base = TIPOS_BASE.find(([re]) => re.test(t));
  return base ? base[1] : null;
}

/**
 * Filas de datos de una hoja con encabezados en la fila "fila" (índice) y
 * No./Proyecto en las columnas A y B. Las filas sin No. pertenecen al
 * proyecto anterior (celdas combinadas o escritas solo una vez).
 */
function filasPorProyecto(t, desde) {
  const out = [];
  let no = "";
  let nombre = "";
  for (let r = desde; r < t.filas.length; r++) {
    const fila = t.filas[r] || [];
    if (!fila.some((v) => !vacio(v))) continue;
    const a = limpiar(t.valor(r, 0));
    const b = limpiar(t.valor(r, 1));
    if (a || b) {
      no = a;
      nombre = b;
    }
    if (!no && !nombre) continue;
    out.push({ r, no, nombre, fila: fila.map(limpiar) });
  }
  return out;
}

const pct = (v) => {
  if (vacio(v)) return null;
  const n = parseNumber(v);
  return n === null ? null : Math.round(n * 100) / 100;
};

/** Avance: { general, grupos: [{ clave, titulo, real, prog, nota, items: [...] }], programadoPendiente }. */
function leerAvance(t, filas, donde, errors, filaEnc = 0) {
  const enc = (t.filas[filaEnc] || []).map(encabezado);
  const vistas = new Map(); // clave -> columna, para avisar de números repetidos
  const columnas = [];
  const notas = {};
  enc.forEach((h, c) => {
    if (c < 2 || !h) return;
    const n = normalizeText(h);
    if (/^TIPO DE AVANCE/.test(n)) return;
    // Sobre el encabezado original: normalizeText quitaría el punto de "1.2".
    const nota = /^notas?\b\s*(.*)$/i.exec(h.trim());
    if (nota) {
      const num = /(\d+(?:\.\d+)*)/.exec(nota[1]);
      const clave = num ? num[1] : "general";
      notas[c] = clave;
      return;
    }
    const num = /^(\d+(?:\.\d+)*)\.?\s+(.+)$/.exec(h.trim());
    if (num && vistas.has(num[1])) {
      // Excel convierte "1.10" en "1.1": se mezclarían dos avances distintos.
      errors.push(
        `${donde}, fila ${filaEnc + 1}: el número ${num[1]} se repite (columnas ${colExcel(vistas.get(num[1]))} y ${colExcel(c)}). ` +
          'Si es 1.10, escríbelo con apóstrofo al inicio (\'1.10) para que Excel no lo cambie a 1.1.'
      );
      return;
    }
    if (num) vistas.set(num[1], c);
    if (/^GENERAL/.test(n)) columnas.push({ c, clave: "general", titulo: "General" });
    else if (num) columnas.push({ c, clave: num[1], titulo: num[2].trim() });
    else columnas.push({ c, clave: h, titulo: h });
  });
  const colTipo = enc.findIndex((h) => /^TIPO DE AVANCE/.test(normalizeText(h)));

  const valores = {};
  const notasTexto = {};
  filas.forEach(({ r, fila }) => {
    const tipo = normalizeText(colTipo >= 0 ? fila[colTipo] : "");
    const lado = /PROG/.test(tipo) ? "prog" : /REAL/.test(tipo) ? "real" : null;
    if (lado) {
      columnas.forEach(({ c, clave }) => {
        const v = fila[c];
        const n = pct(v);
        if (!vacio(v) && n === null) errors.push(`${donde}, fila ${r + 1}: "${v}" no es un porcentaje.`);
        else if (n !== null && (n < 0 || n > 100)) errors.push(`${donde}, fila ${r + 1}: ${v} está fuera de 0–100.`);
        (valores[clave] ??= {})[lado] = n;
      });
    } else if (fila.some((v, c) => c > 1 && !vacio(v) && !notas[c])) {
      errors.push(`${donde}, fila ${r + 1}: el tipo de avance debe ser "Real" o "Programado".`);
    }
    Object.entries(notas).forEach(([c, clave]) => {
      if (fila[c] && !notasTexto[clave]) notasTexto[clave] = fila[c];
    });
  });

  const nodo = ({ clave, titulo }) => ({
    clave,
    titulo,
    real: valores[clave] ? valores[clave].real ?? null : null,
    prog: valores[clave] ? valores[clave].prog ?? null : null,
    ...(notasTexto[clave] ? { nota: notasTexto[clave] } : {}),
  });
  const general = columnas.find((x) => x.clave === "general");
  const grupos = [];
  columnas
    .filter((x) => x.clave !== "general")
    .forEach((x) => {
      const padre = x.clave.includes(".") ? x.clave.split(".").slice(0, -1).join(".") : null;
      const grupo = padre && grupos.find((g) => g.clave === padre);
      if (grupo) grupo.items.push(nodo(x));
      else grupos.push({ ...nodo(x), items: [] });
    });
  const todos = [general && nodo(general), ...grupos.flatMap((g) => [g, ...g.items])].filter(Boolean);
  return {
    general: general ? nodo(general) : null,
    grupos,
    // Sin programa capturado (todo vacío o en 0): la página muestra solo el Real.
    programadoPendiente: todos.every((x) => !x.prog),
  };
}

/** RTA de cada proyecto (por No.). */
function leerRta(t, errors) {
  const filaNo = t.filas.findIndex((f) => /^NO\b/.test(normalizeText((f || [])[0])));
  if (filaNo < 0) {
    errors.push('Hoja "RTA": no se encontró la fila de encabezados (la que empieza con "No.").');
    return { titulo: "", porNo: {} };
  }
  const ancho = Math.max(...t.filas.map((f) => (f || []).length));
  // Dos acomodos válidos:
  //  a) "No." en la fila de grupos y los encabezados debajo;
  //  b) grupos en una fila ("Identificadores", "Especificaciones del
  //     sistema"...) y debajo "No.", "Proyecto" y los encabezados.
  const conDatos = (r) => (t.filas[r] || []).slice(2).filter((v) => !vacio(v)).length;
  const gruposArriba = filaNo > 0 && conDatos(filaNo - 1) > 0 && conDatos(filaNo) >= 3;
  const filaGrupos = gruposArriba ? filaNo - 1 : filaNo;
  const filaEnc = gruposArriba ? filaNo : filaNo + 1;
  const titulo = encabezado((t.filas.slice(0, filaGrupos).flat().find((v) => !vacio(v))) || "");
  // Grupo de cada columna (celdas combinadas en la fila de grupos).
  const grupos = [];
  for (let c = 2; c < ancho; c++) {
    const g = encabezado(t.valor(filaGrupos, c));
    const h = encabezado((t.filas[filaEnc] || [])[c]);
    if (!g && !h) continue;
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.titulo === g) ultimo.cols.push({ c, h });
    else grupos.push({ titulo: g, cols: [{ c, h }] });
  }
  const tipoDe = (titulo) => {
    const n = normalizeText(titulo);
    if (/ESPECIFICACION/.test(n)) return "especificaciones";
    if (/JUSTIFICACION/.test(n)) return "justificacion";
    if (/COMPONENTE/.test(n)) return "componentes";
    if (/INTERCONEXION|POI/.test(n)) return "poi";
    return "otro";
  };
  // Las filas de cada proyecto empiezan en la de encabezados si ahí está su No. (combinado hacia abajo).
  const filas = filasPorProyecto(t, filaEnc).filter((f) => f.r > filaEnc);
  const porNo = {};
  filas.forEach(({ no, nombre, fila }) => {
    const clave = no || slugify(nombre);
    const p = (porNo[clave] ??= {
      nombre,
      secciones: grupos.map((g) => ({ tipo: tipoDe(g.titulo), titulo: g.titulo, columnas: g.cols.map((x) => x.h), filas: [] })),
    });
    grupos.forEach((g, i) => {
      const valores = g.cols.map((x) => fila[x.c] || "");
      if (valores.some(Boolean)) p.secciones[i].filas.push(valores);
    });
  });
  // Componentes: una fila cada uno; las demás secciones usan su primera fila (pares campo/valor).
  Object.values(porNo).forEach((p) => {
    p.secciones = p.secciones
      .filter((s) => s.filas.length)
      .map((s) =>
        s.tipo === "componentes"
          ? s
          : { tipo: s.tipo, titulo: s.titulo, campos: s.columnas.map((campo, k) => ({ campo, valor: s.filas[0][k] || "" })).filter((x) => x.campo || x.valor) }
      );
  });
  return { titulo, porNo };
}

/** Ficha técnica: [{ campo, valor }] de cada proyecto (por No.). */
function leerFicha(t) {
  const enc = (t.filas[0] || []).map(encabezado);
  const porNo = {};
  filasPorProyecto(t, 1).forEach(({ no, nombre, fila }) => {
    porNo[no || slugify(nombre)] ??= enc.map((campo, c) => ({ campo, valor: fila[c] || "" })).filter((x, c) => c > 1 && x.campo);
  });
  return porNo;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "febrero 2026" (o "feb 2026", "sept. 2026") -> "2026-02"; null si no se entiende. */
function mesAnio(v) {
  const m = /^([a-z]+)\.?\s*(?:de\s+|del\s+)?(\d{4})$/.exec(normalizeText(v).toLowerCase().replace(/\s+/g, " ").trim());
  if (!m) return null;
  const i = MESES.findIndex((x) => x === m[1] || (m[1].length >= 3 && x.startsWith(m[1])));
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, "0")}`;
}

/**
 * Plazos (hoja PLAZOS): No., Proyecto, Etapa, Plazos (Total / Inicio /
 * Final) y Fechas. Cada etapa ocupa tres filas (celdas combinadas en
 * No., Proyecto y Etapa). Devuelve { porNo: { clave: [{ etapa, total,
 * inicio: "AAAA-MM", fin: "AAAA-MM" }] } }.
 */
function leerPlazos(t, errors) {
  const donde = 'Hoja "PLAZOS"';
  const enc = (t.filas[0] || []).map((h) => normalizeText(encabezado(h)));
  const col = (re, def) => {
    const c = enc.findIndex((h) => re.test(h));
    return c < 0 ? def : c;
  };
  const cEtapa = col(/^ETAPA/, 2);
  const cTipo = col(/^PLAZO/, 3);
  const cFecha = col(/^FECHA/, 4);
  const porNo = {};
  filasPorProyecto(t, 1).forEach(({ r, no, nombre, fila }) => {
    const etapa = limpiar(t.valor(r, cEtapa));
    const tipo = normalizeText(fila[cTipo]);
    const valor = fila[cFecha] || "";
    if (!etapa) return errors.push(`${donde}, fila ${r + 1} (${nombre}): falta el nombre de la etapa.`);
    const lista = (porNo[no || slugify(nombre)] ??= []);
    let e = lista.find((x) => x.etapa === etapa);
    if (!e) lista.push((e = { etapa, total: "", inicio: null, fin: null }));
    if (/^TOTAL/.test(tipo)) {
      // "1mes" -> "1 mes"
      e.total = valor.replace(/^(\d+(?:[.,]\d+)?)\s*(mes(?:es)?)$/i, "$1 $2");
    } else if (/^INICIO|^FINAL|^FIN\b/.test(tipo)) {
      const ym = mesAnio(valor);
      if (!ym) errors.push(`${donde}, fila ${r + 1} (${nombre}, ${etapa}): "${valor}" no es un mes válido; escríbelo como "febrero 2026".`);
      else if (/^INICIO/.test(tipo)) e.inicio = ym;
      else e.fin = ym;
    } else if (!vacio(fila[cTipo])) {
      errors.push(`${donde}, fila ${r + 1} (${nombre}): "${fila[cTipo]}" debe ser "Total", "Inicio" o "Final".`);
    }
  });
  Object.values(porNo).forEach((lista) =>
    lista.forEach((e) => {
      if (!e.inicio || !e.fin) errors.push(`${donde}: a la etapa "${e.etapa}" le falta la fecha de ${e.inicio ? "final" : "inicio"}.`);
      else if (e.fin < e.inicio) errors.push(`${donde}: en la etapa "${e.etapa}" la fecha final es anterior a la de inicio.`);
    })
  );
  return { porNo };
}

/**
 * Calendario de eventos (hoja CALENDARIO, opcional). Devuelve { porNo: {
 * "6": [{ n, hito, fecha: "AAAA-MM-DD", periodo, tipo }] } }, ordenado por
 * fecha (y por No. dentro del mismo día).
 */
function leerCalendario(t, errors) {
  const donde = 'Hoja "CALENDARIO"';
  const enc = (t.filas[0] || []).map((h) => normalizeText(encabezado(h)));
  const col = (re) => enc.findIndex((h) => re.test(h));
  const cProy = col(/^PROYECTO/);
  const cNo = col(/^NO\b|^NUM/);
  const cHito = col(/^HITO|^EVENTO/);
  const cFecha = col(/^FECHA/);
  const cPeriodo = col(/^PERIODO|^GRUPO|^ETAPA/);
  const cTipo = col(/^TIPO/);
  const faltan = [
    [cProy, "Proyectos"],
    [cHito, "Hito"],
    [cFecha, "Fecha"],
  ].filter(([c]) => c < 0);
  if (faltan.length) {
    errors.push(`${donde}: falta la columna ${faltan.map(([, n]) => `"${n}"`).join(", ")}.`);
    return { porNo: {} };
  }
  const MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const porNo = {};
  for (let r = 1; r < t.filas.length; r++) {
    const fila = (t.filas[r] || []).map(limpiar);
    if (!fila.some((v) => !vacio(v))) continue;
    const hito = fila[cHito];
    const proys = String(fila[cProy] || "").split(/[,;y]+/).map((x) => x.trim()).filter(Boolean);
    if (!hito && vacio(fila[cFecha])) continue; // notas al pie (p. ej. la fuente)
    if (!hito) {
      errors.push(`${donde}, fila ${r + 1}: falta el nombre del hito.`);
      continue;
    }
    if (!proys.length) {
      errors.push(`${donde}, fila ${r + 1} (${hito}): falta el No. de los proyectos a los que aplica.`);
      continue;
    }
    const d = parseDate(fila[cFecha]);
    if (!d) {
      errors.push(`${donde}, fila ${r + 1} (${hito}): "${fila[cFecha]}" no es una fecha válida; escríbela como 21/12/2026.`);
      continue;
    }
    const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const tipoTxt = normalizeText(cTipo >= 0 ? fila[cTipo] : "");
    const tipo = /^CLAVE/.test(tipoTxt) ? "clave" : /^OBRA/.test(tipoTxt) ? "obra" : "";
    if (tipoTxt && !tipo) errors.push(`${donde}, fila ${r + 1} (${hito}): el tipo "${fila[cTipo]}" debe ser "Clave", "Obra" o quedar vacío.`);
    const periodo = (cPeriodo >= 0 && fila[cPeriodo]) || `${MES[d.getMonth()]} ${d.getFullYear()}`;
    const n = cNo >= 0 ? parseNumber(fila[cNo]) : null;
    proys.forEach((no) => (porNo[no] ??= []).push({ n, hito, fecha, periodo, tipo }));
  }
  Object.values(porNo).forEach((l) => l.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.n ?? 0) - (b.n ?? 0)));
  return { porNo };
}

/**
 * Lee el libro completo. kml = nombres de los Placemark (para avisar si
 * un proyecto no sale en el mapa); existe(ruta) comprueba imágenes.
 * Devuelve { errors, warnings, titulo, proyectos: [...] }.
 */
function leerAnteproyectos(wb, XLSX, { kml = [], existe = () => true } = {}) {
  const errors = [];
  const warnings = [];
  const hoja = (n) => wb.Sheets[wb.SheetNames.find((s) => normalizeText(s) === normalizeText(n))];

  const pres = tabla(hoja("PRES"), XLSX);
  if (!pres.filas.length) return { errors: ['Falta la hoja "PRES" (presentación de los proyectos).'], warnings, proyectos: [] };
  const encPres = (pres.filas[0] || []).map(encabezado);
  const col = (re) => encPres.findIndex((h) => re.test(normalizeText(h)));
  const cNo = col(/^NO\b|^NUM/);
  const cNombre = col(/^PROYECTO|^NOMBRE/);
  const cTec = col(/^TECNOLOGIA|^TIPO/);
  const cUbi = col(/^UBICACION/);
  const cImg = col(/^IMAGEN|^FOTO/);
  const cNivel = col(/^NIVEL/); // "Nivel de estudio": va sobre la foto
  [
    [cNo, "No."],
    [cNombre, "Proyecto"],
    [cTec, "Tecnología"],
  ].forEach(([c, n]) => c < 0 && errors.push(`Hoja "PRES": falta la columna "${n}".`));
  if (errors.length) return { errors, warnings, proyectos: [] };

  const tipos = filasPorProyecto(tabla(hoja("TIPOS"), XLSX), 1)
    .map(({ no, nombre }) => ({ tecnologia: no, sufijo: normalizeText(nombre).replace(/\s+/g, "") }))
    .filter((x) => x.tecnologia && x.sufijo);
  const desc = tabla(hoja("DESC"), XLSX);
  const encDesc = (desc.filas[0] || []).map(encabezado);
  const cDesc = Math.max(2, encDesc.findIndex((h) => /^DESCRIPCION/.test(normalizeText(h))));
  const descripciones = {};
  filasPorProyecto(desc, 1).forEach(({ no, nombre, fila }) => (descripciones[no || slugify(nombre)] ??= fila[cDesc] || ""));
  const rta = tabla(hoja("RTA"), XLSX).filas.length ? leerRta(tabla(hoja("RTA"), XLSX), errors) : { titulo: "", porNo: {} };
  const tPlazos = tabla(hoja("PLAZOS"), XLSX);
  const plazos = tPlazos.filas.length ? leerPlazos(tPlazos, errors) : null;
  const tCal = tabla(hoja("CALENDARIO"), XLSX);
  const calendario = tCal.filas.length ? leerCalendario(tCal, errors) : null;

  const fichas = {};
  const avances = {};
  const geo = new Set(kml.map(normalizeText));
  const vistos = new Map();
  const proyectos = [];

  filasPorProyecto(pres, 1).forEach(({ r, no, nombre, fila }) => {
    const donde = `Hoja "PRES", fila ${r + 1}`;
    nombre = fila[cNombre];
    no = fila[cNo];
    if (!nombre) return;
    const id = slugify(nombre);
    if (vistos.has(id)) return errors.push(`${donde}: el proyecto "${nombre}" se repite (igual que la fila ${vistos.get(id)}).`);
    vistos.set(id, r + 1);
    const clave = no || id;
    const tecnologia = fila[cTec];
    const tipo = sufijoDe(tecnologia, tipos);
    if (!tipo) {
      errors.push(
        `${donde} (${nombre}): no se reconoce la tecnología "${tecnologia}". Usa Fotovoltaico, Termosolar, Eólico, ` +
          'Equipamiento Hidroeléctrico, Hidroeléctrico o Proyecto de Acumulación de Energía por Bombeo, o agrégala en la hoja "TIPOS" (Tecnología | Sufijo).'
      );
      return;
    }
    if (!fichas[tipo]) fichas[tipo] = leerFicha(tabla(hoja(`FICHA_${tipo}`), XLSX));
    if (!avances[tipo]) {
      const t = tabla(hoja(`AVAN_${tipo}`), XLSX);
      const porNo = {};
      // Filas de encabezados (empiezan con "No."): una por tabla.
      const encabezados = t.filas.map((f, r) => (/^NO\b/.test(normalizeText((f || [])[0])) ? r : -1)).filter((r) => r >= 0);
      const filas = filasPorProyecto(t, 1).filter((f) => !encabezados.includes(f.r));
      [...new Set(filas.map((f) => f.no || slugify(f.nombre)))].forEach((k) => {
        const suyas = filas.filter((f) => (f.no || slugify(f.nombre)) === k);
        // Encabezados de la tabla del proyecto: la fila "No." más cercana arriba.
        const filaEnc = Math.max(0, ...encabezados.filter((r) => r < suyas[0].r));
        porNo[k] = leerAvance(t, suyas, `Hoja "AVAN_${tipo}"`, errors, filaEnc);
      });
      avances[tipo] = porNo;
    }

    let imagen = cImg >= 0 ? fila[cImg] : "";
    if (imagen && !/\.(jpe?g|png)$/i.test(imagen)) {
      warnings.push(`${donde} (${nombre}): la imagen "${imagen}" no es una ruta a JPG o PNG; se muestra sin foto.`);
      imagen = "";
    } else if (imagen && !existe(imagen)) {
      warnings.push(`${donde} (${nombre}): no existe la imagen "${imagen}"; se muestra sin foto.`);
      imagen = "";
    }
    const extras = encPres
      .map((campo, c) => ({ campo, valor: fila[c] || "" }))
      .filter((x, c) => ![cNo, cNombre, cTec, cUbi, cImg, cNivel].includes(c) && x.campo && x.valor);

    const ficha = fichas[tipo][clave] || null;
    const avance = avances[tipo][clave] || null;
    const red = rta.porNo[clave] || null;
    if (descripciones[clave] === undefined) warnings.push(`${nombre}: no tiene fila en la hoja "DESC".`);
    if (!red) warnings.push(`${nombre}: no tiene filas en la hoja "RTA".`);
    if (!ficha) warnings.push(`${nombre}: no tiene fila en la hoja "FICHA_${tipo}".`);
    if (!avance) warnings.push(`${nombre}: no tiene filas en la hoja "AVAN_${tipo}".`);
    const etapas = plazos ? plazos.porNo[clave] || plazos.porNo[id] || null : null;
    // Cada etapa con el número de su nivel de estudio (color en Plazos).
    if (etapas) etapas.forEach((e) => {
      const nv = nivelDe(e.etapa);
      if (nv) e.nivelNum = nv.n;
    });
    const hitosCal = calendario ? calendario.porNo[clave] || null : null;
    if (plazos && !etapas) warnings.push(`${nombre}: no tiene filas en la hoja "PLAZOS".`);
    if (!geo.has(normalizeText(nombre))) warnings.push(`${nombre}: no tiene ubicación en el KML; no aparecerá en el mapa.`);
    // Nivel de estudio: nombre corto y número (color en la página y el portal).
    const textoNivel = cNivel >= 0 ? String(fila[cNivel] || "").trim() : "";
    const nivel = nivelDe(textoNivel);
    if (textoNivel && !nivel) {
      warnings.push(`${nombre}: el nivel de estudio "${textoNivel}" no es uno de: ${NIVELES.map((x) => x.nombre).join(", ")}; se muestra sin color.`);
    }

    proyectos.push({
      no,
      nombre,
      tecnologia,
      tipo,
      ubicacion: cUbi >= 0 ? fila[cUbi] : "",
      ...(nivel ? { nivel: nivel.nombre, nivelNum: nivel.n } : textoNivel ? { nivel: textoNivel } : {}),
      imagen,
      ...(extras.length ? { extras } : {}),
      descripcion: descripciones[clave] || "",
      rta: red ? { titulo: rta.titulo || "Red de Transmisión Propuesta (RTA)", secciones: red.secciones } : null,
      ficha,
      avance,
      ...(etapas ? { plazos: etapas } : {}),
      ...(hitosCal ? { calendario: hitosCal } : {}),
    });
  });
  if (!proyectos.length && !errors.length) errors.push('La hoja "PRES" no tiene proyectos.');
  if (calendario) {
    const nos = new Set(proyectos.map((p) => String(p.no)));
    Object.keys(calendario.porNo)
      .filter((no) => !nos.has(no))
      .forEach((no) => warnings.push(`Hoja "CALENDARIO": el proyecto No. ${no} no está en la hoja "PRES"; sus hitos no se muestran.`));
  }
  return { errors, warnings, proyectos };
}

/** Avance general de cada proyecto para la curva semanal: { slug: { prog, real } }. */
function snapshotAnteproyectos(proyectos) {
  const out = {};
  proyectos.forEach((p) => {
    const g = p.avance && p.avance.general;
    out[slugify(p.nombre)] = {
      prog: g && !p.avance.programadoPendiente ? g.prog : null,
      real: g ? g.real : null,
    };
  });
  return out;
}

module.exports = { leerAnteproyectos, snapshotAnteproyectos, sufijoDe, limpiar, encabezado, mesAnio, leerCalendario };
