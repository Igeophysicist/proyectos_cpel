// Cartera Anteproyectos: tarjetas, ficha técnica, curva, mapa y PDF.
const fs = require("fs");
const path = require("path");
const { test, expect, slugify, FICHA_ANTE } = require("./ayuda.js");

const datos = () => JSON.parse(fs.readFileSync(path.join(__dirname, "../../cartera-anteproyectos/data/anteproyectos.json"), "utf8"));
const listo = (page) => expect(page.locator("#projectName")).not.toHaveText("Cargando…");

test("el portal muestra el acceso y lleva a la pantalla previa", async ({ page }) => {
  const { proyectos } = datos();
  await page.goto("/");
  const acceso = page.locator(".nav-card", { hasText: "Cartera Anteproyectos" });
  await expect(acceso).toBeVisible();
  // Entra a la pantalla previa: una tarjeta por anteproyecto.
  await acceso.click();
  await expect(page).toHaveURL(/\/cartera-anteproyectos\//);
  await expect(page.locator("#vistaGrid .vcard")).toHaveCount(proyectos.length);
  await page.locator("#vistaGrid .vcard").first().click();
  await listo(page);
  await expect(page.locator("#projectSelect option")).toHaveCount(proyectos.length);
  await expect(page.locator("#projectName")).toHaveText(proyectos[0].nombre);
  await expect(page).toHaveURL(new RegExp(`proyecto=${slugify(proyectos[0].nombre)}`));
});

test("las tarjetas muestran la información del Excel", async ({ page }) => {
  const p = datos().proyectos[0];
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(p.nombre)}`);
  await listo(page);
  await expect(page.locator("#projectTech")).toHaveText(p.tecnologia);
  await expect(page.locator("#projectLocation")).toHaveText(p.ubicacion);
  if (p.nivel) await expect(page.locator("#projectNivel")).toHaveText(p.nivel);
  if (p.nivelNum) await expect(page.locator("#projectNivel")).toHaveClass(new RegExp(`nivel-${p.nivelNum}`));
  // Descripción: párrafos y lista numerada
  await expect(page.locator("#descVal p").first()).toBeVisible();
  if (/\n\d+\.\s/.test(p.descripcion)) await expect(page.locator("#descVal ol li").first()).toBeVisible();
  // RTA: especificaciones, POI, componentes y justificación plegable
  const secciones = Object.fromEntries(p.rta.secciones.map((s) => [s.tipo, s]));
  await expect(page.locator(".rta-spec")).toHaveCount(secciones.especificaciones.campos.length);
  await expect(page.locator(".rta-poi__se")).toHaveText(secciones.poi.campos[0].valor);
  await expect(page.locator(".rta-comp tbody tr")).toHaveCount(secciones.componentes.filas.length);
  await page.locator(".rta-mas summary").click();
  await expect(page.locator(".rta-just li").first()).toBeVisible();
  // Avance general (con la nota total) y avances particulares
  await expect(page.locator("#generalBody .progress-row--real")).toContainText(`${p.avance.general.real.toFixed(2)}%`);
  if (p.avance.general.nota) {
    // Con NOTA TOTAL la tarjeta lleva el distintivo y, al tocarla, abre la ventana Notas.
    await expect(page.locator("#generalMarca")).toBeVisible();
    await page.locator("#generalCard").click();
    await expect(page.locator("#sheetNota")).toHaveClass(/is-open/);
    await expect(page.locator("#notaTitulo")).toHaveText("Avance General");
    await expect(page.locator("#notaBody .nota-texto")).not.toBeEmpty();
    await page.keyboard.press("Escape");
    await expect(page.locator("#sheetNota")).not.toHaveClass(/is-open/);
  } else {
    await expect(page.locator("#generalMarca")).toBeHidden();
  }
  if (p.avance.programadoPendiente) await expect(page.locator(".av-pendiente")).toBeVisible();
  await expect(page.locator("#particularGrid .particular--btn")).toHaveCount(p.avance.grupos.length);
  // Orden: presentación, avances, descripción, RTA y mapa
  const orden = await page.locator("#cartera > section:not(.print-only)").evaluateAll((els) => els.map((e) => e.className));
  expect(orden.map((c) => c.match(/hero-card|card--\w+/)[0])).toEqual(["hero-card", "card--general", "card--particulares", "card--desc", "card--rta", "card--mapa"]);
  // Mapa: el punto del KML
  await expect(page.locator("#mapEmpty")).toBeHidden();
  await expect(page.locator(".leaflet-interactive").first()).toBeVisible();
});

test("cada avance particular abre sus avances ponderados; los que tienen nota la abren en otra ventana", async ({ page }) => {
  const p = datos().proyectos[0];
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(p.nombre)}`);
  await listo(page);
  for (const [i, g] of p.avance.grupos.entries()) {
    await page.locator("#particularGrid .particular--btn").nth(i).click();
    await expect(page.locator("#sheetPonderado")).toHaveClass(/is-open/);
    await expect(page.locator("#ponderadoTitulo")).toHaveText(`${g.clave}. ${g.titulo}`);
    await expect(page.locator("#ponderadoBody .pond")).toHaveCount(g.items.length);
    const conNota = g.items.filter((x) => x.nota);
    await expect(page.locator("#ponderadoBody li.pond--clic")).toHaveCount(conNota.length);
    await expect(page.locator("#ponderadoBody li.pond--clic .nota-marca")).toHaveCount(conNota.length);
    if (conNota.length) {
      await page.locator("#ponderadoBody li.pond--clic").first().click();
      await expect(page.locator("#sheetNota")).toHaveClass(/is-open/);
      await expect(page.locator("#notaTitulo")).toHaveText(`${conNota[0].clave} ${conNota[0].titulo}`);
      // Al cerrar Notas sigue abierta la ventana de los ponderados.
      await page.locator("#sheetNota .sheet__close").click();
      await expect(page.locator("#sheetNota")).not.toHaveClass(/is-open/);
      await expect(page.locator("#sheetPonderado")).toHaveClass(/is-open/);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("#sheetPonderado")).not.toHaveClass(/is-open/);
  }
});

