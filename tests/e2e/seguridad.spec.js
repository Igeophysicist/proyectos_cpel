// Encabezados de seguridad (functions/_middleware.js) en el servidor real de pruebas.
const { test, expect } = require("./ayuda.js");

test("las páginas y sus archivos llegan con los encabezados de seguridad", async ({ page }) => {
  for (const ruta of ["/", "/cartera-cpel/", "/cartera-mixtos/", "/cartera-anteproyectos/"]) {
    const r = await page.goto(ruta);
    const h = r.headers();
    expect(h["content-security-policy"], ruta).toContain("default-src 'self'");
    expect(h["x-content-type-options"], ruta).toBe("nosniff");
    expect(h["x-frame-options"], ruta).toBe("SAMEORIGIN");
    expect(h["referrer-policy"], ruta).toBe("strict-origin-when-cross-origin");
  }
  // Las librerías se sirven desde el propio sitio.
  // (fetch desde la página, que lleva la cookie de sesión)
  const lib = await page.evaluate(async () => {
    const r = await fetch("/assets/vendor/leaflet@1.9.4/dist/leaflet.js");
    return { status: r.status, nosniff: r.headers.get("x-content-type-options") };
  });
  expect(lib).toEqual({ status: 200, nosniff: "nosniff" });
});

test.describe("bloqueo provocado", () => {
  test.use({ bloqueosCspEsperados: [/left-pad/] });
  test("la CSP bloquea scripts de otros sitios", async ({ page }) => {
  await page.goto("/");
  const bloqueado = await page.evaluate(
    () =>
      new Promise((resolve) => {
        document.addEventListener("securitypolicyviolation", (e) => resolve(e.violatedDirective), { once: true });
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/left-pad@1.3.0/index.js";
        document.head.appendChild(s);
      })
  );
  expect(bloqueado).toMatch(/script-src/);
});
});
