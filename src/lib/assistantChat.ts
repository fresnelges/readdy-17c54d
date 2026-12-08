import { supabase } from '@/lib/supabase';
import type { AssistantDocument } from '@/pages/dashboard/apps/mon-assistant/types';

// ─────────────────────────────────────────────────────────────
// assistantChat — appels et historique de l'assistant marchand.
//
// Regroupe :
//  • l'appel de l'edge function `mon-assistant` avec une extraction
//    HONNÊTE du message d'erreur (fini le « Edge Function returned a
//    non-2xx status code » sans explication) ;
//  • le chargement de l'historique enregistré (table monassistantshop),
//    partagé par la page complète ET le dock flottant, pour que les
//    conversations survivent au rechargement de la page.
// ─────────────────────────────────────────────────────────────

export interface AssistantReply {
  reply: string;
  invoice?: AssistantDocument;
  article?: { id: number | null; title: string; slug: string; status: string };
  /** Fiche (produit, service ou annonce) créée par l'assistant. */
  catalog?: CatalogCreated;
  /** Plusieurs fiches créées d'un coup (plusieurs articles sur une photo). */
  catalogs?: CatalogCreated[];
}

/** Fiche créée depuis une photo ou un texte par l'assistant. */
export interface CatalogCreated {
  kind: string;
  id: number;
  title: string;
  link: string;
  /** Lien direct vers l'écran d'édition de la fiche. */
  editLink?: string;
  price?: number | null;
  currency?: string;
}

export type CatalogKind = 'product' | 'service' | 'annonce';

interface RawPayload {
  reply?: string;
  error?: string;
  invoice?: { id?: number; number?: string; docType?: string } | null;
  article?: { id?: number | null; title?: string; slug?: string; status?: string } | null;
}

/** Extrait le message d'erreur réel renvoyé par l'edge function. */
async function extractError(fnError: unknown): Promise<string> {
  const err = fnError as { message?: string; context?: Response } | null;
  let message = err?.message || "Impossible de contacter l'assistant";
  if (message.includes('non-2xx')) {
    message = "L'assistant n'a pas pu répondre. Reformulez votre demande dans un instant.";
  }
  try {
    const ctx = err?.context;
    if (ctx && typeof ctx.clone === 'function') {
      const res = ctx.clone();
      const text = await res.text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { error?: string; message?: string };
          const real = parsed?.error || parsed?.message;
          if (real) message = real;
        } catch {
          if (text.length < 240 && !text.includes('<')) message = text;
        }
      }
    }
  } catch {
    /* message générique conservé */
  }
  return message;
}

/** Appelle l'assistant et renvoie la réponse (ou lève une erreur lisible). */
export async function invokeAssistant(body: Record<string, unknown>): Promise<AssistantReply> {
  const { data, error: fnError } = await supabase.functions.invoke('mon-assistant', { body });
  if (fnError) throw new Error(await extractError(fnError));

  const payload = (data || null) as RawPayload | null;
  const reply = payload?.reply;
  if (!reply) throw new Error(payload?.error || "Réponse vide de l'assistant");

  const created = payload?.invoice;
  const invoice = created && created.id && created.number
    ? {
        id: Number(created.id),
        number: String(created.number),
        docType: created.docType === 'quote' ? ('quote' as const) : ('invoice' as const),
      }
    : undefined;

  const art = payload?.article;
  const article = art && art.title
    ? {
        id: art.id ?? null,
        title: String(art.title),
        slug: String(art.slug || ''),
        status: String(art.status || 'published'),
      }
    : undefined;

  return { reply: String(reply), invoice, article };
}

export interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  date: string;
  /** Note vocale enregistrée avec le message (URL persistante). */
  audio?: { url: string; duration: number };
}

/**
 * Devine le type de fiche visé par la demande du commerçant.
 * « auto » laisse l'IA décider à partir de la photo et du texte.
 */
export function detectCatalogKind(text: string): CatalogKind | 'auto' {
  const t = (text || '').toLowerCase();
  if (/(annonce|petite annonce|marketplace)/.test(t)) return 'annonce';
  if (/(service|prestation|formation|coaching|soin|consultation)/.test(t)) return 'service';
  if (/(produit|article|stock|boutique|marchandise|article de vente)/.test(t)) return 'product';
  return 'auto';
}

/**
 * Vrai quand le commerçant demande d'AJOUTER quelque chose à son catalogue.
 * Un article de blog est explicitement exclu (il a son propre parcours).
 */
