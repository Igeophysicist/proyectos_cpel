// Mixtos: listado, búsqueda, filtros por enlace, ficha, Evolución y mapa.
const { test, expect, datos, slugify } = require("./ayuda.js");

const cargado = (page) => expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });

/** Primer proyecto con evolución (aparece en el historial) y ubicación en el mapa. */
function proyectoConEvolucion() {
  const d = datos();
  const conHistorial = new Set(d.mixtosHistorial.flatMap((c) => Object.keys(c.proyectos)));
  return d.mixtos.find((r) => conHistorial.has(slugify(r.nombre)));
}

test("el listado tiene todos los proyectos del Excel", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await expect(page.locator("#project-list .pcard")).toHaveCount(datos().mixtos.length);
});

test("la búsqueda y los filtros por enlace reducen el listado", async ({ page }) => {
  const { mixtos } = datos();
  const p = mixtos[0];
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await page.fill("#search-input", p.nombre);
  await expect.poll(() => page.locator("#project-list .pcard").count()).toBeLessThan(mixtos.length);
  await expect(page.locator("#project-list .pcard", { hasText: p.nombre }).first()).toBeVisible();

  const tecnologia = p["Tecnología"];
  await page.goto(`/cartera-mixtos/?tecnologia=${encodeURIComponent(tecnologia)}`);
  await cargado(page);
  await expect(page.locator("#project-list .pcard")).toHaveCount(mixtos.filter((r) => r["Tecnología"] === tecnologia).length);
  await expect(page.locator("#filter-count")).toHaveText("1");
});

test("el enlace directo abre la ficha con sus botones", async ({ page }) => {
  const p = proyectoConEvolucion();
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  await expect(page.locator("#detail.is-open #detail-title")).toHaveText(p.nombre);
  await expect(page.locator("#detail [data-open-evolucion]")).toBeVisible();
  await expect(page.locator("#detail canvas")).toHaveCount(0); // la gráfica ya no va dentro de la ficha
});

test("Evolución: ya no está en la tarjeta; desde la ficha abre su panel encima", async ({ page }) => {
  const p = proyectoConEvolucion();
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await expect(page.locator("#project-list .evo-btn")).toHaveCount(0);
  const tarjeta = page.locator("#project-list .pcard", { hasText: p.nombre }).first();
  await tarjeta.click();
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
  await page.click("#detail [data-open-evolucion]");
  await expect(page.locator("#evolucion")).toHaveClass(/is-open/);
  await expect(page.locator("#evolucion .detail__sub")).toHaveText(p.nombre);
  await expect.poll(() => page.evaluate(() => !!Chart.getChart(document.querySelector("#evolucion canvas")))).toBe(true);
  await page.keyboard.press("Escape"); // cierra primero el panel de arriba
  await expect(page.locator("#evolucion")).not.toHaveClass(/is-open/);
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
});

test("Ver en el mapa abre el proyecto en el mapa", async ({ page }) => {
  const p = proyectoConEvolucion();
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  await page.click("#detail [data-view-on-map]");
  await expect(page.locator(".leaflet-popup .map-popup__title")).toHaveText(p.nombre);
});

