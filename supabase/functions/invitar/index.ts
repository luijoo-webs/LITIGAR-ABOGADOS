// invitar — Edge Function de Supabase.
// Un administrador del panel escribe nombre, correo y rol; esta función crea la cuenta y devuelve
// un código de un solo uso. El panel arma con él un enlace que se envía a la persona, que entra
// y crea su propia contraseña (nadie más la conoce). Con usuario_id genera un enlace nuevo para
// alguien del equipo que olvidó su contraseña o cuyo enlace venció.
// La clave service_role solo existe aquí, en el servidor de Supabase; nunca en el navegador.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const ROLES = ["admin", "abogado", "contador", "asistente"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json(405, { ok: false, motivo: "metodo" });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { ok: false, motivo: "sin_sesion" });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } });

  // Quien llama debe ser un administrador activo del panel
  const { data: quien } = await db.auth.getUser(token);
  if (!quien?.user) return json(401, { ok: false, motivo: "sin_sesion" });
  const { data: yo } = await db.from("perfiles").select("rol, activo").eq("id", quien.user.id).maybeSingle();
  if (!yo || yo.rol !== "admin" || !yo.activo) return json(403, { ok: false, motivo: "no_autorizado" });

  let b: Record<string, unknown> = {};
  try { b = (await req.json()) ?? {}; } catch { /* se valida abajo */ }

  // Enlace nuevo para alguien que ya es del equipo
  if (b.usuario_id) {
    const { data: p } = await db.from("perfiles").select("correo, rol").eq("id", String(b.usuario_id)).maybeSingle();
    if (!p || !p.rol || !p.correo) return json(404, { ok: false, motivo: "no_existe" });
    const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email: p.correo });
    if (error) { console.error("[invitar] enlace:", error.message); return json(200, { ok: false, motivo: "error" }); }
    return json(200, { ok: true, email: p.correo, codigo: data.properties.hashed_token, tipo: "recovery" });
  }

  const email = String(b.email ?? "").trim().toLowerCase();
  const nombre = String(b.nombre ?? "").trim().slice(0, 120);
  const rol = String(b.rol ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || nombre.length < 2 || !ROLES.includes(rol)) {
    return json(400, { ok: false, motivo: "datos" });
  }

  const { data, error } = await db.auth.admin.generateLink({ type: "invite", email, options: { data: { nombre } } });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) return json(200, { ok: false, motivo: "ya_existe" });
    console.error("[invitar] invitar:", error.message);
    return json(200, { ok: false, motivo: "error" });
  }
  // El perfil lo crea el trigger nuevo_usuario; aquí se le da el rol y el acceso
  const { error: e2 } = await db.from("perfiles").upsert({ id: data.user.id, correo: email, nombre, rol, activo: true });
  if (e2) { console.error("[invitar] rol:", e2.message); return json(200, { ok: false, motivo: "error" }); }
  return json(200, { ok: true, email, codigo: data.properties.hashed_token, tipo: "invite" });
});
