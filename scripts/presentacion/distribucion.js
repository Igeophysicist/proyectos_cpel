/**
 * distribucion.js
 * Acomoda la tabla de permisos en UNA sola diapositiva. En orden:
 *   1. Usa las observaciones completas, con la letra más grande que quepa
 *      (TAMANO_MAX a TAMANO_MIN).
 *   2. Si ni con la mínima cabe, cambia las más largas por su
 *      "Observación corta" (hoja TRAMITES), solo las necesarias.
 *   3. Si aún no cabe, resume las más largas: quita frases completas,
 *      primero las menos relevantes, y lo marca con " […]". Se avisa para
 *      que se escriba una observación corta.
 * Nunca baja de TAMANO_MIN ni corta texto sin marcarlo.
 */
const { altoTexto, altoLinea } = require("./medidas.js");
const { fechaCorta, VACIO } = require("./modelo.js");

const TAMANO_MAX = 9.5;
const TAMANO_MIN = 8;
const MARCA = " […]";
const AIRE_MAX = 9; // puntos extra por renglón cuando sobra espacio

const parrafosEstatus = (l) => [
  [{ t: `${l.nombre}: `, b: true }, { t: l.estatus }],
  ...(l.detalle ? [[{ t: l.detalle }]] : []),
];
const textoInicio = (l) => (l.inicio ? fechaCorta(l.inicio) : l.previsto ? `Prev. ${fechaCorta(l.previsto)}` : VACIO);
const textoObtencion = (l) => (l.obtencion ? fechaCorta(l.obtencion) : VACIO);

/** Frases de una observación (sin partir "a. m.", "km." ni decimales). */
const frases = (t) => t.split(/(?<=[.;?!])\s+(?=[\p{Lu}¿¡"“(])/u).filter(Boolean);
const PESOS = [
  [/requerimiento|prevenci|solicit|conflicto|social|afectaci/i, 3],
  [/prev[ée]|estima|ingresar[áa]|a m[áa]s tardar|pendiente|falta/i, 3],
  [/liberad|autoriz|aprob|condicionad|resolutivo/i, 3],
  [/ingres[óo]|present[óo]/i, 2],
  [/\d/, 1],
  [/menciona|comenta|informa que existen|recomienda/i, -1],
];
const relevancia = (f) => PESOS.reduce((n, [re, p]) => n + (re.test(f) ? p : 0), 0);

/** Quita la frase menos relevante (a igualdad, la primera); si solo hay una, le quita el final. Siempre marcado. */
function recortar(texto) {
  const limpio = texto.endsWith(MARCA) ? texto.slice(0, -MARCA.length) : texto;
  const fs = frases(limpio);
  if (fs.length > 1) {
    const notas = fs.map(relevancia);
    fs.splice(notas.indexOf(Math.min(...notas)), 1);
    return fs.join(" ") + MARCA;
  }
  const palabras = limpio.split(" ");
  if (palabras.length < 8) return null;
  return palabras.slice(0, Math.floor(palabras.length * 0.85)).join(" ").replace(/[\s,;:(]+$/, "") + MARCA;
}

/** Altos de cada renglón con una letra dada. */
function medir(renglones, obs, cols, margen, size) {
  const util = (i) => cols[i] - margen.x;
  const mide = (ps, i) => altoTexto(ps, size, util(i)) + margen.y;
  return renglones.map((r) => {
    const altos = r.lados.map((l) =>
      Math.max(
        mide(parrafosEstatus(l), 1),
        mide([[{ t: textoInicio(l) }]], 2),
        mide([[{ t: textoObtencion(l) }]], 3),
        r.obsJunta ? 0 : mide([[{ t: obs[l.col] }]], 4)
      )
    );
    const minimo = Math.max(
      mide([[{ t: r.nombre, b: true }], [{ t: r.autoridad }]], 0),
      r.obsJunta ? mide([[{ t: obs[r.lados[0].col] }]], 4) : 0
    );
    const falta = minimo - altos.reduce((a, b) => a + b, 0);
    return falta > 0 ? altos.map((a) => a + falta / altos.length) : altos;
  });
}
const total = (altos) => altos.flat().reduce((a, b) => a + b, 0);

/**
 * @param renglones  modelo.renglones()
 * @param cols       anchos de las 5 columnas (pt)
 * @param margen     { x, y }: márgenes izquierdo+derecho y superior+inferior de la celda
 * @param alto       alto disponible para los renglones (sin encabezado)
 * @returns { size, obs, altos, cortas, resumidas }
 */
function acomodar(renglones, cols, margen, alto) {
  const celdas = renglones.flatMap((r) => (r.obsJunta ? [r.lados[0]] : r.lados));
  const obs = Object.fromEntries(renglones.flatMap((r) => r.lados.map((l) => [l.col, l.obs])));
  const cortas = [];
  const resumidas = new Set();
  const probar = (size) => {
    const altos = medir(renglones, obs, cols, margen, size);
    return total(altos) <= alto ? altos : null;
  };
  const lineas = (l) => altoTexto([[{ t: obs[l.col] }]], TAMANO_MIN, cols[4] - margen.x) / altoLinea(TAMANO_MIN);

  let altos = null;
  let size = TAMANO_MAX;
  for (; size >= TAMANO_MIN; size -= 0.5) if ((altos = probar(size))) break;
  if (!altos) {
    size = TAMANO_MIN;
    const pendientes = celdas.filter((l) => l.corta && l.corta.length < l.obs.length).sort((a, b) => b.obs.length - a.obs.length);
    while (!(altos = probar(size)) && pendientes.length) {
      const l = pendientes.shift();
      obs[l.col] = l.corta;
      cortas.push(l.col);
    }
    for (let i = 0; !altos && i < 400; i++) {
      // Se acorta siempre la que más líneas ocupa en ese momento.
      const l = [...celdas].sort((a, b) => lineas(b) - lineas(a) || obs[b.col].length - obs[a.col].length).find((x) => recortar(obs[x.col]));
      if (!l) break;
      obs[l.col] = recortar(obs[l.col]);
      resumidas.add(l.col);
      altos = probar(size);
    }
    if (!altos) throw new Error("La tabla no cabe en la diapositiva ni resumiendo las observaciones.");
  }
  // Lo que sobra se reparte como aire entre los renglones.
  const n = altos.flat().length;
  const aire = Math.min(AIRE_MAX, (alto - total(altos)) / n);
  return { size, obs, altos: altos.map((r) => r.map((h) => h + aire)), cortas, resumidas: [...resumidas] };
}

module.exports = { acomodar, recortar, frases, parrafosEstatus, textoInicio, textoObtencion, TAMANO_MAX, TAMANO_MIN, MARCA };
