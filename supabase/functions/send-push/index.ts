// ─────────────────────────────────────────────────────────────
// send-push — Envoi de notifications Web Push (PWA) au marchand.
//   { action: 'get-key' }             → renvoie la clé publique VAPID
//   { action: 'notify', userId, ... } → envoie une notification à TOUS
//                                       les appareils abonnés de l'utilisateur.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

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

function notifTitle(type: string | null | undefined): string {
  switch (type) {
    case 'order': return 'Nouvelle commande';
    case 'payment': return 'Paiement reçu';
    case 'message': return 'Nouveau message';
    case 'contact': return 'Nouveau message de contact';
    case 'booking': return 'Nouveau rendez-vous';
    case 'vendor': return 'Nouveau vendeur';
    case 'stock': return 'Alerte stock';
    case 'form': return 'Nouveau formulaire rempli';
    case 'store_transfer': return 'Transfert reçu';
    case 'loyalty_points': return 'Points de fidélité';
    default: return 'Zifek';
  }
}

/**
 * Chemin interne (page) vers lequel ouvrir l'app au clic sur une notification.
 * Repli quand le client n'a pas transmis d'URL : chaque type mène à SA page.
 */
function notifPath(type: string | null | undefined, publicationId?: number | null): string {
  const id = Number(publicationId) || 0;
  switch (type) {
    case 'order':
    case 'payment':
      return id > 0 ? `/dashboard/orders?order=${id}` : '/dashboard/orders';
    case 'message':
      return '/dashboard/messages';
    case 'contact':
      return '/dashboard/apps/customer-support';
    case 'booking':
      return '/dashboard/apps/zcalendar';
    case 'stock':
      return '/dashboard/gestion-stock';
    case 'form':
      return '/dashboard/apps/forms/responses';
    case 'vendor':
      return '/dashboard/marketplace';
    case 'store_transfer':
    case 'money_request':
      return '/dashboard/wallet';
    case 'loyalty_points':
      return '/dashboard/apps/ma-fidelite';
    default:
      return '/dashboard';
  }
}

/** Base absolue du site (depuis l'appelant ou depuis l'URL de la fonction). */
function resolveBaseUrl(payload: Record<string, unknown>, req: Request): string {
  const given = String(payload.origin || payload.baseUrl || '').trim();
  if (given) return given.replace(/\/+$/, '');
  try {
    const u = new URL(req.url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return '';
  }
}

/* ── Firebase Cloud Messaging (application mobile) ──────────────
 *
 * Le site et l'application partagent la MÊME table de notification :
 * quand une commande, un message, une alerte ou une réservation est créée,
 * le site appelle cette fonction, qui pousse aussi vers les appareils
 * mobiles enregistrés (jetons FCM chiffrés au repos).
 *
 * Le secret d'envoi ne vit que dans les secrets du backend :
 * `FCM_SERVICE_ACCOUNT_JSON` (recommandé) ou `FCM_SERVER_KEY` (hérité).
 * Aucune clé n'est exposée au navigateur ni au téléphone.
 */

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** Même dérivation que la passerelle mobile : le jeton n'est jamais en clair. */
async function pushCryptoKey(): Promise<CryptoKey> {
  const secret = Deno.env.get('ZIFEK_PUSH_TOKEN_KEY') || SERVICE_ROLE_KEY || 'zifek-mobile-push';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('zifek-push:' + secret));
  return await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['decrypt']);
}

async function decryptPushToken(payload: string | null | undefined): Promise<string | null> {
  const parts = String(payload || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const key = await pushCryptoKey();
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64UrlToBytes(parts[1]) },
      key,
      base64UrlToBytes(parts[2]),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

function fcmServiceAccount(): { client_email?: string; private_key?: string; project_id?: string; token_uri?: string } | null {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') || Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.client_email && parsed.private_key) return parsed;
  } catch {
    return null;
  }
  return null;
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const body = String(pem || '')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return await crypto.subtle.importKey(
    'pkcs8',
    bytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

async function fcmAccessToken(serviceAccount: {
  client_email?: string; private_key?: string; token_uri?: string; project_id?: string;
}): Promise<{ accessToken: string; projectId: string | null } | null> {
  const tokenUri = serviceAccount.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const header = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: serviceAccount.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      }),
    ),
  );
  const key = await importPrivateKey(String(serviceAccount.private_key || ''));
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  const assertion = `${header}.${claims}.${bytesToBase64Url(new Uint8Array(signature))}`;

  const response = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || !payload.access_token) return null;
  return { accessToken: String(payload.access_token), projectId: serviceAccount.project_id || null };
}

