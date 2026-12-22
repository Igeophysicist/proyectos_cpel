/**
 * fichas.js
 * Lee las hojas FICHA y TRAMITES del Excel de Mixtos: los datos que solo
 * usa la presentación en PowerPoint (scripts/presentacion/). Lo demás
 * (capacidad, estatus, observaciones…) sale de la hoja CAPEX y NO se
 * repite aquí. Funciones puras; se prueban en tests/fichas.test.js.
 *
 *   FICHA     una fila por proyecto: plazas, ruta crítica, superficie,
 *             plazo, longitud de la LT, tipo de trámite ambiental/social, nota.
 *   TRAMITES  una fila por proyecto, trámite y lado (Central / LT): fecha
 *             de inicio, inicio previsto, fecha de obtención y, opcional,
 *             una observación corta.
 *
 * "Proyecto" es el TÍTULO 2 de CAPEX. Las fechas pueden ser de Excel o
 * texto incompleto ("2025", "ene-2027") cuando no se sabe el día.
 *
 * OBSERVACIÓN CORTA: solo se usa si la completa (CAPEX) no cabe en la
 * diapositiva. Se guarda junto con la observación completa de la que
 * salió ("base"): si CAPEX cambia y la corta no, se marca vencida, deja
 * de usarse y se avisa. Así una versión corta vieja nunca tapa un dato nuevo.
 */
const { normalizeText, slugify } = require("../assets/js/shared/text-utils.js");
const Tramites = require("../cartera-mixtos/assets/js/tramites.js");

const HOJA_FICHA = "FICHA";
const HOJA_TRAMITES = "TRAMITES";
const CAMPOS_FICHA = {
  "Plazas": "plazas",
  "Ruta crítica": "ruta",
  "Superficie (ha)": "superficie",
  "Plazo (años)": "plazo",
  "Longitud LT (km)": "longitudLt",
  "Trámite ambiental": "ambiental",
  "Trámite social": "social",
  "Nota": "nota",
};
const CAMPOS_FECHA = { "Fecha de inicio": "inicio", "Inicio previsto": "previsto", "Fecha de obtención": "obtencion" };
const COL_CORTA = "Observación corta";

const texto = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const MES = "(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)";
const FECHA_PARCIAL = new RegExp(`^(${MES}-)?(19|20)\\d\\d$`);

/** Celda de fecha -> "AAAA-MM-DD", texto parcial, "" si está vacía o null si no se entiende. */
function leerFecha(v, XLSX) {
  if (typeof v === "number") {
    // Un año suelto (2025) escrito como número, no como fecha.
    if (Number.isInteger(v) && v >= 1990 && v <= 2100) return String(v);
    const f = XLSX.SSF.parse_date_code(v);
    return f && f.y >= 1990 ? `${f.y}-${String(f.m).padStart(2, "0")}-${String(f.d).padStart(2, "0")}` : null;
  }
  const t = texto(v).toLowerCase();
  if (!t || t === "-" || t === "–") return "";
  const m = /^(\d{1,2})\/(\d{1,2})\/((?:19|20)\d\d)$/.exec(t);
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[1] ? d.toISOString().slice(0, 10) : null;
  }
  return FECHA_PARCIAL.test(t) ? t : null;
}

const filas = (hoja, XLSX) =>
  XLSX.utils.sheet_to_json(hoja, { defval: "", raw: true, blankrows: true }).map((r) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim(), v]))
  );
const encabezados = (hoja, XLSX) => (XLSX.utils.sheet_to_json(hoja, { header: 1, defval: "" })[0] || []).map((h) => String(h).trim());

/**
 * @param wb         libro abierto con SheetJS
 * @param proyectos  filas publicadas de CAPEX
 * @param previo     fichas.json anterior (o null)
 * @returns { errors, warnings, datos } — datos = null si no están las hojas
 */
