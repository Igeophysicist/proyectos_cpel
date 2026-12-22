/**
 * dibujo.js
 * Pasa una ficha (modelo.js) a la diapositiva copiada de la plantilla.
 *
 * El DISEÑO vive en cartera-mixtos/plantillas/ficha_mixtos.pptx: posición,
 * tamaño, letra y colores se leen de ahí. Cada objeto se busca por su
 * NOMBRE (en PowerPoint: Inicio → Organizar → Panel de selección). Se puede
 * mover, cambiar de color o de tamaño; no renombrar ni borrar.
 *
 * Los objetos "lt …" son modelos: se copian las veces que haga falta para
 * la línea del tiempo y el modelo se quita.
 */
const { ancho, ajustar } = require("./medidas.js");
const { acomodar, parrafosEstatus, textoInicio, textoObtencion } = require("./distribucion.js");
const { fechaCorta, fechaLarga, MESES } = require("./modelo.js");
const { normalizeText } = require("../../assets/js/shared/text-utils.js");

const EMU = 12700;
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const REQUERIDOS = [
  "titulo", "corte", "ubicacion", "capacidad", "socio", "fechas", "firma", "plazas", "nota", "mapa", "punto proyecto", "estado resaltado",
  "ruta", "tabla", "lt titulo", "lt eje", "lt construccion", "lt rotulo construccion", "lt mes", "lt marca mes", "lt linea hito",
  "lt punto obtenido", "lt punto ingreso", "lt punto previsto", "lt hito",
  "estatus En elaboración", "estatus En actualización", "estatus En evaluación", "estatus Liberado", "estatus Concluida", "estatus Iniciada",
];
// Extremos de México que cubre el mapa de la plantilla (proyección Mercator).
const MAPA = { oeste: -117.13, este: -86.71, sur: 14.53, norte: 32.72 };
const MIN_TEXTO = 7; // tamaño mínimo de los textos laterales

// ------------------------------------------------------------ XML
const hijos = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 1);
const hijo = (el, tag) => hijos(el).find((n) => n.nodeName === tag) || null;
const todos = (el, tag) => Array.from(el.getElementsByTagName(tag));
const quitar = (el) => el && el.parentNode && el.parentNode.removeChild(el);
const nombreDe = (el) => {
  const c = todos(el, "p:cNvPr")[0];
  return c ? c.getAttribute("name") : "";
};

function objetos(doc) {
  const m = new Map();
  todos(doc, "p:cNvPr").forEach((c) => m.set(c.getAttribute("name"), c.parentNode.parentNode));
  return m;
}
const xfrm = (el) => (el.nodeName === "p:graphicFrame" ? hijo(el, "p:xfrm") : todos(el, "a:xfrm")[0]);
function caja(el) {
  const x = xfrm(el);
  const [o, e] = [hijo(x, "a:off"), hijo(x, "a:ext")];
  return { x: +o.getAttribute("x") / EMU, y: +o.getAttribute("y") / EMU, w: +e.getAttribute("cx") / EMU, h: +e.getAttribute("cy") / EMU };
}
function colocar(el, c) {
  const x = xfrm(el);
  const [o, e] = [hijo(x, "a:off"), hijo(x, "a:ext")];
  if (c.x !== undefined) o.setAttribute("x", String(Math.round(c.x * EMU)));
  if (c.y !== undefined) o.setAttribute("y", String(Math.round(c.y * EMU)));
  if (c.w !== undefined) e.setAttribute("cx", String(Math.round(c.w * EMU)));
  if (c.h !== undefined) e.setAttribute("cy", String(Math.round(c.h * EMU)));
}

/**
 * Cambia el texto conservando el formato de la plantilla: cada párrafo toma
 * el del mismo lugar (o el último) y cada tramo, la letra del suyo.
 * parrafos: [[{ t, b }]]; size opcional.
 */
