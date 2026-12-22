// Mixtos: presentación en PowerPoint (powerpoint.js) — completa y de un proyecto.
// Los botones están ocultos en la app (ACTIVO en powerpoint.js): estas pruebas
// no corren solas. Para correrlas:
//   PRESENTACION=1 npx playwright test powerpoint
const fs = require("fs");
const JSZip = require("jszip");
const { test, expect } = require("./ayuda.js");
const indice = require("../../cartera-mixtos/presentacion/proyectos_mixtos.json");

test.beforeEach(({ page }) => page.addInitScript(() => (window.MIXTOS_POWERPOINT = true)));

test("descarga la ficha de un solo proyecto, con una diapositiva y sin rastros de las demás", async ({ page }) => {
  const ficha = indice.proyectos[Math.floor(indice.proyectos.length / 2)];
  await page.goto(`/cartera-mixtos/?proyecto=${ficha.id}`);
  const boton = page.locator("[data-pptx]:visible").first();
  await expect(boton).toBeVisible({ timeout: 20_000 });
  const [descarga] = await Promise.all([page.waitForEvent("download"), boton.click()]);
  expect(descarga.suggestedFilename()).toBe(`${ficha.id}_${indice.corte}.pptx`);
  await expect(boton).toHaveText("PowerPoint");

  const zip = await JSZip.loadAsync(fs.readFileSync(await descarga.path()));
  const hojas = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  expect(hojas).toHaveLength(1);
  expect(await zip.file(hojas[0]).async("string")).toContain(`>${ficha.nombre}<`);
  expect((await zip.file("ppt/presentation.xml").async("string")).match(/<p:sldId /g)).toHaveLength(1);
  expect((await zip.file("[Content_Types].xml").async("string")).match(/\/ppt\/slides\//g)).toHaveLength(1);
  expect((await zip.file("ppt/_rels/presentation.xml.rels").async("string")).match(/slides\/slide/g)).toHaveLength(1);
});

test("la ventana Presentación ofrece el PowerPoint completo", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
  await page.locator("[data-open-presentacion]:visible").click();
  const enlace = page.locator("#presentacion-pptx");
  await expect(enlace).toBeVisible();
  const r = await page.evaluate(async (u) => (await fetch(u, { method: "HEAD" })).status, await enlace.getAttribute("href"));
  expect(r).toBe(200);
});