function leerFichas(wb, XLSX, proyectos, previo) {
  const errors = [];
  const warnings = [];
  const faltan = [HOJA_FICHA, HOJA_TRAMITES].filter((h) => !wb.SheetNames.includes(h));
  if (faltan.length) {
    warnings.push(
      `Falta la hoja ${faltan.join(" y ")} en el Excel: la presentación en PowerPoint sigue con las fechas, plazas y rutas críticas ` +
        "anteriores. Parte del Excel del repositorio, que sí las trae."
    );
    return { errors, warnings, datos: null };
  }
  const porClave = new Map(proyectos.map((p) => [normalizeText(p["TÍTULO 2"]), p]));
  const buscar = (nombre, donde) => {
    const p = porClave.get(normalizeText(nombre));
    if (!p) errors.push(`${donde}, columna Proyecto: "${nombre}" no está en CAPEX (debe ser igual a TÍTULO 2).`);
    return p;
  };
  const revisarEncabezados = (hoja, columnas) => {
    const hay = new Set(encabezados(wb.Sheets[hoja], XLSX));
    const sin = columnas.filter((c) => !hay.has(c));
    sin.forEach((c) => errors.push(`Hoja ${hoja}: falta la columna "${c}" en la fila 1 (¿se renombró o se borró?).`));
    return !sin.length;
  };

  const salida = {};
  if (revisarEncabezados(HOJA_FICHA, ["Proyecto", ...Object.keys(CAMPOS_FICHA)])) {
    filas(wb.Sheets[HOJA_FICHA], XLSX).forEach((r, i) => {
      const nombre = texto(r["Proyecto"]);
      if (!nombre) return;
      const donde = `Hoja ${HOJA_FICHA}, fila ${i + 2}`;
      const p = buscar(nombre, donde);
      if (!p) return;
      const id = slugify(p["TÍTULO 2"]);
      if (salida[id]) return void errors.push(`${donde}: "${nombre}" está repetido.`);
      salida[id] = { proyecto: p["TÍTULO 2"], tramites: {} };
      Object.entries(CAMPOS_FICHA).forEach(([col, campo]) => {
        const v = r[col];
        salida[id][campo] = typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : texto(v);
      });
    });
  }

  if (revisarEncabezados(HOJA_TRAMITES, ["Proyecto", "Trámite", "Lado", ...Object.keys(CAMPOS_FECHA), COL_CORTA])) {
    filas(wb.Sheets[HOJA_TRAMITES], XLSX).forEach((r, i) => {
      const nombre = texto(r["Proyecto"]);
      if (!nombre) return;
      const donde = `Hoja ${HOJA_TRAMITES}, fila ${i + 2}`;
      const p = buscar(nombre, donde);
      if (!p) return;
      const ficha = salida[slugify(p["TÍTULO 2"])];
      if (!ficha) return; // ya se avisa abajo: falta en FICHA
      const t = Tramites.TRAMITES.find((x) => normalizeText(x.nombre) === normalizeText(r["Trámite"]));
      if (!t) return void errors.push(`${donde} (${nombre}): el trámite "${texto(r["Trámite"])}" no existe.`);
      const lado = normalizeText(r["Lado"]);
      const col = t.parque === t.lt ? t.parque : lado === "CENTRAL" ? t.parque : lado === "LT" ? t.lt : null;
      if (!col) return void errors.push(`${donde} (${nombre}, ${t.nombre}): Lado debe decir "Central" o "LT".`);
      if (ficha.tramites[col]) return void errors.push(`${donde} (${nombre}, ${t.nombre}, ${texto(r["Lado"])}): está repetido.`);
      const x = (ficha.tramites[col] = {});
      Object.entries(CAMPOS_FECHA).forEach(([c, campo]) => {
        const f = leerFecha(r[c], XLSX);
        if (f === null) errors.push(`${donde} (${nombre}, ${t.nombre}), columna ${c}: "${texto(r[c])}" no es una fecha (usa dd/mm/aaaa, "ene-2027" o "2025").`);
        else if (f) x[campo] = f;
      });
      if (x.inicio && x.obtencion && x.inicio.length === 10 && x.obtencion.length === 10 && x.obtencion < x.inicio) {
        warnings.push(`${donde} (${nombre}, ${t.nombre}): la fecha de obtención es anterior a la de inicio.`);
      }
      const estatus = texto(p[Tramites.colEstatus(col)]);
      const listo = /^(liberad|concluid)/i.test(estatus);
      if (x.obtencion && !listo) warnings.push(`${nombre}, ${t.nombre} (${texto(r["Lado"])}): tiene fecha de obtención, pero en CAPEX está "${estatus}".`);
      if (listo && !x.obtencion && t.id !== "di" && t.id !== "int") warnings.push(`${nombre}, ${t.nombre} (${texto(r["Lado"])}): está "${estatus}" en CAPEX, pero no tiene fecha de obtención.`);
      const corta = texto(r[COL_CORTA]);
      if (corta) {
        const obs = texto(p[Tramites.colObs(col)]);
        const antes = previo && previo.fichas && previo.fichas[slugify(p["TÍTULO 2"])];
        const ant = antes && antes.tramites[col] && antes.tramites[col].corta;
        x.corta = { texto: corta, base: ant && ant.texto === corta ? ant.base : obs };
        if (x.corta.base !== obs) {
          x.corta.vencida = true;
          warnings.push(`${nombre}, ${t.nombre} (${texto(r["Lado"])}): la observación cambió en CAPEX y la "Observación corta" no; se deja de usar hasta que la actualices.`);
        }
      }
    });
  }
  proyectos
    .filter((p) => !salida[slugify(p["TÍTULO 2"])])
    .forEach((p) => warnings.push(`"${p["TÍTULO 2"]}" no tiene fila en la hoja ${HOJA_FICHA}: su diapositiva saldrá con "Sin dato".`));
  return { errors, warnings, datos: errors.length ? null : { fichas: salida } };
}

module.exports = { leerFichas, leerFecha, HOJA_FICHA, HOJA_TRAMITES, CAMPOS_FICHA, CAMPOS_FECHA, COL_CORTA };
