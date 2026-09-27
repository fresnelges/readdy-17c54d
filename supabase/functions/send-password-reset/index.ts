// ─────────────────────────────────────────────────────────────
// Envoi de l'email de réinitialisation de mot de passe (Resend).
// Public (verify_jwt:false) : appelé par la page « mot de passe oublié ».
// Nécessite les secrets RESEND_API_KEY et RESEND_FROM_DOMAIN.
// ─────────────────────────────────────────────────────────────
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const payload = await req.json();
    const email = (payload?.email || '').toString().trim();
    const resetUrl = (payload?.resetUrl || '').toString();
    const name = (payload?.name || '').toString();

    if (!email || !resetUrl) {
      return json({ ok: false, reason: 'bad_request', message: 'email ou lien manquant' }, 400);
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    const domain = Deno.env.get('RESEND_FROM_DOMAIN');

    if (!apiKey || !domain) {
      return json({ ok: false, reason: 'not_configured', message: "Envoi d'email non configuré (RESEND_API_KEY / RESEND_FROM_DOMAIN absents)." });
    }

    const from = `Zifek <noreply@${domain}>`;
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1a1a1a">
        <h2 style="margin:0 0 12px">Réinitialisation de votre mot de passe</h2>
        <p>Bonjour${name ? ' ' + name : ''},</p>
        <p>Vous avez demandé à réinitialiser votre mot de passe Zifek. Cliquez sur le bouton ci-dessous (valable 1 heure) :</p>
        <p style="text-align:center;margin:28px 0">
          <a href="${resetUrl}" style="background:#1a1a1a;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;display:inline-block">Réinitialiser mon mot de passe</a>
        </p>
        <p style="font-size:13px;color:#666">Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email.</p>
        <p style="font-size:12px;color:#999;word-break:break-all">${resetUrl}</p>
      </div>`;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Réinitialisation de votre mot de passe Zifek',
        html,
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      console.error('[send-password-reset]', res.status, t.slice(0, 300));
      return json({ ok: false, reason: 'send_failed', message: t.slice(0, 200) });
    }

    return json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[send-password-reset]', message);
    return json({ ok: false, reason: 'error', message });
  }
});
