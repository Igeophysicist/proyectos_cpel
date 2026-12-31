// La ficha de Mixtos crece desde la tarjeta tocada y regresa a ella.
const { test, expect } = require("@playwright/test");

const abrirMixtos = async (page, ruta = "/cartera-mixtos/") => {
  await page.goto(ruta);
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
};
const copia = (page) => page.locator(".pcard--copia");

/** Registra cada copia de tarjeta que se crea (dura menos de medio segundo). */
const contarCopias = (page) =>
  page.evaluate(() => {
    window.copias = 0;
    new MutationObserver((ms) =>
      ms.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains("pcard--copia") && window.copias++))
    ).observe(document.body, { childList: true });
  });
const copias = (page) => page.evaluate(() => window.copias);

test("la ficha sale de su tarjeta, regresa a ella y no deja restos", async ({ page }) => {
  await abrirMixtos(page);
  await contarCopias(page);
  const boton = page.locator("#project-list .pcard__open").nth(1);
  await boton.click();
  await expect(page.locator("#detail")).toHaveClass(/is-open/);
  expect(await copias(page)).toBe(1);
  await expect(copia(page)).toHaveCount(0);
  await expect(page.locator("#detail-title")).toHaveText(await boton.innerText());

  await page.locator("#detail [data-close-detail]").click();
  await expect(page.locator("#detail")).not.toHaveClass(/is-open/);
  await expect(boton).toBeFocused();
  expect(await copias(page)).toBe(2);
  await expect(page.locator("#detail")).toBeHidden();
  await expect(copia(page)).toHaveCount(0);
  await expect(page.locator("#project-list .pcard").nth(1)).toHaveCSS("opacity", "1");
});

test("abrir otra tarjeta mientras la ficha regresa muestra la segunda", async ({ page }) => {
  await abrirMixtos(page);
  await page.evaluate(() => {
    const b = document.querySelectorAll("#project-list .pcard__open");
    b[0].click();
    document.querySelector("#detail [data-close-detail]").click();
    b[1].click();
  });
  await expect(copia(page)).toHaveCount(0);
  await expect(page.locator("#detail")).toBeVisible();
  await expect(page.locator("#detail-title")).toHaveText(
    await page.locator("#project-list .pcard__open").nth(1).innerText()
  );
});

test("al ir al mapa, o con Reducir movimiento, no hay efecto de regreso", async ({ page }) => {
  await abrirMixtos(page);
  await contarCopias(page);
  await page.locator("#project-list .pcard__open").first().click();
  await expect(copia(page)).toHaveCount(0);
  await page.locator("#detail [data-view-on-map]").click();
  await expect(page.locator("#detail")).toBeHidden();
  expect(await copias(page)).toBe(1);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrirMixtos(page);
  await contarCopias(page);
  await page.locator("#project-list .pcard__open").first().click();
  await page.locator("#detail [data-close-detail]").click();
  await expect(page.locator("#detail")).toBeHidden();
  expect(await copias(page)).toBe(0);
});

test("las barras de la tarjeta que viaja no vuelven a empezar de cero", async ({ page }) => {
  await abrirMixtos(page);
  const [original, viaja] = await page.evaluate(async () => {
    const tarjeta = document.querySelector("#project-list .pcard");
    await Promise.all(tarjeta.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === 1).map((a) => a.finished));
    const ancho = (el) => Math.round(el.querySelector(".pbar__fill").getBoundingClientRect().width);
    const antes = ancho(tarjeta);
    tarjeta.querySelector(".pcard__open").click();
    return [antes, ancho(document.querySelector(".pcard--copia"))];
  });
  expect(original).toBeGreaterThan(20);
  expect(viaja).toBe(original);
});
