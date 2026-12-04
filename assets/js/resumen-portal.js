/**
 * resumen-portal.js
 * Pinta el "Resumen" del portal (index.html): indicadores de Mixtos y
 * Cartera CPEL, fechas clave de los próximos 30 días y lo que requiere
 * atención. Los cálculos están en resumen-calc.js. Si algún JSON no carga,
 * se muestra lo que sí cargó; sin nada, la sección no aparece.
 *
 * Requiere: shared/text-utils.js y resumen-calc.js.
 */
(function () {
  const { esc, slugify, formatPct, formatPts } = window.TextUtils;
  const R = window.ResumenCalc;
  const DIAS = 30;
  const GRUPOS_VISIBLES = 5; // días de la agenda antes de "Ver todas"

  const getJson = (url) =>
    fetch(url, { cache: "no-store" }).then((r) => {
      if (!r.ok) throw new Error(url + ": HTTP " + r.status);
      return r.json();
    });
  const opcional = (p) => p.catch(() => null);

  /** Fecha de hoy en la Ciudad de México, "AAAA-MM-DD". */
  const hoyMexico = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date()
    );
  const fecha = (iso, opts) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("es-MX", opts).replace(/\./g, "");
  };
  const fechaDia = (iso, hoy) => {
    const txt = fecha(iso, { weekday: "short", day: "numeric", month: "short" });
    if (iso === hoy) return `Hoy · ${txt}`;
    if (iso === R.sumarDias(hoy, 1)) return `Mañana · ${txt}`;
    return txt;
  };
  const enlace = (cartera, proyecto) =>
    `${cartera === "mixtos" ? "cartera-mixtos/" : "cartera-cpel/"}?proyecto=${encodeURIComponent(slugify(proyecto))}`;
  const ETIQUETA = { mixtos: "Mixtos", cartera: "Cartera" };

  // -------------------------------------------------------- indicadores
  function kpiMixtos(m) {
    const total = m.grupos.A + m.grupos.B + m.grupos.C || 1;
    const seg = (g) => `<span class="rkpi__seg rkpi__seg--${g.toLowerCase()}" style="width:${(m.grupos[g] / total) * 100}%"></span>`;
    return `
      <a class="rkpi" href="cartera-mixtos/">
        <span class="rkpi__label">Mixtos · avance global</span>
        <span class="rkpi__valor">${m.avancePromedio === null ? "—" : formatPct(m.avancePromedio)}</span>
        <span class="rkpi__barra" aria-hidden="true">${seg("A")}${seg("B")}${seg("C")}</span>
        <span class="rkpi__meta">${m.proyectos} proyectos · A ${m.grupos.A} · B ${m.grupos.B} · C ${m.grupos.C}</span>
      </a>`;
  }
  function kpiCartera(c) {
    return `
      <a class="rkpi" href="cartera-cpel/">
        <span class="rkpi__label">Cartera CPEL · avance real</span>
        <span class="rkpi__valor">${c.real === null ? "—" : formatPct(c.real)}</span>
        <span class="rkpi__barra rkpi__barra--doble" aria-hidden="true">
          <span class="rkpi__prog" style="width:${c.prog || 0}%"></span><span class="rkpi__real" style="width:${c.real || 0}%"></span>
        </span>
        <span class="rkpi__meta">Programado ${c.prog === null ? "—" : formatPct(c.prog)} · ${c.atrasos.length} de ${c.proyectos} con atraso</span>
      </a>`;
  }
  function kpiTramites(m) {
    const pct = m.tramites.aplicables ? (m.tramites.liberados / m.tramites.aplicables) * 100 : 0;
    return `
      <a class="rkpi" href="cartera-mixtos/">
        <span class="rkpi__label">Trámites liberados · Mixtos</span>
        <span class="rkpi__valor">${m.tramites.liberados}<small> de ${m.tramites.aplicables}</small></span>
        <span class="rkpi__barra" aria-hidden="true"><span class="rkpi__seg rkpi__seg--a" style="width:${pct}%"></span></span>
        <span class="rkpi__meta">${formatPct(pct)} de los trámites que aplican</span>
      </a>`;
  }
  function kpiAgenda(ev, hoy) {
    const primero = ev[0];
    return `
      <a class="rkpi" href="#resumenAgenda">
        <span class="rkpi__label">Próximos ${DIAS} días</span>
        <span class="rkpi__valor">${ev.length}<small> fecha${ev.length === 1 ? "" : "s"} clave</small></span>
        <span class="rkpi__meta">${primero ? `La primera: ${esc(fechaDia(primero.fecha, hoy).toLowerCase())}` : "Sin fechas en este periodo"}</span>
      </a>`;
  }

  // ------------------------------------------------------------ agenda
  function agendaHtml(ev, hoy) {
    if (!ev.length) return `<p class="resumen-vacio">No hay fechas clave en los próximos ${DIAS} días.</p>`;
    const dias = [];
    ev.forEach((e) => {
      let ult = dias[dias.length - 1];
      if (!ult || ult.fecha !== e.fecha) dias.push((ult = { fecha: e.fecha, items: [] }));
      // El mismo proyecto con varias fechas ese día: una sola línea.
      const igual = ult.items.find((x) => x.cartera === e.cartera && x.proyecto === e.proyecto);
      if (igual) igual.evento += ` · ${e.evento}`;
      else ult.items.push({ ...e });
    });
    const dia = (d, i) => `
      <li class="agenda-dia${i >= GRUPOS_VISIBLES ? " agenda-dia--extra" : ""}"${i >= GRUPOS_VISIBLES ? " hidden" : ""}>
        <div class="agenda-dia__fecha${d.fecha === hoy ? " agenda-dia__fecha--hoy" : ""}">${esc(fechaDia(d.fecha, hoy))}</div>
        <ul class="agenda-items">
          ${d.items
            .map(
              (e) => `
            <li class="agenda-item">
              <span class="agenda-item__cartera agenda-item__cartera--${e.cartera}">${ETIQUETA[e.cartera]}</span>
              <a class="agenda-item__proyecto" href="${enlace(e.cartera, e.proyecto)}">${esc(e.proyecto)}</a>
              <span class="agenda-item__evento">${esc(e.evento)}</span>
            </li>`
            )
            .join("")}
        </ul>
      </li>`;
    const resto = dias.length - GRUPOS_VISIBLES;
    return `
      <ol class="agenda">${dias.map(dia).join("")}</ol>
      ${resto > 0 ? `<button type="button" class="resumen-mas" id="agendaMas" aria-expanded="false">Ver ${resto} día${resto === 1 ? "" : "s"} más</button>` : ""}`;
  }

  // -------------------------------------------------- requiere atención
  /** Una entrada por proyecto: atraso grave y/o hitos de pago vencidos (primero el mayor atraso). */
  function atencionHtml(c, vencidos) {
    const porProyecto = new Map();
    const de = (nombre) => {
      const k = slugify(nombre);
      if (!porProyecto.has(k)) porProyecto.set(k, { nombre, atraso: null, vencidos: 0 });
      return porProyecto.get(k);
    };
    c.atrasos.filter((a) => a.semaforo === "grave").forEach((a) => (de(a.nombre).atraso = a));
    vencidos.forEach((v) => (de(v.proyecto).vencidos = v.vencidos));
    const filas = [...porProyecto.values()]
      .sort((x, y) => (x.atraso ? x.atraso.diff : 0) - (y.atraso ? y.atraso.diff : 0) || y.vencidos - x.vencidos)
      .map(
        (x) => `
        <li class="atencion-item">
          <a class="atencion-item__proyecto" href="${enlace("cartera", x.nombre)}">${esc(x.nombre)}</a>
          ${
            x.atraso
              ? `<span class="atencion-item__dato atencion-item__dato--grave">Atraso de ${formatPts(-x.atraso.diff)} pts</span>
          <span class="atencion-item__nota">Real ${formatPct(x.atraso.real)} · programado ${formatPct(x.atraso.prog)}</span>`
              : ""
          }
          ${
            x.vencidos
              ? `<span class="atencion-item__dato">${x.vencidos} hito${x.vencidos === 1 ? "" : "s"} de pago vencido${x.vencidos === 1 ? "" : "s"}</span>`
              : ""
          }
        </li>`
      );
    return filas.length ? `<ul class="atencion">${filas.join("")}</ul>` : `<p class="resumen-vacio">Nada pendiente por ahora.</p>`;
  }

  async function iniciar() {
    const seccion = document.getElementById("resumen");
    if (!seccion || !R) return;
    const [mixtos, cartera, hitos] = await Promise.all([
      opcional(getJson("cartera-mixtos/data/DATOS_MIXTOS.json")),
      opcional(getJson("cartera-cpel/data/datos_proyectos.json")),
      opcional(getJson("cartera-cpel/data/hitos.json")),
    ]);
    if (!mixtos && !cartera) return;
    const hoy = hoyMexico();
    const filasM = mixtos ? mixtos.proyectos || [] : [];
    const filasC = cartera ? cartera.proyectos || [] : [];
    const m = mixtos ? R.mixtos(filasM) : null;
    const c = cartera ? R.cartera(filasC) : null;
    const ev = R.agenda({ mixtos: filasM, cartera: filasC, hitos: hitos ? hitos.proyectos : {} }, hoy, DIAS);
    const vencidos = hitos ? R.hitosVencidos(hitos.proyectos, hoy) : [];

    document.getElementById("resumenKpis").innerHTML = [m && kpiMixtos(m), c && kpiCartera(c), m && kpiTramites(m), kpiAgenda(ev, hoy)]
      .filter(Boolean)
      .join("");
    document.getElementById("resumenAgenda").innerHTML = `
      <h3 class="resumen-card__titulo">Próximos ${DIAS} días</h3>
      <p class="resumen-card__sub">Inversión, construcción, plazos y pagos programados</p>
      ${agendaHtml(ev, hoy)}`;
    document.getElementById("resumenAtencion").innerHTML = `
      <h3 class="resumen-card__titulo">Requiere atención</h3>
      <p class="resumen-card__sub">Cartera CPEL: atraso grave y hitos de pago vencidos</p>
      ${c ? atencionHtml(c, vencidos) : `<p class="resumen-vacio">Sin datos de Cartera CPEL.</p>`}`;
    const mas = document.getElementById("agendaMas");
    if (mas) {
      mas.addEventListener("click", () => {
        const abrir = mas.getAttribute("aria-expanded") !== "true";
        seccion.querySelectorAll(".agenda-dia--extra").forEach((li) => (li.hidden = !abrir));
        mas.setAttribute("aria-expanded", String(abrir));
        mas.textContent = abrir ? "Ver menos" : mas.dataset.texto;
      });
      mas.dataset.texto = mas.textContent;
    }
    seccion.hidden = false;
  }

  iniciar().catch((err) => console.error(err));
})();
