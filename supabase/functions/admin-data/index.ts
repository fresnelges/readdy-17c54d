import "jsr:@supabase/supabase-js@2";

// ZIFEK — ADMINISTRATION DES DONNÉES (SuperAdmin uniquement)
// • list-orders  : liste les commandes des commerçants (lecture globale)
// • delete-order : supprime une commande (données de test, doublons…)
// • delete-user  : supprime un compte après confirmation côté interface
// Le JWT de l'appelant est vérifié avec la clé anon, puis les opérations
// privilégiées utilisent le client service.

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

const SUPERADMIN_TYPES = new Set([0, 1]);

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

  const authClient = createClient(supabaseUrl, anonKey);
  const { data: authData, error: authError } = await authClient.auth.getUser(jwt);
  if (authError || !authData?.user) return json({ error: "Session invalide" }, 401);

  const callerId = Number(authData.user.id);
  if (!Number.isFinite(callerId) || callerId <= 0) return json({ error: "Compte invalide" }, 400);

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: caller, error: callerError } = await admin
    .from("users")
    .select("id, typecompte, active")
    .eq("id", callerId)
    .maybeSingle();
  if (callerError || !caller) return json({ error: "Compte introuvable" }, 403);
  if (!SUPERADMIN_TYPES.has(Number(caller.typecompte)) || Number(caller.active) === 0) {
    return json({ error: "Action réservée au SuperAdmin" }, 403);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const action = String(body.action || "");

  try {
    if (action === "list-orders") {
      const limit = Math.min(Math.max(Number(body.limit) || 400, 1), 1000);
      let query = admin
        .from("commande")
        .select("id, titre, typecommande, idvendeur, nomclient, email, tel, ville, details, monaie, totalttc, date_time, statut_com_vendeur, methodepayment, product_id")
        .order("date_time", { ascending: false })
        .limit(limit);
      const merchantId = Number(body.merchantId);
      if (Number.isFinite(merchantId) && merchantId > 0) query = query.eq("idvendeur", merchantId);
      const { data: orders, error } = await query;
      if (error) throw error;

      const ids = Array.from(
        new Set((orders || []).map((o: Record<string, unknown>) => Number(o.idvendeur)).filter((n) => Number.isFinite(n) && n > 0)),
      );
      const merchants: Record<string, { id: number; name: string; commerce: string; email: string }> = {};
      if (ids.length > 0) {
        const { data: users } = await admin
          .from("users")
          .select("id, name, nomcommerce, email")
          .in("id", ids);
        (users || []).forEach((u: Record<string, unknown>) => {
          merchants[String(u.id)] = {
            id: Number(u.id),
            name: String(u.name || ""),
            commerce: String(u.nomcommerce || ""),
            email: String(u.email || ""),
          };
        });
      }
      return json({ orders: orders || [], merchants });
    }

    if (action === "delete-order") {
      const orderId = Number(body.orderId);
      if (!Number.isFinite(orderId) || orderId <= 0) return json({ error: "Commande invalide" }, 400);
      const { error } = await admin.from("commande").delete().eq("id", orderId);
      if (error) throw error;
      return json({ ok: true, orderId });
    }

    if (action === "delete-user") {
      const userId = Number(body.userId);
      if (!Number.isFinite(userId) || userId <= 0) return json({ error: "Compte invalide" }, 400);
      if (userId === callerId) return json({ error: "Vous ne pouvez pas supprimer votre propre compte." }, 400);

      const { data: target } = await admin
        .from("users")
        .select("id, typecompte, name, nomcommerce, email")
        .eq("id", userId)
        .maybeSingle();
      if (!target) return json({ error: "Compte introuvable" }, 404);
      if (SUPERADMIN_TYPES.has(Number(target.typecompte))) {
        return json({ error: "Un compte SuperAdmin ne peut pas être supprimé ici." }, 403);
      }

      // Nettoyage des accès (les documents financiers restent conservés).
      await admin.from("mcp_access_tokens").delete().eq("user_id", userId);
      await admin.from("mcp_call_logs").delete().eq("user_id", userId);
      await admin.from("notion_connections").delete().eq("user_id", userId);
      await admin.from("userwebsite").delete().eq("idcommerce", userId);

      const { error } = await admin.from("users").delete().eq("id", userId);
      if (error) throw error;

      return json({
        ok: true,
        deleted: {
          id: Number(target.id),
          name: String(target.name || ""),
          commerce: String(target.nomcommerce || ""),
          email: String(target.email || ""),
        },
      });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