test("sin desplazamiento horizontal", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("todas las fichas abren (cada proyecto del Excel)", async ({ page, isMobile }) => {
  test.skip(isMobile, "basta con recorrerlas una vez");
  const { mixtos } = datos();
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const tarjetas = page.locator("#project-list .pcard");
  for (let i = 0; i < mixtos.length; i++) {
    await tarjetas.nth(i).click();
    await expect(page.locator("#detail")).toHaveClass(/is-open/);
    await expect(page.locator("#detail-title")).not.toBeEmpty();
    await page.keyboard.press("Escape");
    await expect(page.locator("#detail")).not.toHaveClass(/is-open/);
  }
});

test("Ordenar por (y su contrario) cambia el orden de las tarjetas y queda en el enlace", async ({ page }) => {
  const { mixtos } = datos();
  const pct = (v) => parseFloat(String(v).replace("%", ""));
  const conGlobal = mixtos.filter((r) => Number.isFinite(pct(r.Global)));
  const mayor = conGlobal.reduce((a, b) => (pct(b.Global) > pct(a.Global) ? b : a));
  const menor = conGlobal.reduce((a, b) => (pct(b.Global) < pct(a.Global) ? b : a));
  // Al entrar: avance Global de mayor a menor (sin "orden" en el enlace).
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await expect(page.locator("#sort-select")).toHaveValue("global");
  await expect(page.locator("#project-list .pcard__title").first()).toHaveText(mayor.nombre);
  await expect(page).not.toHaveURL(/orden=/);
  await page.selectOption("#sort-select", "global_asc");
  await expect(page.locator("#project-list .pcard__title").first()).toHaveText(menor.nombre);
  await expect(page).toHaveURL(/orden=global_asc/);
  await page.reload();
  await cargado(page);
  await expect(page.locator("#sort-select")).toHaveValue("global_asc");
  await expect(page.locator("#project-list .pcard__title").first()).toHaveText(menor.nombre);
  await page.selectOption("#sort-select", "excel"); // "Default": orden del Excel
  await expect(page.locator("#project-list .pcard__title").first()).toHaveText(mixtos[0].nombre);
  await expect(page).toHaveURL(/orden=excel/);
  await page.selectOption("#sort-select", "global");
  await expect(page).not.toHaveURL(/orden=/);
});

test("el grupo de cada tarjeta sale del avance de Parque (A ≥ 85, B ≥ 76, C < 76)", async ({ page }) => {
  const { mixtos } = datos();
  const grupo = (parque) => {
    const n = parseFloat(String(parque).replace("%", ""));
    if (!Number.isFinite(n)) return null;
    return n >= 85 ? "A" : n >= 76 ? "B" : "C";
  };
  await page.goto("/cartera-mixtos/?orden=excel"); // tarjetas en el orden del Excel
  await cargado(page);
  const tarjetas = page.locator("#project-list .pcard");
  for (let i = 0; i < mixtos.length; i++) {
    const esperado = grupo(mixtos[i].Parque);
    const etiqueta = tarjetas.nth(i).locator(".badge");
    if (esperado) await expect(etiqueta, mixtos[i].nombre).toHaveText(`Grupo ${esperado}`);
    else await expect(etiqueta, mixtos[i].nombre).toHaveCount(0);
  }
});

test("Resumen: capacidad, CAPEX y avance promedio no cuentan los proyectos de CIM pendiente ni 2da ronda", async ({ page }) => {
  const { parseNumber } = require("../../assets/js/shared/text-utils.js");
  const cuentan = datos().mixtos.filter((r) => !/\(2DA RONDA\)/i.test(r.nombre) && r.PRIORI !== "CIMP");
  const capacidad = cuentan.reduce((s, r) => s + (parseNumber(r.Capacidad) || 0), 0);
  const globales = cuentan.map((r) => parseNumber(r.Global)).filter((v) => v !== null);
  const promedio = globales.reduce((a, b) => a + b, 0) / globales.length;
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const kpi = (etiqueta) => page.locator(".kpi", { hasText: etiqueta }).locator(".kpi__value");
  await expect(kpi("Capacidad total")).toHaveText(`${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(capacidad)} MW`);
  await expect(kpi("Avance global promedio")).toHaveText(`${promedio.toFixed(2)}%`);
  const capex = cuentan.reduce((s, r) => s + (parseNumber(r.CAPEX) || 0), 0);
  const capexKpi = page.locator(".kpi", { hasText: "CAPEX total (USD)" });
  await expect(capexKpi.locator(".kpi__value")).toHaveText(
    `${new Intl.NumberFormat("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(capex / 1e6)} M`
  );
  await expect(capexKpi).toContainText("con CIM firmado");
});

test("Prioritarios (columna PRIORI): el ranking solo los lista, por avance de Parque, y sus tarjetas se distinguen", async ({ page }) => {
  const { mixtos } = datos();
  const prio = mixtos.filter((r) => String(r.PRIORI).trim().toUpperCase() === "P");
  expect(prio.length).toBeGreaterThan(0);
  const orden = prio
    .map((r) => ({ nombre: r.nombre, parque: parseFloat(String(r.Parque).replace("%", "")) }))
    .filter((r) => Number.isFinite(r.parque))
    .sort((a, b) => b.parque - a.parque);
  await page.goto("/cartera-mixtos/?orden=excel"); // tarjetas en el orden del Excel
  await cargado(page);
  await expect(page.locator("#ranking .ranking__name")).toHaveText(orden.map((r) => r.nombre));
  await expect(page.locator("#ranking-hint")).toHaveText(`${orden.length} proyectos`);

  // Tarjeta destacada con su etiqueta: P, CIMP (CIM pendiente) y 2RDA (2da ronda); NoP sin nada.
  // (La etiqueta "Trámites finalizados" es aparte: .prio-chip--fin, ver su propia prueba.)
  const ETIQUETAS = { P: "★ Prioritario", CIMP: "CIM pendiente", "2RDA": "2da ronda" };
  const pct = (v) => parseFloat(String(v).replace("%", ""));
  const tarjetas = page.locator("#project-list .pcard");
  for (let i = 0; i < mixtos.length; i++) {
    const etiqueta = ETIQUETAS[String(mixtos[i].PRIORI).trim().toUpperCase()];
    const finalizado = pct(mixtos[i].Parque) >= 99.995 && pct(mixtos[i].LT) >= 99.995;
    const chip = tarjetas.nth(i).locator(".prio-chip:not(.prio-chip--fin)");
    await expect(chip, mixtos[i].nombre).toHaveCount(etiqueta ? 1 : 0);
    if (etiqueta) {
      await expect(chip).toHaveText(etiqueta);
      await expect(tarjetas.nth(i)).toHaveClass(/pcard--prio/);
    } else if (!finalizado) await expect(tarjetas.nth(i)).not.toHaveClass(/pcard--prio/);
  }
});

test("Filtro de prioridad: Prioritario / CIM pendiente / 2da ronda / No prioritario, también desde el enlace", async ({ page }) => {
  const { mixtos } = datos();
  const cuenta = (v) => mixtos.filter((r) => String(r.PRIORI).trim().toUpperCase() === v).length;
  const prio = cuenta("P");
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await page.click("#filter-btn");
  await page.locator("#filter-options .chip", { hasText: "★ Prioritario" }).click();
  await page.click("#filter-apply");
  await expect(page.locator("#project-list .pcard")).toHaveCount(prio);
  await expect(page.locator("#project-list .pcard:not(.pcard--prio)")).toHaveCount(0);
  await expect(page).toHaveURL(/prioridad=P(&|$)/);

  await page.goto("/cartera-mixtos/?prioridad=NoP");
  await cargado(page);
  await expect(page.locator("#project-list .pcard")).toHaveCount(cuenta("NOP"));
  await expect(page.locator("#project-list .pcard--prio")).toHaveCount(0);
  await expect(page.locator("#ranking .ranking__name")).toHaveCount(0); // ningún prioritario entre los mostrados

  // CIM pendiente y 2da ronda: su chip en el filtro y tarjetas destacadas, fuera del ranking.
  for (const [codigo, texto] of [["CIMP", "CIM pendiente"], ["2RDA", "2da ronda"]]) {
    if (!cuenta(codigo)) continue;
    await page.goto(`/cartera-mixtos/?prioridad=${codigo}`);
    await cargado(page);
    await expect(page.locator("#project-list .pcard")).toHaveCount(cuenta(codigo));
    await expect(page.locator("#project-list .pcard:not(.pcard--prio)")).toHaveCount(0);
    await expect(page.locator("#project-list .prio-chip").first()).toHaveText(texto);
    // Color propio de cada tipo (distinto del verde de los prioritarios).
    await expect(page.locator(`#project-list .pcard--${codigo.toLowerCase()}`)).toHaveCount(cuenta(codigo));
    await expect(page.locator("#ranking .ranking__name")).toHaveCount(0);
  }
});

test("Trámites: estatus de texto libre (de otra base de datos) con el código de colores de Mixtos; nada si está en 0", async ({ page }) => {
  const p = datos().mixtos.find((r) => r.DI_P !== undefined && r.DI_P !== "");
  test.skip(!p, "el Excel no trae desglose de trámites");
  // Datos de prueba: estatus en tres trámites del primer proyecto, el resto en 0.
  await page.route("**/cartera-mixtos/data/DATOS_MIXTOS.json", async (route) => {
    const json = await (await route.fetch()).json();
    const r = json.proyectos.find((x) => x["TÍTULO 2"] === p["TÍTULO 2"]);
    Object.keys(r).filter((k) => k.endsWith("_ESTATUS")).forEach((k) => (r[k] = "0"));
    Object.assign(r, { A_MIA_P_ESTATUS: "Liberado", A_MIA_LT_ESTATUS: "Iniciada", DI_P_ESTATUS: "En evaluación", DI_LT_ESTATUS: "0" });
    await route.fulfill({ json });
  });
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  await page.click("#detail [data-open-tramites]");
  const panel = page.locator("#tramites.is-open");
  await expect(panel.locator(".tram-est")).toHaveCount(3);
  const mia = panel.locator(".tram-card", { hasText: "MIA – DTU" }).locator(".tram-est");
  await expect(mia).toHaveText(["Liberado", "Iniciada"]);
  await expect(mia.first()).toHaveCSS("background-color", "rgb(216, 228, 188)"); // verde claro #D8E4BC
  await expect(mia.last()).toHaveCSS("background-color", "rgb(217, 217, 217)"); // gris #D9D9D9
  // El estatus no cambia el avance: el % sigue siendo el del Excel.
  await expect(panel.locator(".tram-card", { hasText: "MIA – DTU" })).toContainText(String(parseFloat(p.A_MIA_P)));
});

test("Programa de la ficha: inicio de inversión comprometida e inicio de construcción (no en la tarjeta)", async ({ page }) => {
  const { mixtos } = datos();
  const p = mixtos.find((r) => r["Inicio de Inversión (Comprometida)"] && r["Fecha de inicio de construcción"]);
  test.skip(!p, "ningún proyecto tiene esas fechas");
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const tarjeta = page.locator("#project-list .pcard", { hasText: p.nombre }).first();
  await expect(tarjeta).not.toContainText("Inicio de construcción");
  await tarjeta.locator(".pcard__open").click();
  const ficha = page.locator("#detail-body");
  await expect(ficha.locator(".detail-field__label", { hasText: "Inicio de inversión (comprometida)" })).toHaveCount(1);
  await expect(ficha.locator(".detail-field__label", { hasText: "Inicio de construcción" })).toHaveCount(1);
});

test("Trámites: al tocar un trámite se abre su ventana de comentarios (Parque y LT)", async ({ page }) => {
  const p = datos().mixtos.find((r) => r.DI_P !== undefined && r.DI_P !== "" && "A_MIA_P_OBS" in r);
  test.skip(!p, "el Excel no trae columnas de comentarios");
  await page.route("**/cartera-mixtos/data/DATOS_MIXTOS.json", async (route) => {
    const json = await (await route.fetch()).json();
    const r = json.proyectos.find((x) => x["TÍTULO 2"] === p["TÍTULO 2"]);
    Object.assign(r, { A_MIA_P_OBS: "Se ingresó a SEMARNAT.\n• Falta respuesta", A_MIA_LT_OBS: "" });
    await route.fulfill({ json });
  });
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  await page.click("#detail [data-open-tramites]");
  const mia = page.locator("#tramites .tram-card", { hasText: "MIA – DTU" });
  await expect(mia.locator(".tram-obs-marca")).toHaveCount(1); // tiene comentario
  await mia.locator(".tram-card__abrir").click();
  const obs = page.locator("#tramite-obs");
  await expect(obs).toHaveClass(/is-open/);
  await expect(obs.locator("#tramite-obs-title")).toHaveText("MIA – DTU");
  await expect(obs.locator(".obs-lado").first()).toContainText("Se ingresó a SEMARNAT.");
  await expect(obs.locator(".obs-lado").first().locator("li")).toHaveText("Falta respuesta");
  await expect(obs.locator(".obs-lado").last()).toContainText("Sin comentarios por ahora.");
  await page.keyboard.press("Escape");
  await expect(obs).not.toHaveClass(/is-open/);
  await expect(page.locator("#tramites")).toHaveClass(/is-open/); // Trámites sigue abierta
});

test("Trámites: el botón de la ficha abre el desglose de los 10 trámites", async ({ page }) => {
  const p = datos().mixtos.find((r) => r.DI_P !== undefined && r.DI_P !== "");
  test.skip(!p, "el Excel no trae desglose de trámites");
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  // En la ficha solo está el botón; el desglose se abre en su panel.
  await expect(page.locator("#detail.is-open .tram-card")).toHaveCount(0);
  await page.click("#detail [data-open-tramites]");
  const panel = page.locator("#tramites.is-open");
  await expect(panel.locator("#tramites-title")).toHaveText("Trámites");
  await expect(panel.locator(".tram-card")).toHaveCount(10);
  await expect(panel.locator(".tram-card", { hasText: "MIA – DTU" })).toContainText(String(parseFloat(p.A_MIA_P)));
  await expect(panel.locator(".tram-falta").first()).toContainText("Parque");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator("#detail")).toHaveClass(/is-open/); // la ficha sigue abierta
  await expect(page.locator("#tramites-resumen")).toHaveCount(0); // ya no está en el Resumen
});

