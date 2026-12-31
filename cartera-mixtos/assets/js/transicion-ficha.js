/**
 * transicion-ficha.js
 * Al tocar una tarjeta del listado, la ficha crece desde ella; al cerrar,
 * se encoge hasta su tarjeta. Solo es el efecto: Dialog abre y cierra la
 * ventana igual que siempre (foco, Escape, aria-hidden).
 *
 * El panel ya está en su lugar final y se anima con transform + clip-path
 * (sin recalcular la página). Encima va una copia de la tarjeta que se
 * desvanece antes de que aparezca el contenido, para que no se encimen.
 *
 * Sin efecto (abre y cierra como antes): "Reducir movimiento", ficha
 * abierta desde el mapa, el ranking o un enlace, tarjeta fuera de la
 * pantalla, y ficha cerrada deslizando con el dedo.
 *
 * Expone: window.TransicionFicha.abrir(ventana, tarjeta),
 *         window.TransicionFicha.cerrar(ventana, tarjeta),
 *         window.TransicionFicha.cancelar(ventana)
 */
(function (global) {
  const MS_ABRIR = 400;
  const MS_CERRAR = 320;
  const CURVA = "cubic-bezier(.4,0,.2,1)";
  const MARGEN = 60; // px de la tarjeta que deben verse (bajo la barra de arriba y la de pestañas)

  let enCurso = null; // { animaciones, copia }

  const permitido = () =>
    "animate" in Element.prototype && !global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const aLaVista = (r) => r.width > 0 && r.bottom > MARGEN && r.top < global.innerHeight - MARGEN;

  /** Quita lo que quede de una transición a medias. */
  function cancelar(ventana) {
    if (enCurso) {
      const { animaciones, copia } = enCurso;
      enCurso = null;
      animaciones.forEach((a) => a.cancel());
      copia.remove();
    }
    ventana.classList.remove("is-volviendo");
  }

  function copiaDe(tarjeta, r) {
    const copia = tarjeta.cloneNode(true);
    copia.classList.add("pcard--copia");
    copia.setAttribute("aria-hidden", "true");
    copia.inert = true;
    Object.assign(copia.style, {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    });
    document.body.append(copia);
    return copia;
  }

  /** Anima de la tarjeta a la ficha, o al revés con "volver". */
  function animar(ventana, tarjeta, volver) {
    const panel = ventana.querySelector(".detail__panel");
    const r = tarjeta.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const escala = r.width / p.width;
    const recorte = Math.max(0, p.height - r.height / escala);
    const copia = copiaDe(tarjeta, r);
    const opciones = {
      duration: volver ? MS_CERRAR : MS_ABRIR,
      easing: CURVA,
      direction: volver ? "reverse" : "normal",
      fill: "both",
    };
    const mover = (el, cuadros) => el.animate(cuadros, opciones);

    const animaciones = [
      mover(panel, [
        {
          transformOrigin: "0 0",
          transform: `translate(${r.left - p.left}px, ${r.top - p.top}px) scale(${escala})`,
          clipPath: `inset(0 0 ${recorte}px 0 round ${14 / escala}px)`,
        },
        { transformOrigin: "0 0", transform: "translate(0px, 0px) scale(1)", clipPath: "inset(0 0 0px 0 round 18px)" },
      ]),
      mover(copia, [
        { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
        { opacity: 0, offset: 0.25 },
        { transform: `translate(${p.left - r.left}px, ${p.top - r.top}px) scale(${1 / escala})`, opacity: 0 },
      ]),
      mover(ventana.querySelector(".detail__scrim"), [{ opacity: 0 }, { opacity: 1 }]),
      // La tarjeta original deja su hueco: es la que está "viajando".
      mover(tarjeta, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]),
      ...Array.from(panel.children, (el) =>
        mover(el, [{ opacity: 0 }, { opacity: 0, offset: 0.18 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }])
      ),
    ];
    const esta = (enCurso = { animaciones, copia });
    animaciones[0].onfinish = () => {
      if (enCurso === esta) cancelar(ventana);
    };
  }

  /** Llamar con la ventana ya abierta. Sin tarjeta, entra como siempre. */
  function abrir(ventana, tarjeta) {
    cancelar(ventana);
    const conEfecto = Boolean(tarjeta) && permitido();
    ventana.classList.toggle("detail--desde-tarjeta", conEfecto);
    if (conEfecto) animar(ventana, tarjeta, false);
  }

  /** Llamar con la ventana ya cerrada: solo se ve el regreso. */
  function cerrar(ventana, tarjeta) {
    cancelar(ventana);
    const deslizada = ventana.querySelector(".detail__panel").style.transform !== "";
    if (!tarjeta || deslizada || !permitido() || !aLaVista(tarjeta.getBoundingClientRect())) return;
    ventana.classList.add("detail--desde-tarjeta", "is-volviendo");
    animar(ventana, tarjeta, true);
  }

  global.TransicionFicha = { abrir, cerrar, cancelar };
})(window);
