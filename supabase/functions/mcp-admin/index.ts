import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK MCP ADMIN — jetons MCP + journal des appels (SuperAdmin)
// Authentification : identifiant de l'appelant vérifié en base
// (le projet utilise sa propre table `users`).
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
  "theme.read",
  "theme.write",
];

const PUBLIC_TOKEN_FIELDS =
  "id, user_id, label, token_prefix, scopes, status, last_used_at, calls_count, created_at";

type Row = Record<string, unknown>;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");

  let body: Row = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const callerId = Number(body.callerId);
  if (!Number.isFinite(callerId) || callerId <= 0) {
    return json({ error: "Identité de l'appelant requise." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: caller, error: callerError } = await admin
    .from("users")
    .select("id, typecompte, active")
    .eq("id", callerId)
    .maybeSingle();
  if (callerError) return json({ error: callerError.message }, 500);
  const isSuper = caller && [0, 1].includes(Number(caller.typecompte)) && Number(caller.active) !== 0;
  if (!isSuper) return json({ error: "Accès réservé au Super Admin" }, 403);

  const action = String(body.action || "list");
  const mcpUrl = `${supabaseUrl}/functions/v1/zifek-mcp`;

  try {
    if (action === "list") {
      const { data: tokens, error } = await admin
        .from("mcp_access_tokens")
        .select(PUBLIC_TOKEN_FIELDS)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;

      const ids = Array.from(new Set(((tokens || []) as Row[]).map((t) => Number(t.user_id))));
      const merchants: Record<number, Row> = {};
      if (ids.length > 0) {
        const { data: users } = await admin
          .from("users")
          .select("id, name, nomcommerce, user_name, image")
          .in("id", ids);
        ((users || []) as Row[]).forEach((u) => {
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
        .select(PUBLIC_TOKEN_FIELDS)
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

    // ── Journal des appels MCP (volume, outils, erreurs) ──
    if (action === "calls") {
      const days = Math.min(Math.max(Number(body.days) || 30, 1), 365);
      const limit = Math.min(Math.max(Number(body.limit) || 200, 1), 500);
      const since = new Date();
      since.setDate(since.getDate() - days);

      const { data: logs, error } = await admin
        .from("mcp_call_logs")
        .select("id, token_id, user_id, tool, status, created_at")
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;

      const rows = (logs || []) as Row[];

      const { data: tokens } = await admin
        .from("mcp_access_tokens")
        .select("id, user_id, label, token_prefix, status, calls_count, last_used_at")
        .order("created_at", { ascending: false })
        .limit(300);
      const tokenRows = (tokens || []) as Row[];

      const userIds = Array.from(
        new Set(
          [...rows.map((r) => Number(r.user_id)), ...tokenRows.map((t) => Number(t.user_id))]
            .filter((n) => Number.isFinite(n) && n > 0),
        ),
      );
      const merchants: Record<number, Row> = {};
      if (userIds.length > 0) {
        const { data: users } = await admin
          .from("users")
          .select("id, name, nomcommerce, user_name, image")
          .in("id", userIds);
        ((users || []) as Row[]).forEach((u) => {
          merchants[Number(u.id)] = u;
        });
      }

      // Agrégats par commerce
      const byCommerce: Record<string, {
        user_id: number;
        merchant: string;
        total: number;
        ok: number;
        errors: number;
        forbidden: number;
        tools: Record<string, number>;
        last_call_at: string | null;
        active_tokens: number;
      }> = {};
      const globalTools: Record<string, { total: number; errors: number }> = {};

      const ensure = (uid: number) => {
        const key = String(uid);
        if (!byCommerce[key]) {
          const m = merchants[uid];
          byCommerce[key] = {
            user_id: uid,
            merchant: String(m?.nomcommerce || m?.name || m?.user_name || `Commerce #${uid}`),
            total: 0, ok: 0, errors: 0, forbidden: 0,
            tools: {}, last_call_at: null, active_tokens: 0,
          };
        }
        return byCommerce[key];
      };

      rows.forEach((r) => {
        const uid = Number(r.user_id);
        if (!Number.isFinite(uid) || uid <= 0) return;
        const entry = ensure(uid);
        const status = String(r.status || "ok");
        const tool = String(r.tool || "inconnu");
        entry.total += 1;
        if (status === "ok") entry.ok += 1;
        else if (status === "forbidden") entry.forbidden += 1;
        else entry.errors += 1;
        entry.tools[tool] = (entry.tools[tool] || 0) + 1;
        if (!entry.last_call_at || String(r.created_at) > entry.last_call_at) {
          entry.last_call_at = String(r.created_at);
        }
        if (!globalTools[tool]) globalTools[tool] = { total: 0, errors: 0 };
        globalTools[tool].total += 1;
        if (status !== "ok") globalTools[tool].errors += 1;
      });

      tokenRows.forEach((t) => {
        const uid = Number(t.user_id);
        if (!Number.isFinite(uid) || uid <= 0) return;
        if (t.status === "active") ensure(uid).active_tokens += 1;
      });

      return json({
        days,
        totals: {
          calls: rows.length,
          errors: rows.filter((r) => String(r.status || "ok") !== "ok").length,
          merchants: Object.keys(byCommerce).length,
          active_tokens: tokenRows.filter((t) => t.status === "active").length,
        },
        byCommerce: Object.values(byCommerce).sort((a, b) => b.total - a.total),
        tools: Object.entries(globalTools)
          .map(([tool, v]) => ({ tool, ...v }))
          .sort((a, b) => b.total - a.total),
        recent: rows.slice(0, limit).map((r) => ({
          ...r,
          merchant: merchants[Number(r.user_id)]?.nomcommerce
            || merchants[Number(r.user_id)]?.name
            || `Commerce #${r.user_id}`,
        })),
        url: mcpUrl,
      });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
