// Arma el sitio en dist/: un .html por pantalla + CSS + un bundle JS por página.
// node build.mjs          → build de producción
// node build.mjs --serve  → http://localhost:8000 con recarga al guardar
import * as esbuild from "esbuild";
import { copyFileSync, cpSync, mkdirSync, rmSync, watch, writeFileSync } from "node:fs";

const PAGES = [
  ["index", "Inicio"],
  ["clasificacion", "Clasificación"],
  ["cara-a-cara", "Cara a cara"],
  ["paddock", "El Paddock"],
  ["evolucion", "Evolución"],
  ["noticias", "F1 PRODE NEWS"],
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
<script>
(function () {
  var t = "dark";
  try {
    var s = localStorage.getItem("f1prode-theme");
    if (s === "light" || s === "dark" || s === "auto") t = s;
  } catch (e) {}
  var light = window.matchMedia("(prefers-color-scheme: light)").matches;
  var r = t === "auto" ? (light ? "light" : "dark") : t;
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.resolved = r;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", r === "light" ? "#F4F5F7" : "#0D0E12");
})();
</script>
<title>${title} · F1 PRODE</title>
<link rel="icon" href="${FAVICON}">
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
  mkdirSync("dist/assets/fonts", { recursive: true });
  mkdirSync("dist/assets/img", { recursive: true });
  cpSync("src/css", "dist/assets/css", { recursive: true });
  cpSync("src/fonts", "dist/assets/fonts", { recursive: true });
  cpSync("src/img", "dist/assets/img", { recursive: true });
  copyFileSync("config.js", "dist/assets/config.js");
  for (const [file, title, cls] of PAGES) writeFileSync(`dist/${file}.html`, html(file, title, cls));
}

const serve = process.argv.includes("--serve");
const options = {
  entryPoints: PAGES.map(([file]) => `src/pages/${file}.tsx`),
  outdir: "dist/assets/js",
  bundle: true,
  format: "iife",
  jsx: "automatic",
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
