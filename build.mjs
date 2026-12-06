// Arma el sitio en dist/: un .html por pantalla + CSS + un bundle JS por página.
// node build.mjs          → build de producción
// node build.mjs --serve  → http://localhost:8000 con recarga al guardar
import * as esbuild from "esbuild";
import { copyFileSync, cpSync, mkdirSync, rmSync, watch, writeFileSync } from "node:fs";

const PAGES = [
  ["index", "Inicio"],
  ["clasificacion", "Clasificación"],
  ["evolucion", "Evolución"],
  ["resultados", "F1 Real"],
  ["protagonistas", "Protagonistas"],
  ["participante", "Participante"],
  ["reglamento", "Reglamento"],
  ["historial", "Historial"],
  ["gala", "Modo gala", "page-gala"],
  ["mis-predicciones", "Mis predicciones"],
  ["mi-perfil", "Mi perfil"],
  ["admin", "Administración"],
  ["login", "Ingresar", "page-auth"],
  ["register", "Crear cuenta", "page-auth"],
  ["recuperar", "Recuperar contraseña", "page-auth"],
  ["restablecer", "Nueva contraseña", "page-auth"],
];

const FAVICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#F12C38"/><text x="16" y="22" font-family="Arial" font-weight="900" font-style="italic" font-size="15" fill="#fff" text-anchor="middle">F1</text></svg>`,
  );

const html = (file, title, bodyClass = "") => `<!DOCTYPE html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0D0E12">
<title>${title} · F1 PRODE</title>
<link rel="icon" href="${FAVICON}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,500;0,600;0,700;0,800;1,800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/css/tokens.css">
<link rel="stylesheet" href="assets/css/app.css">
</head>
<body class="${bodyClass}">
<div id="app"><noscript>F1 PRODE necesita JavaScript activado.</noscript></div>
<script src="assets/config.js"></script>
<script src="assets/js/${file}.js"></script>
</body>
</html>
`;

function copyStatic() {
  mkdirSync("dist/assets/css", { recursive: true });
  cpSync("src/css", "dist/assets/css", { recursive: true });
  copyFileSync("config.js", "dist/assets/config.js");
  for (const [file, title, cls] of PAGES) writeFileSync(`dist/${file}.html`, html(file, title, cls));
}

const serve = process.argv.includes("--serve");
const options = {
  entryPoints: PAGES.map(([file]) => `src/pages/${file}.ts`),
  outdir: "dist/assets/js",
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: !serve,
  sourcemap: serve,
  logLevel: "info",
};

rmSync("dist", { recursive: true, force: true });
copyStatic();
if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: "dist", port: 8000 });
  watch("src/css", () => copyStatic());
  watch("config.js", () => copyStatic());
  console.log(`F1 PRODE en http://localhost:${port}`);
} else {
  await esbuild.build(options);
  console.log(`Sitio listo en dist/ (${PAGES.length} páginas)`);
}