test("mientras cargan los datos se ven tarjetas de relleno, no una pantalla completa", async ({ page }) => {
  let soltar;
  const espera = new Promise((r) => (soltar = r));
  await page.route(/DATOS_MIXTOS\.json/, async (route) => {
    await espera;
    await route.continue();
  });
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#project-list .pcard--esqueleto").first()).toBeVisible();
  await expect(page.locator(".topbar")).toBeVisible(); // la página no queda tapada
  soltar();
  await cargado(page);
  await expect(page.locator("#project-list .pcard--esqueleto")).toHaveCount(0);
  await expect(page.locator("#project-list .pcard").first()).toBeVisible();
});

test("la barra de Parque de cada tarjeta lleva el color de su grupo", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const tarjetas = page.locator("#project-list .pcard");
  const n = await tarjetas.count();
  for (let i = 0; i < n; i++) {
    const t = tarjetas.nth(i);
    const grupo = await t.locator(".badge").last().textContent().catch(() => null);
    const letra = grupo && /Grupo ([ABC])/.exec(grupo);
    if (!letra) continue;
    await expect(t.locator(".pbar").first().locator(".pbar__fill")).toHaveClass(new RegExp(`pbar__fill--${letra[1].toLowerCase()}`));
    await expect(t.locator(".pbar").nth(1).locator(".pbar__fill")).not.toHaveClass(/pbar__fill--/);
  }
});

