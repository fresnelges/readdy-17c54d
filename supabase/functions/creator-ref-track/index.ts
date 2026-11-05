import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  try {
    let body: Record<string, unknown> = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
    } catch {
      body = {};
    }

    const rawCode = typeof body.code === "string" ? body.code.trim().toLowerCase() : "";
    const page = typeof body.page === "string" ? body.page.slice(0, 300) : "/";
    const referrer = typeof body.referrer === "string" ? body.referrer.slice(0, 300) : "";

    if (!rawCode || rawCode.length > 60) {
      return json({ ok: false, error: "invalid_code" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: link, error: linkError } = await supabase
      .from("creator_links")
      .select("id, creator_id, code, clicks, shop_name, label, status")
      .ilike("code", rawCode)
      .maybeSingle();

    if (linkError) {
      return json({ ok: false, error: linkError.message }, 500);
    }
    if (!link) {
      return json({ ok: false, error: "unknown_code" }, 404);
    }

    const currentClicks = Number(link.clicks) || 0;
    const linkId = Number(link.id);
    const creatorId = Number(link.creator_id);

    try {
      await supabase
        .from("creator_links")
        .update({ clicks: currentClicks + 1 })
        .eq("id", linkId);
    } catch {
      /* best-effort */
    }

    try {
      await supabase.from("creator_link_events").insert({
        link_id: linkId,
        creator_id: creatorId,
        kind: "click",
        label: page || referrer || null,
        amount: null,
        commission: null,
      });
    } catch {
      /* best-effort */
    }

    return json({
      ok: true,
      code: link.code,
      creatorId,
      shopName: link.shop_name || null,
      label: link.label || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown_error";
    return json({ ok: false, error: message }, 500);
  }
});
