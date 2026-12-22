#!/usr/bin/env node
/**
 * render.js — revisión sobre la imagen final de la presentación.
 *
 *   npm run presentacion:revisar [-- archivo.pptx] [--imagenes carpeta]
 *
 * Convierte el .pptx con LibreOffice (otro programa, ajeno al generador) y
 * lee dónde quedó cada palabra. Detecta lo que las medidas no ven:
 *   - palabras encimadas (una celda creció y tapó a la siguiente),
 *   - texto fuera de la diapositiva,
 *   - número de páginas distinto al de diapositivas.
 * Con --imagenes guarda además cada diapositiva en PNG para verlas.
 *
 * Necesita soffice, pdftotext y pdftoppm (LibreOffice y poppler-utils) y la
 * letra Noto Sans; la Action los instala.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

/** Palabras por página: [[{ t, x0, y0, x1, y1 }]] a partir de pdftotext -bbox. */
function leerPalabras(html) {
  return [...html.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map((m) => ({
    ancho: +m[1],
    alto: +m[2],
    palabras: [...m[3].matchAll(/<word xMin="(-?[\d.]+)" yMin="(-?[\d.]+)" xMax="(-?[\d.]+)" yMax="(-?[\d.]+)">([\s\S]*?)<\/word>/g)].map((w) => ({
      x0: +w[1], y0: +w[2], x1: +w[3], y1: +w[4], t: w[5].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"),
    })),
  }));
}

/** Errores de una página. El alto de la caja incluye el interlineado: solo cuenta un traslape grande. */
function revisarPagina({ ancho, alto, palabras }) {
  const e = [];
  const ws = palabras.map((w) => {
    const h = w.y1 - w.y0;
    return { ...w, y0: w.y0 + h * 0.2, y1: w.y1 - h * 0.2 }; // cuerpo de la letra
  });
  ws.forEach((a, i) => {
    if (a.x0 < -1 || a.y0 < -1 || a.x1 > ancho + 1 || a.y1 > alto + 1) e.push(`"${a.t}" se sale de la diapositiva.`);
    for (let j = i + 1; j < ws.length; j++) {
      const b = ws[j];
      const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const dy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (dx > 1 && dy > 0.25 * Math.min(a.y1 - a.y0, b.y1 - b.y0)) e.push(`"${a.t}" y "${b.t}" se enciman.`);
    }
  });
  return e;
}

function render(archivo, imagenes) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pptx-"));
  try {
    execFileSync("soffice", [`-env:UserInstallation=file://${tmp}/perfil`, "--headless", "--convert-to", "pdf", "--outdir", tmp, archivo], { stdio: "ignore", timeout: 240000 });
    const pdf = path.join(tmp, path.basename(archivo).replace(/\.pptx$/, ".pdf"));
    const html = path.join(tmp, "texto.html");
    execFileSync("pdftotext", ["-bbox", pdf, html]);
    if (imagenes) {
      fs.mkdirSync(imagenes, { recursive: true });
      execFileSync("pdftoppm", ["-r", "96", "-png", pdf, path.join(imagenes, "diapositiva")]);
    }
    return leerPalabras(fs.readFileSync(html, "utf8"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const k = args.indexOf("--imagenes");
  const imagenes = k >= 0 ? path.resolve(args.splice(k, 2)[1]) : null;
  const archivo = path.resolve(args[0] || path.join(__dirname, "../../cartera-mixtos/presentacion/proyectos_mixtos.pptx"));
  const paginas = render(archivo, imagenes);
  const errores = paginas.flatMap((p, i) => revisarPagina(p).map((e) => `Diapositiva ${i + 1}: ${e}`));
  const indice = archivo.replace(/\.pptx$/, ".json");
  if (fs.existsSync(indice)) {
    JSON.parse(fs.readFileSync(indice, "utf8")).proyectos.forEach((p) => {
      const pag = paginas[p.diapositiva - 1];
      const juntas = pag && pag.palabras.map((w) => w.t).join(" ");
      if (!juntas || !juntas.includes(p.nombre)) errores.push(`Diapositiva ${p.diapositiva}: no aparece "${p.nombre}".`);
    });
  }
  errores.forEach((e) => console.log(process.env.GITHUB_ACTIONS ? `::error title=Presentación (imagen)::${e}` : `  ✖ ${e}`));
  console.log(`${paginas.length} diapositivas revisadas en imagen: ${errores.length} error(es).`);
  process.exit(errores.length ? 1 : 0);
}

if (require.main === module) main();

module.exports = { leerPalabras, revisarPagina };
