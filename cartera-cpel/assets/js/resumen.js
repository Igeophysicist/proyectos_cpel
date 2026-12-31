/**
 * resumen.js (Cartera CPEL y Cartera Anteproyectos)
 * Resumen de la cartera en la pantalla previa (vista.js), debajo de las
 * tarjetas: indicadores y comparaciones entre proyectos, en HTML y CSS
 * (sin librería de gráficas). Cada proyecto lleva un enlace a su ficha
 * (a[data-i], lo atiende vista.js sin recargar la página).
 *
 *  - cpel(proyectos, hitos): indicadores, real vs. programado, línea de
 *    tiempo comparada (inicio → operación) e hitos de contrato.
 *  - anteproyectos(proyectos): indicadores, proyectos por nivel de estudio,
 *    real vs. programado y etapas comparadas (hoja PLAZOS).
 *
 * Potencia de los anteproyectos (ficha técnica): "Potencia Instalada" o
 * "Potencia Neta Garantizada (POI)"; en los híbridos, solo la de la CSP.
 *
 * Animaciones: animar(contenedor), ya pintado el resumen. Cada pieza entra
 * al aparecer en pantalla (una vez); con "reducir movimiento" no hay ninguna.
 *
 * Requiere: shared/text-utils.js, avance.js (CarteraAvance), shared/contador.js.
 * Expone: window.CarteraResumen { cpel, anteproyectos, potenciaAnte, animar }
 */
