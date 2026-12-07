/**
 * mapa-pulso.js (Mixtos, Cartera CPEL y Cartera Anteproyectos)
 * Hace destellar el punto de un proyecto en un mapa de Leaflet: dos aros
 * de su color que crecen y se desvanecen (animación "destello" de base.css,
 * la misma de Plazos). Sirve para ubicar de inmediato el proyecto elegido.
 * Hay un solo destello por mapa: poner otro quita el anterior.
 *
 * Expone: window.MapaPulso.poner(map, latlng, color, { ms })
 *   ms: cuánto dura (por omisión 6 s); 0 = se queda hasta el siguiente.
 *         window.MapaPulso.quitar(map)
 */
(function (global) {
  const actuales = new WeakMap(); // map -> { marcador, timer }

  function quitar(map) {
    const a = actuales.get(map);
    if (!a) return;
    clearTimeout(a.timer);
    a.marcador.remove();
    actuales.delete(map);
  }

  function poner(map, latlng, color, { ms = 6000 } = {}) {
    if (!map || !latlng || !global.L) return;
    quitar(map);
    const icono = global.L.divIcon({
      className: "mapa-pulso",
      html: `<span style="--pulso:${color}"></span><span style="--pulso:${color}"></span>`,
      iconSize: [22, 22],
    });
    const marcador = global.L.marker(latlng, { icon: icono, interactive: false, keyboard: false }).addTo(map);
    const timer = ms ? setTimeout(() => quitar(map), ms) : null;
    actuales.set(map, { marcador, timer });
  }

  global.MapaPulso = { poner, quitar };
})(window);