test("celular: buscador con \"Buscar\", botón Mapa en la ficha y leyenda de la rueda en una fila", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const p = proyectoConEvolucion();
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(p.nombre)}`);
  await cargado(page);
  await expect(page.locator("#search-input")).toHaveAttribute("placeholder", "Buscar");
  await expect(page.locator("#search-input")).toHaveAttribute("aria-label", "Buscar proyecto, socio o ubicación");
  await expect(page.locator("#detail [data-view-on-map]")).toHaveText("Mapa");
  await page.keyboard.press("Escape");
  await page.click(".tabbar__btn[data-tab=resumen]");
  const items = page.locator(".chart-wrap:has(#chart-grupo) + .dona-leyenda .dona-leyenda__item");
  await expect(items).toHaveCount(3);
  // Ninguna gráfica ensancha la página (sin desplazamiento horizontal).
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tops = await items.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test("tablet vertical: las tarjetas van en dos columnas", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const [a, b] = await page.locator("#project-list .pcard").evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect()));
  expect(Math.round(a.top)).toBe(Math.round(b.top)); // misma fila
  expect(b.left).toBeGreaterThan(a.right);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("\"VER FASE II\" del Excel se ve en gris como \"ver Fase II\"", async ({ page }) => {
  const r = datos().mixtos.find((x) => /^ver fase/i.test(String(x.CAPEX || "")));
  test.skip(!r, "ningún proyecto dice VER FASE en el CAPEX");
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const tarjeta = page.locator("#project-list .pcard", { hasText: r.nombre }).first();
  await expect(tarjeta.locator(".pcard__meta .dato-falta", { hasText: /^ver Fase [IVX\d]+$/ })).toBeVisible();
});

test("ficha: apartado CENACE después de Financiero, con los montos del Excel; sin montos no aparece", async ({ page }) => {
  const d = datos();
  const conMontos = d.mixtos.find((r) => /^\$/.test(String(r.TOTAL_CENACE || "")));
  test.skip(!conMontos, "ningún proyecto trae montos de CENACE");
  await page.goto(`/cartera-mixtos/?proyecto=${slugify(conMontos.nombre)}`);
  await cargado(page);
  await expect(page.locator("#detail.is-open #detail-title")).toHaveText(conMontos.nombre);
  const titulos = await page.locator("#detail .detail__section-title").allTextContents();
  expect(titulos.indexOf("CENACE")).toBe(titulos.indexOf("Financiero") + 1);
  const cenace = page.locator("#detail .detail__section-title", { hasText: "CENACE" }).locator("xpath=following-sibling::div[1]");
  await expect(cenace.locator(".detail-field__label")).toHaveText([
    "Monto de obras de interconexión (MXN)",
    "Monto de obras de refuerzo (MXN)",
    "Monto total de obras de interconexión y de refuerzo CENACE (MXN)",
  ]);
  await expect(cenace.locator(".detail-field__value").last()).toHaveText(conMontos.TOTAL_CENACE);

  const sinMontos = d.mixtos.find((r) => !r.MONTO_INTERCONEXIÓN && !r.MONTO_REFUERZO && !r.TOTAL_CENACE);
  if (sinMontos) {
    await page.goto(`/cartera-mixtos/?proyecto=${slugify(sinMontos.nombre)}`);
    await cargado(page);
    await expect(page.locator("#detail.is-open #detail-title")).toHaveText(sinMontos.nombre);
    await expect(page.locator("#detail .detail__section-title", { hasText: "CENACE" })).toHaveCount(0);
  }
});

test("Trámites finalizados: tarjeta dorada, etiqueta en la ficha e indicador (Parque y LT al 100 %)", async ({ page }) => {
  const pct = (v) => parseFloat(String(v).replace("%", ""));
  const finalizados = datos().mixtos.filter((r) => pct(r.Parque) >= 99.995 && pct(r.LT) >= 99.995);
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await expect(page.locator("#project-list .pcard--fin")).toHaveCount(finalizados.length);
  await expect(page.locator(".kpi--fin .kpi__value")).toHaveText(String(finalizados.length));
  test.skip(!finalizados.length, "aún no hay proyectos con trámites finalizados");
  const tarjeta = page.locator("#project-list .pcard--fin", { hasText: finalizados[0].nombre });
  await expect(tarjeta.locator(".prio-chip--fin")).toHaveText("✓ Trámites finalizados");
  await tarjeta.locator(".pcard__open").click();
  await expect(page.locator("#detail.is-open .detail__badge--fin")).toHaveText("✓ Trámites finalizados");
});

test("Trámites finalizados: logos de CFE, CPEL, socio (si hay archivo) y DIPI", async ({ page }) => {
  const pct = (v) => parseFloat(String(v).replace("%", ""));
  const fin = datos().mixtos.find((r) => pct(r.Parque) >= 99.995 && pct(r.LT) >= 99.995);
  test.skip(!fin, "aún no hay proyectos con trámites finalizados");
  const fs = require("fs");
  const path = require("path");
  const archivo = `${slugify(fin.Socio)}.png`;
  const hayLogo = fs.existsSync(path.join(__dirname, "../../cartera-mixtos/assets/img/socios", archivo));
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const logos = page.locator("#project-list .pcard--fin", { hasText: fin.nombre }).locator(".pcard__logos");
  // Los logos cargan al acercarse a la vista (loading="lazy"); en computadora el Resumen va arriba.
  await logos.scrollIntoViewIfNeeded();
  await expect(logos.locator('img[alt="CFE"]')).toBeVisible();
  await expect(logos.locator('img[alt="CPEL"]')).toBeVisible();
  await expect(logos.locator(".pcard__logo--dipi")).toBeVisible();
  await expect(logos.locator(".pcard__logo--socio")).toHaveCount(hayLogo ? 1 : 0);
  // Un socio sin archivo de logo: la imagen se quita sola y queda la DIPI.
  // (El service worker serviría la imagen desde su caché; se bloquea para esta parte.)
  const { baseURL, storageState } = test.info().project.use;
  const contexto = await page.context().browser().newContext({ serviceWorkers: "block", baseURL, storageState });
  const otra = await contexto.newPage();
  await otra.route("**/assets/img/socios/*.png", (route) => route.fulfill({ status: 404, body: "" }));
  await otra.goto("/cartera-mixtos/");
  await cargado(otra);
  const logos2 = otra.locator("#project-list .pcard--fin", { hasText: fin.nombre }).locator(".pcard__logos");
  // (el logo carga al acercarse a la vista: se desplaza hasta él)
  await logos2.locator(".pcard__logo--dipi").scrollIntoViewIfNeeded();
  await expect(logos2.locator(".pcard__logo--socio")).toHaveCount(0);
  await expect(logos2.locator(".pcard__logo--dipi")).toBeVisible();
  await contexto.close();
});

test("celular: tocar la lupa abre el buscador aunque el recuadro sea angosto", async ({ page, isMobile }) => {
  test.skip(!isMobile, "solo en celular");
  for (const ancho of [360, 412]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.goto("/cartera-mixtos/");
    await cargado(page);
    await page.locator(".topbar__search svg").tap();
    await expect(page.locator("#search-input")).toBeFocused();
    // Al escribir, el buscador ocupa casi toda la barra (al terminar la animación de apertura).
    await expect.poll(async () => (await page.locator(".topbar__search").boundingBox()).width).toBeGreaterThan(ancho * 0.8);
  }
});

test("Resumen: MW por grupo y por tecnología, estatus de trámites y evolución semanal", async ({ page }) => {
  await page.goto("/cartera-mixtos/?tab=resumen");
  await cargado(page);
  const { mixtos } = datos();
  for (const id of ["chart-mw-grupo", "chart-mw-tecnologia", "chart-capex-grupo", "chart-capex-tecnologia", "chart-tramites", "chart-evol-avance", "chart-evol-grupos"]) {
    await expect(page.locator(`#${id}`)).toHaveAttribute("aria-label", /\S/);
  }
  await expect(page.locator("#chart-mw-grupo")).toHaveAttribute("aria-label", /Grupo A, [\d,.]+ MW/);
  // CAPEX: mismo total que el indicador; avisa lo que falta o está en otra fase.
  const capex = mixtos.filter((r) => !/2\s*DA\.?\s+RONDA/i.test(r.nombre) && r.PRIORI !== "CIMP").map((r) => String(r.CAPEX || ""));
  const totalCapex = capex.reduce((s, c) => s + (parseFloat(c.replace(/[$,]/g, "")) || 0), 0) / 1e6;
  await expect(page.locator("#chart-capex-total")).toContainText(`${Math.round(totalCapex).toLocaleString("es-MX")} M USD`);
  if (capex.some((c) => /^ver fase/i.test(c))) await expect(page.locator("#chart-capex-nota")).toContainText("Fase II");
  // Los indicadores van hasta arriba del Resumen.
  await expect(page.locator("#group-resumen > *").first()).toHaveId("kpis");
  // El ranking va después de la evolución semanal.
  const titulos = await page.locator("#group-resumen .section__title").allTextContents();
  expect(titulos.indexOf("Ranking de proyectos prioritarios")).toBe(titulos.indexOf("Evolución semanal") + 1);
  const fuera = (r) => /\(\s*2\s*DA\.?\s+RONDA\s*\)/i.test(r.nombre) || r.PRIORI === "CIMP"; // no cuentan
  await expect(page.locator("#chart-mw-total")).toContainText(`en ${mixtos.filter((r) => !fuera(r)).length} proyectos`);
  const { parseNumber } = require("../../assets/js/shared/text-utils.js");
  const mw = mixtos.filter((r) => !fuera(r)).reduce((t, r) => t + (parseNumber(r.Capacidad) || 0), 0);
  await expect(page.locator("#chart-mw-total")).toContainText(`${mw.toLocaleString("es-MX", { maximumFractionDigits: 1 })} MW en`);
  // Con un filtro de grupo, se redibujan con menos proyectos.
  await page.goto("/cartera-mixtos/?tab=resumen&grupo=A");
  await cargado(page);
  const enA = mixtos.filter((r) => parseFloat(r.Parque) >= 85 && !fuera(r)).length;
  await expect(page.locator("#chart-mw-total")).toContainText(`en ${enA} proyecto`);
});

