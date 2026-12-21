/**
 * accesos-portal.js
 * Accesos del portal (index.html, diagrama unifilar): debajo del nombre de
 * cada cartera escribe cuántos proyectos tiene y la fecha de sus datos
 * ("38 proyectos, datos al 17 dic"). Si un archivo no carga, ese renglón
 * queda vacío y el acceso funciona igual.
 *
 * Expone window.PortalJson(url): lectura de JSON compartida con
 * semana-portal.js, para no pedir dos veces el mismo archivo.
 *
 * Requiere: nada (se carga antes de semana-portal.js).
 */
(function () {
  const cache = new Map();
  /** JSON de una URL; la misma petición sirve a todos los que la pidan. */
  function getJson(url) {
    if (!cache.has(url)) {
      cache.set(
        url,
        fetch(url, { cache: "no-store" }).then((r) => {
          if (!r.ok) throw new Error(url + ": HTTP " + r.status);
          return r.json();
        })
      );
    }
    return cache.get(url);
  }
  window.PortalJson = getJson;

  // Los de 2da ronda se ven en Mixtos I pero no cuentan (igual que kpis.js).
  const SEGUNDA_RONDA = /\(\s*2\s*DA\.?\s+RONDA\s*\)/i;
  const titulo = (r) => String(r["TÍTULO 2"] || r["TÍTULO 1"] || "").trim();

  const CARTERAS = {
    mixtos: {
      url: "cartera-mixtos/data/DATOS_MIXTOS.json",
      cuenta: (d) => d.proyectos.filter((r) => titulo(r) && !SEGUNDA_RONDA.test(titulo(r))).length,
      unidad: ["proyecto", "proyectos"],
    },
    cartera: {
      url: "cartera-cpel/data/datos_proyectos.json",
      cuenta: (d) => d.proyectos.filter((p) => String(p.nombre || "").trim()).length,
      unidad: ["proyecto", "proyectos"],
    },
    anteproyectos: {
      url: "cartera-anteproyectos/data/anteproyectos.json",
      cuenta: (d) => d.proyectos.length,
      unidad: ["anteproyecto", "anteproyectos"],
    },
  };

  const fechaCorta = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" }).replace(/\./g, "");
  };

  function llenar(el) {
    const c = CARTERAS[el.dataset.dato];
    if (!c) return;
    getJson(c.url)
      .then((d) => {
        const n = c.cuenta(d);
        const f = d.excelModificado ? fechaCorta(d.excelModificado) : "";
        el.textContent = `${n} ${c.unidad[n === 1 ? 0 : 1]}${f ? `, datos al ${f}` : ""}`;
      })
      .catch((err) => console.error(err));
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".unifilar [data-dato]").forEach(llenar);
  });
})();
