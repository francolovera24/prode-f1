import { authPage, nextUrl, onSubmit } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { $ } from "../lib/ui";

authPage(
  "Ingresar",
  "Entrá para cargar tus predicciones y seguir la tabla.",
  `<form id="form" novalidate>
    <label class="field"><span>Mail</span><input type="email" name="email" autocomplete="email" required></label>
    <label class="field"><span>Contraseña</span><input type="password" name="password" autocomplete="current-password" required></label>
    <div id="msg"></div>
    <button class="btn btn-primary btn-block" type="submit">Ingresar</button>
  </form>
  <div class="links"><a href="recuperar.html">Me olvidé la contraseña</a><span>¿No tenés cuenta? <a href="register.html">Creá una</a></span></div>`,
);

sb.auth.getSession().then(({ data }) => {
  if (data.session) location.replace(nextUrl());
});

const form = $<HTMLFormElement>("#form");
if (form) {
  const reg = $<HTMLAnchorElement>('a[href="register.html"]');
  if (reg) reg.href = `register.html${location.search}`;
  onSubmit(form, "Ingresando…", async (f) => {
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    if (!email || !password) throw new AppError("Completá el mail y la contraseña.");
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw authError(error);
    location.replace(nextUrl());
  });
}