function escribir(cuerpo, parrafos, { size, color } = {}) {
  const doc = cuerpo.ownerDocument;
  const viejos = hijos(cuerpo).filter((n) => n.nodeName === "a:p");
  const nuevos = parrafos.map((tramos, i) => {
    const molde = viejos[Math.min(i, viejos.length - 1)];
    const p = doc.createElementNS(NS_A, "a:p");
    const pPr = hijo(molde, "a:pPr");
    if (pPr) p.appendChild(pPr.cloneNode(true));
    const corridas = hijos(molde).filter((n) => n.nodeName === "a:r");
    tramos.forEach(({ t, b }, j) => {
      const r = doc.createElementNS(NS_A, "a:r");
      const rPr = hijo(corridas[Math.min(j, corridas.length - 1)], "a:rPr").cloneNode(true);
      if (b !== undefined) rPr.setAttribute("b", b ? "1" : "0");
      if (size) rPr.setAttribute("sz", String(Math.round(size * 100)));
      if (color) todos(rPr, "a:srgbClr").forEach((c) => c.setAttribute("val", color));
      r.appendChild(rPr);
      const tx = doc.createElementNS(NS_A, "a:t");
      tx.appendChild(doc.createTextNode(t));
      r.appendChild(tx);
      p.appendChild(r);
    });
    return p;
  });
  viejos.forEach(quitar);
  nuevos.forEach((p) => cuerpo.appendChild(p));
}

/** Tamaño de letra del primer texto y espacio útil de un cuadro de la plantilla. */
function molde(el) {
  const c = caja(el);
  const bp = todos(el, "a:bodyPr")[0];
  const ins = (a, def) => (bp && bp.getAttribute(a) !== "" && bp.getAttribute(a) !== null ? +bp.getAttribute(a) / EMU : def);
  const rPr = todos(el, "a:rPr")[0];
  return {
    size: +rPr.getAttribute("sz") / 100,
    w: c.w - ins("lIns", 7.2) - ins("rIns", 7.2),
    h: c.h - ins("tIns", 3.6) - ins("bIns", 3.6),
  };
}

/** Escribe un texto con la letra de la plantilla, o menor si no cabe. */
function escribirAjustado(el, parrafos, avisos, que) {
  const m = molde(el);
  const negritas = parrafos.map((tramos) => tramos.map((x) => ({ b: false, ...x })));
  let size = ajustar(negritas, m.w, m.h, m.size, MIN_TEXTO);
  if (size === null) {
    avisos.push(`${que}: el texto es muy largo para su recuadro.`);
    size = MIN_TEXTO;
  }
  escribir(todos(el, "p:txBody")[0], negritas, { size });
}

const relleno = (el) => {
  const f = hijo(hijo(el, "p:spPr"), "a:solidFill");
  const c = f && todos(f, "a:srgbClr")[0];
  if (!c) throw new Error(`Plantilla: "${nombreDe(el)}" debe tener un relleno de color sólido (no degradado ni color de tema).`);
  return c.getAttribute("val");
};
const pintar = (el, rgb) => todos(hijo(hijo(el, "p:spPr"), "a:solidFill"), "a:srgbClr")[0].setAttribute("val", rgb);

// ------------------------------------------------------------ tabla
function ponerTabla(o, f, limite, colores) {
  const marco = o.get("tabla");
  const tbl = todos(marco, "a:tbl")[0];
  const cols = todos(tbl, "a:gridCol").map((c) => +c.getAttribute("w") / EMU);
  const [cab, filaA, filaB] = hijos(tbl).filter((n) => n.nodeName === "a:tr");
  if (cols.length !== 5 || !filaB) throw new Error("Plantilla: la tabla debe tener 5 columnas y 3 filas (encabezado y dos de muestra).");
  const pr = todos(filaA, "a:tcPr")[4];
  const mar = (a, def) => (pr.getAttribute(a) ? +pr.getAttribute(a) / EMU : def);
  const margen = { x: mar("marL", 7.2) + mar("marR", 7.2), y: mar("marT", 3.6) + mar("marB", 3.6) };
  const c = caja(marco);
  const altoCab = +cab.getAttribute("h") / EMU;
  const plan = acomodar(f.renglones, cols, margen, limite - c.y - altoCab);

  f.renglones.forEach((r, i) => {
    r.lados.forEach((l, j) => {
      const tr = (i % 2 ? filaB : filaA).cloneNode(true);
      tr.setAttribute("h", String(Math.round(plan.altos[i][j] * EMU)));
      quitar(hijo(tr, "a:extLst"));
      const td = hijos(tr).filter((n) => n.nodeName === "a:tc");
      const poner = (k, ps) => escribir(hijo(td[k], "a:txBody"), ps.map((x) => x.map((y) => ({ b: false, ...y }))), { size: plan.size });
      const unir = (k) => (j === 0 ? td[k].setAttribute("rowSpan", "2") : td[k].setAttribute("vMerge", "1"));
      poner(0, j ? [[{ t: "" }]] : [[{ t: r.nombre, b: true }], [{ t: r.autoridad }]]);
      poner(1, parrafosEstatus(l));
      poner(2, [[{ t: textoInicio(l) }]]);
      poner(3, [[{ t: textoObtencion(l) }]]);
      poner(4, [[{ t: j && r.obsJunta ? "" : plan.obs[l.col] }]]);
      if (r.lados.length === 2) {
        unir(0);
        if (r.obsJunta) unir(4);
      }
      const color = colores(l.clave);
      if (color) todos(hijos(hijo(td[1], "a:tcPr")).filter((n) => n.nodeName === "a:solidFill")[0], "a:srgbClr")[0].setAttribute("val", color);
      tbl.appendChild(tr);
    });
  });
  quitar(filaA);
  quitar(filaB);
  const alto = altoCab + plan.altos.flat().reduce((a, b) => a + b, 0);
  colocar(marco, { h: alto });
  return { ...plan, fin: c.y + alto };
}

