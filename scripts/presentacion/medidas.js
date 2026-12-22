/**
 * medidas.js
 * Mide texto en Noto Sans SIN abrir PowerPoint: anchos reales de cada
 * letra (noto-sans.json) y corte de líneas por palabra. Con esto se sabe,
 * antes de dibujar, si una observación cabe en su celda.
 *
 * Todo en puntos (1 pt = 12,700 EMU; la diapositiva mide 960 × 540).
 */
const F = require("./noto-sans.json");

const INTERLINEADO = 0.9; // igual que en la plantilla (lnSpc 90 %)
const HOLGURA = 1.015; // margen por diferencias entre PowerPoint y LibreOffice

const altoLinea = (size) => size * F.alto * INTERLINEADO;

function ancho(texto, size, negrita = false) {
  const t = negrita ? F.negrita : F.normal;
  let n = 0;
  for (const c of String(texto)) n += t[c] ?? 620;
  return (n * size * HOLGURA) / 1000;
}

/** Líneas que ocupa un párrafo [{ t, b }] en un ancho dado. */
function lineasParrafo(tramos, size, disponible) {
  let lineas = 1;
  let x = 0;
  let palabra = 0; // ancho de la palabra en curso (puede cruzar tramos)
  const cerrar = () => {
    if (!palabra) return;
    if (x > 0 && x + palabra > disponible) {
      lineas++;
      x = 0;
    }
    while (palabra > disponible) {
      lineas++;
      palabra -= disponible;
    }
    x += palabra;
    palabra = 0;
  };
  for (const { t, b } of tramos) {
    for (const parte of String(t).split(/(\s+)/)) {
      if (!parte) continue;
      if (/^\s+$/.test(parte)) {
        cerrar();
        x += ancho(" ", size, b);
      } else palabra += ancho(parte, size, b);
    }
  }
  cerrar();
  return lineas;
}

/** Alto (pt) de varios párrafos. */
const altoTexto = (parrafos, size, disponible) =>
  parrafos.reduce((n, p) => n + lineasParrafo(p, size, disponible), 0) * altoLinea(size);

/** Mayor tamaño (de "max" a "min", en pasos de 0.5) con el que el texto cabe en ancho × alto; null si ninguno. */
function ajustar(parrafos, disponible, alto, max, min) {
  for (let s = max; s >= min - 1e-9; s -= 0.5) if (altoTexto(parrafos, s, disponible) <= alto) return s;
  return null;
}

module.exports = { ancho, altoLinea, lineasParrafo, altoTexto, ajustar };
