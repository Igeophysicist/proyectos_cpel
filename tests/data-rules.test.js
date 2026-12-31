// Pruebas de scripts/data-rules.js (validación de los Excel).
process.env.TZ = "America/Mexico_City";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateCartera, validateMixtos } = require("../scripts/data-rules.js");

const CARTERA_HEADERS = [
  "nombre", "tecnologia", "ubicacion", "imagen", "avanceProg", "avanceReal",
  "progIng", "realIng", "progSum", "realSum", "progCons", "realCons", "progPps", "realPps",
  "hito1_fecha", "eventos_importantes", "desarrollador", "inversion", "fuenteRecursos",
  "plazo_dias", "plazo_contrato", "plazo_firmado",
  "plazo_inicio_fecha", "plazo_pruebas_fecha", "plazo_aceptacion_fecha", "plazo_operacion_fecha",
];
const carteraRow = (extra = {}) => ({
  nombre: "PH CHICOASÉN II", imagen: "data/img.jpg", avanceProg: 49.7, avanceReal: "49.7%",
  hito1_fecha: "20/05/26", plazo_firmado: "22/12/2025", plazo_inicio_fecha: "", ...extra,
});
const cartera = (rows, opts = {}) =>
  validateCartera({ headers: CARTERA_HEADERS, rows, placemarkNames: ["PH Chicoasen II"], fileExists: () => true, ...opts });

test("Cartera: datos correctos pasan sin errores ni avisos", () => {
  assert.deepEqual(cartera([carteraRow()]), { errors: [], warnings: [] });
});

test("Cartera: imagen HEIC u otro formato es error (con indicación de convertir a JPG)", () => {
  const heic = cartera([carteraRow({ imagen: "data/CARTERA-CPEL/FOTO.HEIC" })]).errors;
  assert.ok(heic.some((e) => /imagen: "data\/CARTERA-CPEL\/FOTO.HEIC" debe ser JPG o PNG .*conviértela a JPG/.test(e)));
  assert.ok(cartera([carteraRow({ imagen: "data/x.gif" })]).errors.some((e) => /debe ser JPG o PNG\.$/.test(e)));
  assert.deepEqual(cartera([carteraRow({ imagen: "data/x.JPEG" })]).errors, []);
});

test("Cartera: columna renombrada es error", () => {
  const { errors } = validateCartera({ headers: CARTERA_HEADERS.filter((h) => h !== "avanceReal"), rows: [carteraRow()] });
  assert.ok(errors.some((e) => /Falta la columna "avanceReal"/.test(e)));
});

test("Cartera: porcentaje inválido, fecha inválida e imagen faltante indican fila y columna", () => {
  const { errors } = cartera([carteraRow({ avanceProg: 130, realIng: "mucho", plazo_inicio_fecha: "31/02/2026" })], {
    fileExists: () => false,
  });
  assert.ok(errors.some((e) => /^Fila 2 .*avanceProg: 130 está fuera del rango/.test(e)));
  assert.ok(errors.some((e) => /realIng: "mucho" no es un porcentaje/.test(e)));
  assert.ok(errors.some((e) => /plazo_inicio_fecha: "31\/02\/2026" no es una fecha válida/.test(e)));
  assert.ok(errors.some((e) => /imagen: no existe el archivo "data\/img.jpg"/.test(e)));
});

