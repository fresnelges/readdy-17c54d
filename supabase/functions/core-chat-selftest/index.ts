// @ts-nocheck
// BANC DE TEST TEMPORAIRE — verifie la chaine chat de bout en bout.
// A retirer apres les tests.

import { createClient } from "jsr:@supabase/supabase-js@2";

const KEY = "chattest-2026-11-08";
const CORS = { "Access-Control-Allow-Origin": "*" };

const MESSAGES = [
  "Montre-moi les hébergements à Fès.",
  "Pour demain.",
  "Pour 2 personnes.",
  "Je préfère une villa pour 4 personnes.",
  "Montre-moi les photos et vidéos de Villa MIRAGE.",
  "Trouve-moi une coiffeuse disponible demain avec des photos.",
  "Quels événements ce week-end ?",
  "Organise un week-end à Fès avec hébergement, restaurant et beauté.",
  "Montre-moi les produits artisanaux avec leurs photos et prix.",
];

function text(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (url.searchParams.get("key") !== KEY) return text("forbidden", 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const admin = createClient(
    Deno.env.get("SUPABASE_URL"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false } },
  );

  const step = url.searchParams.get("step") || "core";
  const email = url.searchParams.get("email") || "";
  const secret = url.searchParams.get("secret") || "";

  try {
    if (step === "core") {
      const core = supabaseUrl + "/functions/v1/zifek-core-api";
      const lines = [];
      const call = async (label, qs) => {
        const res = await fetch(core + "?" + qs, { headers: { accept: "application/json" } });
        const payload = await res.json().catch(() => null);
        const rows = (payload && payload.data && payload.data.resources) || [];
        lines.push("[" + label + "] HTTP " + res.status + " — " + rows.length + " ligne(s)");
        rows.slice(0, 6).forEach((r) => {
          lines.push("   - " + r.resource_type + "#" + r.resource_id + " " + (r.title || "") +
            " | cat=" + (r.category || "-") + " | prix=" + (r.price == null ? "null" : r.price) +
            " | cap=" + (r.capacity == null ? "-" : r.capacity) + " | media=" + ((r.media && r.media.image_count) || 0));
        });
        return rows;
      };

      await call("hébergements Fès", "route=resources&type=accommodation&city=Fes&limit=12");
      await call("hébergements Fès 4 pers.", "route=resources&type=accommodation&city=Fes&guests=4&limit=12");
      await call("hébergements villa", "route=resources&type=accommodation&city=Fes&category=villa&limit=12");
      await call("services coiffeuse (token)", "route=resources&type=service&city=Fes&query=coiffeuse&limit=12");
      await call("produits artisanaux", "route=resources&type=product&query=artisanaux&limit=12");
      await call("événements", "route=resources&type=event&limit=12");

      const av = await fetch(core + "?route=accommodations&id=35&availability=1&check_in=2026-11-09&check_out=2026-11-10&guests=4", { headers: { accept: "application/json" } });
      const avp = await av.json().catch(() => null);
      const a = (avp && avp.data && avp.data.availability) || {};
      lines.push("[dispo Villa MIRAGE 09→10/11, 4 pers.] HTTP " + av.status + " — available=" + a.available +
        " | capacity=" + a.capacity + " | guests_ok=" + a.guests_ok + " | prix=" + a.price_per_night + " " + (a.currency || "") +
        " | total=" + a.estimated_total);

      const md = await fetch(core + "?route=media&resource_type=accommodation&resource_id=35&limit=24", { headers: { accept: "application/json" } });
      const mdp = await md.json().catch(() => null);
      const m = (mdp && mdp.data && mdp.data.media) || {};
      lines.push("[médias Villa MIRAGE] HTTP " + md.status + " — images=" + ((m.images || []).length) + " vidéos=" + ((m.videos || []).length));
      return text(lines.join("\n"));
    }

    if (step === "setup") {
      const stamp = Date.now();
      const tmpEmail = "chat-selftest-" + stamp + "@example.com";
      const tmpPass = "Tmp!" + Math.random().toString(36).slice(2, 10) + "Aa9";
      const { data: created, error } = await admin.auth.admin.createUser({
        email: tmpEmail,
        password: tmpPass,
        email_confirm: true,
      });
      if (error || !created || !created.user) return text("auth create failed: " + (error && error.message));
      const { data: row, error: rowErr } = await admin
        .from("users")
        .insert({
          user_name: "selftest" + stamp,
          password: "x",
          name: "Test Chat",
          email: tmpEmail,
          Ville: "Fes",
          Pays: "Maroc",
          active: 1,
          monaie: "MAD",
        })
        .select("id")
        .maybeSingle();
      if (rowErr || !row) return text("users insert failed: " + (rowErr && rowErr.message));
      return text(JSON.stringify({ email: tmpEmail, secret: tmpPass, userId: row.id, authId: created.user.id }));
    }

    if (step === "msg") {
      const i = Number(url.searchParams.get("i") || "0");
      const message = MESSAGES[i];
      if (!message) return text("bad index");

      const client = createClient(
        Deno.env.get("SUPABASE_URL"),
        Deno.env.get("SUPABASE_ANON_KEY"),
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const auth = await client.auth.signInWithPassword({ email: email, password: secret });
      if (auth.error || !auth.data || !auth.data.session) {
        return text("signin failed: " + (auth.error && auth.error.message));
      }

      const started = Date.now();
      const invoked = await client.functions.invoke("zifek-agent-chat", {
        body: { message: message, debug: true },
      });
      const elapsed = Date.now() - started;
      const payload = invoked.data || {};
      const out = [];
      out.push("MESSAGE " + (i + 1) + " : " + message);
      out.push("HTTP " + (invoked.error ? "erreur" : 200) + " en " + elapsed + "ms");
      if (invoked.error) {
        out.push("ERREUR " + (invoked.error.message || "") );
        return text(out.join("\n"));
      }
      out.push("engine_used=" + payload.engine_used + " agent_invoked=" + payload.agent_invoked + " intent=" + payload.intent);
      out.push("filters=" + JSON.stringify(payload.filters));
      const rs = payload.resources || [];
      out.push("resources=" + rs.length + " actions=" + ((payload.actions || []).length));
      const types = {};
      rs.forEach((r) => { types[r.resource_type || r.type] = (types[r.resource_type || r.type] || 0) + 1; });
      out.push("types=" + JSON.stringify(types));
      rs.slice(0, 6).forEach((r) => {
        const a = r.availability || {};
        out.push("   * " + r.name + " | " + (r.category || "-") + " | cap=" + (r.capacity == null ? "-" : r.capacity) +
          " | prix=" + (r.price_available ? r.price + " " + (r.currency || "") + " /" + (r.price_unit || "") : "non configuré") +
          " | dispo=" + (a.status || "-") + " | img=" + (r.image_count || 0) + " vid=" + (r.video_count || 0) +
          " | " + (r.href || "no-href"));
      });
      const d = payload.diagnostics || {};
      out.push("search_level=" + (d.search_level || "-") + " error_code=" + (d.error_code || "-"));
      out.push("outils=" + ((d.tools_executed || []).map((t) => t.tool + ":" + t.status).join(", ") || "-"));
      out.push("message (200)=" + String(payload.message || "").slice(0, 220).replace(/\n/g, " / "));
      return text(out.join("\n"));
    }

    if (step === "cleanup") {
      const { data: rows } = await admin.from("users").select("id").ilike("email", email);
      const ids = (rows || []).map((r) => Number(r.id));
      for (const id of ids) {
        const { data: convs } = await admin.from("core_conversations").select("id").eq("entity_type", "ai_client").eq("entity_id", String(id));
        const convIds = (convs || []).map((c) => c.id);
        if (convIds.length > 0) await admin.from("core_conversation_messages").delete().in("conversation_id", convIds);
        await admin.from("core_conversations").delete().eq("entity_type", "ai_client").eq("entity_id", String(id));
        await admin.from("core_ai_conversations").delete().eq("user_id", id);
      }
      if (ids.length > 0) await admin.from("users").delete().in("id", ids);
      const { data: list } = await admin.auth.admin.listUsers();
      const target = (list && list.users || []).find((u) => String(u.email || "").toLowerCase() === email.toLowerCase());
      if (target) await admin.auth.admin.deleteUser(target.id);
      return text("cleanup ok — users=" + ids.length + " auth=" + (target ? 1 : 0));
    }

    return text("unknown step");
  } catch (e) {
    return text("err: " + (e instanceof Error ? e.message : String(e)), 500);
  }
});
