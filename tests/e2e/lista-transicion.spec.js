// Al filtrar u ordenar Mixtos, las tarjetas se deslizan a su nuevo lugar.
const { test, expect } = require("@playwright/test");

const abrir = async (page) => {
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
};
/** Tarjetas de la lista con movimiento propio y copias que se despiden, ahora. */
const enMovimiento = () => ({
  mueven: Array.from(document.querySelectorAll("#project-list .pcard")).filter((c) =>
    c.getAnimations().some((a) => !a.animationName)
  ).length,
  salen: document.querySelectorAll(".pcard--sale").length,
});
const quieta = async (page) => {
  await expect.poll(() => page.evaluate(enMovimiento)).toEqual({ mueven: 0, salen: 0 });
  const opacas = await page.locator("#project-list .pcard").evaluateAll((cs) => cs.every((c) => getComputedStyle(c).opacity === "1"));
  expect(opacas).toBe(true);
};
/** Cambia el orden y mide en el mismo instante (el movimiento dura .35 s). */
const ordenar = (page, valor) =>
  page.evaluate(
    ([v, medir]) => {
      const s = document.getElementById("sort-select");
      s.scrollIntoView();
      s.value = v;
      s.dispatchEvent(new Event("change", { bubbles: true }));
      return new Function(`return (${medir})()`)();
    },
    [valor, enMovimiento.toString()]
  );

test("la primera carga conserva la entrada normal de las tarjetas", async ({ page }) => {
  await page.addInitScript(() => {
    window.copias = 0;
    new MutationObserver((ms) =>
      ms.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains("pcard--sale") && window.copias++))
    ).observe(document, { childList: true, subtree: true });
  });
  await abrir(page);
  expect(await page.evaluate(() => window.copias)).toBe(0);
  await expect(page.locator("#project-list")).not.toHaveClass(/is-reacomodo/);
});

test("al ordenar, las tarjetas se deslizan y quedan en el orden nuevo", async ({ page }) => {
  await abrir(page);
  expect((await ordenar(page, "nombre")).mueven).toBeGreaterThan(0);
  await quieta(page);
  const nombres = await page.locator("#project-list .pcard__open").allInnerTexts();
  expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" })));
  // Mismo orden otra vez: nada se mueve.
  expect(await ordenar(page, "nombre")).toEqual({ mueven: 0, salen: 0 });
});

test("en celular, al filtrar la lista se mueve hasta cerrar la ventana que la tapa", async ({ page, isMobile }) => {
  test.skip(!isMobile, "en computadora la ventana de filtros no tapa la lista");
  await abrir(page);
  const total = await page.locator("#project-list .pcard").count();
  await page.click("#filter-btn");
  const [alTocar, alCerrar] = await page.evaluate((medir) => {
    const ahora = () => new Function(`return (${medir})()`)();
    document.querySelector('#filter-options .chip[data-field="grupo"][data-value="C"]').click();
    const tocar = ahora();
    document.getElementById("filter-apply").click();
    return [tocar, ahora()];
  }, enMovimiento.toString());
  expect(alTocar).toEqual({ mueven: 0, salen: 0 });
  expect(alCerrar.mueven).toBeGreaterThan(0);
  expect(alCerrar.salen).toBeGreaterThan(0);
  await quieta(page);
  expect(await page.locator("#project-list .pcard").count()).toBeLessThan(total);
});

test("con Reducir movimiento la lista cambia sin deslizarse", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrir(page);
  expect(await ordenar(page, "nombre")).toEqual({ mueven: 0, salen: 0 });
});