test("Cartera: imagen subida con un espacio al inicio del nombre: el error dice cómo quedó", () => {
  const { errors } = cartera([carteraRow({ imagen: "data/CARTERA-CPEL/CHICOASEN.jpg" })], {
    fileExists: () => false,
    parecido: () => "data/CARTERA-CPEL/ CHICOASEN.jpg",
  });
  assert.ok(errors.some((e) => /no existe el archivo "data\/CARTERA-CPEL\/CHICOASEN.jpg" \(en la carpeta está como "data\/CARTERA-CPEL\/ CHICOASEN.jpg"/.test(e)));
});

test("Cartera: columna video opcional — enlace o archivo válidos; formato, archivo faltante o de más de 25 MB son error", () => {
  assert.deepEqual(cartera([carteraRow({ video: "https://youtu.be/dQw4w9WgXcQ" })]).errors, []);
  assert.deepEqual(cartera([carteraRow({ video: "data/VIDEOS/a.mp4" })], { fileSize: () => 10 * 1024 * 1024 }).errors, []);
  assert.ok(cartera([carteraRow({ video: "data/VIDEOS/a.mov" })]).errors.some((e) => /^Fila 2 .*video: .*convierte el video a MP4/.test(e)));
  assert.ok(cartera([carteraRow({ video: "https://ejemplo.com" })]).errors.some((e) => /no es un enlace de YouTube, Vimeo o Google Drive/.test(e)));
  const faltante = cartera([carteraRow({ video: "data/VIDEOS/a.mp4" })], { fileExists: (f) => f !== "data/VIDEOS/a.mp4" }).errors;
  assert.ok(faltante.some((e) => /video: no existe el archivo "data\/VIDEOS\/a.mp4"/.test(e)));
  const pesado = cartera([carteraRow({ video: "data/VIDEOS/a.mp4" })], { fileSize: () => 40 * 1024 * 1024 }).errors;
  assert.ok(pesado.some((e) => /pesa 40.0 MB; el máximo es 25 MB/.test(e)));
});

test("Cartera: avance financiero (avanfinProg/avanfinReal) se valida como porcentaje", () => {
  assert.deepEqual(cartera([carteraRow({ avanfinProg: 53, avanfinReal: "40%" })]).errors, []);
  assert.ok(cartera([carteraRow({ avanfinReal: 140 })]).errors.some((e) => /avanfinReal: 140 está fuera del rango/.test(e)));
});

test("Cartera: proyecto repetido es error y sin KML es solo aviso", () => {
  const { errors, warnings } = cartera([carteraRow(), carteraRow({ nombre: "PH Chicoasen II" }), carteraRow({ nombre: "NUEVO" })]);
  assert.ok(errors.some((e) => /Fila 3: el proyecto "PH Chicoasen II" se repite \(igual que la fila 2\)/.test(e)));
  assert.deepEqual(warnings, ['Fila 4: "NUEVO" no tiene ubicación en el KML; no aparecerá en el mapa.']);
});

test("Cartera: filas vacías se ignoran; Excel sin proyectos es error", () => {
  assert.deepEqual(cartera([carteraRow(), { nombre: "" }]).errors, []);
  assert.ok(cartera([{ nombre: "  " }]).errors.some((e) => /no tiene proyectos/.test(e)));
});

const MIXTOS_HEADERS = [
  "TÍTULO 1", "TÍTULO 2", "Socio", "Tecnología", "Ubicación", "Capacidad", "Almacenamiento (BESS)",
  "Horas de Almacenamiento", "Inicio de Inversión", "Fin de Construcción", "Fecha firma de contrato",
  "CAPEX", "Parque", "LT", "Global", "PRIORI", ...require("../cartera-mixtos/assets/js/tramites.js").COLUMNAS,
];
const mixRow = (extra = {}) => ({
  "TÍTULO 1": "SAN SIMÓN SOLAR", "TÍTULO 2": "SAN SIMÓN SOLAR", Parque: "94.00%", LT: "93.00%", Global: "93.80%",
  "Inicio de Inversión": "15 de noviembre de 2026", "Fin de Construcción": "01 de enero de 2029",
  "Fecha firma de contrato": "SIN DATO", "Grupo de atención": "A", PRIORI: "P", ...extra,
});
const mixtos = (rows, names = ["SAN SIMON SOLAR"]) => validateMixtos({ headers: MIXTOS_HEADERS, rows, placemarkNames: names });

test("Mixtos: datos correctos (con 'SIN DATO') pasan", () => {
  assert.deepEqual(mixtos([mixRow()]), { errors: [], warnings: [] });
});

test("Mixtos: un mes sin día solo se acepta con (POR CONFIRMAR)", () => {
  const firma = (v) => mixtos([mixRow({ "Fecha firma de contrato": v })]).errors;
  assert.deepEqual(firma("enero de 2027 (POR CONFIRMAR)"), []);
  assert.ok(firma("enero de 2027").some((e) => /no es una fecha válida/.test(e)));
  assert.ok(firma("enerro de 2027 (POR CONFIRMAR)").some((e) => /no es una fecha válida/.test(e)));
});

test("Mixtos: porcentaje y fecha inválidos son errores", () => {
  const { errors } = mixtos([mixRow({ Global: "150%", "Fin de Construcción": "diciembre 2028" })]);
  assert.equal(errors.length, 2);
});

test("Mixtos: la columna Grupo de atención ya no se pide ni se revisa (el grupo sale de Parque)", () => {
  assert.deepEqual(mixtos([mixRow({ "Grupo de atención": "D" })]).errors, []);
  const sinColumna = validateMixtos({ headers: MIXTOS_HEADERS, rows: [mixRow()], placemarkNames: ["SAN SIMON SOLAR"] });
  assert.deepEqual(sinColumna.errors, []);
});

test("Mixtos: PRIORI acepta P, CIMP, 2RDA o NoP (sin importar mayúsculas); otro valor o vacío es error", () => {
  assert.deepEqual(mixtos([mixRow({ PRIORI: "NoP" }), mixRow({ "TÍTULO 2": "OTRO", PRIORI: " p " })], ["SAN SIMON SOLAR", "OTRO"]).errors, []);
  assert.deepEqual(mixtos([mixRow({ PRIORI: "CIMP" }), mixRow({ "TÍTULO 2": "OTRO", PRIORI: "2rda" })], ["SAN SIMON SOLAR", "OTRO"]).errors, []);
  assert.match(mixtos([mixRow({ PRIORI: "Si" })]).errors[0], /PRIORI/);
  assert.equal(mixtos([mixRow({ PRIORI: "" })]).errors.length, 1);
  const sinColumna = validateMixtos({ headers: MIXTOS_HEADERS.filter((h) => h !== "PRIORI"), rows: [mixRow()], placemarkNames: ["SAN SIMON SOLAR"] });
  assert.match(sinColumna.errors.join(" "), /PRIORI/);
});

test("Mixtos: se vincula al KML por TÍTULO 2 o, si no, por TÍTULO 1", () => {
  assert.deepEqual(mixtos([mixRow({ "TÍTULO 2": "Otro nombre" })]).warnings, []);
  assert.equal(mixtos([mixRow()], []).warnings.length, 1);
});

test("Excel guardado antes que el publicado es error; igual, más nuevo o sin fecha, no", () => {
  const { checkExcelAnterior } = require("../scripts/data-rules.js");
  const publicado = "2026-10-16T20:34:54.000Z";
  assert.match(checkExcelAnterior("2026-10-09T23:22:40.000Z", publicado), /ANTES que el que ya está publicado/);
  assert.equal(checkExcelAnterior(publicado, publicado), null);
  assert.equal(checkExcelAnterior("2026-10-23T18:00:00.000Z", publicado), null);
  assert.equal(checkExcelAnterior(null, publicado), null);
  assert.equal(checkExcelAnterior("2026-10-09T23:22:40.000Z", null), null);
});

test("Mixtos: avisa si Parque/LT/Global no cuadran con la ponderación de los trámites", () => {
  const { COLUMNAS } = require("../cartera-mixtos/assets/js/tramites.js");
  const todo = (v) => Object.fromEntries(COLUMNAS.map((c) => [c, v]));
  // Todo al 50 % -> Parque, LT y Global 50 %.
  assert.deepEqual(mixtos([mixRow({ ...todo("50%"), Parque: "50%", LT: "50%", Global: "50%" })]).warnings, []);
  const { warnings } = mixtos([mixRow({ ...todo("50%"), Parque: "60%", LT: "50%", Global: "52%" })]);
  assert.equal(warnings.length, 2); // Parque y Global
  assert.match(warnings[0], /Parque dice 60%, pero la ponderación de los trámites da 50.00%/);
  assert.match(mixtos([mixRow({ ...todo("50%"), DI_P: "abc" })]).errors[0], /DI_P/);
});

test("Mixtos: montos de CENACE opcionales; avisa si el total no es la suma", () => {
  const montos = (i, r, t) => ({ "MONTO_INTERCONEXIÓN": i, MONTO_REFUERZO: r, TOTAL_CENACE: t });
  assert.deepEqual(mixtos([mixRow(montos("$100.50", "$50.25", "$150.75"))]).warnings, []);
  assert.deepEqual(mixtos([mixRow(montos("VER FASE II", "VER FASE II", "VER FASE II"))]).warnings, []);
  assert.deepEqual(mixtos([mixRow(montos("", "", ""))]).warnings, []);
  const { warnings } = mixtos([mixRow(montos("$100", "$50", "$170"))]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /TOTAL_CENACE dice \$170, pero MONTO_INTERCONEXIÓN \+ MONTO_REFUERZO da 150.00/);
});
