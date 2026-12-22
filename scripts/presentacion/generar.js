#!/usr/bin/env node
/**
 * generar.js — presentación editable de Proyectos Mixtos (.pptx)
 *
 *   npm run presentacion                  genera la presentación completa
 *   npm run presentacion -- --solo delaro solo los proyectos cuyo nombre contenga eso
 *   npm run presentacion -- --salida x.pptx
 *
 * Datos: DATOS_MIXTOS.json y fichas.json (los genera "npm run data").
 * Diseño: cartera-mixtos/plantillas/ficha_mixtos.pptx (portada, separador y ficha).
 * Resultado: cartera-mixtos/presentacion/proyectos_mixtos.pptx y .json (el
 * índice con la diapositiva de cada proyecto, para descargar solo una).
 *
 * Antes de escribir se revisa cada diapositiva (revisar.js); con errores
 * no se escribe nada y la app sigue con la presentación anterior.
 */
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const { default: Automizer } = require("pptx-automizer");
const { slugify } = require("../../assets/js/shared/text-utils.js");
const { modelo, fechaCorta } = require("./modelo.js");
const { dibujarFicha, dibujarPortada } = require("./dibujo.js");
const { revisarArchivo } = require("./revisar.js");

const MIXTOS = path.resolve(__dirname, "../../cartera-mixtos");
const PLANTILLAS = path.join(MIXTOS, "plantillas");
const PLANTILLA = "ficha_mixtos.pptx";
const SALIDA = path.join(MIXTOS, "presentacion", "proyectos_mixtos.pptx");
const [PORTADA, SEPARADOR, FICHA] = [1, 2, 3]; // diapositivas de la plantilla

const leer = (f) => JSON.parse(fs.readFileSync(path.join(MIXTOS, "data", f), "utf8"));
function cargarModelo() {
  return modelo({ mixtos: leer("DATOS_MIXTOS.json"), fichas: leer("fichas.json"), kml: fs.readFileSync(path.join(MIXTOS, "data", "ENTRADA_PROYECTOS.kml"), "utf8") });
}

/**
 * Arma la presentación en memoria.
 * @returns { zip, indice, fichas: [{ ficha, plan, avisos, numero }] }
 */
async function armar({ corte, grupos }, { portadas = true } = {}) {
  const auto = new Automizer({ templateDir: PLANTILLAS, removeExistingSlides: true, cleanup: true, compression: 9, verbosity: 0 });
  const pres = auto.loadRoot(PLANTILLA).load(PLANTILLA, "p");
  const indice = [];
  const fichas = [];
  const errores = [];
  let numero = 0;
  const agregar = (n, dibujar) => {
    numero++;
    pres.addSlide("p", n, (s) =>
      s.modify((doc) => {
        try {
          dibujar(doc);
        } catch (e) {
          errores.push(e);
        }
      })
    );
    return numero;
  };
  if (portadas) agregar(PORTADA, (doc) => dibujarPortada(doc, { corte }));
  grupos.forEach((g) => {
    if (portadas) agregar(SEPARADOR, (doc) => dibujarPortada(doc, { titulo: g.titulo, corte }));
    g.fichas.forEach((f) => {
      const r = { ficha: f };
      r.numero = agregar(FICHA, (doc) => {
        try {
          Object.assign(r, dibujarFicha(doc, f));
        } catch (e) {
          throw new Error(`${f.nombre}: ${e.message}`);
        }
      });
      fichas.push(r);
      indice.push({ id: f.id, nombre: f.nombre, diapositiva: r.numero });
    });
  });
  const zip = await pres.getJSZip();
  if (errores.length) throw new Error([...new Set(errores.map((e) => e.message))].join("\n"));
  return { zip, indice, fichas };
}

/** ¿Los dos .pptx tienen el mismo contenido? (las fechas internas del zip no cuentan) */
async function mismoContenido(a, b) {
  const [za, zb] = await Promise.all([JSZip.loadAsync(a), JSZip.loadAsync(b)]);
  const nombres = (z) => Object.keys(z.files).filter((n) => !z.files[n].dir).sort();
  if (nombres(za).join() !== nombres(zb).join()) return false;
  for (const n of nombres(za)) if ((await za.file(n).async("base64")) !== (await zb.file(n).async("base64"))) return false;
  return true;
}

async function main() {
  const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
  const solo = arg("--solo");
  const salida = arg("--salida") || (solo ? path.resolve(`ficha_${slugify(solo)}.pptx`) : SALIDA);
  const m = cargarModelo();
  if (solo) {
    m.grupos = m.grupos.map((g) => ({ ...g, fichas: g.fichas.filter((f) => f.id.includes(slugify(solo))) })).filter((g) => g.fichas.length);
    if (!m.grupos.length) throw new Error(`Ningún proyecto contiene "${solo}".`);
  }
  const { zip, indice, fichas } = await armar(m, { portadas: !solo });
  const { errores, avisos } = await revisarArchivo(zip, fichas);
  fichas.forEach((r) => {
    const vencidas = r.ficha.renglones.flatMap((t) => t.lados.filter((l) => /^\d{4}-\d\d-\d\d$/.test(l.previsto) && l.previsto <= m.corte).map((l) => `${t.corto} ${l.nombre} (${fechaCorta(l.previsto)})`));
    if (vencidas.length) avisos.push(`${r.ficha.nombre}: ya pasó la fecha prevista de ingreso de ${vencidas.join(", ")}. Actualiza la hoja TRAMITES.`);
    r.avisos.forEach((a) => avisos.push(`${r.ficha.nombre}: ${a}`));
    if (r.plan.resumidas.length) avisos.push(`${r.ficha.nombre}: se resumieron ${r.plan.resumidas.length} observaciones para que quepa en una diapositiva (${r.plan.resumidas.join(", ")}). Para elegir el texto, llena "Observación corta" en la hoja TRAMITES.`);
  });
  const enActions = !!process.env.GITHUB_ACTIONS;
  errores.forEach((e) => console.log(enActions ? `::error title=Presentación::${e}` : `  ✖ ${e}`));
  avisos.forEach((a) => console.log(enActions ? `::warning title=Presentación::${a}` : `  ⚠ ${a}`));
  if (enActions && process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`## ${errores.length ? "❌" : "✅"} Presentación en PowerPoint: ${fichas.length} fichas`, "", ...errores.map((e) => `- ❌ ${e}`), ...avisos.map((a) => `- ⚠️ ${a}`), ""].join("\n"));
  }
  if (errores.length) {
    console.log("Hay errores: no se escribió la presentación.");
    process.exit(1);
  }
  const datos = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
  // Sin cambios no se reescribe: así no se guarda otra copia igual en el historial de git.
  if (fs.existsSync(salida) && (await mismoContenido(fs.readFileSync(salida), datos))) {
    console.log(`${path.relative(process.cwd(), salida)}: al día (${fichas.length} fichas).`);
    return;
  }
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, datos);
  if (!solo) fs.writeFileSync(salida.replace(/\.pptx$/, ".json"), JSON.stringify({ corte: m.corte, proyectos: indice }, null, 2) + "\n");
  console.log(`${path.relative(process.cwd(), salida)}: ${fichas.length} fichas, ${(datos.length / 1024).toFixed(0)} KB.`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(process.env.GITHUB_ACTIONS ? `::error title=Presentación::${e.message}` : e);
    process.exit(1);
  });
}

module.exports = { armar, cargarModelo, SALIDA, PLANTILLAS, PLANTILLA };
