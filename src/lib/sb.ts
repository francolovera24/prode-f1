import { createClient, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";

interface Config {
  supabaseUrl: string;
  supabaseKey: string;
}

const cfg = (window as unknown as { PRODE_CONFIG?: Partial<Config> }).PRODE_CONFIG ?? {};
export const configured = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
export const sb: SupabaseClient = createClient(cfg.supabaseUrl || "https://sin-configurar.supabase.co", cfg.supabaseKey || "sin-clave");

export class AppError extends Error {
  constructor(message: string, public details: string[] = []) {
    super(message);
  }
}

export function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new AppError(translate(r.error.message));
  return r.data as T;
}

function translate(message: string): string {
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return "No se pudo conectar con el servidor. Revisá tu conexión.";
  if (/JWT expired/i.test(message)) return "Tu sesión venció. Ingresá de nuevo.";
  return message;
}

type FunctionName = "prode" | "admin" | "sync";

/** Llama a una Edge Function con el JWT de la sesión y devuelve los errores en español */
export async function call<T>(fn: FunctionName, action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.functions.invoke(fn, { body: { action, ...body } });
  if (error) {
    let message = translate(error.message);
    let details: string[] = [];
    if (error instanceof FunctionsHttpError) {
      try {
        const payload = (await error.context.json()) as { error?: string; details?: string[] };
        message = payload.error ?? message;
        details = payload.details ?? [];
      } catch {
        /* respuesta sin JSON */
      }
    } else if (/Failed to send/i.test(message)) {
      message = "No se pudo conectar con el servidor. Revisá tu conexión.";
    }
    throw new AppError(message, details);
  }
  return data as T;
}

const AUTH_MESSAGES: Record<string, string> = {
  "Invalid login credentials": "Mail o contraseña incorrectos.",
  "Email not confirmed": "Todavía no confirmaste el mail. Revisá tu casilla (y el spam).",
  "User already registered": "Ya hay una cuenta con ese mail. Probá ingresar.",
  "Password should be at least 6 characters.": "La contraseña tiene que tener al menos 6 caracteres.",
  "New password should be different from the old password.": "La nueva contraseña tiene que ser distinta de la anterior.",
  "Unable to validate email address: invalid format": "El mail no tiene un formato válido.",
};

export function authError(e: { message: string }): AppError {
  if (/rate limit/i.test(e.message)) return new AppError("Se mandaron demasiados mails seguidos. Esperá unos minutos y probá de nuevo.");
  return new AppError(AUTH_MESSAGES[e.message] ?? translate(e.message));
}
