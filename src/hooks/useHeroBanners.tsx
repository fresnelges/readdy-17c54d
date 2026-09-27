import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  HERO_ZONE,
  mapHeroBannerRow,
  type HeroBanner,
  type HeroBannerInput,
} from '@/lib/heroBanners';

const TABLE = 'accueil_bannieres';

interface UseHeroBannersResult {
  banners: HeroBanner[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (input: HeroBannerInput) => Promise<void>;
  update: (id: number, input: HeroBannerInput) => Promise<void>;
  remove: (id: number) => Promise<void>;
  move: (id: number, direction: 'up' | 'down') => Promise<void>;
}

/**
 * Gère les bannières hero d'une boutique (table `accueil_bannieres`, zone "hero").
 * `merchantId` = idcommerce du marchand (isolation multi-tenant stricte).
 */
export function useHeroBanners(merchantId: number | null): UseHeroBannersResult {
  const [banners, setBanners] = useState<HeroBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!merchantId) {
      setBanners([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await supabase
        .from(TABLE)
        .select('*')
        .eq('idcommerce', merchantId)
        .eq('zone', HERO_ZONE)
        .order('ordre', { ascending: true })
        .order('id', { ascending: true });
      if (fetchError) throw fetchError;
      setBanners((data || []).map((row) => mapHeroBannerRow(row as Record<string, unknown>)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les bannières.');
      setBanners([]);
    } finally {
      setLoading(false);
    }
  }, [merchantId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const buildPayload = useCallback(
    (input: HeroBannerInput, order: number) => ({
      idcommerce: merchantId,
      zone: HERO_ZONE,
      titre: input.title.trim(),
      sous_titre: input.subtitle.trim(),
      description: input.description.trim(),
      bouton_texte: input.ctaLabel.trim(),
      bouton_lien: input.ctaUrl.trim(),
      image: input.image,
      ordre: order,
      statut: input.active ? 1 : 0,
    }),
    [merchantId],
  );

  const create = useCallback(
    async (input: HeroBannerInput) => {
      if (!merchantId) throw new Error('Marchand introuvable.');
      const nextOrder = banners.length > 0 ? Math.max(...banners.map((b) => b.order)) + 1 : 1;
      const { error: insertError } = await supabase.from(TABLE).insert(buildPayload(input, nextOrder));
      if (insertError) throw insertError;
      await refresh();
    },
    [merchantId, banners, buildPayload, refresh],
  );

  const update = useCallback(
    async (id: number, input: HeroBannerInput) => {
      const current = banners.find((b) => b.id === id);
      const { error: updateError } = await supabase
        .from(TABLE)
        .update(buildPayload(input, current ? current.order : 1))
        .eq('id', id);
      if (updateError) throw updateError;
      await refresh();
    },
    [banners, buildPayload, refresh],
  );

  const remove = useCallback(
    async (id: number) => {
      const { error: deleteError } = await supabase.from(TABLE).delete().eq('id', id);
      if (deleteError) throw deleteError;
      await refresh();
    },
    [refresh],
  );

  const move = useCallback(
    async (id: number, direction: 'up' | 'down') => {
      const index = banners.findIndex((b) => b.id === id);
      if (index < 0) return;
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= banners.length) return;
      const reordered = [...banners];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      setBanners(reordered);
      try {
        await Promise.all(
          reordered.map((b, i) =>
            supabase.from(TABLE).update({ ordre: i + 1 }).eq('id', b.id),
          ),
        );
      } finally {
        await refresh();
      }
    },
    [banners, refresh],
  );

  return { banners, loading, error, refresh, create, update, remove, move };
}