// ------------------------------------------------------------ mapa
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
function ponerMapa(o, f, avisos) {
  const muestra = o.get("estado resaltado");
  const punto = o.get("punto proyecto");
  const estados = [...o.keys()].filter((n) => n.startsWith("estado ") && n !== "estado resaltado");
  const lugar = ` ${normalizeText(f.ubicacion).replace(/[^A-Z]+/g, " ")} `;
  // El nombre más largo que coincida al final ("Baja California Sur" antes que "Baja California").
  const cual = estados
    .map((n) => ({ n, t: normalizeText(n.slice(7)) }))
    .filter(({ t }) => lugar.trimEnd().endsWith(` ${t}`))
    .sort((a, b) => b.t.length - a.t.length)[0];
  if (cual) pintar(o.get(cual.n), relleno(muestra));
  else avisos.push(`no se reconoce el estado en "${f.ubicacion}"; no se resalta en el mapa.`);
  quitar(muestra);
  if (!f.punto) {
    avisos.push("sin punto en el KML; no se marca en el mapa.");
    return quitar(punto);
  }
  const m = caja(o.get("mapa"));
  const p = caja(punto);
  const [lon, lat] = f.punto;
  colocar(punto, {
    x: m.x + ((lon - MAPA.oeste) / (MAPA.este - MAPA.oeste)) * m.w - p.w / 2,
    y: m.y + ((merc(MAPA.norte) - merc(lat)) / (merc(MAPA.norte) - merc(MAPA.sur))) * m.h - p.h / 2,
  });
}

// ------------------------------------------------------------ línea del tiempo
const mesDe = (iso) => +iso.slice(0, 4) * 12 + +iso.slice(5, 7) - 1;
const rotuloMes = (n) => `${MESES[n % 12]}-${String(Math.floor(n / 12)).slice(2)}`;
const VERBO = { ingreso: "Ingreso", previsto: "Previsto", obtenido: "Liberado", inicia: "Inició", concluye: "Concluyó", inversion: "" };
const PUNTO = { ingreso: "ingreso", inicia: "ingreso", obtenido: "obtenido", concluye: "obtenido", previsto: "previsto", inversion: "previsto" };
const PRIORIDAD = { inversion: 0, obtenido: 1, concluye: 1, previsto: 2, ingreso: 3, inicia: 3 };

