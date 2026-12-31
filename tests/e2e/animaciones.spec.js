// Vuelo al proyecto en el mapa, cambio de página y brillo de trámites finalizados.
const { test, expect } = require("@playwright/test");

const abrir = async (page) => {
  await page.goto("/cartera-mixtos/");
  await expect(page.locator("#loader")).toHaveClass(/is-hidden/, { timeout: 20_000 });
};
/** Zooms del mapa de aquí en adelante (Leaflet avisa en cada cuadro del vuelo). */
const espiarMapa = (page) =>
  page.evaluate(() => {
    window.zooms = [];
    window.L.Map.include({
      invalidateSize: ((antes) =>
        function (...a) {
          if (!window.mapa) (window.mapa = this).on("zoom", () => {
              window.zooms.push(this.getZoom());
              // Tras dibujar el cuadro: cuánto está estirado el dibujo de los puntos.
              Promise.resolve().then(() =>
                document.querySelectorAll("#map .leaflet-overlay-pane > *").forEach((d) => {
                  window.estirado = Math.max(window.estirado || 1, new DOMMatrix(getComputedStyle(d).transform).a);
                })
              );
            });
          return antes.apply(this, a);
        })(window.L.Map.prototype.invalidateSize),
    });
    window.AppMap.invalidateSize();
  });
const alMapa = async (page) => {
  const boton = page.locator("#project-list .pcard:not(.pcard--nogeo) .pcard__open").first();
  const nombre = await boton.innerText();
  await boton.click();
  await page.click("#detail [data-view-on-map]");
  await expect(page.locator(".leaflet-popup .map-popup__title")).toHaveText(nombre);
};

test("Mapa: vuela hasta el proyecto y abre su globo al llegar", async ({ page }) => {
  await abrir(page);
  await espiarMapa(page);
  await alMapa(page);
  const { zooms, final } = await page.evaluate(() => ({ zooms: window.zooms, final: window.mapa.getZoom() }));
  expect(final).toBeGreaterThanOrEqual(8);
  expect(zooms.filter((z) => !Number.isInteger(z)).length).toBeGreaterThan(3); // pasos intermedios
  expect(await page.evaluate(() => window.estirado)).toBeLessThan(1.05); // los puntos no se agrandan
});

test("Mapa: con Reducir movimiento llega directo", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrir(page);
  await espiarMapa(page);
  await alMapa(page);
  expect(await page.evaluate(() => window.zooms.filter((z) => !Number.isInteger(z)).length)).toBe(0);
});

// Se mide en la página que sale (pageswap): el navegador puede omitir el
// efecto en la que entra si tarda en cargar, y entonces cambia de golpe.
test("el portal y las carteras ofrecen la transición al salir de ellos", async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener("pageswap", (e) => (sessionStorage.transicion = `${location.pathname} ${Boolean(e.viewTransition)}`));
  });
  const salida = () => page.evaluate(() => sessionStorage.transicion);
  for (const cartera of ["cartera-mixtos", "cartera-cpel", "cartera-anteproyectos"]) {
    await page.goto("/");
    await page.locator(`.nav-card[href*="${cartera}/"]`).first().click();
    await page.waitForURL(`**/${cartera}/**`);
    expect(await salida()).toBe("/ true");
    await page.locator('.topbar a[href="../"], .topbar a[href*="index.html"], .topbar__back').first().click();
    await page.waitForURL((u) => u.pathname === "/" || u.pathname === "/index.html");
    expect(await salida()).toMatch(new RegExp(`^/${cartera}/.* true$`));
  }
});

test("las carteras entran desde la derecha y el portal desde la izquierda", async ({ page }) => {
  const lado = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--pagina-desde").trim());
  await page.goto("/");
  expect(await lado()).toBe("-40px");
  for (const ruta of ["/cartera-cpel/", "/cartera-anteproyectos/", "/cartera-mixtos/"]) {
    await page.goto(ruta);
    expect(["", "40px"], ruta).toContain(await lado());
  }
});

test("Trámites finalizados: brilla una sola vez, no al reordenar", async ({ page }) => {
  await page.addInitScript(() => {
    window.brillos = 0;
    document.addEventListener("animationstart", (e) => e.animationName === "celebra-brillo" && window.brillos++);
  });
  await abrir(page);
  const dorada = page.locator("#project-list .pcard--fin").first();
  test.skip(!(await dorada.count()), "ningún proyecto con trámites finalizados");
  await dorada.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.brillos)).toBe(1);
  await expect(dorada).not.toHaveClass(/pcard--celebra/);
  await page.selectOption("#sort-select", "nombre_za");
  await dorada.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect(dorada).not.toHaveClass(/pcard--celebra/);
  expect(await page.evaluate(() => window.brillos)).toBe(1);
});
