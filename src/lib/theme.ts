import { rememberProfile, type Profile } from "./data";
import { sb } from "./sb";

export type ThemeChoice = "dark" | "light" | "auto";

const KEY = "f1prode-theme";

export function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light" || saved === "auto") return saved;
  } catch {
    /* el navegador puede bloquear el almacenamiento */
  }
  return "dark";
}

export function resolveTheme(choice: ThemeChoice): "dark" | "light" {
  if (choice === "auto") return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  return choice;
}

export function applyTheme(choice: ThemeChoice): void {
  const resolved = resolveTheme(choice);
  document.documentElement.dataset.theme = choice;
  document.documentElement.dataset.resolved = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "light" ? "#F4F5F7" : "#0D0E12");
  document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.dataset.themeChoice === choice));
  });
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* espectador en modo privado: el tema igual cambia en esta visita */
  }
}

let listening = false;

export function watchSystemTheme(): void {
  if (listening) return;
  listening = true;
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (document.documentElement.dataset.theme === "auto") applyTheme("auto");
  });
}

/** El perfil manda si hay sesión. Si no, queda lo que ya pintó el script del head. */
export function syncTheme(me: Profile | null): void {
  watchSystemTheme();
  if (me?.theme) applyTheme(me.theme);
}

export async function chooseTheme(choice: ThemeChoice, me: Profile | null): Promise<void> {
  applyTheme(choice);
  if (!me) return;
  me.theme = choice;
  rememberProfile(me);
  const { error } = await sb.from("profiles").update({ theme: choice }).eq("id", me.id);
  if (error) console.error(error);
}