function ponerLinea(o, f) {
  const arbol = o.get("lt eje").parentNode;
  const modelos = Object.fromEntries([...o].filter(([n]) => n.startsWith("lt ")).map(([n, el]) => [n.slice(3), el]));
  const eje = caja(modelos.eje);
  const obra = caja(modelos.construccion);
  const lado = caja(modelos.hito);
  const titulo = caja(modelos.titulo);
  const hoy = mesDe(f.corte);
  // Ventana: tres meses antes del corte hasta el inicio de inversión (mínimo 2 y máximo 6 meses después).
  const m0 = hoy - 3;
  const m1 = Math.min(hoy + 6, Math.max(hoy + 2, f.inversion ? mesDe(f.inversion) : 0));
  const conObra = Boolean(f.inversion && f.cod);
  const fin = conObra ? obra.x : obra.x + obra.w;
  const x0 = eje.x;
  const paso = (fin - x0) / (m1 - m0 + 1);
  const dias = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate();
  const px = (iso) => x0 + (mesDe(iso) - m0 + (+iso.slice(8) - 1) / dias(iso)) * paso;
  let n = 0;
  const copiar = (modelo, c, nombre) => {
    const el = modelos[modelo].cloneNode(true);
    todos(el, "p:cNvPr")[0].setAttribute("name", nombre || `línea ${modelo} ${++n}`);
    colocar(el, c);
    arbol.appendChild(el);
    return el;
  };

  colocar(modelos.eje, { w: fin - x0 });
  if (conObra) {
    escribirAjustado(modelos["rotulo construccion"], [[{ t: "Construcción (programado)", b: true }], [{ t: `${rotuloMes(mesDe(f.inversion))} a ${rotuloMes(mesDe(f.cod))}` }]], [], "");
  } else {
    quitar(modelos.construccion);
    quitar(modelos["rotulo construccion"]);
  }

  // Hitos: dos carriles arriba del eje; el de arriba empieza después del rótulo "Línea del tiempo".
  const size = molde(modelos.hito).size;
  const m = molde(modelos.hito);
  const relleno_ = lado.w - m.w;
  const tope = conObra ? obra.x - 3 : 957;
  const carriles = [
    { y: lado.y, desde: titulo.x + titulo.w + 3, puestos: [] },
    { y: lado.y + lado.h + 2, desde: x0 - 4, puestos: [] },
  ];
  const visibles = f.hitos
    .filter((h) => mesDe(h.fecha) >= m0 && mesDe(h.fecha) <= m1)
    .map((h) => {
      const l1 = [{ t: `${fechaCorta(h.fecha).slice(0, 6)} `, b: true }, { t: VERBO[h.tipo], b: false }];
      const nombres = h.nombres.length > 3 ? [...h.nombres.slice(0, 2), `+${h.nombres.length - 2}`] : h.nombres;
      const l2 = [{ t: nombres.join(", "), b: false }];
      const w = Math.max(ancho(l1[0].t, size, true) + ancho(l1[1].t, size), ancho(l2[0].t, size)) + relleno_ + 2;
      return { ...h, x: px(h.fecha), w, texto: [l1, l2] };
    });
  const puestos = [];
  [...visibles]
    .sort((a, b) => PRIORIDAD[a.tipo] - PRIORIDAD[b.tipo] || b.fecha.localeCompare(a.fecha))
    .forEach((h) => {
      for (const c of [carriles[1], carriles[0]]) {
        const x = Math.min(h.x - 1, tope - h.w);
        if (x < c.desde || c.puestos.some((q) => x < q.x + q.w + 3 && q.x < x + h.w + 3)) continue;
        // La línea que baja del carril de arriba no debe cruzar un rótulo de abajo, ni al revés.
        const cruza = c === carriles[0] ? carriles[1].puestos.some((q) => h.x > q.x + 1.5 && h.x < q.x + q.w + 1) : carriles[0].puestos.some((q) => q.hx > x + 1.5 && q.hx < x + h.w + 1);
        if (cruza) continue;
        c.puestos.push({ x, w: h.w, hx: h.x });
        puestos.push({ ...h, cx: x, y: c.y });
        break;
      }
    });
  const linea = caja(modelos["linea hito"]);
  puestos.forEach((h) => copiar("linea hito", { x: h.x - linea.w / 2, y: h.y, h: eje.y - h.y }));
  puestos.forEach((h) => escribir(todos(copiar("hito", { x: h.cx, y: h.y, w: h.w }), "p:txBody")[0], h.texto, { size }));

  const marca = caja(modelos["marca mes"]);
  const mes = caja(modelos.mes);
  for (let k = m0; k <= m1; k++) {
    const x = x0 + (k - m0) * paso;
    copiar("marca mes", { x: x - marca.w / 2 });
    const w = Math.min(mes.w, paso - 3);
    escribir(todos(copiar("mes", { x: Math.max(titulo.x, x - w / 2), w }), "p:txBody")[0], [[{ t: rotuloMes(k) }]]);
  }
  visibles.forEach((h) => {
    const tipo = PUNTO[h.tipo];
    const p = caja(modelos[`punto ${tipo}`]);
    copiar(`punto ${tipo}`, { x: h.x - p.w / 2 });
  });
  ["linea hito", "hito", "marca mes", "mes", "punto obtenido", "punto ingreso", "punto previsto"].forEach((k) => quitar(modelos[k]));
  return { hitos: visibles.length, rotulados: puestos.length };
}