test("CIM pendiente y 2da ronda: sus tarjetas se ven, pero no cuentan en indicadores ni gráficas", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  const { mixtos } = datos();
  const ronda2 = mixtos.filter((r) => /\(\s*2\s*DA\.?\s+RONDA\s*\)/i.test(r.nombre));
  const pendientes = mixtos.filter((r) => r.PRIORI === "CIMP");
  const fuera = ronda2.length + pendientes.length;
  const cuentan = mixtos.length - fuera;
  expect(ronda2.length).toBeGreaterThan(0);
  // Se ven en la lista…
  await expect(page.locator("#project-list .pcard")).toHaveCount(mixtos.length);
  await expect(page.locator("#list-count")).toHaveText(`${cuentan} proyectos + ${fuera} de CIM pendiente o 2da ronda (no cuentan)`);
  // Ese conteo es solo para lectores de pantalla: no ocupa lugar junto a "Ordenar por".
  expect((await page.locator("#list-count").boundingBox()).width).toBeLessThanOrEqual(1);
  // …pero no cuentan.
  await expect(page.locator(".kpi").first().locator(".kpi__value")).toHaveText(String(cuentan));
  await expect(page.locator("#chart-mw-total")).toContainText(`en ${cuentan} proyectos`);
  await page.locator("#consulta-btn").click();
  // La Consulta sí incluye los de CIM pendiente (tienen su filtro).
  await expect(page.locator("#cq-total")).toContainText(`de ${mixtos.length - ronda2.length} proyectos`);
});

test("celular: con un filtro puesto, la fecha no se encima con los botones de arriba", async ({ page }) => {
  for (const width of [360, 390, 402]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/cartera-mixtos/?tab=resumen&grupo=A");
    await cargado(page);
    await expect(page.locator("#filter-count")).toBeVisible();
    const fecha = await page.locator("#data-date").boundingBox();
    const buscar = await page.locator(".topbar__search").boundingBox();
    expect(fecha.x + fecha.width).toBeLessThanOrEqual(buscar.x);
    // Y se lee completa, sin recortarse.
    expect(await page.locator("#data-date").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
});

test("celular: el selector de orden no se aplasta junto al conteo de proyectos", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/cartera-mixtos/?tab=proyectos");
    await cargado(page);
    const orden = await page.locator("#sort-select").boundingBox();
    expect(orden.width).toBeGreaterThan(140);
    expect(orden.x + orden.width).toBeLessThanOrEqual(width);
  }
});
