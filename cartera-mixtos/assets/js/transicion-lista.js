/**
 * transicion-lista.js
 * Al filtrar, buscar u ordenar, las tarjetas que siguen se deslizan a su
 * nuevo lugar, las que ya no aplican se desvanecen y las nuevas aparecen.
 * Solo es el efecto: la lista se dibuja igual que siempre (ui.js).
 *
 * En celular la ventana de filtros tapa la lista: con pausar() se guarda
 * cómo estaba al abrirla y el movimiento se ve hasta reanudar(), al cerrarla.
 *
 * Con "Reducir movimiento", o en la primera carga, no hace nada.
 *
 * Expone: window.TransicionLista.preparar(lista) -> función que anima; se
 *           llama antes de redibujar, y lo que devuelve, después,
 *         window.TransicionLista.pausar(lista), window.TransicionLista.reanudar(lista)
 */
(function (global) {
  const OPCIONES = { duration: 350, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" };
  const nada = () => {};

  let pausa = null; // posiciones guardadas al abrir los filtros
  let enCurso = [];

  const permitido = () =>
    "animate" in Element.prototype && !global.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Con data-id: las tarjetas grises de "cargando" no son proyectos.
  const tarjetas = (lista) => Array.from(lista.querySelectorAll(".pcard[data-id]"));
  const enPantalla = (r) => r.bottom > 0 && r.top < global.innerHeight;

  /** Dónde se ve cada tarjeta (a medio movimiento, donde va en ese instante). */
  function posiciones(lista) {
    const mapa = new Map();
    tarjetas(lista).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width) mapa.set(el.dataset.id, { el, r }); // sin ancho: pestaña oculta
    });
    return mapa;
  }

  function cancelar() {
    enCurso.forEach((a) => a.cancel());
    enCurso = [];
    document.querySelectorAll(".pcard--sale").forEach((el) => el.remove());
  }

  /** Copia fija de una tarjeta que se fue, para verla desvanecerse. */
  function despedir({ el, r }) {
    const copia = el.cloneNode(true);
    copia.classList.add("pcard--sale");
    copia.setAttribute("aria-hidden", "true");
    copia.inert = true;
    Object.assign(copia.style, {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    });
    document.body.append(copia);
    const a = copia.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.94)", offset: 0.6 }, { opacity: 0, transform: "scale(.94)" }],
      OPCIONES
    );
    a.onfinish = () => copia.remove();
    enCurso.push(a);
  }

  function animar(lista, antes) {
    cancelar();
    const ahora = posiciones(lista);
    ahora.forEach(({ el, r }, id) => {
      const previa = antes.get(id);
      if (!enPantalla(r) && !(previa && enPantalla(previa.r))) return;
      let cuadros;
      if (previa) {
        const dx = previa.r.left - r.left;
        let dy = previa.r.top - r.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        // De muy lejos: entra desde cerca en vez de cruzar toda la pantalla.
        const lejos = Math.abs(dy) > global.innerHeight * 0.9;
        if (lejos) dy = Math.sign(dy) * global.innerHeight * 0.55;
        cuadros = [{ transform: `translate(${dx}px, ${dy}px)`, opacity: lejos ? 0 : 1 }, { transform: "none", opacity: 1 }];
      } else {
        cuadros = [{ transform: "scale(.96)", opacity: 0 }, { transform: "none", opacity: 1 }];
      }
      const a = el.animate(cuadros, OPCIONES);
      a.onfinish = () => a.cancel(); // queda el estilo normal de la tarjeta
      enCurso.push(a);
    });
    antes.forEach((previa, id) => {
      if (!ahora.has(id) && enPantalla(previa.r)) despedir(previa);
    });
  }

  function preparar(lista) {
    const antes = permitido() ? posiciones(lista) : new Map();
    // Sin esto, cada tarjeta repetiría además su entrada de la primera carga.
    lista.classList.toggle("is-reacomodo", antes.size > 0 || Boolean(pausa));
    if (!antes.size || pausa) return nada;
    return () => animar(lista, antes);
  }

  function pausar(lista) {
    pausa = permitido() ? posiciones(lista) : null;
  }

  function reanudar(lista) {
    const antes = pausa;
    pausa = null;
    if (antes && antes.size) animar(lista, antes);
  }

  global.TransicionLista = { preparar, pausar, reanudar };
})(window);
