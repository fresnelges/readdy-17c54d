import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — API NOTION
// Un commerçant connecte SON espace Notion (jeton d'intégration + base).
// Le jeton n'est jamais renvoyé au navigateur : seul le serveur le lit.
// Chaque connexion est rattachée à un seul compte (isolation stricte).
// ─────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const NOTION_VERSION = "2022-06-28";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/** Retire le balisage HTML d'un contenu riche pour obtenir du texte lisible. */
function stripHtml(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|h[1-6]|li|blockquote)\s*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Transforme un texte en blocs Notion (titres, puces, paragraphes). */
function toBlocks(content: string): Record<string, unknown>[] {
  const text = stripHtml(content);
  const blocks: Record<string, unknown>[] = [];
  const rich = (value: string) => [{ type: "text", text: { content: value.slice(0, 1900) } }];

  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ") || line.startsWith("### ")) {
      const heading = line.replace(/^#+\s*/, "");
      blocks.push({ object: "block", type: "heading_2", heading_2: { rich_text: rich(heading) } });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      blocks.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rich(line.slice(2)) } });
    } else {
      blocks.push({ object: "block", type: "paragraph", paragraph: { rich_text: rich(line) } });
    }
    if (blocks.length >= 95) break;
  }
  return blocks;
}

async function notionFetch(path: string, token: string, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.notion.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
}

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

  const userId = Number(authData.user.id);
  if (!Number.isFinite(userId) || userId <= 0) return json({ error: "Compte invalide" }, 400);

  const admin = createClient(supabaseUrl, serviceKey);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const action = String(body.action || "status");

  try {
    const { data: existing } = await admin
      .from("notion_connections")
      .select("id, user_id, workspace_name, token_prefix, database_id, status, last_check_at, updated_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (action === "status") {
      return json({ connection: existing || null });
    }

    if (action === "test") {
      const rawToken = typeof body.token === "string" ? body.token.trim() : "";
      let tokenToUse = rawToken;
      if (!tokenToUse) {
        const { data: secret } = await admin
          .from("notion_connections")
          .select("token_value")
          .eq("user_id", userId)
          .maybeSingle();
        tokenToUse = String(secret?.token_value || "");
      }
      if (!tokenToUse) return json({ error: "Aucun jeton Notion enregistré." }, 400);

      const response = await notionFetch("/users/me", tokenToUse);
      if (!response.ok) {
        const detail = await response.text();
        return json({ ok: false, error: `Notion a refusé le jeton (${response.status}).`, detail: detail.slice(0, 400) }, 200);
      }
      const me = (await response.json()) as Record<string, unknown>;
      const bot = (me.bot as Record<string, unknown> | undefined) || {};
      const owner = (bot.owner as Record<string, unknown> | undefined) || {};
      let workspace = "";
      if (owner.workspace === true) workspace = "Espace de travail de l’intégration";
      const name = typeof me.name === "string" ? me.name : "";
      return json({
        ok: true,
        bot: { name, workspace: workspace || name || "Notion" },
        type: me.type || "bot",
      });
    }

    if (action === "save") {
      const rawToken = typeof body.token === "string" ? body.token.trim() : "";
      const databaseId = typeof body.databaseId === "string" ? body.databaseId.trim() : "";
      const tokenToSave = rawToken || "";

      if (!tokenToSave && !existing) return json({ error: "Le jeton d’intégration Notion est requis." }, 400);

      let workspaceName = existing?.workspace_name ? String(existing.workspace_name) : null;
      if (tokenToSave) {
        const response = await notionFetch("/users/me", tokenToSave);
        if (!response.ok) {
          return json({ error: "Jeton Notion invalide : vérifiez qu’il est bien copié depuis Notion." }, 400);
        }
        const me = (await response.json()) as Record<string, unknown>;
        workspaceName = typeof me.name === "string" && me.name ? me.name : "Notion";
      }

      const payload: Record<string, unknown> = {
        user_id: userId,
        workspace_name: workspaceName,
        database_id: databaseId || null,
        status: "active",
        last_check_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (tokenToSave) {
        payload.token_value = tokenToSave;
        payload.token_prefix = tokenToSave.slice(0, 8);
      }

      const { data: saved, error } = await admin
        .from("notion_connections")
        .upsert(payload, { onConflict: "user_id" })
        .select("id, user_id, workspace_name, token_prefix, database_id, status, last_check_at, updated_at")
        .maybeSingle();
      if (error) throw error;

      return json({ connection: saved });
    }

    if (action === "push-article") {
      const { data: secret } = await admin
        .from("notion_connections")
        .select("token_value, database_id")
        .eq("user_id", userId)
        .maybeSingle();

      const tokenToUse = String(secret?.token_value || "");
      const databaseId = String(secret?.database_id || "").trim();
      if (!tokenToUse) {
        return json({ error: "Connectez d’abord votre espace Notion." }, 400);
      }
      if (!databaseId) {
        return json({ error: "Renseignez l’identifiant de la base Notion à utiliser." }, 400);
      }

      const title = String(body.title || "").trim();
      if (!title) return json({ error: "Le titre de l’article est requis." }, 400);

      // 1) On lit la structure de la base pour n'écrire que des propriétés existantes.
      const dbResponse = await notionFetch(`/databases/${encodeURIComponent(databaseId)}`, tokenToUse);
      if (!dbResponse.ok) {
        const detail = await dbResponse.text();
        let hint = `Notion a refusé la base (${dbResponse.status}).`;
        if (dbResponse.status === 404) {
          hint = "Base introuvable : vérifiez l’identifiant et partagez la base avec votre intégration Notion.";
        } else if (dbResponse.status === 401) {
          hint = "Jeton Notion refusé : reconnectez votre espace.";
        }
        return json({ ok: false, error: hint, detail: detail.slice(0, 400) }, 200);
      }

      const database = (await dbResponse.json()) as Record<string, unknown>;
      const schema = (database.properties || {}) as Record<string, { type?: string }>;
      const titleKey = Object.keys(schema).find((key) => schema[key]?.type === "title");
      if (!titleKey) {
        return json({ ok: false, error: "Cette base Notion n’a pas de propriété de titre." }, 200);
      }

      const richText = (value: string) =>
        value ? [{ type: "text", text: { content: value.slice(0, 1900) } }] : [];

      const excerpt = String(body.excerpt || "").trim();
      const tags = String(body.tags || "").trim();
      const articleUrl = String(body.url || "").trim();
      const coverImage = String(body.coverImage || "").trim();

      const properties: Record<string, unknown> = {
        [titleKey]: { title: richText(title) },
      };

      for (const key of Object.keys(schema)) {
        if (key === titleKey) continue;
        const type = schema[key]?.type;
        const lower = key.toLowerCase();

        if (type === "rich_text") {
          if (/r[ée]sum|summary|excerpt|description|extrait/.test(lower) && excerpt) {
            properties[key] = { rich_text: richText(excerpt) };
          } else if (/tag|mot.?cl|keyword/.test(lower) && tags) {
            properties[key] = { rich_text: richText(tags) };
          }
        } else if (type === "url") {
          if (/image|couverture|cover|visuel/.test(lower) && coverImage) {
            properties[key] = { url: coverImage };
          } else if (/url|lien|link|source/.test(lower) && articleUrl) {
            properties[key] = { url: articleUrl };
          }
        } else if (type === "date" && /date|publi/.test(lower)) {
          properties[key] = { date: { start: new Date().toISOString() } };
        }
      }

      const pageResponse = await notionFetch("/pages", tokenToUse, {
        method: "POST",
        body: JSON.stringify({
          parent: { database_id: databaseId },
          properties,
          children: toBlocks(String(body.content || excerpt || title)),
        }),
      });

      if (!pageResponse.ok) {
        const detail = await pageResponse.text();
        return json(
          { ok: false, error: `Notion n’a pas créé la page (${pageResponse.status}).`, detail: detail.slice(0, 500) },
          200,
        );
      }

      const page = (await pageResponse.json()) as Record<string, unknown>;
      return json({ ok: true, url: page.url || null, id: page.id || null });
    }

    if (action === "disconnect") {
      await admin.from("notion_connections").delete().eq("user_id", userId);
      return json({ ok: true });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
