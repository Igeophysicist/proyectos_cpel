/**
 * consulta.js
 * "Consulta de trámites" de Mixtos I: filtra los proyectos por trámite,
 * dónde aplica (Central, LT, ambos o cualquiera) y estatus, con filtros
 * extra de grupo, prioridad y socio. Muestra cuántos y cuáles cumplen, con
 * el estatus, el avance y la observación de cada trámite; una matriz
 * trámite × estatus (al tocar un número se consulta esa celda), y exporta
 * a PDF (en el visor de la presentación) o a Excel.
 *
 * Estatus: los del Excel. Un "Liberado" cuya observación dice
 * "condicionado/condicionada" (casi siempre, MISSE condicionada a la
 * Consulta Indígena) cuenta como Liberado; el botón "Solo con condición"
 * deja únicamente esos.
 *
 * La consulta queda en la dirección (?cq=mia&cqa=central&cqe=liberado),
 * así una liga guardada abre la misma consulta con los datos del día.
 *
 * Se calcula en el navegador con los datos ya publicados: no cambia el
 * Excel y funciona igual en Cloudflare y en GitHub Pages.
 *
 * Expone: window.AppConsulta { init, categoria, cumple, matriz, ESTADOS, … }
 */
(function (global) {
  const T = global.AppTramites;
  const { esc, normalizeText } = global.TextUtils;

  const XLSX_LIB = {
    src: "../assets/vendor/xlsx@0.20.3/dist/xlsx.core.min.js",
    integrity: "sha384-mnBT8sXCZGqGzeFvFdidh/dFZnwVtEn9eh9KkYSQXfJtUOzVku17NZodCX362Jw+",
  };

  // Categorías de estatus, en el orden en que se muestran.
  const ESTADOS = [
    { id: "liberado", nombre: "Liberado", color: "#D8E4BC" },
    { id: "na", nombre: "N/A", color: "#E4EAD7" },
    { id: "evaluacion", nombre: "En evaluación", color: "#FFFF99" },
    { id: "actualizacion", nombre: "En actualización", color: "#8DB4E2" },
    { id: "elaboracion", nombre: "En elaboración", color: "#E79999" },
    { id: "concluida", nombre: "Concluida", color: "#FABF8F" },
    { id: "iniciada", nombre: "Iniciada", color: "#D9D9D9" },
    { id: "otro", nombre: "Otro estatus", color: "#e7ebea" },
    { id: "sin", nombre: "Sin estatus", color: "#ffffff" },
  ];
  const ESTADO = Object.fromEntries(ESTADOS.map((e) => [e.id, e]));
  const LADOS = [
    { id: "central", nombre: "Central" },
    { id: "lt", nombre: "LT" },
    { id: "ambos", nombre: "Central y LT" },
    { id: "cualquiera", nombre: "Central o LT" },
  ];
  const PRIORIDADES = [
    { id: "P", nombre: "Prioritario" },
    { id: "CIMP", nombre: "CIM pendiente" },
    { id: "2RDA", nombre: "2da ronda" },
    { id: "NoP", nombre: "No prioritario" },
  ];
  const GRUPOS = ["A", "B", "C"];
  const POR_DEFECTO = { t: ["mia"], a: "central", e: ["liberado"], m: "todos", c: false, g: [], p: [], s: "" };

  // ------------------------------------------------------------- lógica
  const CONDICION = /condicionad[oa]/;
  /** Categoría de estatus de un trámite en un lado ("p" = Central, "lt"). */
  function categoria(item, lado) {
    const est = lado === "lt" ? item.estLt : item.estParque;
    if (!est) return "sin";
    const t = normalizeText(est.nombre).toLowerCase();
    if (/^liberad[oa]$/.test(t)) return "liberado";
    if (t === "n/a" || t === "na" || t === "no aplica") return "na";
    if (/^en evaluacion/.test(t)) return "evaluacion";
    if (/^en actualizacion/.test(t)) return "actualizacion";
    if (/^en elaboracion/.test(t)) return "elaboracion";
    if (/^concluid/.test(t)) return "concluida";
    if (/^iniciad/.test(t)) return "iniciada";
    return "otro";
  }

  /** ¿Liberado con una condición en la observación (p. ej., condicionado a la Consulta Indígena)? */
  function condicionado(item, lado) {
    const obs = lado === "lt" ? item.obsLt : item.obsParque;
    return categoria(item, lado) === "liberado" && CONDICION.test(normalizeText(obs || "").toLowerCase());
  }

  /** ¿El trámite cumple con los estatus elegidos en el lado pedido? (soloCond: solo liberados con condición) */
  function cumpleTramite(item, lado, estados, soloCond = false) {
    const ok = (l) => (!estados.length || estados.includes(categoria(item, l))) && (!soloCond || condicionado(item, l));
    if (lado === "central") return ok("p");
    if (lado === "lt") return ok("lt");
    if (lado === "ambos") return ok("p") && ok("lt");
    return ok("p") || ok("lt");
  }

  /** Proyectos (de data.js) que cumplen la consulta q. */
  function cumple(proyectos, q) {
    return proyectos.filter((p) => {
      if (!p.tramites) return false;
      if (q.g.length && !q.g.includes(p.grupo)) return false;
      if (q.p.length && !q.p.includes(p.prioridad)) return false;
      if (q.s && p.socio !== q.s) return false;
      if (!q.t.length) return true;
      const items = q.t.map((id) => p.tramites.find((x) => x.id === id)).filter(Boolean);
      const r = items.map((it) => cumpleTramite(it, q.a, q.e, q.c));
      return q.m === "alguno" ? r.some(Boolean) : r.every(Boolean);
    });
  }

  /** Conteo trámite × estatus (proyectos), para Central y LT. */
  function matriz(proyectos) {
    return T.TRAMITES.map((t) => {
      const fila = { tramite: t, p: {}, lt: {} };
      ESTADOS.forEach((e) => {
        fila.p[e.id] = 0;
        fila.lt[e.id] = 0;
      });
      proyectos.forEach((pr) => {
        const it = pr.tramites && pr.tramites.find((x) => x.id === t.id);
        if (!it) return;
        fila.p[categoria(it, "p")]++;
        fila.lt[categoria(it, "lt")]++;
      });
      return fila;
    });
  }

  // ------------------------------------------------------- dirección
  // La consulta va en la parte "?" de la dirección (cq=mia&cqa=central&cqe=liberado…),
  // no en "#": así, quien abre la liga sin sesión llega a la misma consulta
  // después de escribir la contraseña (el servidor nunca recibe lo que va
  // después de "#"). url-state.js conserva estos parámetros.
  const CLAVES = ["cq", "cqa", "cqe", "cqm", "cqc", "cqg", "cqp", "cqs"];
  function leerUrl() {
    const ps = new URLSearchParams(global.location.search);
    if (!ps.has("cq")) return null;
    const lista = (k) => (ps.get(k) || "").split(",").filter(Boolean);
    const q = { ...POR_DEFECTO };
    q.t = lista("cq").filter((id) => T.TRAMITES.some((x) => x.id === id));
    if (LADOS.some((l) => l.id === ps.get("cqa"))) q.a = ps.get("cqa");
    if (ps.has("cqe")) q.e = lista("cqe").filter((id) => ESTADO[id]);
    if (ps.get("cqm") === "alguno") q.m = "alguno";
    q.c = ps.get("cqc") === "1";
    q.g = lista("cqg").filter((g) => GRUPOS.includes(g));
    q.p = lista("cqp").filter((p) => PRIORIDADES.some((x) => x.id === p));
    q.s = ps.get("cqs") || "";
    return q;
  }
  /** Escribe la consulta en la dirección (q = null la quita), sin tocar los demás parámetros. */
  function escribirUrl(q) {
    const ps = new URLSearchParams(global.location.search);
    CLAVES.forEach((k) => ps.delete(k));
    if (q) {
      ps.set("cq", q.t.join(",") || "todos");
      ps.set("cqa", q.a);
      ps.set("cqe", q.e.join(","));
      if (q.m === "alguno") ps.set("cqm", "alguno");
      if (q.c) ps.set("cqc", "1");
      if (q.g.length) ps.set("cqg", q.g.join(","));
      if (q.p.length) ps.set("cqp", q.p.join(","));
      if (q.s) ps.set("cqs", q.s);
    }
    const query = ps.toString().replace(/%2C/g, ",");
    global.history.replaceState(null, "", global.location.pathname + (query ? "?" + query : "") + global.location.hash);
  }

  // ------------------------------------------------------------ textos
  const nombreTramite = (id) => (T.TRAMITES.find((x) => x.id === id) || {}).nombre || id;
  const lista = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
  /** "MIA – DTU en Central: Liberado" */
  function resumenFiltros(q) {
    const partes = [];
    const tr = q.t.length ? lista(q.t.map(nombreTramite)) : "Todos los trámites";
    const lado = LADOS.find((l) => l.id === q.a).nombre;
    const est = q.e.length ? lista(q.e.map((id) => ESTADO[id].nombre)) : "cualquier estatus";
    partes.push(`${tr} · ${lado}: ${est}${q.c ? " (solo con condición)" : ""}${q.t.length > 1 ? (q.m === "alguno" ? " (al menos uno)" : " (todos)") : ""}`);
    if (q.g.length) partes.push(`Grupo ${lista(q.g)}`);
    if (q.p.length) partes.push(lista(q.p.map((id) => PRIORIDADES.find((x) => x.id === id).nombre)));
    if (q.s) partes.push(`Socio: ${q.s}`);
    return partes.join(" · ");
  }
  const pctTxt = (v) => (v === null || v === undefined ? "—" : `${Number(v.toFixed(2))}%`);
  const estNombre = (it, l) => {
    const e = l === "lt" ? it.estLt : it.estParque;
    if (!e) return "Sin estatus";
    return condicionado(it, l) ? `${e.nombre} (con condición)` : e.nombre;
  };
  const obsDe = (it, l) => (l === "lt" ? it.obsLt : it.obsParque) || "";
  /** Central y LT iguales (o trámite compartido): se muestran juntos. */
  const igual = (it) =>
    it.compartido || (categoria(it, "p") === categoria(it, "lt") && it.avParque === it.avLt && obsDe(it, "p") === obsDe(it, "lt"));

  // ------------------------------------------------------------- vista
  let proyectos = () => [];
  let fecha = null;
  let q = { ...POR_DEFECTO };
  const $ = (id) => document.getElementById(id);

  function chip(grupo, id, texto, activo, extra = "") {
    return `<button type="button" class="cq-chip${activo ? " is-on" : ""}" data-cq="${grupo}" data-id="${esc(id)}" aria-pressed="${activo}"${extra}>${texto}</button>`;
  }

  function pintarFiltros() {
    const todos = proyectos();
    const socios = Array.from(new Set(todos.map((p) => p.socio).filter(Boolean))).sort((a, b) => a.localeCompare(b, "es"));
    $("cq-tramites").innerHTML = T.TRAMITES.map((t) => chip("t", t.id, esc(t.nombre), q.t.includes(t.id))).join("");
    $("cq-lados").innerHTML = LADOS.map((l) => chip("a", l.id, esc(l.nombre), q.a === l.id)).join("");
    $("cq-modo").hidden = q.t.length < 2;
    $("cq-modo").innerHTML = `<span>Si eliges varios trámites, el proyecto debe cumplir:</span>${chip("m", "todos", "Todos", q.m === "todos")}${chip("m", "alguno", "Al menos uno", q.m === "alguno")}`;
    $("cq-estados").innerHTML = ESTADOS.filter((e) => e.id !== "otro" || conteoEstado("otro"))
      .map((e) => chip("e", e.id, `<i style="background:${e.color}"></i>${esc(e.nombre)}`, q.e.includes(e.id)))
      .join("");
    $("cq-cond").innerHTML = chip("c", "1", "Solo con condición", q.c, ' title="Solo los liberados con una condición en la observación (p. ej., condicionados a la Consulta Indígena)"');
    $("cq-grupos").innerHTML = GRUPOS.map((g) => chip("g", g, `Grupo ${g}`, q.g.includes(g))).join("");
    $("cq-prioridad").innerHTML = PRIORIDADES.map((x) => chip("p", x.id, esc(x.nombre), q.p.includes(x.id))).join("");
    $("cq-socio").innerHTML = `<option value="">Todos los socios</option>${socios.map((s) => `<option${s === q.s ? " selected" : ""}>${esc(s)}</option>`).join("")}`;
  }
  const conteoEstado = (id) =>
    proyectos().some((p) => p.tramites && p.tramites.some((it) => categoria(it, "p") === id || categoria(it, "lt") === id));

  function pill(it, l) {
    const c = categoria(it, l);
    const av = l === "lt" ? it.avLt : it.avParque;
    return `<span class="cq-pill" style="background:${ESTADO[c].color}">${esc(estNombre(it, l))}</span><span class="cq-av">${pctTxt(av)}</span>`;
  }

  function pintarResultado() {
    const todos = proyectos();
    const res = cumple(todos, q);
    $("cq-total").innerHTML = `<b>${res.length}</b> de ${todos.length} proyectos`;
    $("cq-desc").textContent = resumenFiltros(q);
    const ids = q.t.length ? q.t : T.TRAMITES.map((t) => t.id);
    $("cq-lista").innerHTML = res.length
      ? res
          .map((p, i) => {
            const items = ids.map((id) => p.tramites.find((x) => x.id === id)).filter(Boolean);
            return `
          <li class="cq-proy">
            <div class="cq-proy__head">
              <span class="cq-proy__n">${i + 1}</span>
              <div class="cq-proy__nombre"><b>${esc(p.nombre)}</b><span>${esc(p.socio)}${p.grupo ? ` · Grupo ${esc(p.grupo)}` : ""}</span></div>
            </div>
            ${items
              .map((it) => {
                const junto = igual(it);
                const lado = (l, rotulo) => `
                <div class="cq-lado"><span class="cq-lado__r">${rotulo}</span>${pill(it, l)}</div>
                ${obsDe(it, l) ? `<p class="cq-obs">${esc(obsDe(it, l))}</p>` : ""}`;
                return `
            <div class="cq-tram">
              <div class="cq-tram__nombre">${esc(it.nombre)}</div>
              ${junto ? lado("p", it.compartido ? "Central y LT" : "Central y LT") : lado("p", "Central") + lado("lt", "LT")}
            </div>`;
              })
              .join("")}
          </li>`;
          })
          .join("")
      : `<li class="cq-vacio">Ningún proyecto cumple esta consulta.</li>`;
    pintarMatriz();
  }

  function pintarMatriz() {
    const base = cumple(proyectos(), { ...q, t: [], e: [] }); // solo grupo/prioridad/socio
    const m = matriz(base);
    const usados = ESTADOS.filter((e) => m.some((f) => f.p[e.id] || f.lt[e.id]));
    const celda = (f, e, l) => {
      const n = f[l][e.id];
      return n ? `<button type="button" class="cq-num" data-cq-celda="${f.tramite.id}|${e.id}|${l === "p" ? "central" : "lt"}">${n}</button>` : `<span class="cq-cero">·</span>`;
    };
    $("cq-matriz").innerHTML = `
      <table class="cq-tabla">
        <thead>
          <tr><th rowspan="2">Trámite</th>${usados.map((e) => `<th colspan="2"><i style="background:${e.color}"></i>${esc(e.nombre)}</th>`).join("")}</tr>
          <tr>${usados.map(() => `<th class="cq-sub">C</th><th class="cq-sub">LT</th>`).join("")}</tr>
        </thead>
        <tbody>
          ${m
            .map(
              (f) => `<tr><th>${esc(f.tramite.nombre)}</th>${usados
                .map((e) => (f.tramite.parque === f.tramite.lt ? `<td colspan="2">${celda(f, e, "p")}</td>` : `<td>${celda(f, e, "p")}</td><td>${celda(f, e, "lt")}</td>`))
                .join("")}</tr>`
            )
            .join("")}
        </tbody>
      </table>
      <p class="cq-nota">${base.length} proyectos${base.length !== proyectos().length ? " (con los filtros de grupo, prioridad o socio)" : ""}. C = Central. Toca un número para ver esos proyectos.</p>`;
  }

  function actualizar() {
    pintarFiltros();
    pintarResultado();
    escribirUrl(q);
  }

  // ---------------------------------------------------------- exportar
  function nombreArchivo(ext) {
    const d = new Date();
    const dos = (n) => String(n).padStart(2, "0");
    return `Consulta_Tramites_Mixtos_${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}.${ext}`;
  }
  const fechaTexto = () => (fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? global.TextUtils.formatDateShort(fecha) : "");

  /** Filas planas: una por proyecto y trámite. */
  function filasExport(res, ids) {
    const out = [];
    res.forEach((p, i) =>
      ids.forEach((id) => {
        const it = p.tramites.find((x) => x.id === id);
        if (!it) return;
        out.push({
          n: i + 1,
          proyecto: p.nombre,
          socio: p.socio,
          grupo: p.grupo,
          tramite: it.nombre,
          compartido: it.compartido,
          estC: estNombre(it, "p"),
          catC: categoria(it, "p"),
          avC: it.avParque,
          obsC: obsDe(it, "p"),
          estLT: estNombre(it, "lt"),
          catLT: categoria(it, "lt"),
          avLT: it.avLt,
          obsLT: obsDe(it, "lt"),
        });
      })
    );
    return out;
  }

  let xlsxPromise = null;
  function cargarXlsx() {
    if (global.XLSX) return Promise.resolve(global.XLSX);
    if (!xlsxPromise) {
      xlsxPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = XLSX_LIB.src;
        s.integrity = XLSX_LIB.integrity;
        s.crossOrigin = "anonymous";
        s.onload = () => resolve(global.XLSX);
        s.onerror = () => reject(new Error("No se pudo cargar " + XLSX_LIB.src));
        document.head.appendChild(s);
      }).catch((err) => {
        xlsxPromise = null;
        throw err;
      });
    }
    return xlsxPromise;
  }

  async function exportarExcel() {
    const XLSX = await cargarXlsx();
    const todos = proyectos();
    const res = cumple(todos, q);
    const ids = q.t.length ? q.t : T.TRAMITES.map((t) => t.id);
    const enc = ["No.", "Proyecto", "Socio", "Grupo", "Trámite", "Estatus Central", "Avance Central", "Observación Central", "Estatus LT", "Avance LT", "Observación LT"];
    const filas = filasExport(res, ids).map((f) => [f.n, f.proyecto, f.socio, f.grupo, f.tramite, f.estC, f.avC === null ? "" : f.avC / 100, f.obsC, f.estLT, f.avLT === null ? "" : f.avLT / 100, f.obsLT]);
    const aoa = [
      ["Consulta de trámites y permisos · Proyectos Mixtos, primera ronda"],
      [`Datos al ${fechaTexto()}`],
      [resumenFiltros(q)],
      [`${res.length} de ${todos.length} proyectos`],
      [],
      enc,
      ...filas,
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [5, 34, 20, 7, 22, 20, 10, 60, 20, 10, 60].map((w) => ({ wch: w }));
    for (let r = 6; r < aoa.length; r++)
      [6, 9].forEach((c) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === "number") ws[ref].z = "0.00%";
      });
    ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 5, c: 0 }, e: { r: Math.max(5, aoa.length - 1), c: enc.length - 1 } }) };
    // Hoja "Resumen": matriz trámite × estatus (Central / LT).
    const base = cumple(todos, { ...q, t: [], e: [] });
    const m = matriz(base);
    const usados = ESTADOS.filter((e) => m.some((f) => f.p[e.id] || f.lt[e.id]));
    const aoaM = [
      ["Proyectos por trámite y estatus"],
      [`Datos al ${fechaTexto()} · ${base.length} proyectos`],
      [],
      ["Trámite", ...usados.flatMap((e) => [`${e.nombre} (Central)`, `${e.nombre} (LT)`])],
      ...m.map((f) => [f.tramite.nombre, ...usados.flatMap((e) => [f.p[e.id], f.tramite.parque === f.tramite.lt ? "" : f.lt[e.id]])]),
    ];
    const wsM = XLSX.utils.aoa_to_sheet(aoaM);
    wsM["!cols"] = [{ wch: 26 }, ...usados.flatMap(() => [{ wch: 14 }, { wch: 14 }])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Consulta");
    XLSX.utils.book_append_sheet(wb, wsM, "Resumen");
    XLSX.writeFile(wb, nombreArchivo("xlsx"));
  }

  /** PDF horizontal tamaño carta: encabezado, filtros, conteo y tabla. */
  function crearPdf(jsPDF, { logo }) {
    const R = global.AppReporte;
    const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape" });
    const d = R.dibujante(pdf);
    const W = pdf.internal.pageSize.getWidth();
    const H = pdf.internal.pageSize.getHeight();
    const M = 28;
    const todos = proyectos();
    const res = cumple(todos, q);
    const ids = q.t.length ? q.t : T.TRAMITES.map((t) => t.id);
    const filas = filasExport(res, ids);
    const VERDE = "#235B4E";
    const cols = [
      { t: "#", w: 18 },
      { t: "Proyecto", w: 150 },
      { t: "Trámite", w: 78 },
      { t: "Central", w: 92 },
      { t: "LT", w: 92 },
      { t: "Observación", w: W - 2 * M - 18 - 150 - 78 - 92 - 92 },
    ];
    let y = M;
    const cabecera = (primera) => {
      y = M;
      if (logo) pdf.addImage(logo, "PNG", M, y, (594 / 97) * 26, 26);
      pdf.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(35, 91, 78);
      pdf.text("COMISIÓN FEDERAL DE ELECTRICIDAD", W - M, y + 8, { align: "right" });
      pdf.setFont("helvetica", "normal").setFontSize(8).setTextColor(60, 60, 60);
      pdf.text("Coordinación de Proyectos de Energías Limpias · Gerencia de Construcción", W - M, y + 19, { align: "right" });
      y += 36;
      if (primera) {
        pdf.setFont("helvetica", "bold").setFontSize(13).setTextColor(20, 20, 20);
        pdf.text("Consulta de trámites y permisos · Proyectos Mixtos, primera ronda", M, y + 10);
        pdf.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(80, 80, 80);
        pdf.text(`Datos al ${fechaTexto()}`, W - M, y + 10, { align: "right" });
        y += 22;
        const desc = pdf.splitTextToSize(resumenFiltros(q), W - 2 * M - 150);
        pdf.setFontSize(9).setTextColor(40, 40, 40).text(desc, M, y + 8);
        pdf.setFont("helvetica", "bold").setFontSize(12).setTextColor(35, 91, 78);
        pdf.text(`${res.length} de ${todos.length} proyectos`, W - M, y + 9, { align: "right" });
        y += 10 + desc.length * 11;
      }
      let x = M;
      cols.forEach((c) => {
        d.relleno(x, y, c.w, 16, VERDE);
        d.texto(c.t, x, y, c.w, 16, { size: 7.5, bold: true, color: "#FFFFFF", alinear: c.t === "#" ? "center" : "left", pad: 4 });
        x += c.w;
      });
      y += 16;
    };
    cabecera(true);
    const linea = 8.6;
    pdf.setFontSize(7);
    filas.forEach((f, i) => {
      const junto = f.compartido || (f.catC === f.catLT && f.avC === f.avLT && f.obsC === f.obsLT);
      const obs = junto ? f.obsC : [f.obsC && `Central: ${f.obsC}`, f.obsLT && `LT: ${f.obsLT}`].filter(Boolean).join("\n");
      pdf.setFont("helvetica", "normal").setFontSize(7);
      const lObs = obs ? pdf.splitTextToSize(obs, cols[5].w - 8) : [];
      pdf.setFont("helvetica", "bold").setFontSize(7.5);
      const lProy = pdf.splitTextToSize(`${f.proyecto}`, cols[1].w - 10);
      const nueva = i === 0 || filas[i - 1].proyecto !== f.proyecto;
      const alto = Math.max(22, (Math.max(lObs.length, nueva ? lProy.length + 1 : 1) + 0.6) * linea);
      if (y + alto > H - M) {
        pdf.addPage();
        cabecera(false);
      }
      let x = M;
      const fondo = f.n % 2 ? "#FFFFFF" : "#F4F6F5";
      cols.forEach((c) => {
        d.relleno(x, y, c.w, alto, fondo);
        x += c.w;
      });
      if (nueva) {
        d.texto(String(f.n), M, y, cols[0].w, 14, { size: 7.5, bold: true, alinear: "center" });
        pdf.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(20, 20, 20);
        pdf.text(lProy, M + cols[0].w + 4, y + 9);
        pdf.setFont("helvetica", "normal").setFontSize(6.5).setTextColor(90, 90, 90);
        pdf.text(`${f.socio}${f.grupo ? ` · Grupo ${f.grupo}` : ""}`, M + cols[0].w + 4, y + 9 + lProy.length * linea);
      }
      let xc = M + cols[0].w + cols[1].w;
      d.texto(f.tramite, xc, y, cols[2].w, 14, { size: 7, bold: true, pad: 4 });
      xc += cols[2].w;
      const celdaEst = (cat, est, av, xx, w) => {
        d.relleno(xx + 3, y + 3, w - 6, 11, ESTADO[cat].color === "#ffffff" ? "#EEEEEE" : ESTADO[cat].color);
        d.texto(est, xx + 3, y + 3, w - 6, 11, { size: 6.5, bold: true, alinear: "center" });
        d.texto(pctTxt(av), xx, y + 14, w, 9, { size: 6.5, color: "#555555", alinear: "center" });
      };
      if (junto) {
        celdaEst(f.catC, f.estC, f.avC, xc, cols[3].w + cols[4].w);
      } else {
        celdaEst(f.catC, f.estC, f.avC, xc, cols[3].w);
        celdaEst(f.catLT, f.estLT, f.avLT, xc + cols[3].w, cols[4].w);
      }
      xc += cols[3].w + cols[4].w;
      pdf.setFont("helvetica", "normal").setFontSize(7).setTextColor(40, 40, 40);
      if (lObs.length) pdf.text(lObs, xc + 4, y + 9);
      d.caja(M, y, W - 2 * M, alto, "#D5DCD9", 0.4);
      y += alto;
    });
    if (!filas.length) {
      pdf.setFont("helvetica", "italic").setFontSize(9).setTextColor(90, 90, 90).text("Ningún proyecto cumple esta consulta.", M, y + 16);
    }
    const total = pdf.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      pdf.setPage(i);
      pdf.setFont("helvetica", "normal").setFontSize(7).setTextColor(120, 120, 120);
      pdf.text(`Página ${i} de ${total}`, W - M, H - 14, { align: "right" });
      pdf.text("Liberado (con condición): liberado, con una condición en la observación (p. ej., condicionado a la Consulta Indígena).", M, H - 14);
    }
    return pdf;
  }

  async function exportarPdf() {
    const R = global.AppReporte;
    const [jsPDF, logo] = await Promise.all([R.cargarJsPdf(), R.cargarLogo()]);
    const pdf = crearPdf(jsPDF, { logo });
    await R.mostrar(new File([pdf.output("blob")], nombreArchivo("pdf"), { type: "application/pdf" }), {
      titulo: "Consulta de trámites",
      sub: resumenFiltros(q),
    });
  }

  async function exportar(tipo, btn) {
    btn.disabled = true;
    btn.classList.add("is-generando");
    try {
      if (tipo === "pdf") await exportarPdf();
      else await exportarExcel();
    } catch (err) {
      console.error(err);
      global.alert("No se pudo exportar la consulta. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-generando");
    }
  }

  // ----------------------------------------------------------- eventos
  function abrir() {
    const panel = $("consulta");
    q = leerUrl() || q;
    actualizar();
    global.Dialog.open(panel, {
      onClose: () => {
        escribirUrl(null);
      },
    });
  }

  function alternar(arr, id) {
    return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
  }

  function init(opts) {
    proyectos = opts.proyectos;
    fecha = opts.fecha;
    const panel = $("consulta");
    const btn = $("consulta-btn");
    if (!panel || !btn) return;
    btn.disabled = false;
    btn.addEventListener("click", abrir);
    panel.addEventListener("click", (e) => {
      if (e.target.closest("[data-close-consulta]")) return global.Dialog.close(panel);
      const c = e.target.closest("[data-cq]");
      if (c) {
        const { cq, id } = c.dataset;
        if (cq === "t") q.t = alternar(q.t, id);
        else if (cq === "e") q.e = alternar(q.e, id);
        else if (cq === "g") q.g = alternar(q.g, id);
        else if (cq === "p") q.p = alternar(q.p, id);
        else if (cq === "a") q.a = id;
        else if (cq === "m") q.m = id;
        else if (cq === "c") {
          q.c = !q.c;
          if (q.c && !q.e.includes("liberado")) q.e = [...q.e, "liberado"];
        }
        return actualizar();
      }
      const celda = e.target.closest("[data-cq-celda]");
      if (celda) {
        const [t, est, lado] = celda.dataset.cqCelda.split("|");
        q = { ...q, t: [t], e: [est], a: lado };
        actualizar();
        $("cq-resultado").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (e.target.closest("[data-cq-limpiar]")) {
        q = { ...POR_DEFECTO, t: [], e: [] };
        return actualizar();
      }
      const exp = e.target.closest("[data-cq-exportar]");
      if (exp) exportar(exp.dataset.cqExportar, exp);
      if (e.target.closest("[data-cq-copiar]")) {
        const url = global.location.href;
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
          .then(() => {
            const b = e.target.closest("[data-cq-copiar]");
            const antes = b.textContent;
            b.textContent = "Liga copiada";
            setTimeout(() => (b.textContent = antes), 1600);
          })
          .catch(() => global.prompt("Copia la liga de esta consulta:", url));
      }
    });
    $("cq-socio").addEventListener("change", (e) => {
      q.s = e.target.value;
      actualizar();
    });
    if (leerUrl()) abrir();
  }

  /** Abre la consulta con un filtro dado (p. ej., desde la gráfica de estatus del Resumen). */
  function abrirCon(parcial) {
    q = { ...POR_DEFECTO, ...parcial };
    escribirUrl(q);
    abrir();
  }

  global.AppConsulta = { init, abrirCon, categoria, cumple, matriz, ESTADOS, resumenFiltros, leerUrl, CLAVES };
})(window);
