/**
 * modelo.js
 * De los datos publicados (DATOS_MIXTOS.json + fichas.json + KML) a lo que
 * dice cada diapositiva. No sabe nada de PowerPoint ni de posiciones: solo
 * textos, estatus y fechas. Lo que falta se dice ("Sin dato"), no se inventa.
 */
const { normalizeText, slugify, parseDate } = require("../../assets/js/shared/text-utils.js");
const Tramites = require("../../cartera-mixtos/assets/js/tramites.js");
const Prioridad = require("../../cartera-mixtos/assets/js/prioridad.js");

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const VACIO = "–";
const SIN_DATO = "Sin dato";

// Renglones de la tabla, en el orden de la presentación. "corto" = nombre en la línea del tiempo.
const RENGLONES = [
  { id: "di", nombre: "Derechos inmobiliarios", autoridad: "Tenencia de la tierra", corto: "Derechos" },
  { id: "mia", nombre: (f) => (f && f.ambiental) || "MIA", autoridad: "SEMARNAT" },
  { id: "etj", nombre: "ETJ", autoridad: "SEMARNAT" },
  { id: "misse", nombre: (f) => (f && f.social) || "MISSE", autoridad: "SENER" },
  { id: "cons", nombre: "Consulta Indígena", autoridad: "SENER", corto: "Consulta" },
  { id: "inah", nombre: "Salvamento arqueológico", autoridad: "INAH", corto: "INAH" },
  { id: "pemex", nombre: "Cruces", autoridad: "PEMEX", corto: "PEMEX" },
  { id: "conagua", nombre: "Cruces", autoridad: "CONAGUA", corto: "CONAGUA" },
  { id: "afac", nombre: "Factibilidad", autoridad: "AFAC", corto: "AFAC" },
];
// Bloques de la presentación consolidada, en orden.
const GRUPOS = [
  { codigo: "P", titulo: "Proyectos prioritarios" },
  { codigo: "NoP", titulo: "Proyectos no prioritarios" },
  { codigo: "CIMP", titulo: "Proyectos por formalizar contrato" },
  { codigo: "2RDA", titulo: "Proyectos que entrarán en segunda convocatoria de inversión mixta" },
];

