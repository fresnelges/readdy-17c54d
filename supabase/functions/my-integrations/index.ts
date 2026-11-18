import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — MES INTÉGRATIONS (côté commerce)
// Le commerce consulte SES propres accès (jetons MCP) et peut les
// révoquer lui-même. Aucun jeton d'un autre compte n'est jamais lisible :
// chaque requête est filtrée sur l'identifiant de l'appelant vérifié.
// ─────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALL_SCOPES = [
  "account.read",
  "orders.read",
  "catalog.read",
  "catalog.write",
  "blog.read",
  "blog.write",
  "theme.read",
  "theme.write",
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const PUBLIC_FIELDS =
  "id, label, token_prefix, scopes, status, last_used_at, calls_count, created_at";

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

  // Client anon : uniquement pour vérifier l'identité de l'appelant.
  const authClient = createClient(supabaseUrl, anonKey);
  const { data: authData, error: authError } = await authClient.auth.getUser(jwt);
  if (authError || !authData?.user) return json({ error: "Session invalide" }, 401);

  const userId = Number(authData.user.id);
  if (!Number.isFinite(userId) || userId <= 0) return json({ error: "Compte invalide" }, 400);

  // Client service : lecture/écriture cloisonnée sur userId uniquement.
  const admin = createClient(supabaseUrl, serviceKey);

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
      const [tokensRes, notionRes, callsRes] = await Promise.all([
        admin
          .from("mcp_access_tokens")
          .select(PUBLIC_FIELDS)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50),
        admin
          .from("notion_connections")
          .select("workspace_name, database_id, status, last_check_at, updated_at")
          .eq("user_id", userId)
          .maybeSingle(),
        admin
          .from("mcp_call_logs")
          .select("id, tool, status, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);

      if (tokensRes.error) throw tokensRes.error;

      return json({
        tokens: tokensRes.data || [],
        notion: notionRes.data || null,
        calls: callsRes.data || [],
        scopes: ALL_SCOPES,
        url: mcpUrl,
      });
    }

    if (action === "revoke" || action === "activate") {
      const id = Number(body.id);
      if (!Number.isFinite(id) || id <= 0) return json({ error: "Jeton invalide" }, 400);

      // Le filtre user_id est indispensable : un compte ne peut agir que sur ses jetons.
      const status = action === "revoke" ? "revoked" : "active";
      const { data: updated, error } = await admin
        .from("mcp_access_tokens")
        .update({ status })
        .eq("id", id)
        .eq("user_id", userId)
        .select("id, status")
        .maybeSingle();
      if (error) throw error;
      if (!updated) return json({ error: "Jeton introuvable sur votre compte" }, 404);

      return json({ ok: true, status });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