interface FcmMessage {
  title: string;
  body: string;
  type?: string;
  notificationId?: number;
  url?: string;
  tag?: string;
  icon?: string;
}

/** Envoi FCM HTTP v1 (ou ancienne clé serveur) en mode notification minimale. */
async function sendFcmMessage(
  token: string,
  message: FcmMessage,
): Promise<{ ok: boolean; transient: boolean; reason: string }> {
  const data: Record<string, string> = { type: String(message.type || 'system') };
  if (message.notificationId) data.notification_id = String(message.notificationId);
  if (message.url) data.url = String(message.url).slice(0, 500);

  const serviceAccount = fcmServiceAccount();
  if (serviceAccount) {
    const auth = await fcmAccessToken(serviceAccount);
    if (!auth || !auth.projectId) return { ok: false, transient: true, reason: 'fcm_token_unavailable' };
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.projectId)}/messages:send`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.accessToken}` },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data,
            android: { priority: 'high', notification: { channel_id: 'zifek_default', sound: 'default' } },
            apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default' } } },
          },
        }),
      },
    );
    const payload = await response.json().catch(() => null);
    if (response.ok) return { ok: true, transient: false, reason: 'sent' };
    const reason = String((payload && payload.error && payload.error.status) || response.status);
    const invalid = ['UNREGISTERED', 'INVALID_ARGUMENT', 'SENDER_ID_MISMATCH', 'NOT_FOUND'].includes(reason);
    return { ok: false, transient: !invalid, reason };
  }

  const legacyKey = Deno.env.get('FCM_SERVER_KEY');
  if (legacyKey) {
    const response = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `key=${legacyKey}` },
      body: JSON.stringify({
        to: token,
        notification: { title: message.title, body: message.body, sound: 'default' },
        data,
        priority: 'high',
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok && payload && Number(payload.success) === 1) return { ok: true, transient: false, reason: 'sent' };
    const error = payload && Array.isArray(payload.results) && payload.results[0] ? payload.results[0].error : null;
    const invalid = ['NotRegistered', 'InvalidRegistration', 'MismatchSenderId'].includes(String(error));
    return { ok: false, transient: !invalid, reason: String(error || response.status) };
  }

  return { ok: false, transient: true, reason: 'push_not_configured' };
}

