import { authPage, nextUrl, onSubmit, siteUrl } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { $, esc } from "../lib/ui";

authPage(
  "Crear cuenta",
  "Registrate, confirmá el mail y armá tu predicción. Al enviarla, un administrador confirma tu participación.",
  `<form id="form" novalidate>
    <label class="field"><span>Nombre visible</span><input type="text" name="name" maxlength="30" autocomplete="nickname" required></label>
    <label class="field"><span>Mail</span><input type="email" name="email" autocomplete="email" required></label>
    <label class="field"><span>Contraseña</span><input type="password" name="password" autocomplete="new-password" minlength="6" required><small>Al menos 6 caracteres.</small></label>
    <div id="msg"></div>
    <button class="btn btn-primary btn-block" type="submit">Crear cuenta</button>
  </form>
  <div class="links"><span>¿Ya tenés cuenta? <a href="login.html">Ingresá</a></span></div>`,
);

const form = $<HTMLFormElement>("#form");
if (form) {
  onSubmit(form, "Creando…", async (f) => {
    const name = String(f.get("name") ?? "").trim();
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    if (!name || !email) throw new AppError("Completá tu nombre y tu mail.");
    if (password.length < 6) throw new AppError("La contraseña tiene que tener al menos 6 caracteres.");
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { display_name: name }, emailRedirectTo: siteUrl(`login.html?next=${encodeURIComponent(nextUrl() === "index.html" ? "mis-predicciones.html" : nextUrl())}`) },
    });
    if (error) throw authError(error);
    if (data.session) {
      location.replace("mis-predicciones.html");
      return;
    }
    if (data.user && !data.user.identities?.length) throw new AppError("Ya hay una cuenta con ese mail. Probá ingresar.");
    form.outerHTML = `<div class="alert alert-ok"><b>¡Revisá tu mail!</b><br>Te mandamos un link de confirmación a ${esc(email)}. Cuando lo abras, ingresá con tu contraseña. Si no llega, mirá en spam.</div>`;
  });
}
