// Consulta de trámites de Mixtos I (consulta.js).
const { test, expect, datos } = require("./ayuda.js");

const cargado = (page) => expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
const sinAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Proyectos con el trámite liberado (con o sin condición) en la columna dada, contados desde el JSON. */
const liberados = (col) => datos().mixtos.filter((r) => /^liberad[oa]$/.test(sinAcento(r[`${col}_ESTATUS`]).trim()));

test("Consulta: MIA liberada en Central, con liga compartible y matriz", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await page.locator("#consulta-btn").click();
  const panel = page.locator("#consulta.is-open");
  await expect(panel).toBeVisible();
  // Consulta inicial: MIA – DTU, Central, Liberado.
  const esperado = liberados("A_MIA_P");
  await expect(panel.locator("#cq-total b")).toHaveText(String(esperado.length));
  await expect(panel.locator(".cq-proy")).toHaveCount(esperado.length);
  await expect(page).toHaveURL(/#consulta&t=mia&a=central&e=liberado/);
  // MISSE en Central y LT, liberada (sin condición).
  await panel.locator('[data-cq="t"][data-id="mia"]').click();
  await panel.locator('[data-cq="t"][data-id="misse"]').click();
  await panel.locator('[data-cq="a"][data-id="ambos"]').click();
  const c = new Set(liberados("S_MISSE_C").map((r) => r.nombre));
  const ambos = liberados("S_MISSE_LT").filter((r) => c.has(r.nombre));
  await expect(panel.locator("#cq-total b")).toHaveText(String(ambos.length));
  // Al tocar un número de la matriz se consulta esa celda.
  const celda = panel.locator('[data-cq-celda="mia|liberado|central"]');
  await celda.click();
  await expect(panel.locator("#cq-total b")).toHaveText(String(esperado.length));
  await expect(page).toHaveURL(/t=mia&a=central&e=liberado/);
});

test("Consulta: la liga abre la misma consulta; liberados con condición cuentan como Liberado y tienen su botón; Excel", async ({ page }) => {
  await page.goto("/cartera-mixtos/#consulta&t=misse&a=central&e=liberado&c=1");
  await cargado(page);
  const panel = page.locator("#consulta.is-open");
  await expect(panel).toBeVisible();
  const cond = datos().mixtos.filter((r) => /^liberad[oa]$/.test(sinAcento(r.S_MISSE_C_ESTATUS).trim()) && /condicionad[oa]/.test(sinAcento(r.S_MISSE_C_OBS)));
  await expect(panel.locator("#cq-total b")).toHaveText(String(cond.length));
  await expect(panel.locator(".cq-pill").first()).toContainText("con condición");
  // Sin el botón "Solo con condición", Liberado incluye a los condicionados.
  await panel.locator('[data-cq="c"]').click();
  const todos = datos().mixtos.filter((r) => /^liberad[oa]$/.test(sinAcento(r.S_MISSE_C_ESTATUS).trim()));
  await expect(panel.locator("#cq-total b")).toHaveText(String(todos.length));
  expect(todos.length).toBeGreaterThan(cond.length);
  const [descarga] = await Promise.all([page.waitForEvent("download"), panel.locator('[data-cq-exportar="excel"]').click()]);
  expect(descarga.suggestedFilename()).toMatch(/^Consulta_Tramites_Mixtos_\d{4}-\d{2}-\d{2}\.xlsx$/);
  // Al cerrar, la dirección deja de tener la consulta.
  await panel.locator(".detail__close").click();
  await expect(page).not.toHaveURL(/#consulta/);
});