test("Ficha técnica y Curva de avance abren con contenido", async ({ page }) => {
  const p = datos().proyectos[0];
  await page.goto(FICHA_ANTE);
  await listo(page);
  await page.click('[data-open-sheet="sheetFicha"]');
  await expect(page.locator("#fichaBody .spec tr")).toHaveCount(p.ficha.length);
  await page.keyboard.press("Escape");
  await page.click('[data-open-sheet="sheetCurva"]');
  await expect(page.locator("#curvaBody canvas")).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!window.Chart && !!Chart.getChart(document.querySelector("#curvaBody canvas")))).toBe(true);
});

test("PDF en computadora: la hoja lleva la ficha técnica y la justificación abierta", async ({ page, isMobile }) => {
  test.skip(isMobile, "en celular se genera el archivo (otra prueba)");
  await page.addInitScript(() => {
    window.print = () => (window.__impreso = true);
  });
  await page.goto(FICHA_ANTE);
  await listo(page);
  await page.click("#printBtn");
  expect(await page.evaluate(() => window.__impreso)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await expect(page.locator("body")).toHaveClass(/modo-pdf/);
  await expect(page.locator("#printFicha .spec")).toBeVisible();
  await expect(page.locator(".rta-mas")).toHaveAttribute("open", "");
  if (datos().proyectos[0].avance.general.nota) await expect(page.locator("#generalBody .av-nota-pdf")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
});

test("PDF en celular: genera el archivo de una hoja", async ({ page, isMobile }) => {
  test.skip(!isMobile, "en computadora se usa la impresión");
  const p = datos().proyectos[0];
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(p.nombre)}`);
  await listo(page);
  const [descarga] = await Promise.all([page.waitForEvent("download", { timeout: 40_000 }), page.click("#printBtn")]);
  expect(descarga.suggestedFilename()).toMatch(new RegExp(`^Anteproyecto_${slugify(p.nombre)}_\\d{4}-\\d{2}-\\d{2}\\.pdf$`));
});

test("sin desplazamiento horizontal", async ({ page }) => {
  await page.goto(FICHA_ANTE);
  await listo(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Plazos: el botón abre las etapas de la hoja PLAZOS con su estado según el mes de hoy", async ({ page }) => {
  const p = datos().proyectos.find((x) => x.plazos && x.plazos.length);
  test.skip(!p, "el Excel no trae la hoja PLAZOS");
  // Mes fijo para que el estado de las etapas no dependa del día de la prueba.
  const e = p.plazos[1];
  await page.clock.setFixedTime(new Date(`${e.inicio}-15T12:00:00-06:00`));
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(p.nombre)}`);
  await listo(page);
  await page.click("#plazosBtn");
  const ventana = page.locator("#sheetPlazos");
  await expect(ventana).toHaveClass(/is-open/);
  // Línea de tiempo: una fila por etapa; la del mes de hoy "En curso" (sin fila Hoy aparte).
  await expect(ventana.locator(".tl__hito")).toHaveCount(p.plazos.length);
  await expect(ventana.locator(".tl__hito").first()).toContainText(p.plazos[0].etapa);
  // Cada etapa con el color de su nivel de estudio
  for (const [i, et] of p.plazos.entries()) {
    if (et.nivelNum) await expect(ventana.locator(".tl__hito").nth(i)).toHaveClass(new RegExp(`nivel-${et.nivelNum}`));
  }
  await expect(ventana.locator(".tl__hito--hoy")).toHaveCount(1);
  await expect(ventana.locator(".tl__hito--hoy")).toContainText(e.etapa);
  await expect(ventana.locator(".tl__hito--hoy")).toContainText("mes 1 de");
  await expect(ventana.locator(".tl__hoy")).toHaveCount(0);
  await expect(ventana.locator(".plazo-actual")).toHaveText(e.etapa);
  await expect(ventana.locator(".tl__hito--pasado")).toHaveCount(1);

  // Entre dos etapas con meses de por medio: fila "Pausa" y la fila Hoy dentro de ella.
  const mes = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + m - 1; };
  const conPausa = datos().proyectos.find((x) => (x.plazos || []).some((et, i, arr) => i && mes(et.inicio) - mes(arr[i - 1].fin) > 1));
  if (conPausa) {
    const i = conPausa.plazos.findIndex((et, k, arr) => k && mes(et.inicio) - mes(arr[k - 1].fin) > 1);
    const n = mes(conPausa.plazos[i - 1].fin) + 1; // primer mes de la pausa
    await page.clock.setFixedTime(new Date(Date.UTC(Math.floor(n / 12), n % 12, 15, 18)));
    await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(conPausa.nombre)}`);
    await listo(page);
    await page.click("#plazosBtn");
    await expect(ventana.locator(".tl__tramo", { hasText: "Pausa de" }).first()).toBeVisible();
    await expect(ventana.locator(".tl__hoy")).toHaveCount(1);
    await expect(ventana.locator(".tl__hoy")).toContainText(`para iniciar ${conPausa.plazos[i].etapa}`);
    await expect(ventana.locator(".tl__hito--hoy")).toHaveCount(0);
  }
});

test("un anteproyecto sin avance no muestra Avance General, Avances particulares, Plazos ni Curva", async ({ page }) => {
  // Se simula con los datos reales: al último proyecto se le quitan avance y plazos.
  const d = datos();
  const sinAvance = d.proyectos[d.proyectos.length - 1];
  await page.route("**/cartera-anteproyectos/data/anteproyectos.json*", (route) => {
    const copia = JSON.parse(JSON.stringify(d));
    const p = copia.proyectos[copia.proyectos.length - 1];
    p.avance = null;
    p.plazos = [];
    route.fulfill({ contentType: "application/json", body: JSON.stringify(copia) });
  });
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(sinAvance.nombre)}`);
  await listo(page);
  await expect(page.locator("#projectName")).toHaveText(sinAvance.nombre);
  await expect(page.locator("#generalCard")).toBeHidden();
  await expect(page.locator("#particularesCard")).toBeHidden();
  await expect(page.locator("#plazosBtn")).toBeHidden();
  await expect(page.locator("#curvaBtn")).toBeHidden();
  // Lo demás sí: descripción, RTA y ficha técnica.
  await expect(page.locator("#descVal")).not.toBeEmpty();
  await expect(page.locator("#rtaBody")).not.toBeEmpty();
  // Y al volver a uno con avance, reaparecen.
  const conAvance = d.proyectos.find((p) => p.avance && p.avance.general);
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(conAvance.nombre)}`);
  await listo(page);
  await expect(page.locator("#generalCard")).toBeVisible();
  await expect(page.locator("#curvaBtn")).toBeVisible();
});

test("Calendario SDEP: solo en los proyectos con calendario; hitos, periodos y marca de Hoy", async ({ page }) => {
  const d = datos();
  const con = d.proyectos.find((p) => p.calendario && p.calendario.length);
  const sin = d.proyectos.find((p) => !p.calendario);
  test.skip(!con, "ningún anteproyecto tiene calendario");
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(sin.nombre)}`);
  await listo(page);
  await expect(page.locator("#calendarioBtn")).toBeHidden();
  await page.goto(`/cartera-anteproyectos/?proyecto=${slugify(con.nombre)}`);
  await listo(page);
  await expect(page.locator("#calendarioBtn")).toBeVisible();
  await expect(page.locator("#calendarioBtn")).toContainText("Calendario SDEP");
  await page.locator("#calendarioBtn").click();
  const cuerpo = page.locator("#sheetCalendario.is-open #calendarioBody");
  await expect(cuerpo.locator(".tl__hito")).toHaveCount(con.calendario.length);
  await expect(cuerpo.locator(".tl__grupo")).toHaveCount(new Set(con.calendario.map((h) => h.periodo)).size);
  await expect(cuerpo.locator(".tl__hito").first()).toContainText(con.calendario[0].hito);
  await expect(cuerpo.locator(".tl__hoy, .tl__hito--hoy")).toHaveCount(1);
  await expect(cuerpo).toContainText("SDEP");
});

