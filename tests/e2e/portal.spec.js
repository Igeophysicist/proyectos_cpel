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

test("celular: las tablas de actualizaciones caben completas, con la columna Cambio a la vista", async ({ page }, info) => {
  test.skip(info.project.name !== "celular", "solo en celular");
  for (const width of [320, 340, 360, 375, 390, 402, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator(".semana-tabla__wrap").first()).toBeVisible();
    const sobra = await page.locator(".semana-tabla__wrap").evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
    expect(sobra.every((n) => n <= 0), `a ${width} px sobran ${sobra}`).toBe(true);
    // Anteproyectos: el nivel cabe en una línea y ningún nombre ocupa más de dos.
    const lineas = await page.locator("#semanaAnteproyectos tbody tr").evaluateAll((filas) =>
      filas.map((f) => {
        const [a, n] = [f.querySelector(".semana-item__nombre"), f.querySelector(".semana-nivel")];
        const alto = (e, extra) => Math.round((e.clientHeight - extra) / parseFloat(getComputedStyle(e).lineHeight));
        return { nombre: alto(a, 20), nivel: n ? n.getClientRects().length && n.scrollWidth <= n.clientWidth && n.offsetHeight < 24 : true };
      })
    );
    // …y los números no se tocan entre sí.
    const separados = await page.locator("#semanaAnteproyectos tbody tr").evaluateAll((filas) =>
      filas.every((f) => {
        const caja = (nodo) => { const r = document.createRange(); r.selectNodeContents(nodo); return r.getBoundingClientRect(); };
        const cajas = [caja(f.querySelector(".semana-nivel")), ...Array.from(f.cells).slice(1).filter((c) => c.textContent.trim()).map(caja)];
        return cajas.every((c, i) => !i || c.left - cajas[i - 1].right >= 3);
      })
    );
    expect(separados, `números pegados a ${width} px`).toBe(true);
    expect(lineas.every((l) => l.nombre <= 2 && l.nivel), JSON.stringify(lineas)).toBe(true);
  }
});
