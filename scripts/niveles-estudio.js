/**
 * niveles-estudio.js
 * Niveles de estudio de Cartera Anteproyectos (columna "Nivel de estudio"
 * de la hoja PRES), en orden. Cada nivel tiene su color en la página y en
 * el portal (clases .nivel-1 … .nivel-5 de landing.css).
 *
 * En el Excel se escribe el nombre del nivel; no importan mayúsculas ni
 * acentos, y también se reconoce el nombre largo de la hoja PLAZOS
 * ("Prefactibilidad (análisis a nivel sitio)", "Especificaciones y paquete
 * de concurso"…). En los datos queda el nombre corto y su número.
 */
const { normalizeText } = require("../assets/js/shared/text-utils.js");

const NIVELES = [
  { n: 1, nombre: "Gran Visión", otros: [] },
  { n: 2, nombre: "Prefactibilidad", otros: [] },
  { n: 3, nombre: "Factibilidad", otros: [] },
  { n: 4, nombre: "Evaluación financiera", otros: ["Evaluación económica-financiera", "Evaluación económica financiera"] },
  { n: 5, nombre: "Paquete de concurso", otros: ["Especificaciones y paquete de concurso", "Ingeniería básica, especificaciones y paquete de concurso"] },
];

/** Texto del Excel -> { n, nombre } (nombre corto) o null si no es un nivel conocido. */
function nivelDe(texto) {
  const t = normalizeText(texto);
  if (!t) return null;
  const n = NIVELES.find((x) => [x.nombre, ...x.otros].some((nom) => t.startsWith(normalizeText(nom))));
  return n ? { n: n.n, nombre: n.nombre } : null;
}

module.exports = { NIVELES, nivelDe };
