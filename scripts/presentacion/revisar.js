/**
 * revisar.js
 * Revisión automática de la presentación ya armada, leyendo el .pptx como
 * lo haría PowerPoint (no lo que el generador cree que escribió):
 *   - todo dentro de la diapositiva y sin objetos encimados,
 *   - la tabla termina antes de la línea del tiempo,
 *   - letra mínima, celdas combinadas y rejilla de la tabla correctas,
 *   - identificadores únicos e imágenes que sí existen,
 *   - es editable: tabla y textos reales, sin imágenes pegadas.
 * La revisión sobre la imagen final (render) está en render.js.
 */
const { DOMParser } = require("@xmldom/xmldom");
const { caja, todos, hijos, hijo, nombreDe, EMU } = require("./dibujo.js");
const { TAMANO_MIN } = require("./distribucion.js");

const ANCHO = 960;
const ALTO = 540;
const LETRA_MIN = 6.5; // leyenda
const TOL = 0.6;

const encimados = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > TOL && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > TOL;

/** Errores de una diapositiva de ficha (documento XML ya leído). */
function revisarFicha(doc) {
  const e = [];
  const arbol = todos(doc, "p:spTree")[0];
  const formas = hijos(arbol).filter((n) => ["p:sp", "p:pic", "p:graphicFrame", "p:grpSp", "p:cxnSp"].includes(n.nodeName));
  const cajas = formas.map((el) => ({ nombre: nombreDe(el), el, ...caja(el) }));
  cajas.forEach((c) => {
    if (c.x < -TOL || c.y < -TOL || c.x + c.w > ANCHO + TOL || c.y + c.h > ALTO + TOL) e.push(`"${c.nombre}" se sale de la diapositiva.`);
  });
  // Encimados: todo lo que lleva texto (el panel de fondo no cuenta).
  const conTexto = cajas.filter((c) => c.nombre !== "panel" && (c.nombre === "tabla" || c.nombre === "mapa" || todos(c.el, "a:t").some((t) => t.textContent.trim())));
  conTexto.forEach((a, i) => conTexto.slice(i + 1).forEach((b) => encimados(a, b) && e.push(`"${a.nombre}" y "${b.nombre}" se enciman.`)));

  const ids = todos(doc, "p:cNvPr").map((c) => c.getAttribute("id"));
  if (new Set(ids).size !== ids.length) e.push("hay identificadores repetidos (PowerPoint pediría reparar el archivo).");
  if (todos(doc, "p:pic").length) e.push("hay imágenes pegadas en la ficha: dejaría de ser editable.");

  const tbl = todos(doc, "a:tbl")[0];
  if (!tbl) return [...e, "no tiene tabla."];
  const cols = todos(tbl, "a:gridCol");
  const filas = hijos(tbl).filter((n) => n.nodeName === "a:tr");
  const suma = filas.reduce((n, r) => n + +r.getAttribute("h"), 0) / EMU;
  const marco = cajas.find((c) => c.nombre === "tabla");
  if (Math.abs(suma - marco.h) > TOL) e.push("el alto de la tabla no coincide con la suma de sus filas.");
  if (Math.abs(cols.reduce((n, c) => n + +c.getAttribute("w"), 0) / EMU - marco.w) > TOL) e.push("el ancho de la tabla no coincide con la suma de sus columnas.");
  const linea = cajas.find((c) => c.nombre === "lt titulo");
  if (linea && marco.y + suma > linea.y) e.push("la tabla invade la línea del tiempo.");
  filas.forEach((r, i) => {
    const td = hijos(r).filter((n) => n.nodeName === "a:tc");
    if (td.length !== cols.length) e.push(`fila ${i + 1} de la tabla: ${td.length} celdas en vez de ${cols.length}.`);
    td.forEach((c, j) => {
      if (c.getAttribute("rowSpan") !== "2") return;
      const abajo = filas[i + 1] && hijos(filas[i + 1]).filter((n) => n.nodeName === "a:tc")[j];
      if (!abajo || abajo.getAttribute("vMerge") !== "1") e.push(`fila ${i + 1} de la tabla: celda combinada incompleta.`);
    });
  });
  todos(doc, "a:r").forEach((r) => {
    const rPr = hijo(r, "a:rPr");
    const sz = rPr && +rPr.getAttribute("sz") / 100;
    const enTabla = (() => {
      for (let n = r; n; n = n.parentNode) if (n.nodeName === "a:tbl") return true;
      return false;
    })();
    if (sz && sz < (enTabla ? TAMANO_MIN : LETRA_MIN)) e.push(`texto de ${sz} pt, menor al mínimo: "${todos(r, "a:t")[0].textContent.slice(0, 40)}".`);
  });
  return e;
}

/** Rutas de las diapositivas, en el orden de la presentación. */
async function ordenDiapositivas(zip) {
  const leer = async (f) => new DOMParser().parseFromString(await zip.file(f).async("string"), "text/xml");
  const rels = Object.fromEntries(todos(await leer("ppt/_rels/presentation.xml.rels"), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  return todos(await leer("ppt/presentation.xml"), "p:sldId").map((s) => `ppt/${rels[s.getAttribute("r:id")].replace(/^\/?(ppt\/)?/, "")}`);
}

/** Revisa el archivo completo (JSZip). fichas: lo que devuelve generar.armar(). */
async function revisarArchivo(zip, fichas) {
  const errores = [];
  const avisos = [];
  const orden = await ordenDiapositivas(zip);
  for (const r of fichas) {
    const archivo = orden[r.numero - 1];
    if (!archivo || !zip.file(archivo)) {
      errores.push(`${r.ficha.nombre}: falta su diapositiva.`);
      continue;
    }
    const xml = await zip.file(archivo).async("string");
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (!todos(doc, "a:t").some((t) => t.textContent === r.ficha.nombre)) errores.push(`${r.ficha.nombre}: la diapositiva ${r.numero} no es la suya.`);
    [...new Set(revisarFicha(doc))].forEach((e) => errores.push(`${r.ficha.nombre}: ${e}`));
  }
  // Toda relación interna debe apuntar a un archivo que existe.
  for (const f of Object.keys(zip.files).filter((n) => n.endsWith(".rels"))) {
    const base = f.replace(/_rels\/[^/]+$/, "");
    const doc = new DOMParser().parseFromString(await zip.file(f).async("string"), "text/xml");
    todos(doc, "Relationship").forEach((r) => {
      if (r.getAttribute("TargetMode") === "External") return;
      const t = r.getAttribute("Target");
      const ruta = t.startsWith("/") ? t.slice(1) : new URL(t, `http://x/${base}`).pathname.slice(1);
      if (!zip.file(decodeURIComponent(ruta))) errores.push(`${f}: falta el archivo ${ruta}.`);
    });
  }
  return { errores, avisos };
}

module.exports = { revisarFicha, revisarArchivo, ordenDiapositivas };
