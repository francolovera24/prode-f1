import { authPage, onSubmit, siteUrl } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { $, esc } from "../lib/ui";

authPage(
  "Recuperar contraseña",
  "Te mandamos un link para que elijas una contraseña nueva.",
  `<form id="form" novalidate>
    <label class="field"><span>Mail</span><input type="email" name="email" autocomplete="email" required></label>
    <div id="msg"></div>
    <button class="btn btn-primary btn-block" type="submit">Mandar link</button>
  </form>
  <div class="links"><a href="login.html">Volver a ingresar</a></div>`,
);

const form = $<HTMLFormElement>("#form");
if (form) {
  onSubmit(form, "Enviando…", async (f) => {
    const email = String(f.get("email") ?? "").trim();
    if (!email) throw new AppError("Escribí tu mail.");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: siteUrl("restablecer.html") });
    if (error) throw authError(error);
    form.outerHTML = `<div class="alert alert-ok">Si ${esc(email)} tiene una cuenta, en unos minutos te llega el link. Revisá también el spam.</div>`;
  });
}
