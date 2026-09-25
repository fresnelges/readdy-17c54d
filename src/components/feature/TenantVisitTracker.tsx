import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';

function sessionId(): string {
  try {
    let id = sessionStorage.getItem('zifek_sid');
    if (!id) {
      id = `s_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem('zifek_sid', id);
    }
    return id;
  } catch {
    return 'anon';
  }
}

/**
 * Enregistre une visite du site public d'un marchand.
 * Une seule ligne par session (visitesiteweb) pour éviter le spam,
 * et incrémente le compteur de la page d'atterrissage du site.
 */
export default function TenantVisitTracker() {
  const { tenant, isTenant } = useTenant();

  useEffect(() => {
    if (!isTenant || !tenant) return;
    const key = `zifek_visit_${tenant.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* stockage indisponible */ }

    const now = new Date().toISOString();
    // Écriture best-effort : ne bloque jamais l'affichage de la boutique.
    void supabase
      .from('visitesiteweb')
      .insert({
        boutique_nom: tenant.nomcommerce || tenant.name || '',
        subdomain: tenant.user_name || '',
        boutique_id: tenant.id,
        source: 'direct',
        visiteur: sessionId(),
        ip: null,
        date: now,
      })
      .then(() => {});

    void supabase
      .from('visitelandingpage')
      .insert({ ip: null, date: now })
      .then(() => {});
  }, [isTenant, tenant]);

  return null;
}

/**
 * Enregistre la vue d'un produit sur le site public du marchand.
 * Alimente « Produits les plus consultés » et « Visites produit ».
 */
export function ProductViewTracker() {
  const { id } = useParams<{ id: string }>();
  const { tenant, isTenant } = useTenant();

  useEffect(() => {
    if (!isTenant || !tenant || !id) return;
    const key = `zifek_pv_${tenant.id}_${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* stockage indisponible */ }

    const productId = parseInt(id, 10);
    if (Number.isNaN(productId)) return;

    (async () => {
      try {
        const { data: product } = await supabase
          .from('product_items')
          .select('name')
          .eq('id', productId)
          .maybeSingle();
        const name = product?.name || `Produit #${productId}`;
        const now = new Date();
        const dateOnly = now.toISOString().slice(0, 10);

        await supabase.from('zifekproductstats').insert({
          produit: name,
          ip: null,
          date: dateOnly,
          temps: now.toISOString(),
        });

        await supabase.from('visiteproduitsiteweb').insert({
          id_produit: productId,
          date: now.toISOString(),
          ip: null,
          type: 'produit',
          page: `/product/${productId}`,
          user_id: String(tenant.id),
          boutique: tenant.nomcommerce || tenant.name || '',
          boutique_id: tenant.id,
          source: 'direct',
          sessionid: sessionId(),
        });
      } catch {
        /* best-effort */
      }
    })();
  }, [isTenant, tenant, id]);

  return null;
}