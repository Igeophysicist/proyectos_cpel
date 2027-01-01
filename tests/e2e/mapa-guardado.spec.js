// Las zonas del mapa ya vistas se muestran sin volver a descargarse, aun sin conexión al servicio.
const { test, expect } = require("@playwright/test");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("el mapa reutiliza las imágenes guardadas", async ({ page, context }) => {
  let descargas = 0;
  let conRed = true;
  await context.route(/arcgisonline\.com/, (r) => {
    if (!conRed) return r.abort();
    descargas++;
    return r.fulfill({ contentType: "image/png", headers: { "Access-Control-Allow-Origin": "*" }, body: PNG });
  });
  const verMapa = async () => {
    await page.goto("/cartera-mixtos/");
    await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
    // En computadora el mapa ya está a la vista, junto a la lista.
    const pestana = page.locator('[data-tab="mapa"]:visible').first();
    if (await pestana.count()) await pestana.click();
    await expect(page.locator("#map .leaflet-tile-loaded").first()).toBeVisible();
  };
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await verMapa();
  const guardadas = () => page.evaluate(async () => (await (await caches.open("cpel-v3-mapas")).keys()).length);
  await expect.poll(async () => descargas > 0 && (await guardadas()) === descargas).toBe(true);

  conRed = false;
  await verMapa();
  await expect(page.locator("#map-tile-warning, .map-tile-warning").first()).toBeHidden();
});