(function (global) {
  const { esc, slugify, parseDate, parseNumber, normalizeText, formatPct, formatPts } = global.TextUtils;
  const A = global.CarteraAvance;

  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : parseNumber(v));
  const mwTxt = (n) => `${Number(n.toFixed(1)).toLocaleString("es-MX")} MW`;
  const enlace = (i, nombre) => `<a class="rs-proy" href="?proyecto=${encodeURIComponent(slugify(nombre))}" data-i="${i}">${esc(nombre)}</a>`;
  const hoyMexico = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  // ------------------------------------------------------------ piezas
  /**
   * Anillos SVG concéntricos. anillos: [{ pct, clase }] de afuera hacia
   * adentro (0–100); centro: texto grande y pie: texto chico.
   */
  function anillos(lista, centro, pie = "") {
    const G = 7; // grosor
    const arcos = lista
      .map((a, k) => {
        const r = 45 - k * (G + 2);
        const c = 2 * Math.PI * r;
        const v = Math.max(0, Math.min(100, a.pct || 0));
        return `<circle class="rs-anillo__fondo" r="${r}" cx="50" cy="50"/>
          <circle class="rs-anillo__arco ${a.clase}" r="${r}" cx="50" cy="50" stroke-dasharray="${((v / 100) * c).toFixed(2)} ${c.toFixed(2)}"/>`;
      })
      .join("");
    return `<span class="rs-anillo"><svg viewBox="0 0 100 100" aria-hidden="true">${arcos}</svg><span class="rs-anillo__centro"><b>${centro}</b>${pie ? `<small>${pie}</small>` : ""}</span></span>`;
  }

  function kpis(items) {
    return `<div class="rs-kpis">${items
      .map((k) => `<div class="rs-kpi"><div class="rs-kpi__label">${esc(k.label)}</div><div class="rs-kpi__valor">${k.valor}</div>${k.meta ? `<div class="rs-kpi__meta">${k.meta}</div>` : ""}</div>`)
      .join("")}</div>`;
  }

  /** Anillos real (adentro) vs. programado (afuera) por proyecto, de mayor a menor atraso. */
  function realVsProg(filas) {
    const orden = filas.filter((f) => f.real !== null && f.prog !== null).sort((a, b) => a.real - a.prog - (b.real - b.prog));
    if (!orden.length) return `<p class="rs-vacio">Sin avances capturados.</p>`;
    return `
      <div class="rs-leyenda"><span><i class="rs-c-prog"></i>Programado (anillo de afuera)</span><span><i class="rs-c-real"></i>Real (adentro)</span></div>
      <ul class="rs-circulos">${orden
        .map((f) => {
          const diff = f.real - f.prog;
          const sem = A ? A.semaforo(diff) : diff >= 0 ? "ok" : "grave";
          return `
        <li class="rs-circulo">
          ${anillos([{ pct: f.prog, clase: "rs-c-prog" }, { pct: f.real, clase: "rs-c-real" }], formatPct(f.real), `Prog. ${formatPct(f.prog)}`)}
          <span class="rs-circulo__nombre">${enlace(f.i, f.nombre)}</span>
          <span class="rs-chip rs-chip--${sem}">${diff >= 0 ? (diff > 0 ? `+${formatPts(diff)} pts` : "Al día") : `−${formatPts(-diff)} pts`}</span>
        </li>`;
        })
        .join("")}
      </ul>`;
  }

  /**
   * Línea de tiempo comparada. filas: [{ i, nombre, ini, fin, tramos:
   * [{ ini, fin, clase, titulo }], marcas: [{ t, titulo }] }] con t en
   * días corridos. Escala de años común y línea de hoy.
   */
  function lineaTiempo(filas, hoy) {
    const validas = filas.filter((f) => Number.isFinite(f.ini) && Number.isFinite(f.fin));
    if (!validas.length) return `<p class="rs-vacio">Sin fechas registradas.</p>`;
    const d0 = new Date(Math.min(...validas.map((f) => f.ini)) * 864e5);
    const d1 = new Date(Math.max(...validas.map((f) => f.fin), hoy) * 864e5);
    const a0 = d0.getUTCFullYear();
    const a1 = d1.getUTCFullYear() + 1;
    const ini = Date.UTC(a0, 0, 1) / 864e5;
    const fin = Date.UTC(a1, 0, 1) / 864e5;
    const pos = (t) => ((t - ini) / (fin - ini)) * 100;
    const anios = [];
    for (let a = a0; a < a1; a++) anios.push(a);
    const regla = anios.map((a) => `<span style="left:${pos(Date.UTC(a, 0, 1) / 864e5)}%"><b>${a}</b><i>’${String(a).slice(2)}</i></span>`).join("");
    const hoyX = pos(hoy);
    return `
      <div class="rs-tl">
        <div class="rs-tl__regla"><div class="rs-tl__anios">${regla}</div></div>
        ${validas
          .map(
            (f) => `
        <div class="rs-tl__fila">
          <div class="rs-tl__nombre">${enlace(f.i, f.nombre)}</div>
          <div class="rs-tl__pista">
            ${anios.map((a) => `<i class="rs-tl__div" style="left:${pos(Date.UTC(a, 0, 1) / 864e5)}%"></i>`).join("")}
            ${(f.tramos || [{ ini: f.ini, fin: f.fin, clase: "", titulo: "" }])
              .map(
                (t) =>
                  `<span class="rs-tl__tramo ${t.clase || ""}" style="left:${pos(t.ini)}%;width:${Math.max(0.6, pos(t.fin) - pos(t.ini))}%" title="${esc(t.titulo || "")}"></span>`
              )
              .join("")}
            ${(f.marcas || []).map((m) => `<span class="rs-tl__marca" style="left:${pos(m.t)}%" title="${esc(m.titulo)}"></span>`).join("")}
            <span class="rs-tl__hoy" style="left:${hoyX}%"></span>
          </div>
        </div>`
          )
          .join("")}
        <div class="rs-tl__pie"><span class="rs-tl__hoy-etq"><i></i>Hoy</span>${filas.length > validas.length ? ` · ${filas.length - validas.length} sin fechas` : ""}</div>
      </div>`;
  }

  // ------------------------------------------------------- Cartera CPEL
  const diaIso = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return Date.UTC(y, m - 1, d) / 864e5;
  };
  const diaDe = (v) => {
    const d = parseDate(String(v ?? ""));
    return d ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 : NaN;
  };
  const fechaCorta = (t) => {
    const d = new Date(t * 864e5);
    return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  const potenciaCpel = (p) => {
    const n = num(p.ft_potencia) ?? num(p.ht_potencia);
    return Number.isFinite(n) ? n : null;
  };

  function hitosHtml(proyectos, hitos, hoyIso) {
    const H = global.CarteraHitos;
    if (!H) return "";
    const filas = proyectos.map((p, i) => ({ i, p, r: H.resumen(hitos[slugify(p.nombre)], hoyIso) })).filter((x) => x.r.total);
    if (!filas.length) return `<p class="rs-vacio">Sin hitos de contrato registrados.</p>`;
    return `
      <ul class="rs-circulos">${filas
        .map(({ i, p, r }) => {
          const vencidos = r.otrosVencidos + (r.actual && H.vencido(r.actual, hoyIso) ? 1 : 0);
          // Próximo por vencer: el pendiente más cercano que aún no vence.
          const sig = r.actual && !H.vencido(r.actual, hoyIso) ? r.actual : r.proximo;
          const prox = sig && sig.programada ? fechaCorta(diaIso(sig.programada)) : "";
          return `
        <li class="rs-circulo">
          ${anillos([{ pct: (r.pagados / r.total) * 100, clase: "rs-c-pagado" }], `${r.pagados}/${r.total}`, "pagados")}
          <span class="rs-circulo__nombre">${enlace(i, p.nombre)}</span>
          ${vencidos ? `<span class="rs-chip rs-chip--grave">${vencidos} vencido${vencidos === 1 ? "" : "s"}</span>` : ""}
          ${prox ? `<span class="rs-circulo__nota">Próximo: ${esc(prox)}</span>` : ""}
        </li>`;
        })
        .join("")}
      </ul>`;
  }

  function cpel(proyectos, hitos = {}) {
    const hoyIso = global.CarteraHitos ? global.CarteraHitos.hoyMexico() : hoyMexico();
    const hoy = diaIso(hoyIso);
    const filas = proyectos.map((p, i) => ({ i, nombre: p.nombre, real: num(p.avanceReal), prog: num(p.avanceProg) }));
    const con = filas.filter((f) => f.real !== null && f.prog !== null);
    const prom = (k) => (con.length ? con.reduce((s, f) => s + f[k], 0) / con.length : null);
    const atrasados = con.filter((f) => f.real - f.prog < 0).length;
    const mw = proyectos.map(potenciaCpel).filter((v) => v !== null);
    const timeline = proyectos.map((p, i) => {
      const t = { ini: diaDe(p.plazo_inicio_fecha), pru: diaDe(p.plazo_pruebas_fecha), ace: diaDe(p.plazo_aceptacion_fecha), op: diaDe(p.plazo_operacion_fecha) };
      const fin = Math.max(...[t.op, t.ace, t.pru].filter(Number.isFinite));
      return {
        i,
        nombre: p.nombre,
        ini: t.ini,
        fin,
        tramos: [{ ini: t.ini, fin, clase: fin < hoy ? "rs-tl__tramo--hecho" : "", titulo: `Inicio ${fechaCorta(t.ini)} → operación ${fechaCorta(fin)}` }],
        marcas: [
          ...(Number.isFinite(t.pru) ? [{ t: t.pru, titulo: `Inicio de pruebas: ${fechaCorta(t.pru)}` }] : []),
          ...(Number.isFinite(t.ace) ? [{ t: t.ace, titulo: `Aceptación: ${fechaCorta(t.ace)}` }] : []),
        ],
      };
    });
    return `
      <section class="card rs">
        <h2 class="card__title">Resumen de la cartera</h2>
        ${kpis([
          { label: "Proyectos", valor: proyectos.length },
          { label: "Potencia", valor: mw.length ? mwTxt(mw.reduce((s, v) => s + v, 0)) : "—", meta: "Suma de la ficha técnica" },
          { label: "Avance real promedio", valor: formatPct(prom("real")), meta: `Programado: ${formatPct(prom("prog"))}` },
          { label: "Con atraso", valor: `${atrasados} de ${con.length}`, meta: "Real menor al programado", cls: "riesgo" },
        ])}
        <h3 class="rs-h">Avance real vs. programado</h3>
        ${realVsProg(filas)}
        <h3 class="rs-h">Línea de tiempo: del inicio a la operación</h3>
        <p class="rs-nota">Las marcas son el inicio de pruebas y la aceptación.</p>
        ${lineaTiempo(timeline, hoy)}
        <h3 class="rs-h">Hitos de contrato</h3>
        ${hitosHtml(proyectos, hitos, hoyIso)}
      </section>`;
  }

  // --------------------------------------------------- Anteproyectos
  /** MW del anteproyecto según su ficha técnica (híbridos: solo la CSP). */
  function potenciaAnte(p) {
    const campos = (p.ficha || []).map((c) => ({ n: normalizeText(c.campo), v: num(c.valor) })).filter((c) => Number.isFinite(c.v));
    const busca = (re) => (campos.find((c) => re.test(c.n)) || {}).v;
    const v = busca(/POTENCIA NETA GARANTIZADA CSP/) ?? busca(/POTENCIA INSTALADA/) ?? busca(/POTENCIA NETA GARANTIZADA/);
    return Number.isFinite(v) ? v : null;
  }

  const mesDia = (ym, finDeMes) => {
    const [y, m] = String(ym).split("-").map(Number);
    return (finDeMes ? Date.UTC(y, m, 0) : Date.UTC(y, m - 1, 1)) / 864e5;
  };
  const NIVEL_NOMBRE = ["", "Gran Visión", "Prefactibilidad", "Factibilidad", "Evaluación financiera", "Paquete de concurso"];

  /** Dona por nivel: un segmento por nivel con proyectos; el total al centro. */
  function dona(n, total) {
    const r = 40;
    const c = 2 * Math.PI * r;
    let acum = 0;
    const segs = n
      .filter((x) => x.lista.length)
      .map((x) => {
        const largo = (x.lista.length / total) * c;
        const seg = `<circle class="rs-dona__seg nivel-${x.k}" r="${r}" cx="50" cy="50" stroke-dasharray="${Math.max(0, largo - 1.5).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-acum).toFixed(2)}"><title>${x.nombre}: ${x.lista.length}</title></circle>`;
        acum += largo;
        return seg;
      })
      .join("");
    return `<span class="rs-anillo rs-dona"><svg viewBox="0 0 100 100" aria-hidden="true">${segs}</svg><span class="rs-anillo__centro"><b>${total}</b><small>proyectos</small></span></span>`;
  }

  function niveles(proyectos) {
    const n = [1, 2, 3, 4, 5].map((k) => ({ k, nombre: NIVEL_NOMBRE[k], lista: proyectos.map((p, i) => ({ p, i })).filter((x) => x.p.nivelNum === k) }));
    const total = proyectos.length;
    return `
      <div class="rs-niveles">
        ${dona(n, total)}
        <ul class="rs-niveles__lista">${n
          .map(
            (x) => `<li class="nivel-${x.k}${x.lista.length ? "" : " rs-niveles--vacio"}"><span class="rs-niveles__nombre"><i></i>${x.k}. ${x.nombre} · <b>${x.lista.length}</b></span>${
              x.lista.length ? `<span class="rs-niveles__proy">${x.lista.map((y) => enlace(y.i, y.p.nombre)).join("")}</span>` : ""
            }</li>`
          )
          .join("")}</ul>
      </div>`;
  }

  function anteproyectos(proyectos) {
    const hoy = diaIso(hoyMexico());
    const filas = proyectos.map((p, i) => {
      const g = p.avance && p.avance.general;
      return { i, nombre: p.nombre, real: g ? num(g.real) : null, prog: g ? num(g.prog) : null };
    });
    const con = filas.filter((f) => f.real !== null && f.prog !== null);
    const prom = (k) => (con.length ? con.reduce((s, f) => s + f[k], 0) / con.length : null);
    const mw = proyectos.map(potenciaAnte).filter((v) => v !== null);
    const timeline = proyectos.map((p, i) => {
      const etapas = (p.plazos || []).filter((e) => e.inicio && e.fin);
      const tramos = etapas.map((e) => ({
        ini: mesDia(e.inicio),
        fin: mesDia(e.fin, true),
        clase: e.nivelNum ? `nivel-${e.nivelNum}` : "rs-tl__tramo--otro",
        titulo: `${e.etapa}: ${e.inicio} a ${e.fin}`,
      }));
      return { i, nombre: p.nombre, ini: Math.min(...tramos.map((t) => t.ini)), fin: Math.max(...tramos.map((t) => t.fin)), tramos };
    });
    return `
      <section class="card rs">
        <h2 class="card__title">Resumen de la cartera</h2>
        ${kpis([
          { label: "Anteproyectos", valor: proyectos.length },
          { label: "Potencia", valor: mw.length ? mwTxt(mw.reduce((s, v) => s + v, 0)) : "—", meta: "Instalada o garantizada; híbridos: solo CSP" },
          { label: "Avance real promedio", valor: formatPct(prom("real")), meta: `Programado: ${formatPct(prom("prog"))}` },
          { label: "Con atraso", valor: `${con.filter((f) => f.real - f.prog < 0).length} de ${con.length}`, meta: "Real menor al programado" },
        ])}
        <h3 class="rs-h">Proyectos por nivel de estudio</h3>
        ${niveles(proyectos)}
        <h3 class="rs-h">Avance real vs. programado</h3>
        ${realVsProg(filas)}
        <h3 class="rs-h">Etapas comparadas</h3>
        <p class="rs-nota">Cada etapa con el color de su nivel de estudio.</p>
        ${lineaTiempo(timeline, hoy)}
      </section>`;
  }

  // ----------------------------------------------------- animaciones
  /**
   * Las piezas esperan ocultas y, al verse, reciben "is-visto": el CSS
   * (cartera.css) llena anillos y barras, y Contador sube las cifras.
   */
  function animar(cont) {
    const reducir = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!cont || reducir || !("IntersectionObserver" in global)) return;
    cont.classList.add("rs-anima");
    const obs = new IntersectionObserver(
      (entradas) => {
        entradas
          .filter((e) => e.isIntersecting)
          .forEach((e, k) => {
            obs.unobserve(e.target);
            const espera = Math.min(k, 8) * 70; // las que se ven juntas entran una tras otra
            e.target.style.setProperty("--rs-espera", `${espera}ms`);
            e.target.classList.add("is-visto");
            if (global.Contador) global.Contador.animar(e.target.querySelectorAll(".rs-kpi__valor, .rs-anillo__centro b"), { ms: 1000 + espera }); // la cifra llega junto con su anillo
          });
      },
      { threshold: 0.2 }
    );
    cont.querySelectorAll(".rs-kpi, .rs-circulo, .rs-dona, .rs-niveles__lista > li, .rs-tl__fila").forEach((el) => obs.observe(el));
  }

  global.CarteraResumen = { cpel, anteproyectos, potenciaAnte, animar };
})(window);