/** Transport réellement disponible pour l'envoi serveur Firebase. */
function firebaseTransport(): string {
  if (fcmServiceAccount()) return 'fcm_http_v1';
  if (String(Deno.env.get('FCM_SERVER_KEY') || '').trim()) return 'fcm_legacy';
  return 'not_configured';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      return json({ error: 'server_not_configured' }, 500);
    }

    let payload: Record<string, unknown> = {};
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }

    const action = String(payload.action || 'notify');
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    let publicKey = '';
    let privateKey = '';
    const { data: cfg } = await admin
      .from('push_config')
      .select('vapid_public_key, vapid_private_key')
      .eq('id', 1)
      .maybeSingle();

    if (cfg?.vapid_public_key && cfg?.vapid_private_key) {
      publicKey = String(cfg.vapid_public_key);
      privateKey = String(cfg.vapid_private_key);
    } else {
      const keys = webpush.generateVAPIDKeys();
      publicKey = keys.publicKey;
      privateKey = keys.privateKey;
      await admin.from('push_config').upsert({
        id: 1,
        vapid_public_key: publicKey,
        vapid_private_key: privateKey,
        updated_at: new Date().toISOString(),
      });
    }

    if (action === 'get-key') return json({ publicKey });

    // ── État de Firebase Cloud Messaging (clé serveur, appareils, outbox) ──
    // Sert au tableau de bord SuperAdmin : confirme si l'envoi réel est
    // possible, sans jamais exposer la clé privée.
    if (action === 'firebase-status') {
      const transport = firebaseTransport();
      const countOf = async (builder: unknown): Promise<number> => {
        try {
          const result = await (builder as PromiseLike<{ count: number | null }>);
          return result?.count ?? 0;
        } catch {
          return 0;
        }
      };
      const [enabled, total, android, ios, pending, sentCount, failed] = await Promise.all([
        countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true)),
        countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true })),
        countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true).eq('platform', 'android')),
        countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true).in('platform', ['ios', 'iOS'])),
        countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'pending')),
        countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'sent')),
        countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'failed')),
      ]);
      return json({
        configured: transport !== 'not_configured',
        transport,
        secret_name: 'FCM_SERVICE_ACCOUNT_JSON',
        legacy_secret_name: 'FCM_SERVER_KEY',
        devices: { enabled, total, android, ios },
        outbox: { pending, sent: sentCount, failed },
      });
    }

    // ── Vérification de la configuration OneSignal (envoi serveur) ──
    // Renvoie si l'App ID et la clé REST sont présents, si OneSignal est
    // activé, et si la clé est acceptée par l'API OneSignal. Utilisé par le
    // bouton « Tester la clé » du SuperAdmin (Paramètres → IA).
    if (action === 'onesignal-status') {
      const { data: z } = await admin
        .from('zifek')
        .select('onesignal_enabled, onesignal_app_id, onesignal_rest_api_key')
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      const appId = z?.onesignal_app_id ? String(z.onesignal_app_id).trim() : '';
      const key = z?.onesignal_rest_api_key ? String(z.onesignal_rest_api_key).trim() : '';
      const enabled = !!z?.onesignal_enabled;
      if (!appId) return json({ ok: true, enabled, configured: false, valid: false, reason: 'no_app_id' });
      if (!key) return json({ ok: true, enabled, configured: false, valid: false, reason: 'no_rest_key' });
      let valid = false;
      let reason = 'unknown';
      try {
        const res = await fetch(
          `https://api.onesignal.com/notifications?app_id=${encodeURIComponent(appId)}&limit=1`,
          { headers: { Authorization: `Key ${key}` } },
        );
        valid = res.ok;
        reason = res.ok ? 'valid' : `http_${res.status}`;
      } catch {
        reason = 'network_error';
      }
      return json({ ok: true, enabled, configured: true, valid, reason });
    }

    // ── Annonce « live ZCall » à TOUS les abonnés ──
    // Envoyée quand un hôte démarre une diffusion en direct. Best-effort :
    // on diffuse vers le Web Push natif (tous les abonnements) ET OneSignal
    // (segment des abonnés), sans jamais faire échouer l'appel.
    if (action === 'broadcast-live') {
      const title = payload.title ? String(payload.title) : 'Live ZCall';
      const bodyMsg = payload.body ? String(payload.body) : 'Une diffusion vient de commencer.';
      const url = payload.url ? String(payload.url) : '';
      const tag = payload.tag ? String(payload.tag) : 'zcall-live';

      let icon: string | undefined;
      try {
        const { data: z } = await admin.from('zifek').select('pwa_logo, lienimg').limit(1).maybeSingle();
        icon = (z?.pwa_logo || z?.lienimg) || undefined;
      } catch { /* optionnel */ }

      const { data: subs } = await admin
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth');
      const list = subs || [];
      let sent = 0;
      const deadIds: number[] = [];
      for (const s of list) {
        try {
          const subscription = {
            endpoint: String(s.endpoint),
            keys: { p256dh: String(s.p256dh), auth: String(s.auth) },
          };
          await webpush.sendNotification(
            subscription as unknown as Parameters<typeof webpush.sendNotification>[0],
            JSON.stringify({ title, body: bodyMsg, tag, url: url || undefined, icon }),
          );
          sent += 1;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) deadIds.push(Number(s.id));
        }
      }
      if (deadIds.length > 0) await admin.from('push_subscriptions').delete().in('id', deadIds);

      let oneSignalSent = 0;
      try {
        const { data: z } = await admin
          .from('zifek')
          .select('onesignal_enabled, onesignal_app_id, onesignal_rest_api_key')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle();
        const osAppId = z?.onesignal_app_id ? String(z.onesignal_app_id) : '';
        const osKey = z?.onesignal_rest_api_key ? String(z.onesignal_rest_api_key) : '';
        if (z?.onesignal_enabled && osAppId && osKey) {
          const osRes = await fetch('https://api.onesignal.com/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Key ${osKey}` },
            body: JSON.stringify({
              app_id: osAppId,
              included_segments: ['Subscribed Users'],
              headings: { en: title, fr: title },
              contents: { en: bodyMsg, fr: bodyMsg },
              ...(url ? { url } : {}),
              ...(icon ? { chrome_web_icon: icon } : {}),
              ...(tag ? { collapse_id: tag } : {}),
            }),
          });
          if (osRes.ok) oneSignalSent = 1;
        }
      } catch { /* best-effort */ }

      return json({ ok: true, sent, total: list.length, oneSignalSent });
    }

    // ── Message de diffusion d'un commerce à SES abonnés ──
    // Les visiteurs qui ont installé l'application du site reçoivent la
    // notification avec le logo et le nom du commerce (branding du site).
    if (action === 'tenant-broadcast') {
      const merchantId = Number(payload.merchantId);
      if (!Number.isFinite(merchantId) || merchantId <= 0) {
        return json({ error: 'merchant_required' }, 400);
      }
      const title = String(payload.title || '').trim();
      const bodyMsg = String(payload.body || '').trim();
      if (!title || !bodyMsg) return json({ error: 'empty' }, 400);

      webpush.setVapidDetails('mailto:noreply@zifek.fr', publicKey, privateKey);

      let icon: string | undefined;
      try {
        const { data: settingsRow } = await admin
          .from('merchant_pwa_settings')
          .select('logo_url')
          .eq('user_id', merchantId)
          .maybeSingle();
        icon = settingsRow?.logo_url || undefined;
      } catch { /* logo optionnel */ }

      const rawUrl = payload.url ? String(payload.url) : '/';
      const base = resolveBaseUrl(payload, req);
      const url = rawUrl.startsWith('http')
        ? rawUrl
        : `${base}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;

      const { data: tenantSubs } = await admin
        .from('merchant_pwa_subscribers')
        .select('id, endpoint, p256dh, auth')
        .eq('merchant_id', merchantId);

      const list = tenantSubs || [];
      let sent = 0;
      const deadIds: number[] = [];

      for (const s of list) {
        try {
          const subscription = {
            endpoint: String(s.endpoint),
            keys: { p256dh: String(s.p256dh), auth: String(s.auth) },
          };
          await webpush.sendNotification(
            subscription as unknown as Parameters<typeof webpush.sendNotification>[0],
            JSON.stringify({ title, body: bodyMsg, url, icon }),
          );
          sent += 1;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) deadIds.push(Number(s.id));
        }
      }

      if (deadIds.length > 0) {
        await admin.from('merchant_pwa_subscribers').delete().in('id', deadIds);
      }

      try {
        await admin.from('merchant_pwa_broadcasts').insert({
          merchant_id: merchantId,
          title,
          body: bodyMsg,
          url,
          recipients: sent,
        });
      } catch { /* historique best-effort */ }

      return json({ ok: true, sent, total: list.length });
    }

    const userId = Number(payload.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return json({ sent: 0, reason: 'no_user' });
    }

    webpush.setVapidDetails('mailto:noreply@zifek.fr', publicKey, privateKey);

    let icon: string | undefined;
    try {
      const { data: z } = await admin
        .from('zifek')
        .select('pwa_logo, lienimg')
        .limit(1)
        .maybeSingle();
      icon = (z?.pwa_logo || z?.lienimg) || undefined;
    } catch {
      /* icône optionnelle */
    }

    let title = payload.title ? String(payload.title) : '';
    let bodyMsg = payload.body ? String(payload.body) : '';
    let tag = payload.tag ? String(payload.tag) : '';
    let type = payload.type ? String(payload.type) : '';
    let publicationId = Number(payload.publicationId) || 0;
    let rawUrl = payload.url ? String(payload.url) : '';

    if (!title || !bodyMsg || !rawUrl) {
      const { data: rows } = await admin
        .from('notifications')
        .select('id, type, message, publication_id')
        .eq('user_id', userId)
        .eq('is_read', 0)
        .order('id', { ascending: false })
        .limit(1);
      const latest = rows?.[0];
      if (latest) {
        title = title || notifTitle(latest.type as string | null);
        bodyMsg = bodyMsg || String(latest.message || '');
        tag = tag || `zifek-${latest.id}`;
        type = type || String(latest.type || '');
        publicationId = publicationId || Number(latest.publication_id) || 0;
      }
    }
    if (!title && !bodyMsg) return json({ sent: 0, reason: 'empty' });

    // URL absolue de la cible : celle fournie, sinon déduite du type de
    // notification (commande → /dashboard/orders, message → /dashboard/messages…).
    let url: string | undefined;
    if (rawUrl) {
      url = rawUrl.startsWith('http') ? rawUrl : `${resolveBaseUrl(payload, req)}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
    } else {
      const path = notifPath(type, publicationId);
      const base = resolveBaseUrl(payload, req);
      url = base ? `${base}${path}` : path;
    }

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId);

    const list = subs || [];
    let sent = 0;
    const deadIds: number[] = [];

    for (const s of list) {
      try {
        const subscription = {
          endpoint: String(s.endpoint),
          keys: { p256dh: String(s.p256dh), auth: String(s.auth) },
        };
        await webpush.sendNotification(
          subscription as unknown as Parameters<typeof webpush.sendNotification>[0],
          JSON.stringify({ title, body: bodyMsg, tag, url, icon }),
        );
        sent += 1;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) deadIds.push(Number(s.id));
      }
    }

    if (deadIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', deadIds);
    }

    // ── Application mobile (FCM) ──
    // Les appareils sont enregistrés par l'app via
    // `POST ?route=me/push/devices` de la passerelle mobile. On leur pousse
    // la MÊME alerte que la cloche du site : commande, message, réservation,
    // stock… `native:false` permet à la passerelle de garder son outbox
    // (déduplication et réessais) pour ses propres événements.
    let fcmSent = 0;
    let fcmDisabled = 0;
    let fcmReason = 'skipped';
    if (payload.native !== false) {
      fcmReason = firebaseTransport() === 'not_configured' ? 'push_not_configured' : 'no_device';
      try {
        const { data: devices } = await admin
          .from('zifek_mobile_push_devices')
          .select('device_id, token_ciphertext')
          .eq('account_id', userId)
          .eq('enabled', true)
          .limit(20);
        for (const device of devices || []) {
          // eslint-disable-next-line no-await-in-loop
          const token = await decryptPushToken(device.token_ciphertext);
          if (!token) {
            await admin
              .from('zifek_mobile_push_devices')
              .update({ enabled: false, updated_at: new Date().toISOString() })
              .eq('device_id', device.device_id);
            fcmDisabled += 1;
            continue;
          }
          // eslint-disable-next-line no-await-in-loop
          const result = await sendFcmMessage(token, {
            title,
            body: bodyMsg,
            type,
            notificationId: publicationId,
            url,
            tag,
          });
          if (result.ok) {
            fcmSent += 1;
            continue;
          }
          fcmReason = result.reason;
          if (!result.transient) {
            await admin
              .from('zifek_mobile_push_devices')
              .update({ enabled: false, updated_at: new Date().toISOString() })
              .eq('device_id', device.device_id);
            fcmDisabled += 1;
          }
        }
        if (fcmSent > 0) fcmReason = 'sent';
      } catch (e) {
        fcmReason = 'error';
        console.error('[send-push] fcm', e);
      }
    }

    // ── OneSignal (si activé côté SuperAdmin) ──
    // Le client s'enregistre auprès de OneSignal via OneSignal.login(userId) :
    // on cible donc l'utilisateur par son `external_id`. C'est CE chemin qui
    // fait arriver les notifications (messages privés, commandes, réservations,
    // formulaires…) sur le téléphone même application fermée, en complément du
    // Web Push natif. Best-effort : n'échoue jamais l'envoi global.
    let oneSignalSent = 0;
    let oneSignalReason = 'disabled';
    try {
      const { data: z } = await admin
        .from('zifek')
        .select('onesignal_enabled, onesignal_app_id, onesignal_rest_api_key')
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      const osAppId = z?.onesignal_app_id ? String(z.onesignal_app_id) : '';
      const osKey = z?.onesignal_rest_api_key ? String(z.onesignal_rest_api_key) : '';
      if (z?.onesignal_enabled && osAppId && osKey) {
        const osRes = await fetch('https://api.onesignal.com/notifications', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Key ${osKey}`,
          },
          body: JSON.stringify({
            app_id: osAppId,
            include_aliases: { external_id: [String(userId)] },
            target_channel: 'push',
            headings: { en: title },
            contents: { en: bodyMsg },
            ...(tag ? { collapse_id: tag } : {}),
            ...(url ? { url } : {}),
            ...(icon ? { chrome_web_icon: icon } : {}),
          }),
        });
        if (osRes.ok) {
          oneSignalSent = 1;
          oneSignalReason = 'sent';
        } else {
          oneSignalReason = `http_${osRes.status}`;
        }
      }
    } catch (e) {
      oneSignalReason = `error`;
      console.error('[send-push] onesignal', e);
    }

    return json({ sent, total: list.length, oneSignalSent, oneSignalReason, fcmSent, fcmDisabled, fcmReason });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