test("pantalla previa: resumen con potencia (híbridos solo CSP), niveles, real vs. programado y etapas", async ({ page }) => {
  const { proyectos } = datos();
  await page.goto("/cartera-anteproyectos/");
  const r = page.locator("#vistaResumen .rs");
  await expect(r.locator(".rs-kpi").first()).toContainText(String(proyectos.length));
  // la potencia de los híbridos es la de la CSP
  const csp = await page.evaluate(async () => {
    const d = await (await fetch("data/anteproyectos.json")).json();
    return d.proyectos.filter((p) => /h[íi]brido/i.test(p.nombre)).map((p) => window.CarteraResumen.potenciaAnte(p));
  });
  expect(csp.sort((a, b) => a - b)).toEqual([50, 100]);
  // una fila de nivel por cada nivel y la suma de proyectos por nivel = total
  await expect(r.locator(".rs-niveles__lista li")).toHaveCount(5);
  const suma = await r.locator(".rs-niveles__nombre b").evaluateAll((els) => els.reduce((s, e) => s + Number(e.textContent), 0));
  expect(suma).toBe(proyectos.length);
  await expect(r.locator(".rs-dona .rs-anillo__centro b")).toHaveText(String(proyectos.length));
  // un círculo por proyecto con avance general (sin ponderaciones no tiene)
  const conAvance = proyectos.filter((p) => p.avance && p.avance.general && p.avance.general.real !== null && p.avance.general.prog !== null);
  await expect(r.locator(".rs-circulo")).toHaveCount(conAvance.length);
  await expect(r.locator(".rs-tl__fila")).toHaveCount(proyectos.length);
  await expect(r.locator(".rs-tl__tramo.nivel-1").first()).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await r.locator(".rs-niveles__proy a").first().click();
  await expect(page.locator("#vista")).toBeHidden();
  await listo(page);
});

test("Anteproyectos: el resumen se anima al verse, no deja nada oculto y respeta \"reducir movimiento\"", async ({ page }) => {
  const PIEZAS = "#vistaResumen :is(.rs-kpi, .rs-circulo, .rs-dona, .rs-niveles__lista > li, .rs-tl__fila)";
  const ocultas = () => page.locator(PIEZAS).evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length);
  await page.goto("/cartera-anteproyectos/");
  await expect(page.locator("#vistaResumen.rs-anima")).toBeVisible();
  const cifras = page.locator("#vistaResumen .rs-anillo__centro b");
  for (const pieza of await page.locator(PIEZAS).all()) await pieza.scrollIntoViewIfNeeded();
  await expect.poll(ocultas).toBe(0);
  await expect(page.locator("#vistaResumen [data-contador]")).toHaveCount(0);
  const animadas = await cifras.allTextContents();
  // Con "reducir movimiento" todo se ve desde el principio, con las mismas cifras.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/cartera-anteproyectos/");
  await expect(cifras.first()).toBeVisible();
  await expect(page.locator("#vistaResumen")).not.toHaveClass(/rs-anima/);
  expect(await ocultas()).toBe(0);
  expect(await cifras.allTextContents()).toEqual(animadas);
});