const limpio = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const mayuscula = (t) => t.replace(/^[¿¡"“(]*\p{Ll}/u, (x) => x.toUpperCase());
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const esDia = (t) => /^\d{4}-\d\d-\d\d$/.test(t || "");
const comoIso = (v) => {
  const d = parseDate(v);
  return d ? iso(d) : null;
};
/** "2026-09-30" -> "30-sep-26"; "ene-2027" -> "ene-27"; "2025" -> "2025". */
function fechaCorta(t) {
  if (esDia(t)) return `${t.slice(8)}-${MESES[+t.slice(5, 7) - 1]}-${t.slice(2, 4)}`;
  const m = /^([a-z]{3})-\d\d(\d\d)$/.exec(t || "");
  return m ? `${m[1]}-${m[2]}` : t || "";
}
const fechaLarga = (t) => `${+t.slice(8)} de ${MESES_LARGOS[+t.slice(5, 7) - 1]} de ${t.slice(0, 4)}`;

/** Fecha (México) en que se guardó el Excel: es el corte de la presentación. */
const corteDe = (excelModificado) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(excelModificado));

function capacidad(p) {
  const mw = parseFloat(limpio(p["Capacidad"]).replace(/,/g, ""));
  const bess = parseFloat(limpio(p["Almacenamiento (BESS)"]).replace(/,/g, ""));
  const lineas = [limpio(p["Capacidad"]) || SIN_DATO];
  if (mw && bess) lineas.push(`${+((bess / mw) * 100).toFixed(2)}% de BESS`);
  return lineas;
}

/**
 * Fecha de inicio de inversión que se muestra: la de CAPEX; si ya pasó y
 * hay una comprometida posterior al corte, la comprometida.
 */
function inversion(p, corte) {
  const base = comoIso(p["Inicio de Inversión"]);
  const comp = comoIso(p["Inicio de Inversión (Comprometida)"]);
  return base && base <= corte && comp && comp > corte ? comp : base;
}

function lado(p, ficha, t, col) {
  const x = (ficha && ficha.tramites[col]) || {};
  const est = Tramites.estatusMostrado(p[Tramites.colEstatus(col)]);
  let nombre = est ? est.nombre : SIN_DATO;
  const obs = mayuscula(limpio(p[Tramites.colObs(col)]).replace(/^(0|-+)$/, ""));
  const clave = normalizeText(nombre);
  if (clave === "N/A") nombre = "No aplica";
  else if (/^LIBERAD/.test(clave) && /condicionad[oa]/.test(normalizeText(obs).toLowerCase())) nombre += " (condicionado)";
  return {
    col,
    clave,
    estatus: nombre,
    inicio: x.inicio || "",
    previsto: x.inicio ? "" : x.previsto || "",
    obtencion: x.obtencion || "",
    obs: obs || VACIO,
    // Solo si se escribió para la observación actual (ver scripts/fichas.js).
    corta: x.corta && x.corta.base === limpio(p[Tramites.colObs(col)]) ? x.corta.texto : "",
    detalle: "",
  };
}

function renglones(p, ficha) {
  return RENGLONES.map((r) => {
    const t = Tramites.TRAMITES.find((x) => x.id === r.id);
    const nombre = typeof r.nombre === "function" ? r.nombre(ficha) : r.nombre;
    const c = lado(p, ficha, t, t.parque);
    const l = lado(p, ficha, t, t.lt);
    const base = { id: r.id, nombre, corto: r.corto || nombre, autoridad: r.autoridad };
    if (r.id === "di") {
      const f = ficha || {};
      const plazo = f.plazo ? (/^\d/.test(f.plazo) && !/[a-z]{3}/i.test(f.plazo) ? `${f.plazo} años` : f.plazo.charAt(0).toLowerCase() + f.plazo.slice(1)) : "";
      c.detalle = [f.superficie && `${f.superficie} ha`, plazo].filter(Boolean).join(", ");
      l.detalle = f.longitudLt ? `${f.longitudLt} km` : "";
    }
    const iguales = ["clave", "estatus", "inicio", "previsto", "obtencion", "obs", "detalle"].every((k) => c[k] === l[k]);
    const lados = t.parque === t.lt || iguales ? [{ ...c, nombre: "Central y LT" }] : [{ ...c, nombre: "Central" }, { ...l, nombre: "LT" }];
    return { ...base, lados, obsJunta: lados.length === 2 && c.obs === l.obs };
  });
}

/** Hitos con día exacto para la línea del tiempo, agrupados por fecha y tipo. */
function hitos(rs, inv) {
  const m = new Map();
  const poner = (fecha, tipo, etiqueta) => {
    if (!esDia(fecha)) return;
    const k = `${fecha}|${tipo}`;
    if (!m.has(k)) m.set(k, { fecha, tipo, nombres: [] });
    m.get(k).nombres.push(etiqueta);
  };
  rs.forEach((r) =>
    r.lados.forEach((l) => {
      const n = l.nombre === "Central y LT" ? r.corto : `${r.corto} ${l.nombre === "LT" ? "LT" : "C"}`;
      const consulta = r.id === "cons"; // la consulta no se ingresa ni se libera: inicia y concluye
      poner(l.inicio, consulta ? "inicia" : "ingreso", n);
      poner(l.previsto, "previsto", n);
      poner(l.obtencion, consulta ? "concluye" : "obtenido", n);
    })
  );
  const lista = [...m.values()].map((h) => ({
    ...h,
    // "MIA C" y "MIA LT" el mismo día = "MIA"
    nombres: h.nombres.filter((n) => !(/ LT$/.test(n) && h.nombres.includes(n.replace(/ LT$/, " C")))).map((n) => (/ C$/.test(n) && h.nombres.includes(n.replace(/ C$/, " LT")) ? n.slice(0, -2) : n)),
  }));
  if (inv) lista.push({ fecha: inv, tipo: "inversion", nombres: ["Inicio de inversión"] });
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** "235" -> "235 plazas"; "3,000 (3 fases)" -> "3,000 plazas (3 fases)"; "334 directas y…" -> "Plazas: 334 directas y…". */
function textoPlazas(v) {
  const m = /^([\d,.]+(?: a [\d,.]+)?)( \(.*\))?$/.exec(v || "");
  return m ? `${m[1]} plazas${m[2] || ""}` : `Plazas: ${v || "sin dato"}`;
}

/** Todo lo que dice la diapositiva de un proyecto. */
function ficha(p, datosFicha, punto, corte) {
  const f = datosFicha || null;
  const firma = comoIso(p["Fecha firma de contrato"]);
  const inv = inversion(p, corte);
  const cod = comoIso(p["Fin de Construcción"]);
  const rs = renglones(p, f);
  return {
    id: slugify(p["TÍTULO 2"]),
    nombre: limpio(p["TÍTULO 2"]),
    grupo: Prioridad.codigo(p["PRIORI"]),
    tecnologia: limpio(p["Tecnología"]).toLowerCase(),
    corte,
    ubicacion: limpio(p["Ubicación"]) || SIN_DATO,
    punto: punto || null,
    capacidad: capacidad(p),
    socio: limpio(p["Socio"]) || SIN_DATO,
    inversion: inv,
    cod,
    firma,
    plazas: textoPlazas(f && f.plazas),
    ruta: (f && f.ruta) || "Sin dato.",
    nota: (f && f.nota) || "",
    renglones: rs,
    hitos: hitos(rs, inv),
  };
}

/** Puntos { NOMBRE NORMALIZADO: [lon, lat] } de un KML. */
function puntosKml(xml) {
  const r = {};
  for (const m of xml.matchAll(/<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/g)) {
    const n = /<name>([\s\S]*?)<\/name>/.exec(m[1]);
    const c = /<Point>[\s\S]*?<coordinates>\s*(-?[\d.]+),(-?[\d.]+)/.exec(m[1]);
    if (n && c) r[normalizeText(n[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&"))] = [+c[1], +c[2]];
  }
  return r;
}

/** Fichas de todos los proyectos, en el orden de la presentación. */
function modelo({ mixtos, fichas, kml }) {
  const corte = corteDe(mixtos.excelModificado);
  const puntos = puntosKml(kml);
  const todas = mixtos.proyectos.map((p) =>
    ficha(p, fichas && fichas.fichas[slugify(p["TÍTULO 2"])], puntos[normalizeText(p["TÍTULO 2"])] || puntos[normalizeText(p["TÍTULO 1"])], corte)
  );
  const grupos = GRUPOS.map((g) => ({ ...g, fichas: todas.filter((f) => f.grupo === g.codigo) })).filter((g) => g.fichas.length);
  return { corte, grupos };
}

module.exports = { modelo, ficha, renglones, hitos, puntosKml, fechaCorta, fechaLarga, corteDe, inversion, MESES, VACIO, SIN_DATO };
