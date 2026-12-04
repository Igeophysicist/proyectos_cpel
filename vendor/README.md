# Paquetes de npm guardados en el repositorio (`vendor/`)

| Archivo | Por qué está aquí |
|---|---|
| `xlsx-0.20.3.tgz` | SheetJS (lee los Excel en `scripts/build-data.js`). La versión de npm (0.18.5) tiene vulnerabilidades conocidas y SheetJS ya no publica en npm; la oficial se distribuye solo desde `cdn.sheetjs.com`. Se guarda aquí para que `npm ci` (pruebas, GitHub Actions) no dependa de ese servidor. |

`package.json` lo instala con `"xlsx": "file:vendor/xlsx-0.20.3.tgz"` y
`package-lock.json` guarda su huella:
`sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`
(la publicada por SheetJS para esta versión).

**Actualizar:** descargar `https://cdn.sheetjs.com/xlsx-<versión>/xlsx-<versión>.tgz`,
guardarlo aquí, `npm i ./vendor/xlsx-<versión>.tgz`, borrar el anterior y
comprobar que `npm run data` no cambie los JSON (salvo diferencias
explicadas).