export function isCatalogCreateRequest(text: string): boolean {
  const t = (text || '').toLowerCase();
  if (/(blog|r[eé]dige|ecris|[eé]cris|r[eé]sum[eé])/.test(t)) return false;
  const verb = /(ajout|ajoute|ajouter|cr[eé]e|cr[eé]er|publie|publier|mets|mettre|met |enregistre|enregistrer|commercialise|ajoute[rz]?)/.test(t);
  const noun = /(produit|article|service|prestation|annonce|offre|catalogue|boutique|marchandise)/.test(t);
  return verb && noun;
}

/**
 * Ajoute une fiche au catalogue (produit / service / annonce) à partir de
 * photos et/ou d'une demande écrite. L'IA analyse les images, rédige le
 * titre, la description et le prix, puis enregistre la fiche.
 */
export async function createCatalogItem(body: {
  userId: number;
  message: string;
  images?: string[];
  inlineImages?: string[];
  kind?: CatalogKind | 'auto';
  /** Produit existant à transformer en annonce (aucune nouvelle photo). */
  sourceProductId?: number;
  sourceProductName?: string;
  /** Autorise plusieurs fiches quand la photo montre plusieurs articles. */
  allowMultiple?: boolean;
}): Promise<AssistantReply> {
  const { data, error } = await supabase.functions.invoke('zifek-catalog-create', { body });
  if (error) throw new Error(await extractError(error));
  const payload = (data || null) as
    | { reply?: string; error?: string; catalog?: CatalogCreated; catalogs?: CatalogCreated[] }
    | null;
  if (payload?.error) throw new Error(payload.error);
  if (!payload?.reply) throw new Error(payload?.error || "Réponse vide de l'assistant");

  const catalogs = Array.isArray(payload.catalogs)
    ? payload.catalogs.filter((c) => c && typeof c === 'object')
    : payload.catalog
      ? [payload.catalog]
      : [];

  return {
    reply: String(payload.reply),
    catalog: catalogs[0],
    catalogs: catalogs.length > 0 ? catalogs : undefined,
  };
}

/** Historique enregistré (ordre chronologique), prêt à afficher. */
export async function loadAssistantHistory(userId: number, limit = 200): Promise<StoredMessage[]> {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return [];
  try {
    const { data, error } = await supabase
      .from('monassistantshop')
      .select('messageshop, reponseai, date, audio_url, audio_duration')
      .eq('iduser', uid)
      .order('date', { ascending: true })
      .limit(limit);
    if (error) throw error;

    const messages: StoredMessage[] = [];
    for (const row of data || []) {
      const question = String(row.messageshop ?? '').trim();
      const answer = String(row.reponseai ?? '').trim();
      const date = String(row.date ?? '');
      const audioUrl = String(row.audio_url ?? '').trim();
      const audio = audioUrl
        ? { url: audioUrl, duration: Number(row.audio_duration) || 0 }
        : undefined;
      if (question) messages.push({ role: 'user', content: question, date, audio });
      if (answer) messages.push({ role: 'assistant', content: answer, date });
    }
    return messages;
  } catch {
    return [];
  }
}

/** Écran d'édition d'une fiche créée par l'assistant. */
export function catalogEditLink(kind: string, id: number, fallback?: string): string {
  if (!id) return fallback || '/dashboard/products';
  if (kind === 'service') return `/dashboard/services/${id}/edit`;
  if (kind === 'annonce') return '/dashboard/marketplace';
  return `/dashboard/products/${id}/edit`;
}

/** Produit du catalogue proposé pour créer une annonce sans nouvelle photo. */
export interface AssistantProductOption {
  id: number;
  name: string;
  price: number | null;
  currency: string;
  image: string;
}

function firstImage(media: unknown): string {
  if (Array.isArray(media)) {
    for (const m of media) {
      if (typeof m === 'string' && m.trim()) return m.trim();
      if (m && typeof m === 'object') {
        const url = String((m as { url?: string }).url || '').trim();
        if (url) return url;
      }
    }
  }
  return '';
}

/** Charge les produits du commerce pour créer une annonce à partir d'une fiche existante. */
export async function listAssistantProducts(userId: number, limit = 120): Promise<AssistantProductOption[]> {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return [];
  const read = async (column: 'owner' | 'idcommerce') => {
    const { data, error } = await supabase
      .from('product_items')
      .select('id, name, price, currency, media')
      .eq(column, uid)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []) as Array<{ id: number; name: string; price: number | null; currency: string | null; media: unknown }>;
  };
  try {
    let rows = await read('owner');
    if (rows.length === 0) rows = await read('idcommerce');
    return rows
      .filter((r) => String(r.name || '').trim().length > 0)
      .map((r) => ({
        id: Number(r.id),
        name: String(r.name).trim(),
        price: r.price == null ? null : Number(r.price),
        currency: String(r.currency || '').trim(),
        image: firstImage(r.media),
      }));
  } catch {
    return [];
  }
}