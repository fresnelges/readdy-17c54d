import "jsr:@supabase/supabase-js@2";

/**
 * cloudflare-domain — Gestion des domaines personnalisés (Cloudflare for SaaS).
 *
 * SÉCURITÉ : le token Cloudflare reste UNIQUEMENT côté serveur (Deno.env).
 *
 * Actions :
 *   create  -> marchand : crée le Custom Hostname Cloudflare + la ligne websitedomain
 *   check   -> marchand : relit le statut Cloudflare de SON domaine
 *   refresh -> Super Admin (ou propriétaire) : relit le statut d'UN domaine précis
 *   delete  -> marchand : supprime le Custom Hostname + dissocie le domaine
 *   list    -> Super Admin : liste tous les domaines avec infos marchand
 *   test    -> Super Admin : teste la connexion Cloudflare
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CF_API = "https://api.cloudflare.com/client/v4";

/** Domaine de la plateforme : jamais utilisable comme domaine personnalisé. */
const APP_DOMAIN = "zifek.fr";

type Row = Record<string, unknown>;

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

function normalizeHostname(raw: unknown): string {
  let h = String(raw ?? "").trim().toLowerCase();
  h = h.replace(/^https?:\/\//, "");
  h = h.split("/")[0];
  h = h.split("?")[0];
  h = h.split("#")[0];
  h = h.replace(/\.+$/, "");
  return h.trim();
}

function isReservedHostname(host: string): boolean {
  return (
    host === APP_DOMAIN ||
    host === `www.${APP_DOMAIN}` ||
    host === `domains.${APP_DOMAIN}` ||
    host.endsWith(`.${APP_DOMAIN}`)
  );
}

function validateHostname(host: string): string | null {
  if (!host) return "Veuillez saisir un nom de domaine.";
  if (host.includes("..") || host.startsWith("-") || host.length > 253) return "Nom de domaine invalide.";
  if (!HOST_RE.test(host)) return "Format de domaine invalide. Exemple : www.maboutique.com";
  if (isReservedHostname(host)) return "Ce domaine appartient à la plateforme Zifek et ne peut pas être utilisé.";
  return null;
}

function json(body: Row, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface CfResult {
  ok: boolean;
  status: number;
  data: Row;
}

async function cfFetch(path: string, token: string, options?: RequestInit): Promise<CfResult> {
  const res = await fetch(`${CF_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  let data: Row = {};
  try {
    data = (await res.json()) as Row;
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

/** Extrait les statuts lisibles d'une réponse Custom Hostname Cloudflare. */
function readStatus(result: Row): { hostnameStatus: string; sslStatus: string } {
  const ssl = (result?.ssl as Row) || {};
  return {
    hostnameStatus: String(result?.status ?? "pending"),
    sslStatus: String(ssl?.status ?? "pending"),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    let payload: Row = {};
    try {
      payload = (await req.json()) as Row;
    } catch {
      payload = {};
    }
    const action = String(payload.action ?? "");

    const userId = Number(payload.user_id);
    const userEmail = String(payload.user_email ?? "").trim().toLowerCase();

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    // -- Authentification serveur (jamais de confiance au body) --
    if (!userId || !userEmail) {
      return json({ error: "Authentification requise." }, 401);
    }

    const { data: caller } = await supabase
      .from("users")
      .select("id, email, typecompte, active")
      .eq("id", userId)
      .maybeSingle();

    const callerRow = caller as Row | null;
    const callerEmail = String(callerRow?.email ?? "").trim().toLowerCase();
    const callerActive = Number(callerRow?.active ?? 0);

    if (!callerRow || !callerEmail || callerEmail !== userEmail || callerActive !== 1) {
      return json({ error: "Session invalide." }, 401);
    }

    const typecompte = Number(callerRow?.typecompte ?? -1);
    const isSuperAdmin = typecompte === 0 || typecompte === 1;

    const token = Deno.env.get("CLOUDFLARE_API_TOKEN") || "";
    const zoneId = Deno.env.get("CLOUDFLARE_ZONE_ID") || "";
    const configured = Boolean(token && zoneId);

    // -- TEST de connexion (Super Admin) --
    if (action === "test") {
      if (!isSuperAdmin) return json({ error: "Accès refusé." }, 403);
      if (!configured) return json({ configured: false, ok: false, error: "Cloudflare n'est pas configuré." });
      const res = await cfFetch(`/zones/${zoneId}`, token);
      if (!res.ok) {
        const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Erreur de connexion Cloudflare.");
        return json({ configured: true, ok: false, error: msg }, 200);
      }
      return json({ configured: true, ok: true, success: true });
    }

    // -- LISTE (Super Admin) --
    if (action === "list") {
      if (!isSuperAdmin) return json({ error: "Accès refusé." }, 403);

      const { data: rows } = await supabase
        .from("websitedomain")
        .select("*")
        .order("created_at", { ascending: false });

      const list = (rows ?? []) as Row[];
      const ids = [...new Set(list.map((r) => Number(r.user_id)).filter((n) => Number.isFinite(n) && n > 0))];

      const usersMap: Record<number, Row> = {};
      if (ids.length > 0) {
        const { data: us } = await supabase
          .from("users")
          .select("id, user_name, email, name, nomcommerce")
          .in("id", ids);
        for (const u of (us ?? []) as Row[]) {
          usersMap[Number(u.id)] = u;
        }
      }

      const domains = list.map((r) => {
        const u = usersMap[Number(r.user_id)] || {};
        return {
          ...r,
          user_name: u.user_name ?? null,
          user_name_label: u.nomcommerce ?? u.name ?? null,
          user_email: u.email ?? null,
        };
      });

      return json({ configured, domains });
    }

    // -- CRÉATION (marchand) --
    if (action === "create") {
      if (!configured) return json({ error: "Cloudflare n'est pas configuré." }, 400);

      const hostname = normalizeHostname(payload.hostname);
      const invalid = validateHostname(hostname);
      if (invalid) return json({ error: invalid }, 400);

      const { data: existing } = await supabase
        .from("websitedomain")
        .select("id, user_id, domaine")
        .ilike("domaine", hostname)
        .maybeSingle();
      const existingRow = existing as Row | null;
      if (existingRow && Number(existingRow.user_id) !== userId) {
        return json({ error: "Ce domaine est déjà connecté à une autre boutique." }, 409);
      }

      const res = await cfFetch(`/zones/${zoneId}/custom_hostnames`, token, {
        method: "POST",
        body: JSON.stringify({ hostname, ssl: { method: "http", type: "dv" } }),
      });

      if (!res.ok) {
        const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Cloudflare a refusé la création du domaine.");
        console.error("[cloudflare-domain] create error:", res.status, msg);
        return json({ error: msg }, 400);
      }

      const result = (res.data?.result as Row) ?? {};
      const cfId = String(result.id ?? "");
      const { hostnameStatus, sslStatus } = readStatus(result);
      const isActive = hostnameStatus === "active" && sslStatus === "active";

      const record = {
        user_id: userId,
        domaine: hostname,
        cloudflare_custom_hostname_id: cfId,
        hostname_status: hostnameStatus,
        ssl_status: sslStatus,
        is_active: isActive,
        provider: "cloudflare",
        error_message: null,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (existingRow && Number(existingRow.user_id) === userId) {
        await supabase.from("websitedomain").update(record).eq("id", Number(existingRow.id));
      } else {
        await supabase.from("websitedomain").insert({ ...record, verified: isActive });
      }

      return json({ success: true, hostname, hostname_status: hostnameStatus, ssl_status: sslStatus, is_active: isActive });
    }

    // -- VÉRIFICATION du domaine du marchand --
    if (action === "check") {
      if (!configured) return json({ error: "Cloudflare n'est pas configuré." }, 400);

      const { data: rowData } = await supabase
        .from("websitedomain")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      const row = rowData as Row | null;
      if (!row || !row.cloudflare_custom_hostname_id) {
        return json({ error: "Aucun domaine connecté." }, 404);
      }

      const res = await cfFetch(`/zones/${zoneId}/custom_hostnames/${row.cloudflare_custom_hostname_id}`, token);
      if (!res.ok) {
        const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Impossible de vérifier le domaine.");
        await supabase
          .from("websitedomain")
          .update({ error_message: msg, last_checked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", Number(row.id));
        return json({ error: msg }, 400);
      }

      const result = (res.data?.result as Row) ?? {};
      const { hostnameStatus, sslStatus } = readStatus(result);
      const isActive = hostnameStatus === "active" && sslStatus === "active";

      await supabase
        .from("websitedomain")
        .update({
          hostname_status: hostnameStatus,
          ssl_status: sslStatus,
          is_active: isActive,
          verified: isActive,
          error_message: null,
          last_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", Number(row.id));

      return json({
        success: true,
        hostname: row.domaine ?? null,
        hostname_status: hostnameStatus,
        ssl_status: sslStatus,
        is_active: isActive,
      });
    }

    // -- RAFRAÎCHISSEMENT d'un domaine précis (Super Admin ou propriétaire) --
    if (action === "refresh") {
      if (!configured) return json({ error: "Cloudflare n'est pas configuré." }, 400);

      const domainId = Number(payload.domain_id);
      if (!domainId) return json({ error: "Domaine introuvable." }, 400);

      const { data: rowById } = await supabase
        .from("websitedomain")
        .select("*")
        .eq("id", domainId)
        .maybeSingle();
      const row = rowById as Row | null;
      if (!row) return json({ error: "Domaine introuvable." }, 404);
      if (!isSuperAdmin && Number(row.user_id) !== userId) {
        return json({ error: "Accès refusé." }, 403);
      }

      if (!row.cloudflare_custom_hostname_id) {
        return json({ error: "Aucun hostname Cloudflare associé à ce domaine." }, 400);
      }

      const res = await cfFetch(`/zones/${zoneId}/custom_hostnames/${row.cloudflare_custom_hostname_id}`, token);
      if (!res.ok) {
        const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Impossible de vérifier le domaine.");
        await supabase
          .from("websitedomain")
          .update({ error_message: msg, last_checked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", Number(row.id));
        return json({ error: msg }, 400);
      }

      const result = (res.data?.result as Row) ?? {};
      const { hostnameStatus, sslStatus } = readStatus(result);
      const isActive = hostnameStatus === "active" && sslStatus === "active";

      await supabase
        .from("websitedomain")
        .update({
          hostname_status: hostnameStatus,
          ssl_status: sslStatus,
          is_active: isActive,
          verified: isActive,
          error_message: null,
          last_checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", Number(row.id));

      return json({
        success: true,
        hostname: row.domaine ?? null,
        hostname_status: hostnameStatus,
        ssl_status: sslStatus,
        is_active: isActive,
      });
    }

    // -- RAFRAÎCHISSEMENT de TOUS les domaines (Super Admin, vérification périodique) --
    if (action === "refresh_all") {
      if (!isSuperAdmin) return json({ error: "Accès refusé." }, 403);
      if (!configured) return json({ error: "Cloudflare n'est pas configuré." }, 400);

      const { data: allRows } = await supabase.from("websitedomain").select("*");
      const list = (allRows ?? []) as Row[];
      const now = new Date().toISOString();

      let active = 0;
      let expired = 0;
      const results: Row[] = [];

      for (const row of list) {
        const cfId = row.cloudflare_custom_hostname_id;
        const base = { id: row.id, domaine: row.domaine, user_id: row.user_id };

        if (!cfId) {
          results.push({ ...base, is_active: false, expired: true, error: "Aucun hostname Cloudflare" });
          expired += 1;
          continue;
        }

        const res = await cfFetch(`/zones/${zoneId}/custom_hostnames/${cfId}`, token);
        if (!res.ok) {
          const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Impossible de vérifier le domaine.");
          await supabase
            .from("websitedomain")
            .update({ error_message: msg, last_checked_at: now, updated_at: now })
            .eq("id", row.id);
          expired += 1;
          results.push({ ...base, is_active: false, expired: true, error: msg });
          continue;
        }

        const result = (res.data?.result as Row) ?? {};
        const { hostnameStatus, sslStatus } = readStatus(result);
        const isActive = hostnameStatus === "active" && sslStatus === "active";
        const sslExpired =
          sslStatus === "deleted" ||
          sslStatus === "validation_timed_out" ||
          hostnameStatus === "deleted" ||
          hostnameStatus === "blocked";

        await supabase
          .from("websitedomain")
          .update({
            hostname_status: hostnameStatus,
            ssl_status: sslStatus,
            is_active: isActive,
            verified: isActive,
            error_message: null,
            last_checked_at: now,
            updated_at: now,
          })
          .eq("id", row.id);

        if (isActive) active += 1;
        if (sslExpired && !isActive) expired += 1;
        results.push({
          ...base,
          hostname_status: hostnameStatus,
          ssl_status: sslStatus,
          is_active: isActive,
          expired: sslExpired,
        });
      }

      return json({ success: true, total: list.length, active, expired, results });
    }

    // -- SUPPRESSION / DÉCONNEXION (marchand) --
    if (action === "delete") {
      const { data: rowData } = await supabase
        .from("websitedomain")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      const row = rowData as Row | null;
      if (!row) return json({ success: true });

      if (configured && row.cloudflare_custom_hostname_id) {
        const res = await cfFetch(
          `/zones/${zoneId}/custom_hostnames/${row.cloudflare_custom_hostname_id}`,
          token,
          { method: "DELETE" },
        );
        if (!res.ok) {
          const msg = String((res.data?.errors as Row[] | undefined)?.[0]?.message ?? "Cloudflare a refusé la suppression.");
          console.error("[cloudflare-domain] delete error:", res.status, msg);
        }
      }

      await supabase.from("websitedomain").delete().eq("id", Number(row.id));

      return json({ success: true });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[cloudflare-domain] Error:", message);
    return json({ error: message }, 500);
  }
});
