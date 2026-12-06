import { authPage, onSubmit } from "../lib/auth";
import { AppError, authError, sb } from "../lib/sb";
import { $, errorBox } from "../lib/ui";

authPage(
  "Nueva contraseña",
  "Elegí la contraseña con la que vas a ingresar de ahora en más.",
  `<form id="form" novalidate>
    <label class="field"><span>Contraseña nueva</span><input type="password" name="password" autocomplete="new-password" minlength="6" required></label>
    <label class="field"><span>Repetila</span><input type="password" name="again" autocomplete="new-password" minlength="6" required></label>
    <div id="msg"></div>
    <button class="btn btn-primary btn-block" type="submit">Guardar contraseña</button>
  </form>
  <div class="links"><a href="login.html">Volver a ingresar</a></div>`,
);

const form = $<HTMLFormElement>("#form");
if (form) {
  const linkError = new URLSearchParams(location.hash.slice(1)).get("error_description");
  if (linkError) {
    $("#msg")!.innerHTML = errorBox(new Error("El link venció o ya se usó. Pedí uno nuevo desde «Me olvidé la contraseña»."));
  }
  onSubmit(form, "Guardando…", async (f) => {
    const password = String(f.get("password") ?? "");
    if (password.length < 6) throw new AppError("La contraseña tiene que tener al menos 6 caracteres.");
    if (password !== String(f.get("again") ?? "")) throw new AppError("Las contraseñas no coinciden.");
    const { data } = await sb.auth.getSession();
    if (!data.session) throw new AppError("El link venció o ya se usó. Pedí uno nuevo desde «Me olvidé la contraseña».");
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw authError(error);
    form.outerHTML = `<div class="alert alert-ok">¡Listo! Tu contraseña quedó cambiada. <a href="mis-predicciones.html">Ir a mis predicciones</a></div>`;
  });
}
