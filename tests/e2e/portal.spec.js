// Portal: accesos, "Esta semana" (Mixtos y Cartera) y colaboradores.
const { test, expect, datos, hoyMexico, slugify } = require("./ayuda.js");
const { resumenMixtos, resumenCartera } = require("../../assets/js/semana-resumen.js");

test("Esta semana muestra lo mismo que dicen los datos", async ({ page }) => {
  const d = datos();
  await page.goto("/");
  await expect(page.locator("#semana")).toBeVisible();

  const mixtos = resumenMixtos(d.mixtosActualizaciones, hoyMexico());
  await expect(page.locator("#semanaMixtos .semana-entrada")).toHaveCount(mixtos.entradas.length);
  const cambios = mixtos.entradas.reduce((n, e) => n + e.cambios.length, 0);
  await expect(page.locator("#semanaMixtos .semana-item")).toHaveCount(cambios);
  // la más reciente arriba
  await expect(page.locator("#semanaMixtos .semana-item__nombre").first()).toHaveText(mixtos.entradas[0].cambios[0].nombre);

  const cartera = resumenCartera(
    d.carteraHistorial,
    d.cartera.map((p) => ({ slug: slugify(p.nombre), nombre: p.nombre }))
  );
  await expect(page.locator("#semanaCartera tbody tr")).toHaveCount(cartera.filas.length);

  const ante = resumenCartera(
    d.anteHistorial,
    d.anteproyectos.map((p) => ({ slug: slugify(p.nombre), nombre: p.nombre }))
  );
  await expect(page.locator("#semanaAnteproyectos tbody tr")).toHaveCount(ante.filas.filter((f) => f.real !== null).length);
  // Cada anteproyecto con su nivel de estudio
  const primero = d.anteproyectos.find((p) => p.nombre === ante.filas[0].nombre);
  await expect(page.locator("#semanaAnteproyectos .semana-nivel").first()).toHaveText(primero.nivel);
  await expect(page.locator("#semanaAnteproyectos .semana-nivel").first()).toHaveClass(new RegExp(`nivel-${primero.nivelNum}`));
});

test("Mixtos en Esta semana se pliega y abre con Ver más", async ({ page }) => {
  await page.goto("/");
  const lista = page.locator("#semanaMixtos .semana-entradas");
  await expect(lista).toBeVisible();
  const btn = page.locator("#semanaMixtos .plegable__btn");
  if ((await lista.evaluate((el) => el.scrollHeight)) <= 304) {
    await expect(btn).toHaveCount(0); // pocos cambios: sin botón
    return;
  }
  await expect(lista).toHaveClass(/is-plegado/);
  await expect(btn).toHaveText("Ver más");
  await btn.click();
  await expect(lista).not.toHaveClass(/is-plegado/);
  await expect(btn).toHaveText("Ver menos");
});

test("un proyecto de Esta semana abre su ficha en Mixtos", async ({ page }) => {
  await page.goto("/");
  const enlace = page.locator("#semanaMixtos .semana-item__nombre").first();
  const nombre = (await enlace.textContent()).trim();
  await enlace.click();
  await expect(page.locator("#detail.is-open #detail-title")).toHaveText(nombre);
});

test("la barra superior muestra fecha, hora y clima de la CDMX", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#cdmx")).toBeVisible();
  await expect(page.locator("#cdmxHora")).toHaveText(/^\d{1,2}:\d{2}\s?[ap]\.\s?m\.$/);
  await expect(page.locator("#cdmxFecha")).not.toBeEmpty();
  await expect(page.locator("#cdmxClima")).toContainText("22°C");
  await expect(page.locator("#cdmxClima")).toHaveAttribute("title", /Parcialmente nublado/);
});

test("sin clima, la fecha y la hora se siguen viendo", async ({ page }) => {
  await page.route(/api\.open-meteo\.com/, (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("#cdmxHora")).not.toBeEmpty();
  await expect(page.locator("#cdmxClima")).toBeHidden();
});

test("la barra superior sigue arriba al desplazar la página", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/");
  await expect(page.locator("#semana")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect.poll(() => page.evaluate(() => Math.round(document.querySelector(".topbar").getBoundingClientRect().top))).toBe(0);
});

test("colaboradores se abren desde el pie de página", async ({ page }) => {
  await page.goto("/");
  await page.click("#siteFooter");
  await expect(page.locator("#colaboradoresList li").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#sheetColaboradores")).toBeHidden();
});

test("accesos: diagrama unifilar con cuántos proyectos tiene cada cartera y sin desplazamiento horizontal", async ({ page }) => {
  const d = datos();
  await page.goto("/");
  const accesos = page.locator(".unifilar .alimentador");
  await expect(accesos).toHaveCount(3);
  // cada acceso tiene su bajada con interruptor
  await expect(page.locator(".unifilar .alimentador__interruptor")).toHaveCount(3);
  const segunda = /\(\s*2\s*DA\.?\s+RONDA\s*\)/i;
  const mixtos = d.mixtos.filter((r) => !segunda.test(r.nombre)).length;
  await expect(page.locator('[data-dato="mixtos"]')).toContainText(`${mixtos} proyectos, datos al `);
  await expect(page.locator('[data-dato="cartera"]')).toContainText(`${d.cartera.length} proyectos, datos al `);
  await expect(page.locator('[data-dato="anteproyectos"]')).toContainText(`${d.anteproyectos.length} anteproyectos`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await accesos.filter({ hasText: "Cartera CPEL" }).click();
  await expect(page).toHaveURL(/\/cartera-cpel\//);
});
