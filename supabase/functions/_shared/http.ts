import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: string[]) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export type Db = SupabaseClient;

export function serviceClient(): Db {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export interface Caller {
  id: string;
  email: string;
  admin: boolean;
}

/** Valida el JWT del usuario contra Supabase Auth (no confía en nada que mande el navegador). */
export async function caller(req: Request, db: Db): Promise<Caller> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Tenés que ingresar para hacer esto.");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Tu sesión venció. Ingresá de nuevo.");
  const profile = must(await db.from("profiles").select("role").eq("id", data.user.id).maybeSingle()) as { role: string } | null;
  return { id: data.user.id, email: data.user.email ?? "", admin: profile?.role === "admin" };
}

export function requireAdmin(c: Caller) {
  if (!c.admin) throw new HttpError(403, "Acceso restringido — Este panel es exclusivo del administrador del prode.");
}

export async function audit(db: Db, season: number | null, actor: Caller | null, action: string, details: string) {
  await db.from("audit_logs").insert({ season, actor_id: actor?.id ?? null, actor_email: actor?.email ?? "cron", action, details });
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") throw new HttpError(400, "Pedido inválido.");
  return body as Record<string, unknown>;
}

export function seasonOf(body: Record<string, unknown>): number {
  const s = Number(body.season);
  if (!Number.isInteger(s) || s < 2023 || s > 2100) throw new HttpError(400, "Temporada inválida.");
  return s;
}

export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, details: e.details ?? [] }, e.status);
      console.error(e);
      return json({ error: `Error del servidor: ${(e as Error).message}` }, 500);
    }
  });
}
