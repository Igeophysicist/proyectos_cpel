/**
 * semana-portal.js
 * Pinta la sección "Esta semana" del portal (index.html) con los cálculos
 * de semana-resumen.js. Lee los JSON, historiales y el registro de
 * actualizaciones que genera la Action "Datos"; no hay que capturar nada. Si algo no carga o aún no hay cortes
 * suficientes, la sección (o la tarjeta de ese tablero) no aparece.
 *
 * Mixtos muestra sus primeros cambios y "Ver más" para el resto
 * (shared/plegable.js). Cartera CPEL y Cartera Anteproyectos usan la misma
 * tabla; Anteproyectos agrega el nivel de estudio de cada proyecto.
 *
 * Requiere: shared/text-utils.js, shared/plegable.js y semana-resumen.js.
 */
(function () {
  const { esc, slugify } = window.TextUtils;
  const { resumenMixtos, resumenCartera } = window.SemanaResumen;

  const MIXTOS = "cartera-mixtos/";
  const CARTERA = "cartera-cpel/";
  const ANTEPROYECTOS = "cartera-anteproyectos/";

  const getJson = (url) =>
    fetch(url, { cache: "no-store" }).then((r) => {
      if (!r.ok) throw new Error(url + ": HTTP " + r.status);
      return r.json();
    });

  // Porcentajes y diferencias siempre con 2 decimales (TextUtils.formatPct / formatPts).
  const fmtPct = window.TextUtils.formatPct;
  const fmtNum = window.TextUtils.formatPts;
  const fecha = (s, opts) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("es-MX", opts).replace(/\./g, "");
  };
  const fCorta = (s) => fecha(s, { day: "numeric", month: "short" });
  const hoyLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  /** Flecha con el cambio (puntos porcentuales). */
  function delta(v) {
    if (v === null) return "";
    if (v === 0) return `<span class="semana-delta semana-delta--igual">= sin cambio</span>`;
    const sube = v > 0;
    return `<span class="semana-delta semana-delta--${sube ? "sube" : "baja"}" aria-label="${sube ? "subió" : "bajó"} ${fmtNum(v)} puntos">${sube ? "▲ +" : "▼ −"}${fmtNum(v)}</span>`;
  }

  const grupo = (g) => `<span class="semana-grupo semana-grupo--${esc(g.toLowerCase())}">${esc(g)}</span>`;

  function grupoLinea(c) {
    if (!c.grupoAhora) return "";
    if (c.grupoAntes && c.grupoAntes !== c.grupoAhora) {
      return `<div class="semana-item__linea">Grupo ${grupo(c.grupoAntes)} → ${grupo(c.grupoAhora)} <b class="semana-item__nota">cambió</b></div>`;
    }
    return `<div class="semana-item__linea">Grupo ${grupo(c.grupoAhora)} <span class="semana-item__nota">se mantuvo</span></div>`;
  }

  /** "Mié 30 sep · 6:10 p.m." (hora de la subida, por si hay varias el mismo día). */
  function cuando(e) {
    const d = new Date(e.excel);
    const dia = fecha(e.fecha, { weekday: "short", day: "numeric", month: "short" }).replace(/,? de /g, " ").replace(",", "");
    const hora = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });
    return `${dia[0].toUpperCase() + dia.slice(1)} · ${hora}`;
  }

  function htmlMixtos(r) {
    const semana = `del ${fCorta(r.semanaIni)} al ${fCorta(r.semanaFin)}`;
    const n = r.entradas.length;
    const sub = r.esActual
      ? `Semana ${semana} · ${n === 1 ? "1 actualización" : n + " actualizaciones"}`
      : `Última semana con actualizaciones: ${semana}`;
    const entradas = r.entradas
      .map(
        (e) => `
      <li class="semana-entrada">
        <div class="semana-entrada__fecha">${esc(cuando(e))}</div>
        <ul class="semana-list">${e.cambios
          .map(
            (c) => `
          <li class="semana-item">
            <a class="semana-item__nombre" href="${MIXTOS}?proyecto=${encodeURIComponent(c.slug)}">${esc(c.nombre)}</a>
            <div class="semana-item__linea">${
              c.diff === 0 ? `Parque ${fmtPct(c.ahora)} ${delta(0)}` : `Parque ${fmtPct(c.antes)} → ${fmtPct(c.ahora)} ${delta(c.diff)}`
            }</div>
            ${grupoLinea(c)}
          </li>`
          )
          .join("")}</ul>
      </li>`
      )
      .join("");
    return `
      <div class="semana-card__head">
        <h3 class="semana-card__h"><a class="semana-card__titulo" href="${MIXTOS}">Mixtos</a></h3>
        <div class="semana-card__sub">${sub}</div>
      </div>
      <ol class="semana-entradas">${entradas}</ol>`;
  }

  /** Flecha corta para la tabla de Cartera. */
  function flecha(v) {
    if (v === null) return "";
    if (v === 0) return `<span class="semana-delta semana-delta--igual" aria-label="sin cambio">=</span>`;
    return delta(v);
  }

  /**
   * Tabla de Cartera CPEL o Cartera Anteproyectos (con su nivel de estudio).
   * Con nivel, en celular el nombre va arriba a todo el ancho y debajo, en una
   * línea, el nivel y los números (landing.css). Los "role" conservan la tabla
   * para los lectores de pantalla aunque el CSS cambie el acomodo.
   */
  function htmlCartera(r, { base, titulo }) {
    const corte = r.esJueves ? fecha(r.fecha, { weekday: "long", day: "numeric", month: "short" }) : fCorta(r.fecha);
    const sub = `Corte del ${corte}` + (r.desde ? ` · cambio vs. ${fCorta(r.desde)}` : "");
    return `
      <div class="semana-card__head">
        <h3 class="semana-card__h"><a class="semana-card__titulo" href="${base}">${titulo}</a></h3>
        <div class="semana-card__sub">${sub}</div>
      </div>
      <div class="semana-tabla__wrap" tabindex="0" role="region" aria-label="${titulo}: avance por proyecto">
      <table role="table" class="semana-tabla${r.filas.some((f) => f.nivel) ? " semana-tabla--nivel" : ""}${r.desde ? " semana-tabla--cambio" : ""}">
        <thead role="rowgroup"><tr role="row">${["Proyecto", "Real", "Prog.", ...(r.desde ? ["Cambio"] : [])].map((t) => `<th role="columnheader" scope="col">${t}</th>`).join("")}</tr></thead>
        <tbody role="rowgroup">${r.filas
          .map(
            (f) => `
          <tr role="row">
            <td role="cell"><a class="semana-item__nombre" href="${base}?proyecto=${encodeURIComponent(f.slug)}">${esc(f.nombre)}</a>${
              f.nivel ? `<span class="semana-nivel${f.nivelNum ? " nivel-" + f.nivelNum : ""}">${esc(f.nivel)}</span>` : ""
            }</td>
            <td role="cell" class="semana-real">${fmtPct(f.real)}</td>
            <td role="cell">${fmtPct(f.prog)}</td>
            ${r.desde ? `<td role="cell">${flecha(f.cambio)}</td>` : ""}
          </tr>`
          )
          .join("")}</tbody>
      </table>
      </div>`;
  }

  function pintar(id, html) {
    const el = document.getElementById(id);
    if (!el || !html) return false;
    el.innerHTML = html;
    el.hidden = false;
    return true;
  }

  async function mixtos() {
    const { registros } = await getJson(MIXTOS + "data/actualizaciones.json");
    // Los proyectos de 2da ronda no cuentan en Mixtos (ver cartera-mixtos/assets/js/kpis.js).
    const esRonda2 = (c) => /\(\s*2\s*DA\.?\s+RONDA\s*\)/i.test(c.nombre);
    const sinRonda2 = registros
      .filter((r) => !r.cambios.length || r.cambios.some((c) => !esRonda2(c))) // una subida que solo cambió 2da ronda no se lista
      .map((r) => ({ ...r, cambios: r.cambios.filter((c) => !esRonda2(c)) }));
    const r = resumenMixtos(sinRonda2, hoyLocal());
    return r && htmlMixtos(r);
  }

  async function cartera() {
    const [datos, hist] = await Promise.all([getJson(CARTERA + "data/datos_proyectos.json"), getJson(CARTERA + "data/historial.json")]);
    const proyectos = datos.proyectos
      .map((p) => String(p.nombre || "").trim())
      .filter(Boolean)
      .map((nombre) => ({ slug: slugify(nombre), nombre }));
    const r = resumenCartera(hist.cortes, proyectos);
    return r && htmlCartera(r, { base: CARTERA, titulo: "Cartera CPEL" });
  }

  async function anteproyectos() {
    const [datos, hist] = await Promise.all([
      getJson(ANTEPROYECTOS + "data/anteproyectos.json"),
      getJson(ANTEPROYECTOS + "data/historial.json"),
    ]);
    const nivel = new Map();
    const proyectos = datos.proyectos
      .map((p) => ({ nombre: String(p.nombre || "").trim(), nivel: { texto: String(p.nivel || "").trim(), n: p.nivelNum } }))
      .filter((p) => p.nombre)
      .map((p) => {
        const slug = slugify(p.nombre);
        nivel.set(slug, p.nivel);
        return { slug, nombre: p.nombre };
      });
    const r = resumenCartera(hist.cortes, proyectos);
    if (!r) return null;
    // Los anteproyectos aún sin avance capturado no se listan.
    r.filas = r.filas.filter((f) => f.real !== null);
    if (!r.filas.length) return null;
    r.filas.forEach((f) => {
      const nv = nivel.get(f.slug) || {};
      f.nivel = nv.texto || "";
      f.nivelNum = nv.n || null;
    });
    return htmlCartera(r, { base: ANTEPROYECTOS, titulo: "Cartera Anteproyectos" });
  }

  async function init() {
    const seccion = document.getElementById("semana");
    if (!seccion) return;
    const res = await Promise.allSettled([mixtos(), cartera(), anteproyectos()]);
    res.forEach((r) => r.status === "rejected" && console.error("Esta semana:", r.reason));
    const ok = ["semanaMixtos", "semanaCartera", "semanaAnteproyectos"].map(
      (id, i) => res[i].status === "fulfilled" && pintar(id, res[i].value)
    );
    seccion.hidden = !ok.some(Boolean);
    // Mixtos: primeros cambios y "Ver más" (se mide ya visible).
    if (ok[0]) window.Plegable.aplicar(document.querySelector("#semanaMixtos .semana-entradas"));
  }

  document.addEventListener("DOMContentLoaded", init);
})();
