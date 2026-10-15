// ─────────────────────────────────────────────────────────────
// zcall-token — Émission d'un jeton d'accès pour LE SERVEUR MÉDIA (SFU).
//
// ZCall fonctionne nativement en WebRTC « maillage » (mesh), suffisant pour
// les petites réunions. Pour ouvrir les LIVES à grande échelle, on branche un
// serveur média (SFU) compatible LiveKit, hébergé sur notre propre
// infrastructure. Cette fonction délivre un jeton signé (HS256) au participant
// qui rejoint une salle : le navigateur ne reçoit QUE ce jeton éphémère, jamais
// la clé/le secret du serveur média.
//
//   POST { room, identity, name }  →  { token, url, provider }
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

/** Base64url d'un tableau d'octets (sans padding), compatible JWT. */
function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Base64url d'un objet JSON (en-tête ou payload du JWT). */
function b64urlJson(obj: unknown): string {
  return b64url(new TextEncoder().encode(JSON.stringify(obj)));
}

/** Signature HMAC-SHA256 → base64url (clé secrète du serveur média). */
async function hmacSha256(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return b64url(new Uint8Array(sig));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: 'server_not_configured' }, 500);

    let payload: Record<string, unknown> = {};
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }

    const room = String(payload.room || '').trim();
    const identity = String(payload.identity || '').trim().slice(0, 64);
    const name = String(payload.name || identity || 'Participant').slice(0, 60);
    if (!room || !identity) return json({ error: 'missing_params' }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    // La salle doit exister (réunion ZCall identifiée par son slug ou son room_id).
    const { data: meeting } = await admin
      .from('zcall_meetings')
      .select('id, status')
      .or(`slug.eq.${room},room_id.eq.${room}`)
      .maybeSingle();
    if (!meeting) return json({ error: 'room_not_found' }, 404);
    if (meeting.status === 'cancelled' || meeting.status === 'ended') {
      return json({ error: 'room_closed' }, 410);
    }

    // Configuration du serveur média (clé/secret restent côté serveur).
    const { data: z } = await admin
      .from('zifek')
      .select('sfu_enabled, sfu_provider, sfu_url, sfu_api_key, sfu_api_secret')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!z?.sfu_enabled || !z?.sfu_url) return json({ error: 'sfu_disabled' }, 400);
    const apiKey = String(z.sfu_api_key || '').trim();
    const apiSecret = String(z.sfu_api_secret || '').trim();
    if (!apiKey || !apiSecret) return json({ error: 'sfu_not_configured' }, 400);

    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'HS256', typ: 'JWT' };
    const claims = {
      exp: now + 6 * 60 * 60,
      nbf: now - 10,
      iss: apiKey,
      sub: identity,
      name,
      video: {
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      },
    };

    const signingInput = `${b64urlJson(header)}.${b64urlJson(claims)}`;
    const signature = await hmacSha256(apiSecret, signingInput);

    return json({
      token: `${signingInput}.${signature}`,
      url: String(z.sfu_url),
      provider: String(z.sfu_provider || 'livekit'),
    });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
