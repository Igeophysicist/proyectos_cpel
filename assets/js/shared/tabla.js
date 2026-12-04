/**
 * tabla.js — Tabla comparativa ordenable (Mixtos y Cartera CPEL).
 *
 * Una fila por proyecto y una columna por dato. Tocar un encabezado ordena
 * por esa columna (otra vez: al revés); los datos vacíos van siempre al
 * final. El nombre del proyecto (primera columna, fija al desplazarse a
 * los lados) abre su ficha. Los estilos están en assets/css/tabla.css.
 *
 * Columnas: [{ id, titulo, tipo: "texto" | "num", valor: (fila) => número |
 *   texto | null (para ordenar), celda: (fila) => HTML ya escapado,
 *   dir: "asc" | "desc" (opcional: dirección al tocarla por primera vez),
 *   nombre: true (solo la primera, el botón que abre la ficha) }]
 *
 * Requiere: shared/text-utils.js (solo en el navegador).
 * Expone: window.TablaComparativa = { render, ordenar, alternar, BOTONES_VISTA }
 *         (o module.exports en Node, para las pruebas)
 */
(function (global) {
  const vacio = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v));

  /** Copia de filas ordenada por la columna (dir "asc" | "desc"); vacíos al final. */
  function ordenar(filas, columna, dir = "asc") {
    const signo = dir === "desc" ? -1 : 1;
    const nombre = (f) => String(f.nombre || ""); // desempate: por nombre del proyecto
    return filas
      .map((f, i) => ({ f, i, v: columna.valor(f) }))
      .sort((a, b) => {
        const va = vacio(a.v);
        const vb = vacio(b.v);
        if (va || vb) return va === vb ? a.i - b.i : va ? 1 : -1;
        const c =
          columna.tipo === "num"
            ? a.v - b.v
            : String(a.v).localeCompare(String(b.v), "es", { numeric: true, sensitivity: "base" });
        return c * signo || nombre(a.f).localeCompare(nombre(b.f), "es") || a.i - b.i;
      })
      .map((x) => x.f);
  }

  /** Orden siguiente al tocar el encabezado de "columna": una columna nueva
   * empieza en su dirección natural (columna.dir, o números de mayor a menor
   * y textos A-Z); la misma columna, al revés. */
  function alternar(orden, columna) {
    const col = columna.id;
    if (orden && orden.col === col) return { col, dir: orden.dir === "asc" ? "desc" : "asc" };
    return { col, dir: columna.dir || (columna.tipo === "num" ? "desc" : "asc") };
  }

  const FLECHA = { asc: "▲", desc: "▼" };

  /**
   * Pinta la tabla en "contenedor" (elemento). opts = { columnas, filas,
   * orden: { col, dir }, alAbrir(fila), alOrdenar(orden), etiqueta }.
   */
  function render(contenedor, { columnas, filas, orden, alAbrir, alOrdenar, etiqueta = "Tabla comparativa" }) {
    const { esc } = global.TextUtils;
    const col = columnas.find((c) => orden && c.id === orden.col) || columnas[0];
    const dir = orden && orden.col === col.id ? orden.dir : "asc";
    const ordenadas = ordenar(filas, col, dir);
    const encabezado = columnas
      .map((c) => {
        const activa = c.id === col.id;
        const sort = activa ? (dir === "asc" ? "ascending" : "descending") : "none";
        return `<th scope="col" class="tablac__th${c.tipo === "num" ? " tablac__num" : ""}${c.nombre ? " tablac__fija" : ""}" aria-sort="${sort}">
          <button type="button" class="tablac__orden" data-col="${esc(c.id)}">${esc(c.titulo)}<span class="tablac__flecha" aria-hidden="true">${activa ? FLECHA[dir] : "↕"}</span></button>
        </th>`;
      })
      .join("");
    const cuerpo = ordenadas
      .map((f) => {
        const i = filas.indexOf(f);
        return `<tr>${columnas
          .map((c) =>
            c.nombre
              ? `<th scope="row" class="tablac__fija"><button type="button" class="tablac__abrir" data-i="${i}">${c.celda(f)}</button></th>`
              : `<td class="${c.tipo === "num" ? "tablac__num" : ""}">${vacio(c.valor(f)) ? '<span class="tablac__nd">—</span>' : c.celda(f)}</td>`
          )
          .join("")}</tr>`;
      })
      .join("");
    contenedor.innerHTML = `
      <div class="tablac" role="region" aria-label="${esc(etiqueta)}" tabindex="0">
        <table class="tablac__tabla">
          <thead><tr>${encabezado}</tr></thead>
          <tbody>${cuerpo}</tbody>
        </table>
      </div>`;
    // Un solo manejador por contenedor (se reemplaza en cada render).
    contenedor.onclick = (e) => {
      const abrir = e.target.closest(".tablac__abrir");
      if (abrir) return alAbrir && alAbrir(filas[Number(abrir.dataset.i)]);
      const th = e.target.closest(".tablac__orden");
      if (th && alOrdenar) {
        const c = columnas.find((x) => x.id === th.dataset.col);
        alOrdenar(alternar({ col: col.id, dir }, c));
      }
    };
  }

  /** Botones "Tarjetas | Tabla" (vista = "tarjetas" | "tabla"). */
  const BOTONES_VISTA = (vista) => `
    <span class="vista-toggle__txt">Ver como</span>
    <button type="button" class="vista-toggle__btn" data-vista="tarjetas" aria-pressed="${vista !== "tabla"}">Tarjetas</button>
    <button type="button" class="vista-toggle__btn" data-vista="tabla" aria-pressed="${vista === "tabla"}">Tabla</button>`;

  const api = { render, ordenar, alternar, BOTONES_VISTA };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.TablaComparativa = api;
})(typeof window !== "undefined" ? window : globalThis);
