import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// tenantPwa — application installable (PWA) propre à un commerce.
//
// Chaque boutique peut activer SON application : nom, logo, couleurs et
// notifications portent le branding du site. Les visiteurs qui installent
// l'application reçoivent ensuite les messages de diffusion du commerce.
//
// Table `merchant_pwa_settings`      : configuration (1 ligne par commerce)
// Table `merchant_pwa_subscribers`   : appareils abonnés aux notifications
// Table `merchant_pwa_broadcasts`    : historique des diffusions envoyées
// ─────────────────────────────────────────────────────────────

export interface TenantPwaSettings {
  enabled: boolean;
  appName: string;
  shortName: string;
  description: string;
  logoUrl: string;
  themeColor: string;
  backgroundColor: string;
  displayMode: string;
  noticesEnabled: boolean;
}

export const EMPTY_TENANT_PWA: TenantPwaSettings = {
  enabled: false,
  appName: '',
  shortName: '',
  description: '',
  logoUrl: '',
  themeColor: '#141414',
  backgroundColor: '#ffffff',
  displayMode: 'standalone',
  noticesEnabled: true,
};

const FALLBACK_ICON =
  'https://readdy.ai/api/search-image?query=Minimalist%20modern%20app%20icon%20with%20a%20simple%20shop%20symbol%20on%20warm%20neutral%20background%2C%20clean%20flat%20design%2C%20high%20contrast%2C%20centered%20composition&width=512&height=512&seq=tenant-pwa-icon-512&orientation=squarish';

interface SettingsRow {
  enabled: boolean | null;
  app_name: string | null;
  short_name: string | null;
  description: string | null;
  logo_url: string | null;
  theme_color: string | null;
  background_color: string | null;
  display_mode: string | null;
  notices_enabled: boolean | null;
}

function mapRow(row: SettingsRow | null): TenantPwaSettings {
  if (!row) return { ...EMPTY_TENANT_PWA };
  return {
    enabled: !!row.enabled,
    appName: row.app_name || '',
    shortName: row.short_name || '',
    description: row.description || '',
    logoUrl: row.logo_url || '',
    themeColor: row.theme_color || '#141414',
    backgroundColor: row.background_color || '#ffffff',
    displayMode: row.display_mode || 'standalone',
    noticesEnabled: row.notices_enabled !== false,
  };
}

export async function fetchTenantPwaSettings(merchantId: number): Promise<TenantPwaSettings> {
  if (!merchantId) return { ...EMPTY_TENANT_PWA };
  try {
    const { data, error } = await supabase
      .from('merchant_pwa_settings')
      .select('enabled, app_name, short_name, description, logo_url, theme_color, background_color, display_mode, notices_enabled')
      .eq('user_id', merchantId)
      .maybeSingle();
    if (error) return { ...EMPTY_TENANT_PWA };
    return mapRow((data as SettingsRow | null) || null);
  } catch {
    return { ...EMPTY_TENANT_PWA };
  }
}