// ------------------------------------------------------------ diapositivas
/** Dibuja una ficha en el XML de la diapositiva. Devuelve { plan, avisos }. */
function dibujarFicha(doc, f) {
  const o = objetos(doc);
  const faltan = REQUERIDOS.filter((n) => !o.has(n));
  if (faltan.length) throw new Error(`Plantilla: faltan objetos con estos nombres: ${faltan.join(", ")}. ¿Se renombraron o borraron?`);
  const avisos = [];
  const poner = (n, ps) => escribirAjustado(o.get(n), ps, avisos, n);
  const dia = (d) => (d ? fechaCorta(d) : "Por definir");

  // Título: una línea; el nombre baja de tamaño si hace falta y la tecnología es proporcional.
  const t = molde(o.get("titulo"));
  const base = +todos(o.get("titulo"), "a:rPr")[1].getAttribute("sz") / 100;
  let s = t.size;
  while (s > 14 && ancho(f.nombre, s, true) + ancho(` (${f.tecnologia})`, Math.min(base, s * 0.8)) > t.w) s -= 0.5;
  const cuerpo = todos(o.get("titulo"), "p:txBody")[0];
  escribir(cuerpo, [[{ t: f.nombre, b: true }, { t: ` (${f.tecnologia})`, b: false }]]);
  const [r1, r2] = todos(cuerpo, "a:rPr");
  r1.setAttribute("sz", String(s * 100));
  r2.setAttribute("sz", String(Math.round(Math.min(base, s * 0.8) * 100)));

  poner("corte", [[{ t: "Corte al:" }], [{ t: fechaLarga(f.corte), b: true }]]);
  poner("ubicacion", [[{ t: f.ubicacion }]]);
  poner("capacidad", f.capacidad.map((x) => [{ t: x }]));
  poner("socio", [[{ t: f.socio, b: true }]]);
  poner("fechas", [[{ t: dia(f.inversion) }], [{ t: dia(f.cod) }]]);
  poner("firma", [[{ t: "Firma del contrato", b: true }], [{ t: f.firma ? dia(f.firma) : "Pendiente" }]]);
  poner("plazas", [[{ t: f.plazas }]]);
  if (f.nota) poner("nota", [[{ t: "Nota: ", b: true }, { t: f.nota }]]);
  else quitar(o.get("nota"));
  poner("ruta", [[{ t: f.ruta }]]);

  const color = {
    "EN ELABORACION": "En elaboración", "EN ACTUALIZACION": "En actualización", "EN EVALUACION": "En evaluación",
    LIBERADO: "Liberado", LIBERADA: "Liberado", "N/A": "Liberado", CONCLUIDA: "Concluida", INICIADA: "Iniciada",
  };
  const limite = caja(o.get("lt titulo")).y - 4;
  const plan = ponerTabla(o, f, limite, (clave) => color[clave] && relleno(o.get(`estatus ${color[clave]}`)));
  ponerMapa(o, f, avisos);
  const linea = ponerLinea(o, f);

  // Identificadores únicos (PowerPoint pide "reparar" si se repiten).
  todos(doc, "p:cNvPr").forEach((c, i) => c.setAttribute("id", String(i + 1)));
  return { plan, limite, linea, avisos };
}

/** Portada y separadores: título (opcional) y fecha de corte. */
function dibujarPortada(doc, { titulo, corte }) {
  const o = objetos(doc);
  if (titulo) escribir(todos(o.get("titulo"), "p:txBody")[0], [[{ t: titulo }]]);
  escribir(todos(o.get("corte"), "p:txBody")[0], [[{ t: `${titulo ? "Corte al " : ""}${fechaLarga(corte)}` }]]);
}

module.exports = { dibujarFicha, dibujarPortada, objetos, caja, todos, hijos, hijo, nombreDe, EMU };
