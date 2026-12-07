/**
 * contador.js (Mixtos, Cartera CPEL y Cartera Anteproyectos)
 * Las cifras suben de 0 a su valor en menos de un segundo al aparecer en
 * pantalla
 * ("7,102 MW", "71.15%", "40"). Respeta el texto alrededor del número, sus
 * decimales y sus comas, y al final deja exactamente el texto original.
 * Con "reducir movimiento" activado no anima.
 *
 * Expone: window.Contador.animar(elementos, { ms })
 */
(function (global) {
  const NUM = /-?\d[\d,]*(\.\d+)?/;
  const reducir = () => global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function uno(el, ms) {
    const original = el.textContent;
    const m = original.match(NUM);
    if (!m) return;
    const fin = parseFloat(m[0].replace(/,/g, ""));
    if (!Number.isFinite(fin) || fin === 0) return;
    const dec = m[1] ? m[1].length - 1 : 0;
    const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: m[0].includes(",") });
    const antes = original.slice(0, m.index);
    const despues = original.slice(m.index + m[0].length);
    const t0 = performance.now();
    const id = (el.dataset.contador = String(t0));
    const paso = (t) => {
      if (el.dataset.contador !== id) return; // se volvió a pintar
      const p = Math.min(1, (t - t0) / ms);
      if (p >= 1) {
        el.textContent = original;
        delete el.dataset.contador;
        return;
      }
      const e = 1 - Math.pow(1 - p, 3); // empieza rápido y frena al final
      el.textContent = antes + fmt.format(fin * e) + despues;
      requestAnimationFrame(paso);
    };
    el.textContent = antes + fmt.format(0) + despues;
    requestAnimationFrame(paso);
  }

  /**
   * Anima cada cifra cuando aparece en pantalla (p. ej. al abrir la pestaña
   * Resumen en el celular), una sola vez.
   */
  function animar(elementos, { ms = 800 } = {}) {
    if (reducir()) return;
    const lista = Array.from(elementos || []);
    if (!("IntersectionObserver" in global)) return lista.forEach((el) => uno(el, ms));
    const obs = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => {
        if (!e.isIntersecting) return;
        obs.unobserve(e.target);
        uno(e.target, ms);
      });
    });
    lista.forEach((el) => obs.observe(el));
  }

  global.Contador = { animar };
})(window);
