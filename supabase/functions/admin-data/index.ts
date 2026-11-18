import "jsr:@supabase/supabase-js@2";

// ZIFEK — ADMINISTRATION DES DONNÉES (SuperAdmin uniquement)
// • list-orders / list-trash / delete-order / restore-order / purge-order
// • purge-expired / delete-user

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
const TRASH_DAYS = 30;

const ORDER_COLUMNS = [
  "id", "titre", "typecommande", "idvendeur", "nomclient", "email", "tel",
  "ville", "details", "monaie", "totalttc", "date_time", "statut_com_vendeur",
  "statut_com_client", "methodepayment", "product_id", "sommepayee",
  "deleted_at", "deleted_by",
].join(", ");

function trashLimit(): Date {
  const d = new Date();
  d.setDate(d.getDate() - TRASH_DAYS);
  return d;
}

type PlainRow = Record<string, unknown>;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");

  let body: PlainRow = {};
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
  if (!caller) return json({ error: "Compte introuvable" }, 403);
  if (!SUPERADMIN_TYPES.has(Number(caller.typecompte)) || Number(caller.active) === 0) {
    return json({ error: "Action réservée au SuperAdmin" }, 403);
  }

  const action = String(body.action || "");

  const loadMerchants = async (orders: PlainRow[]) => {
    const ids = Array.from(
      new Set(orders.map((o) => Number(o.idvendeur)).filter((n) => Number.isFinite(n) && n > 0)),
    );
    const merchants: Record<string, { id: number; name: string; commerce: string; email: string }> = {};
    if (ids.length > 0) {
      const { data: users } = await admin
        .from("users")
        .select("id, name, nomcommerce, user_name, email")
        .in("id", ids);
      ((users || []) as PlainRow[]).forEach((u) => {
        merchants[String(u.id)] = {
          id: Number(u.id),
          name: String(u.name || u.user_name || ""),
          commerce: String(u.nomcommerce || ""),
          email: String(u.email || ""),
        };
      });
    }
    return merchants;
  };

  try {
    if (action === "list-orders") {
      const limit = Math.min(Math.max(Number(body.limit) || 500, 1), 2000);
      let query = admin
        .from("commande")
        .select(ORDER_COLUMNS)
        .is("deleted_at", null)
        .order("date_time", { ascending: false })
        .limit(limit);
      const merchantId = Number(body.merchantId);
      if (Number.isFinite(merchantId) && merchantId > 0) query = query.eq("idvendeur", merchantId);
      const { data: orders, error } = await query;
      if (error) throw error;

      const rows = (orders || []) as unknown as PlainRow[];
      return json({ orders: rows, merchants: await loadMerchants(rows) });
    }

    if (action === "list-trash") {
      const limit = Math.min(Math.max(Number(body.limit) || 300, 1), 1000);
      const { data: orders, error } = await admin
        .from("commande")
        .select(ORDER_COLUMNS)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false })
        .limit(limit);
      if (error) throw error;

      const rows = (orders || []) as unknown as PlainRow[];
      const enriched = rows.map((row) => {
        const deletedAt = row.deleted_at ? new Date(String(row.deleted_at)).getTime() : Date.now();
        const daysLeft = Math.max(0, Math.ceil((deletedAt + TRASH_DAYS * 86400000 - Date.now()) / 86400000));
        return { ...row, days_left: daysLeft };
      });
      return json({ orders: enriched, merchants: await loadMerchants(rows), trashDays: TRASH_DAYS });
    }

    if (action === "delete-order") {
      const orderId = Number(body.orderId);
      if (!Number.isFinite(orderId) || orderId <= 0) return json({ error: "Commande invalide" }, 400);
      const { data: updated, error } = await admin
        .from("commande")
        .update({ deleted_at: new Date().toISOString(), deleted_by: callerId })
        .eq("id", orderId)
        .is("deleted_at", null)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!updated) return json({ error: "Commande introuvable ou déjà supprimée." }, 404);
      return json({ ok: true, orderId, trashDays: TRASH_DAYS });
    }

    if (action === "restore-order") {
      const orderId = Number(body.orderId);
      if (!Number.isFinite(orderId) || orderId <= 0) return json({ error: "Commande invalide" }, 400);
      const { data: updated, error } = await admin
        .from("commande")
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", orderId)
        .not("deleted_at", "is", null)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!updated) return json({ error: "Commande absente de la corbeille." }, 404);
      return json({ ok: true, orderId });
    }

    if (action === "purge-order") {
      const orderId = Number(body.orderId);
      if (!Number.isFinite(orderId) || orderId <= 0) return json({ error: "Commande invalide" }, 400);
      const { data: row } = await admin
        .from("commande")
        .select("id, deleted_at")
        .eq("id", orderId)
        .maybeSingle();
      if (!row || !row.deleted_at) {
        return json({ error: "Seule une commande de la corbeille peut être supprimée définitivement." }, 400);
      }
      const { error } = await admin.from("commande").delete().eq("id", orderId);
      if (error) throw error;
      return json({ ok: true, orderId });
    }

    if (action === "purge-expired") {
      const limitIso = trashLimit().toISOString();
      const { data: purged, error } = await admin
        .from("commande")
        .delete()
        .lt("deleted_at", limitIso)
        .select("id");
      if (error) throw error;
      return json({ ok: true, purged: (purged || []).length, trashDays: TRASH_DAYS });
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
