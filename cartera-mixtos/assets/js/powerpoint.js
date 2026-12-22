/**
 * powerpoint.js
 * Descarga la presentación en PowerPoint (editable):
 *   - completa: botón "PowerPoint" de la ventana Presentación,
 *   - de un solo proyecto: botón "PowerPoint" de su detalle.
 *
 * Los dos salen del mismo archivo, presentacion/proyectos_mixtos.pptx, que
 * genera la Action "Datos" (scripts/presentacion/). Para un proyecto se
 * baja ese archivo y se quitan las demás diapositivas aquí mismo, así la
 * ficha suelta nunca difiere de la completa. JSZip (~100 KB) se descarga
 * solo al usar ese botón.
 *
 * OCULTO POR AHORA: con ACTIVO = false no aparece ningún botón. Para
 * mostrarlos, cambiarlo a true.
 */
(function (global) {
  const ACTIVO = false;
  // MIXTOS_POWERPOINT solo lo ponen las pruebas (tests/e2e/powerpoint.spec.js).
  if (!ACTIVO && !global.MIXTOS_POWERPOINT) return;

  const RUTA = "presentacion/proyectos_mixtos.pptx";
  const INDICE = "presentacion/proyectos_mixtos.json";
  const TIPO = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const LIB = {
    src: "../assets/vendor/jszip@3.10.2/dist/jszip.min.js",
    integrity: "sha384-DdGlNq+wVXAn83gXqwyeFHB7iyXy6L0rLrNzgDmhKWPjiJLg9vj6qosYmZmkMfQ+",
  };

  let libPromise = null;
  function cargarZip() {
    if (!libPromise) {
      libPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = LIB.src;
        s.integrity = LIB.integrity;
        s.crossOrigin = "anonymous";
        s.onload = () => resolve(global.JSZip);
        s.onerror = () => {
          libPromise = null; // permite reintentar
          reject(new Error("No se pudo cargar JSZip"));
        };
        document.head.appendChild(s);
      });
    }
    return libPromise;
  }

  const pedir = async (url) => {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };

  /**
   * Deja en el .pptx solo la diapositiva "numero" (1 = la primera).
   * Las demás se quitan de la lista, de las relaciones y de los tipos;
   * si quedara algún rastro, PowerPoint pediría reparar el archivo.
   */
  async function soloDiapositiva(zip, numero, nombre) {
    const leer = async (f) => new DOMParser().parseFromString(await zip.file(f).async("string"), "application/xml");
    const guardar = (f, doc) => zip.file(f, new XMLSerializer().serializeToString(doc));
    const pres = await leer("ppt/presentation.xml");
    const rels = await leer("ppt/_rels/presentation.xml.rels");
    const tipos = await leer("[Content_Types].xml");
    const lista = [...pres.getElementsByTagName("p:sldId")];
    const relDe = new Map([...rels.getElementsByTagName("Relationship")].map((r) => [r.getAttribute("Id"), r]));
    const ruta = (s) => "ppt/" + relDe.get(s.getAttribute("r:id")).getAttribute("Target").replace(/^\/?(ppt\/)?/, "");
    const elegida = lista[numero - 1];
    const xml = elegida && new DOMParser().parseFromString(await zip.file(ruta(elegida)).async("string"), "application/xml");
    if (!xml || ![...xml.getElementsByTagName("a:t")].some((t) => t.textContent === nombre)) throw new Error("El índice no corresponde al archivo");

    const quitadas = new Set();
    lista.forEach((s) => {
      if (s === elegida) return;
      const f = ruta(s);
      quitadas.add("/" + f);
      zip.remove(f);
      zip.remove(f.replace(/([^/]+)$/, "_rels/$1.rels"));
      relDe.get(s.getAttribute("r:id")).remove();
      s.remove();
    });
    [...tipos.getElementsByTagName("Override")].forEach((o) => quitadas.has(o.getAttribute("PartName")) && o.remove());
    // Las secciones de PowerPoint (si las hay) apuntan a diapositivas que ya no están.
    [...pres.getElementsByTagName("p14:sectionLst")].forEach((s) => s.parentNode.remove());
    guardar("ppt/presentation.xml", pres);
    guardar("ppt/_rels/presentation.xml.rels", rels);
    guardar("[Content_Types].xml", tipos);
    return zip;
  }

  /** El .pptx de un proyecto (File) o null si aún no tiene ficha publicada. */
  async function deProyecto(p) {
    const [JSZip, indice, datos] = await Promise.all([cargarZip(), pedir(INDICE).then((r) => r.json()), pedir(RUTA).then((r) => r.arrayBuffer())]);
    const id = global.TextUtils.slugify(p.nombre);
    const ficha = indice.proyectos.find((x) => x.id === id);
    if (!ficha) return null;
    const zip = await soloDiapositiva(await JSZip.loadAsync(datos), ficha.diapositiva, ficha.nombre);
    const blob = await zip.generateAsync({ type: "blob", mimeType: TIPO, compression: "DEFLATE" });
    return new File([blob], `${id}_${indice.corte}.pptx`, { type: TIPO });
  }

  function bajar(file) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /** Botón del detalle: avisa en el propio botón mientras prepara o si falla. */
  async function descargar(boton, p) {
    const texto = boton.querySelector("span");
    const decir = (t) => (texto.textContent = t);
    boton.disabled = true;
    decir("Preparando…");
    try {
      const file = await deProyecto(p);
      if (file) bajar(file);
      decir(file ? "PowerPoint" : "Sin ficha publicada");
    } catch {
      decir("Reintentar");
    } finally {
      boton.disabled = false;
    }
  }

  global.AppPowerPoint = { descargar, deProyecto };
})(window);
