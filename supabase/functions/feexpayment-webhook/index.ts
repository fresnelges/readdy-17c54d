// ─────────────────────────────────────────────────────────────
// ZIFEK — Webhook public FeexPay.
//
// Point d'entrée à déclarer dans le tableau de bord FeexPay :
//   https://<backend>/functions/v1/feexpayment-webhook
//
// Il ne fait rien d'autre que relayer fidèlement l'événement (corps brut +
// paramètres d'URL) vers notre traitement interne `feexpay-callback`, qui
// confirme les abonnements, les commandes boutique, les réservations et les
// recharges de portefeuille. Fonction PUBLIQUE (verify_jwt = false) : FeexPay
// n'envoie pas de jeton.
// ─────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  if (!supabaseUrl) return json({ ok: false, error: 'Configuration serveur manquante.' }, 500);

  try {
    const incoming = new URL(req.url);
    // Le corps brut est transmis tel quel : nous ne réinterprétons rien ici.
    const rawBody = req.method === 'POST' ? await req.text() : '';
    const target = `${supabaseUrl}/functions/v1/feexpay-callback${incoming.search}`;

    const res = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: rawBody || JSON.stringify(Object.fromEntries(incoming.searchParams.entries())),
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    return json({ ok: res.ok, forwarded: 'feexpay-callback', result: parsed }, res.ok ? 200 : 502);
  } catch (err) {
    console.error('[feexpayment-webhook]', err);
    return json({ ok: false, error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
