/**
 * brillo-finalizado.js
 * Tarjeta de un proyecto con trámites finalizados: la primera vez que se ve
 * en pantalla la cruza un solo brillo dorado y su etiqueta crece un instante
 * (.pcard--celebra en styles.css). Una vez por visita y por proyecto: no se
 * repite al filtrar ni al ordenar. Con "Reducir movimiento" no hace nada.
 *
 * Expone: window.BrilloFinalizado.observar(lista), después de dibujarla.
 */
(function (global) {
  const vistos = new Set(); // data-id de los que ya brillaron
  let observador = null;

  function brillar(tarjeta) {
    vistos.add(tarjeta.dataset.id);
    tarjeta.addEventListener("animationend", function fin(e) {
      if (e.animationName !== "celebra-brillo") return;
      tarjeta.removeEventListener("animationend", fin);
      tarjeta.classList.remove("pcard--celebra");
    });
    tarjeta.classList.add("pcard--celebra");
  }

  function observar(lista) {
    if (observador) observador.disconnect();
    if (!("IntersectionObserver" in global) || global.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const obs = (observador = new IntersectionObserver(
      (entradas) =>
        entradas.filter((e) => e.isIntersecting).forEach((e) => {
          obs.unobserve(e.target);
          brillar(e.target);
        }),
      { threshold: 0.6 }
    ));
    lista.querySelectorAll(".pcard--fin").forEach((t) => {
      if (!vistos.has(t.dataset.id)) obs.observe(t);
    });
  }

  global.BrilloFinalizado = { observar };
})(window);
