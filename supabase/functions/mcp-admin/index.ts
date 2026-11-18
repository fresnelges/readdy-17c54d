import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK MCP ADMIN — gestion des jetons MCP (SuperAdmin uniquement)
// Vérifie le JWT de l'appelant, puis son rôle (typecompte 0 / 1).
// ─────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const ALL_SCOPES = [
  "account.read",
  "orders.read",
  "catalog.read",
  "catalog.write",
  "blog.read",
  "blog.write",
];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");

  const authHeader = req.headers.get("authorization") || "";
  const jwt = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!jwt) return json({ error: "Authentification requise" }, 401);

  // Client anon : sert uniquement à vérifier l'identité de l'appelant.
  const authClient = createClient(supabaseUrl, anonKey);
  const { data: authData, error: authError } = await authClient.auth.getUser(jwt);
  if (authError || !authData?.user) return json({ error: "Session invalide" }, 401);

  const admin = createClient(supabaseUrl, serviceKey);
  const callerId = Number(authData.user.id);
  const { data: caller } = await admin
    .from("users")
    .select("id, typecompte, active")
    .eq("id", callerId)
    .maybeSingle();

  const isSuper = caller && [0, 1].includes(Number(caller.typecompte));
  if (!isSuper) return json({ error: "Accès réservé au Super Admin" }, 403);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const action = String(body.action || "list");
  const mcpUrl = `${supabaseUrl}/functions/v1/zifek-mcp`;

  try {
    if (action === "list") {
      const { data: tokens, error } = await admin
        .from("mcp_access_tokens")
        .select("id, user_id, label, token_prefix, scopes, status, last_used_at, calls_count, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;

      const ids = Array.from(new Set((tokens || []).map((t: Record<string, unknown>) => Number(t.user_id))));
      const merchants: Record<number, Record<string, unknown>> = {};
      if (ids.length > 0) {
        const { data: users } = await admin
          .from("users")
          .select("id, name, nomcommerce, user_name, image")
          .in("id", ids);
        (users || []).forEach((u: Record<string, unknown>) => {
          merchants[Number(u.id)] = u;
        });
      }
      return json({ tokens: tokens || [], merchants, scopes: ALL_SCOPES, url: mcpUrl });
    }

    if (action === "merchants") {
      const search = String(body.search || "").trim();
      let query = admin
        .from("users")
        .select("id, name, nomcommerce, user_name, image, typecompte")
        .not("nomcommerce", "is", null)
        .order("nomcommerce", { ascending: true })
        .limit(200);
      if (search) query = query.or(`nomcommerce.ilike.%${search}%,name.ilike.%${search}%,user_name.ilike.%${search}%`);
      const { data, error } = await query;
      if (error) throw error;
      return json({ merchants: data || [] });
    }

    if (action === "create") {
      const userId = Number(body.userId);
      if (!Number.isFinite(userId) || userId <= 0) return json({ error: "Commerce invalide" }, 400);

      const { data: merchant } = await admin
        .from("users")
        .select("id, nomcommerce, name")
        .eq("id", userId)
        .maybeSingle();
      if (!merchant) return json({ error: "Commerce introuvable" }, 404);

      const requested = Array.isArray(body.scopes) ? (body.scopes as string[]) : ALL_SCOPES;
      const scopes = requested.filter((s) => ALL_SCOPES.includes(s));
      if (scopes.length === 0) return json({ error: "Sélectionnez au moins une autorisation" }, 400);

      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const raw = `zk_mcp_${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
      const hash = await sha256Hex(raw);
      const prefix = raw.slice(0, 14);

      const { data: created, error } = await admin
        .from("mcp_access_tokens")
        .insert({
          user_id: userId,
          label: String(body.label || merchant.nomcommerce || merchant.name || "Claude / Codex").slice(0, 120),
          token_prefix: prefix,
          token_hash: hash,
          scopes,
          status: "active",
        })
        .select("id, user_id, label, token_prefix, scopes, status, created_at")
        .maybeSingle();
      if (error) throw error;

      return json({ token: created, secret: raw, url: mcpUrl });
    }

    if (action === "revoke" || action === "activate") {
      const id = Number(body.id);
      if (!Number.isFinite(id) || id <= 0) return json({ error: "Jeton invalide" }, 400);
      const status = action === "revoke" ? "revoked" : "active";
      const { error } = await admin.from("mcp_access_tokens").update({ status }).eq("id", id);
      if (error) throw error;
      return json({ ok: true, status });
    }

    if (action === "delete") {
      const id = Number(body.id);
      if (!Number.isFinite(id) || id <= 0) return json({ error: "Jeton invalide" }, 400);
      const { error } = await admin.from("mcp_access_tokens").delete().eq("id", id);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