export async function saveTenantPwaSettings(
  merchantId: number,
  settings: TenantPwaSettings,
): Promise<void> {
  if (!merchantId) throw new Error('Commerce introuvable.');
  const { error } = await supabase.from('merchant_pwa_settings').upsert(
    {
      user_id: merchantId,
      enabled: settings.enabled,
      app_name: settings.appName.trim(),
      short_name: settings.shortName.trim(),
      description: settings.description.trim(),
      logo_url: settings.logoUrl.trim(),
      theme_color: settings.themeColor,
      background_color: settings.backgroundColor,
      display_mode: settings.displayMode,
      notices_enabled: settings.noticesEnabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(error.message);
}

export interface TenantBroadcast {
  id: number;
  title: string;
  body: string;
  url: string | null;
  recipients: number;
  created_at: string;
}

export async function listTenantBroadcasts(merchantId: number, limit = 8): Promise<TenantBroadcast[]> {
  if (!merchantId) return [];
  try {
    const { data, error } = await supabase
      .from('merchant_pwa_broadcasts')
      .select('id, title, body, url, recipients, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return [];
    return (data || []) as TenantBroadcast[];
  } catch {
    return [];
  }
}

export interface BroadcastResult {
  sent: number;
  total: number;
}

/** Date lisible d'un envoi de diffusion. */
export function formatBroadcastDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Envoie un message de diffusion aux appareils ayant installé l'application. */
export async function sendTenantBroadcast(
  merchantId: number,
  payload: { title: string; body: string; url?: string },
): Promise<BroadcastResult> {
  if (!merchantId) throw new Error('Commerce introuvable.');
  const title = payload.title.trim();
  const body = payload.body.trim();
  if (!title) throw new Error('Le titre du message est obligatoire.');
  if (!body) throw new Error('Le texte du message est obligatoire.');

  const { data, error } = await supabase.functions.invoke('send-push', {
    body: {
      action: 'tenant-broadcast',
      merchantId,
      title,
      body,
      url: payload.url || '/',
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    },
  });
  if (error) throw new Error(error.message || 'Envoi impossible.');
  const result = (data || {}) as { sent?: number; total?: number; error?: string };
  if (result.error) throw new Error(result.error);
  return { sent: Number(result.sent || 0), total: Number(result.total || 0) };
}

export async function countTenantSubscribers(merchantId: number): Promise<number> {
  if (!merchantId) return 0;
  try {
    const { count, error } = await supabase
      .from('merchant_pwa_subscribers')
      .select('id', { count: 'exact', head: true })
      .eq('merchant_id', merchantId);
    if (error) return 0;
    return count || 0;
  } catch {
    return 0;
  }
}

/** Applique le manifeste et les couleurs du commerce à l'application installée. */
export function applyTenantManifest(settings: TenantPwaSettings, tenantName: string): void {
  if (typeof document === 'undefined') return;
  const logo = (settings.logoUrl || '').trim() || FALLBACK_ICON;
  const name = (settings.appName || tenantName || 'Ma boutique').trim();
  const shortName = (settings.shortName || name).slice(0, 12).trim();

  const manifest = {
    name,
    short_name: shortName,
    description: settings.description || `${name} — boutique en ligne`,
    lang: 'fr',
    dir: 'ltr',
    id: '/',
    start_url: '.',
    scope: '.',
    display: settings.displayMode || 'standalone',
    display_override: [settings.displayMode || 'standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: settings.backgroundColor || '#ffffff',
    theme_color: settings.themeColor || '#141414',
    categories: ['shopping', 'business'],
    icons: [
      { src: logo, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: logo, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: logo, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };

  try {
    const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
    const url = URL.createObjectURL(blob);
    let link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    link.href = url;

    const appleIcon = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
    if (appleIcon) appleIcon.href = logo;

    let themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (!themeMeta) {
      themeMeta = document.createElement('meta');
      themeMeta.name = 'theme-color';
      document.head.appendChild(themeMeta);
    }
    themeMeta.content = settings.themeColor || '#141414';

    let titleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]') as HTMLMetaElement | null;
    if (!titleMeta) {
      titleMeta = document.createElement('meta');
      titleMeta.name = 'apple-mobile-web-app-title';
      document.head.appendChild(titleMeta);
    }
    titleMeta.content = shortName;
  } catch {
    /* manifeste : best-effort */
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

/** Enregistre l'appareil du visiteur comme abonné aux alertes du commerce. */
export async function subscribeTenantPush(
  merchantId: number,
  userId: number | null,
): Promise<boolean> {
  if (!merchantId) return false;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return false;
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;

  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg?.pushManager) return false;

    const { data: keyData } = await supabase.functions.invoke('send-push', {
      body: { action: 'get-key' },
    });
    const publicKey = (keyData as { publicKey?: string } | null)?.publicKey;
    if (!publicKey) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const json = sub.toJSON();
    const endpoint = json.endpoint || sub.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!endpoint || !p256dh || !auth) return false;

    await supabase.from('merchant_pwa_subscribers').delete().eq('endpoint', endpoint);
    const { error } = await supabase.from('merchant_pwa_subscribers').insert({
      merchant_id: merchantId,
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      platform: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : '',
    });
    return !error;
  } catch {
    return false;
  }
}