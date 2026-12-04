// Accesibilidad (WCAG 2.2 AA + buenas prácticas) con axe-core en cada
// página y en sus ventanas, y el foco del teclado dentro de las ventanas.
const { test, expect, FICHA_CARTERA, FICHA_ANTE } = require("./ayuda.js");

const AXE = require.resolve("axe-core/axe.min.js");
// axe se inyecta como script en línea, que la CSP del sitio (con razón) bloquea:
// en estas pruebas el navegador ignora la CSP (las demás pruebas sí la aplican).
test.use({ bypassCSP: true });
const REGLAS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** Revisa la página tal como está y falla con la lista de problemas. */
async function revisar(page, estado) {
  await page.addScriptTag({ path: AXE });
  const problemas = await page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
    return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
  }, REGLAS);
  expect(problemas, `${estado}:\n${problemas.join("\n")}`).toEqual([]);
}

// Sin animaciones de entrada: axe revisa la página ya pintada (a mitad de
// la animación los textos están semitransparentes y su contraste baja).
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

const mixtosCargado = (page) => expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });

test.describe("pantalla de contraseña", () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // sin sesión
  test("sin problemas de accesibilidad", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#password")).toBeVisible();
    await revisar(page, "contraseña");
  });
});

test("portal sin problemas de accesibilidad", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#semana")).toBeVisible();
  await revisar(page, "portal");
  await page.click("#siteFooter");
  await expect(page.locator("#sheetColaboradores")).toHaveClass(/is-open/);
  await revisar(page, "portal: colaboradores");
});

test("tablas comparativas (Mixtos y Cartera) sin problemas de accesibilidad", async ({ page }) => {
  await page.goto("/cartera-mixtos/?vista=tabla");
  await mixtosCargado(page);
  await expect(page.locator("#project-table .tablac")).toBeVisible();
  await revisar(page, "Mixtos: tabla");
  await page.goto("/cartera-cpel/?vista=tabla");
  await expect(page.locator("#vistaTabla .tablac")).toBeVisible();
  await revisar(page, "Cartera: tabla");
});

test("Cartera y sus ventanas sin problemas de accesibilidad", async ({ page }) => {
  await page.goto("/cartera-cpel/");
  await expect(page.locator("#vistaGrid .vcard").first()).toBeVisible();
  await revisar(page, "cartera: pantalla previa");
  await page.goto(FICHA_CARTERA);
  await expect(page.locator("#projectName")).not.toHaveText("Cargando…");
  await revisar(page, "cartera");
  for (const [boton, ventana] of [
    ["Ficha técnica", "#sheetFicha"],
    ["Plazos", "#sheetPlazos"],
    ["Curva de avance", "#sheetCurva"],
  ]) {
    await page.locator(".actionbar__btn", { hasText: boton }).click();
    await expect(page.locator(ventana)).toHaveClass(/is-open/);
    await revisar(page, "cartera: " + boton);
    await page.keyboard.press("Escape");
    await expect(page.locator(ventana)).not.toHaveClass(/is-open/);
  }
  await page.locator("#hitosCard .hitos-ver").click();
  await expect(page.locator("#sheetHitos")).toHaveClass(/is-open/);
  await revisar(page, "cartera: hitos de pago");
  await page.keyboard.press("Escape");
  // Video del proyecto (con un enlace de prueba; el reproductor no se descarga).
  await page.evaluate(() => {
    document.getElementById("projectVideo").hidden = false;
  });
  await revisar(page, "cartera: botón de video");
});

test("Cartera Anteproyectos y sus ventanas sin problemas de accesibilidad", async ({ page }) => {
  await page.goto("/cartera-anteproyectos/");
  await expect(page.locator("#vistaGrid .vcard").first()).toBeVisible();
  await revisar(page, "anteproyectos: pantalla previa");
  await page.goto(FICHA_ANTE);
  await expect(page.locator("#projectName")).not.toHaveText("Cargando…");
  await page.locator(".rta-mas summary").click();
  await revisar(page, "anteproyectos");
  for (const [boton, ventana] of [
    ["Ficha técnica", "#sheetFicha"],
    ["Plazos", "#sheetPlazos"],
    ["Curva de avance", "#sheetCurva"],
  ]) {
    const btn = page.locator(".actionbar__btn", { hasText: boton });
    if (!(await btn.isVisible())) continue; // Plazos solo con la hoja PLAZOS
    await btn.click();
    await expect(page.locator(ventana)).toHaveClass(/is-open/);
    await revisar(page, "anteproyectos: " + boton);
    await page.keyboard.press("Escape");
    await expect(page.locator(ventana)).not.toHaveClass(/is-open/);
  }
  await page.locator("#particularGrid .particular--btn").first().click();
  await expect(page.locator("#sheetPonderado")).toHaveClass(/is-open/);
  await revisar(page, "anteproyectos: avances ponderados");
  const conNota = page.locator("#ponderadoBody .pond--clic");
  if (await conNota.count()) {
    await conNota.first().click();
    await expect(page.locator("#sheetNota")).toHaveClass(/is-open/);
    await revisar(page, "anteproyectos: notas");
  }
});

test("Mixtos y sus ventanas sin problemas de accesibilidad", async ({ page, isMobile }) => {
  await page.goto("/cartera-mixtos/");
  await mixtosCargado(page);
  await revisar(page, "mixtos: listado");
  if (isMobile) {
    await page.click("[data-tab=resumen]");
    await expect(page.locator("#group-resumen")).toBeVisible();
    await revisar(page, "mixtos: resumen");
    await page.click("[data-tab=proyectos]");
    await page.click("#filter-btn");
    await expect(page.locator("#filters")).toHaveClass(/is-open/);
    await revisar(page, "mixtos: filtros");
    await page.keyboard.press("Escape");
  }
  await page.locator("#project-list .pcard").first().click();
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
  await revisar(page, "mixtos: ficha");
  await page.locator("#detail [data-open-tramites]").click();
  await expect(page.locator("#tramites")).toHaveClass(/is-open/);
  await revisar(page, "mixtos: trámites");
  const abrir = page.locator("#tramites .tram-card__abrir").first();
  if (await abrir.count()) {
    await abrir.click();
    await expect(page.locator("#tramite-obs")).toHaveClass(/is-open/);
    await revisar(page, "mixtos: comentarios de un trámite");
  }
});

test("Mixtos 2da Ronda: ficha y trámites con estatus sin problemas de accesibilidad", async ({ page }) => {
  await page.goto("/cartera-mixtos-2/");
  await mixtosCargado(page);
  await revisar(page, "mixtos 2: listado");
  await page.locator("#project-list .pcard").first().click();
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
  await revisar(page, "mixtos 2: ficha");
  await page.locator("[data-open-tramites]").click();
  await expect(page.locator("#tramites")).toHaveClass(/is-open/);
  await revisar(page, "mixtos 2: trámites");
});

test("con una ventana abierta, el tabulador no sale de ella", async ({ page, isMobile }) => {
  test.skip(isMobile, "teclado: basta con computadora");
  await page.goto("/cartera-mixtos/");
  await mixtosCargado(page);
  await page.locator("#project-list .pcard__open").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab");
    expect(await page.evaluate(() => !!document.activeElement.closest("#detail"))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("#detail")).not.toHaveClass(/is-open/);
  // El foco vuelve al botón de la tarjeta que abrió la ficha.
  await expect(page.locator("#project-list .pcard__open").first()).toBeFocused();
});
