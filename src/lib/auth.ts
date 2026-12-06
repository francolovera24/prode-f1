import { brand } from "./layout";
import { configured } from "./sb";
import { $, errorBox, setBusy } from "./ui";

/** Layout común de las pantallas de autenticación: grilla de carbono y tarjeta centrada */
export function authPage(title: string, sub: string, body: string): HTMLElement {
  const app = $("#app")!;
  app.innerHTML = `<main class="auth-wrap carbon-grid"><div class="auth-card">${brand()}<h1>${title}</h1><p class="sub">${sub}</p>${
    configured ? body : errorBox(new Error("Falta configurar Supabase en assets/config.js."))
  }</div></main>`;
  return app;
}

/** Envía un formulario mostrando el error en pantalla y bloqueando el botón */
export function onSubmit(form: HTMLFormElement, busyLabel: string, fn: (data: FormData) => Promise<void>) {
  const msg = $("#msg", form)!;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector<HTMLButtonElement>("button[type=submit]");
    msg.innerHTML = "";
    setBusy(btn, true, busyLabel);
    try {
      await fn(new FormData(form));
    } catch (err) {
      msg.innerHTML = errorBox(err);
    } finally {
      setBusy(btn, false);
    }
  });
}

/** Destino seguro después de entrar: solo páginas propias */
export function nextUrl(): string {
  const next = new URLSearchParams(location.search).get("next") ?? "";
  return /^[a-z-]+\.html(\?[^#]*)?$/i.test(next) ? next : "index.html";
}

/** URL absoluta de otra página del sitio (para los links de los mails) */
export function siteUrl(page: string): string {
  return new URL(page, location.href).href.split("#")[0];
}
