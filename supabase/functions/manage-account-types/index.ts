// ─────────────────────────────────────────────────────────────
// ZIFEK — SuperAdmin : gestion des types de compte (table typecompte)
// Actions : list | create | update
// Réservé au super administrateur (typecompte 0 ou 1).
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

    const action = String(body.action || 'list');

    if (action === 'list') {
      const { data, error } = await admin.from('typecompte').select('*').order('id', { ascending: true });
      if (error) throw new Error(error.message);
      return jsonResponse({ types: data || [] });
    }

    if (action === 'toggle') {
      const id = Number(body.id);
      if (!Number.isFinite(id)) return jsonResponse({ error: 'Identifiant manquant.' }, 400);
      const actif = body.actif === true || body.actif === 1 || body.actif === '1';
      const { data, error } = await admin
        .from('typecompte')
        .update({ actif })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, type: data });
    }

    const nom = String(body.nom || '').trim();
    if (!nom) return jsonResponse({ error: 'Le nom est obligatoire.' }, 400);

    const payload = {
      nom,
      statustypecompte: Number(body.statustypecompte) === 1 ? 1 : 0,
      page: String(body.page || ''),
      image: String(body.image || ''),
      ordre: Number.isFinite(Number(body.ordre)) ? Number(body.ordre) : 0,
      actif: body.actif === undefined ? true : (body.actif === true || body.actif === 1 || body.actif === '1'),
      capacites: body.capacites === undefined || body.capacites === null ? null : String(body.capacites || ''),
      // Sous-types : rattachement au type de compte parent (null = type principal).
      parent_id:
        Number.isFinite(Number(body.parent_id)) && Number(body.parent_id) > 0
          ? Number(body.parent_id)
          : null,
    };

    if (action === 'create') {
      const { data, error } = await admin.from('typecompte').insert(payload).select('*').maybeSingle();
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, type: data });
    }

    if (action === 'update') {
      const id = Number(body.id);
      if (!Number.isFinite(id)) return jsonResponse({ error: 'Identifiant manquant.' }, 400);
      const { data, error } = await admin.from('typecompte').update(payload).eq('id', id).select('*').maybeSingle();
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, type: data });
    }

    return jsonResponse({ error: 'Action inconnue.' }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[manage-account-types]', message);
    return jsonResponse({ error: message }, 500);
  }
});
