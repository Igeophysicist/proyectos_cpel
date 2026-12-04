// Mixtos I: botón "Reporte" (reporte.js) — descarga el PDF de estado de trámites.
const { test, expect } = require("./ayuda.js");

test("el botón Reporte descarga el PDF de trámites", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  const btn = page.locator("#reporte-btn");
  await expect(btn).toBeEnabled();
  const [descarga] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), btn.click()]);
  expect(descarga.suggestedFilename()).toMatch(/^Estado_Tramites_Mixtos_Rev\d+_\d{4}-\d{2}-\d{2}\.pdf$/);
  const ruta = await descarga.path();
  const inicio = require("fs").readFileSync(ruta).subarray(0, 5).toString();
  expect(inicio).toBe("%PDF-");
  await expect(btn).toBeEnabled();
});

test("Mixtos 2da Ronda no tiene botón Reporte", async ({ page }) => {
  await page.goto("/cartera-mixtos-2/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  await expect(page.locator("#reporte-btn")).toHaveCount(0);
});
