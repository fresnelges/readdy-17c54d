// ─────────────────────────────────────────────────────────────
// ZIFEK — SuperAdmin : menus de l'application mobile
//
// Le catalogue `zifek_navigation_items` et les autorisations
// `zifek_navigation_access` SONT la seule source de vérité pour
// l'application mobile. Cette fonction permet de les modifier en un
// clic depuis le SuperAdmin (activer / couper un lien pour un type de
// compte, masquer un lien partout, renommer, réordonner).
//
// Réservé au super administrateur (typecompte 0 ou 1), comme
// `manage-account-types`.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin: AnySupabase = createClient(supabaseUrl, serviceKey);

    let body: Record<string, unknown> = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
    } catch {
      body = {};
    }

    // ── Autorisation : super administrateur uniquement ──
    const userId = Number(body.user_id);
    const email = String(body.email || '');
    if (!Number.isFinite(userId)) return jsonResponse({ error: 'Non authentifie.' }, 401);

    const { data: caller } = await admin
      .from('users')
      .select('id,email,typecompte')
      .eq('id', userId)
      .maybeSingle();

    if (!caller || (caller.typecompte !== 0 && caller.typecompte !== 1)) {
      return jsonResponse({ error: 'Acces reserve au super administrateur.' }, 403);
    }
    if (email && caller.email && email.toLowerCase() !== String(caller.email).toLowerCase()) {
      return jsonResponse({ error: 'Acces refuse.' }, 403);
    }

    const action = str(body.action) || 'list';

    // ── Lecture complète : types, catalogue, autorisations ──
    if (action === 'list') {
      const [types, items, access] = await Promise.all([
        admin.from('typecompte').select('id, nom, capacites, page, parent_id').order('id', { ascending: true }),
        admin.from('zifek_navigation_items').select('*').order('sort_order', { ascending: true }),
        admin.from('zifek_navigation_access').select('typecompte_id, item_key, allowed'),
      ]);
      if (types.error) throw new Error(types.error.message);
      if (items.error) throw new Error(items.error.message);
      if (access.error) throw new Error(access.error.message);
      return jsonResponse({
        success: true,
        types: types.data || [],
        items: items.data || [],
        access: access.data || [],
        revision: (items.data || []).reduce((max: string, row: Record<string, unknown>) => {
          const value = String(row.updated_at || '');
          return value > max ? value : max;
        }, ''),
      });
    }

    // ── Activer / couper UN lien pour UN type de compte ──
    if (action === 'toggle_access') {
      const typecompteId = num(body.typecompte_id);
      const itemKey = str(body.item_key);
      if (typecompteId == null || !itemKey) {
        return jsonResponse({ error: 'typecompte_id et item_key sont obligatoires.' }, 400);
      }
      const allowed = body.allowed === true || body.allowed === 1 || body.allowed === '1';
      const { error } = await admin
        .from('zifek_navigation_access')
        .upsert(
          { typecompte_id: typecompteId, item_key: itemKey, allowed },
          { onConflict: 'typecompte_id,item_key' },
        );
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, typecompte_id: typecompteId, item_key: itemKey, allowed });
    }

    // ── Couper ou rétablir un lien pour TOUS les types ──
    if (action === 'toggle_item') {
      const itemKey = str(body.item_key);
      if (!itemKey) return jsonResponse({ error: 'item_key est obligatoire.' }, 400);
      const active = body.active === true || body.active === 1 || body.active === '1';
      const { data, error } = await admin
        .from('zifek_navigation_items')
        .update({ active, updated_at: new Date().toISOString() })
        .eq('item_key', itemKey)
        .select('item_key, active')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return jsonResponse({ error: 'Lien introuvable.' }, 404);
      return jsonResponse({ success: true, item: data });
    }

    // ── Modifier un lien (libellé, route, icône, section, ordre) ──
    if (action === 'update_item') {
      const itemKey = str(body.item_key);
      if (!itemKey) return jsonResponse({ error: 'item_key est obligatoire.' }, 400);

      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.label !== undefined) {
        const label = str(body.label);
        if (!label) return jsonResponse({ error: 'Le libellé ne peut pas être vide.' }, 400);
        patch.label = label;
      }
      if (body.route !== undefined) patch.route = str(body.route) || null;
      if (body.icon !== undefined) patch.icon = str(body.icon) || null;
      if (body.description !== undefined) patch.description = str(body.description) || null;
      if (body.group_key !== undefined) patch.group_key = str(body.group_key) || 'main';
      if (body.group_label !== undefined) patch.group_label = str(body.group_label) || 'Principal';
      if (body.sort_order !== undefined) patch.sort_order = num(body.sort_order) ?? 0;
      if (body.kind !== undefined) patch.kind = str(body.kind) || 'page';

      const { data, error } = await admin
        .from('zifek_navigation_items')
        .update(patch)
        .eq('item_key', itemKey)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return jsonResponse({ error: 'Lien introuvable.' }, 404);
      return jsonResponse({ success: true, item: data });
    }

    // ── Créer un nouveau lien dans le catalogue ──
    if (action === 'create_item') {
      const label = str(body.label);
      if (!label) return jsonResponse({ error: 'Le libellé est obligatoire.' }, 400);
      const kind = str(body.kind) || 'page';
      if (!['page', 'app', 'link'].includes(kind)) {
        return jsonResponse({ error: 'kind doit valoir page, app ou link.' }, 400);
      }
      const base = str(body.item_key) || slugify(label);
      const itemKey = base || `lien-${Date.now()}`;

      const { data, error } = await admin
        .from('zifek_navigation_items')
        .insert({
          item_key: itemKey,
          label,
          description: str(body.description) || null,
          icon: str(body.icon) || 'ri-link',
          route: str(body.route) || null,
          group_key: str(body.group_key) || 'main',
          group_label: str(body.group_label) || 'Principal',
          kind,
          app_slug: str(body.app_slug) || null,
          app_source: str(body.app_source) || (kind === 'app' ? 'appstore' : null),
          sort_order: num(body.sort_order) ?? 500,
          active: body.active === false ? false : true,
        })
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);

      // Par défaut, le nouveau lien est accordé aux types transmis.
      const grantTo = Array.isArray(body.typecompte_ids) ? body.typecompte_ids : [];
      const grants = grantTo
        .map((id: unknown) => num(id))
        .filter((id: number | null): id is number => id != null && id > 0);
      if (grants.length > 0) {
        await admin.from('zifek_navigation_access').upsert(
          grants.map((typecompteId) => ({ typecompte_id: typecompteId, item_key: itemKey, allowed: true })),
          { onConflict: 'typecompte_id,item_key' },
        );
      }
      return jsonResponse({ success: true, item: data });
    }

    // ── Supprimer un lien (et toutes ses autorisations) ──
    if (action === 'delete_item') {
      const itemKey = str(body.item_key);
      if (!itemKey) return jsonResponse({ error: 'item_key est obligatoire.' }, 400);
      await admin.from('zifek_navigation_access').delete().eq('item_key', itemKey);
      const { error } = await admin.from('zifek_navigation_items').delete().eq('item_key', itemKey);
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, item_key: itemKey });
    }

    return jsonResponse({ error: 'Action inconnue.' }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[zifek-nav-admin]', message);
    return jsonResponse({ error: message }, 500);
  }
});
