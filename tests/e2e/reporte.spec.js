// Mixtos I: botón "Reporte" (reporte.js) — muestra el PDF de estado de trámites en el visor y se descarga desde ahí.
const { test, expect } = require("./ayuda.js");

test("el botón Reporte muestra el PDF de trámites y se puede descargar", async ({ page }, info) => {
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  const btn = page.locator("[data-reporte]:visible"); // arriba en computadora, abajo en celular
  await expect(btn).toHaveCount(1);
  await expect(btn).toBeEnabled();
  await btn.click();
  // Primero se ve en el visor (el mismo de la presentación)…
  const visor = page.locator("#presentacion.is-open");
  await expect(visor).toBeVisible();
  await expect(page.locator("#presentacion-title")).toHaveText("Estado de trámites y permisos");
  await expect(visor.locator(".pres__hoja.is-lista").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#presentacion-info")).toHaveText("2 páginas"); // central y LT
  // …y "Descargar PDF" entrega el archivo con su nombre.
  const enlace = visor.locator(".pres__descargar");
  await expect(enlace).toHaveAttribute("download", /^Estado_Tramites_Mixtos_Rev\d+_\d{4}-\d{2}-\d{2}\.pdf$/);
  await expect(enlace).toHaveAttribute("href", /^blob:/);
  if (info.project.name === "computadora") {
    const [descarga] = await Promise.all([page.waitForEvent("download"), enlace.click()]);
    const inicio = require("fs").readFileSync(await descarga.path()).subarray(0, 5).toString();
    expect(inicio).toBe("%PDF-");
  }
  await expect(btn).toBeEnabled();

  // Al volver a abrir la presentación se ve la presentación, no el reporte.
  await page.click("#presentacion .detail__close");
  await page.locator("[data-open-presentacion]:visible").click();
  await expect(page.locator("#presentacion-title")).toHaveText("Presentación de seguimiento");
  await expect(page.locator("#presentacion-info")).toHaveText(/\d+ diapositivas?/, { timeout: 30_000 });
});

test("en celular, Descargar PDF del reporte abre el menú de compartir", async ({ page }, info) => {
  test.skip(info.project.name !== "celular", "solo en celular");
  await page.addInitScript(() => {
    window.__compartido = null;
    navigator.canShare = () => true;
    navigator.share = async (datos) => {
      const f = datos.files[0];
      window.__compartido = { nombre: f.name, tipo: f.type, bytes: f.size };
    };
  });
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  await page.locator(".tabbar [data-reporte]").click();
  await expect(page.locator("#presentacion .pres__hoja.is-lista").first()).toBeVisible({ timeout: 30_000 });
  await page.click("#presentacion .pres__descargar");
  await expect.poll(() => page.evaluate(() => window.__compartido), { timeout: 30_000 }).not.toBeNull();
  const compartido = await page.evaluate(() => window.__compartido);
  expect(compartido.nombre).toMatch(/^Estado_Tramites_Mixtos_Rev\d+_.*\.pdf$/);
  expect(compartido.tipo).toBe("application/pdf");
  await expect(page.locator("#presentacion.is-open")).toBeVisible();
});

test("Mixtos 2da Ronda no tiene botón Reporte", async ({ page }) => {
  await page.goto("/cartera-mixtos-2/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  await expect(page.locator("[data-reporte]")).toHaveCount(0);
});
