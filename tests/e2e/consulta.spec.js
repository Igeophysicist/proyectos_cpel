// Consulta de trámites de Mixtos I (consulta.js).
const { test, expect, datos } = require("./ayuda.js");

const cargado = (page) => expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
const sinAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Proyectos con el trámite liberado (con o sin condición) en la columna dada, contados desde el JSON. */
const liberados = (col) => datos().mixtos.filter((r) => /^liberad[oa]$/.test(sinAcento(r[`${col}_ESTATUS`]).trim()));

test("Consulta: MIA liberada en Central y LT, con liga compartible y matriz", async ({ page }) => {
  await page.goto("/cartera-mixtos/");
  await cargado(page);
  await page.locator("#consulta-btn").click();
  const panel = page.locator("#consulta.is-open");
  await expect(panel).toBeVisible();
  // Sin "Aplica a": el estatus se pide siempre en Central y LT.
  await expect(panel.locator('[data-cq="a"]')).toHaveCount(0);
  // Consulta inicial: MIA – DTU liberada en Central y en LT.
  const enCentral = new Set(liberados("A_MIA_P").map((r) => r.nombre));
  const mia = liberados("A_MIA_LT").filter((r) => enCentral.has(r.nombre));
  await expect(panel.locator("#cq-total b")).toHaveText(String(mia.length));
  await expect(panel.locator(".cq-proy")).toHaveCount(mia.length);
  await expect(page).toHaveURL(/\?cq=mia&cqe=liberado$/);
  await expect(panel.locator("#cq-desc")).toContainText("Central y LT");
  // MISSE en Central y LT, liberada.
  await panel.locator('[data-cq="t"][data-id="mia"]').click();
  await panel.locator('[data-cq="t"][data-id="misse"]').click();
  const c = new Set(liberados("S_MISSE_C").map((r) => r.nombre));
  const ambos = liberados("S_MISSE_LT").filter((r) => c.has(r.nombre));
  await expect(panel.locator("#cq-total b")).toHaveText(String(ambos.length));
  // Al tocar un número de la matriz se consulta esa celda (solo el lado de su columna).
  const esperado = liberados("A_MIA_P");
  await panel.locator('[data-cq-celda="mia|liberado|central"]').click();
  await expect(panel.locator("#cq-total b")).toHaveText(String(esperado.length));
  await expect(page).toHaveURL(/cq=mia&cqa=central&cqe=liberado/);
  // Al cambiar un filtro, vuelve a pedirse en Central y LT.
  await panel.locator('[data-cq="e"][data-id="na"]').click();
  await expect(page).not.toHaveURL(/cqa=/);
});

test("Consulta: la liga abre la misma consulta; liberados con condición cuentan como Liberado y tienen su botón; solo PDF", async ({ page }) => {
  await page.goto("/cartera-mixtos/?cq=misse&cqa=central&cqe=liberado&cqc=1");
  await cargado(page);
  const panel = page.locator("#consulta.is-open");
  await expect(panel).toBeVisible();
  const cond = datos().mixtos.filter((r) => /^liberad[oa]$/.test(sinAcento(r.S_MISSE_C_ESTATUS).trim()) && /condicionad[oa]/.test(sinAcento(r.S_MISSE_C_OBS)));
  await expect(panel.locator("#cq-total b")).toHaveText(String(cond.length));
  await expect(panel.locator(".cq-pill").first()).toContainText("con condición");
  // Sin el botón "Solo con condición", Liberado incluye a los condicionados
  // (y, al cambiar un filtro, se pide en Central y LT).
  await panel.locator('[data-cq="c"]').click();
  const enCentral = new Set(liberados("S_MISSE_C").map((r) => r.nombre));
  const todos = liberados("S_MISSE_LT").filter((r) => enCentral.has(r.nombre));
  await expect(panel.locator("#cq-total b")).toHaveText(String(todos.length));
  expect(todos.length).toBeGreaterThan(cond.length);
  // Se exporta solo a PDF.
  await expect(panel.locator("[data-cq-exportar]")).toHaveCount(1);
  await expect(panel.locator("[data-cq-exportar]")).toHaveText("PDF");
  // Al cerrar, la dirección deja de tener la consulta.
  await panel.locator(".detail__close").click();
  await expect(page).not.toHaveURL(/cq=/);
});
