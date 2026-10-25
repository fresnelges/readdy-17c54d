import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';
import { normalizeCurrency } from '@/lib/currency';
import {
  PROPERTY_TYPES, categoryMeta, orderedCategories,
  type HebergementProperty, type HebergementCategory,
} from '@/lib/hebergement';

interface HebergementSearchTagProps {
  limit?: number;
}

interface MediaRow { property_id: number | null; url: string; type: string; is_cover: boolean; sort_order: number }

/**
 * Balise {{hebergement_search}} — barre de recherche d'hébergements avec
 * filtres de type (hôtel, riad, villa, appartement…) + résultats filtrés
 * côté navigateur. 100 % données réelles du marchand du sous-domaine.
 */
export default function HebergementSearchTag({ limit }: HebergementSearchTagProps) {
  const { tenant, isTenant } = useTenant();
  const merchantId = tenant?.id ?? null;
  const currency = normalizeCurrency(tenant?.monaie || 'MAD');

  const [properties, setProperties] = useState<HebergementProperty[]>([]);
  const [categories, setCategories] = useState<HebergementCategory[]>([]);
  const [covers, setCovers] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [guests, setGuests] = useState('');

  useEffect(() => {
    if (!isTenant || !merchantId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [propRes, mediaRes, catRes] = await Promise.all([
          supabase
            .from('hebergement_properties')
            .select('*')
            .eq('merchant_id', merchantId)
            .eq('published', true)
            .eq('status', 'active')
            .order('created_at', { ascending: false }),
          supabase
            .from('hebergement_media')
            .select('property_id, url, type, is_cover, sort_order')
            .eq('merchant_id', merchantId)
            .order('sort_order', { ascending: true }),
          supabase.from('typehebergement').select('*').order('sort_order', { ascending: true }),
        ]);
        if (cancelled) return;
        setProperties(((propRes.data || []) as HebergementProperty[]));
        const map: Record<number, string> = {};
        for (const m of (mediaRes.data || []) as MediaRow[]) {
          if (m.property_id == null || m.type === 'video') continue;
          if (!map[m.property_id] || m.is_cover) map[m.property_id] = m.url;
        }
        setCovers(map);
        setCategories(
          ((catRes.data || []) as HebergementCategory[]).filter(
            (c) => c.idcommerce == null || Number(c.idcommerce) === Number(merchantId),
          ),
        );
      } catch {
        /* bloc silencieux : on n'affiche pas d'erreur technique sur le site public */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isTenant, merchantId]);

  const typeOptions = useMemo(() => {
    if (categories.length > 0) {
      return orderedCategories(categories).map(({ cat }) => ({
        value: cat.slug,
        label: cat.nom,
        icon: cat.icon || 'ri-building-4-line',
      }));
    }
    return PROPERTY_TYPES.map((t) => ({ value: t.value, label: t.label, icon: t.icon }));
  }, [categories]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const g = parseInt(guests, 10) || 0;
    const list = properties.filter((p) => {
      if (type && p.type !== type) return false;
      if (g > 0 && (p.capacity || 0) < g) return false;
      if (q) {
        const hay = [p.name, p.city, p.region, p.country, p.description].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return limit && limit > 0 ? list.slice(0, limit) : list;
  }, [properties, query, type, guests, limit]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-14">
        <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
      </div>
    );
  }

  if (properties.length === 0) return null;

  return (
    <section className="w-full px-4 md:px-6 py-10">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-7">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-50 text-secondary-700 text-xs font-medium mb-3">
            <i className="ri-search-eye-line"></i>Recherche
          </span>
          <h2 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">Trouvez votre hébergement</h2>
          <p className="text-sm text-foreground-500 mt-2 max-w-xl mx-auto">
            Hôtels, riads, villas, appartements, maisons d&apos;hôtes — disponibilités en temps réel.
          </p>
        </div>

        {/* Barre de recherche */}
        <div className="bg-background-50 border border-background-200/70 rounded-xl p-3 md:p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-foreground-500 mb-1">Où ? (ville, nom…)</label>
              <div className="relative">
                <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Hôtel, riad, Marrakech…"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground-500 mb-1">Type d&apos;hébergement</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                <option value="">Tous les types</option>
                {typeOptions.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-foreground-500 mb-1">Voyageurs</label>
              <input
                type="number"
                min={1}
                value={guests}
                onChange={(e) => setGuests(e.target.value)}
                placeholder="2"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
              />
            </div>
          </div>

          {typeOptions.length > 0 && (
            <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setType('')}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  type === '' ? 'bg-primary-500 text-background-50 border-primary-500' : 'bg-background-50 text-foreground-600 border-background-200/70 hover:bg-background-100'
                }`}
              >
                Tous
              </button>
              {typeOptions.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                    type === t.value ? 'bg-primary-500 text-background-50 border-primary-500' : 'bg-background-50 text-foreground-600 border-background-200/70 hover:bg-background-100'
                  }`}
                >
                  <i className={t.icon}></i>{t.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between mt-3 gap-3 flex-wrap">
            <span className="text-xs text-foreground-500">{visible.length} hébergement(s) trouvé(s)</span>
            <Link to="/hebergements" className="text-xs font-medium text-primary-600 hover:text-primary-700 no-underline whitespace-nowrap flex items-center gap-1">
              Voir tout <i className="ri-arrow-right-s-line"></i>
            </Link>
          </div>
        </div>

        {/* Résultats */}
        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="w-14 h-14 rounded-full bg-background-100 flex items-center justify-center mb-3">
              <i className="ri-hotel-line text-2xl text-foreground-400"></i>
            </div>
            <p className="text-sm font-semibold text-foreground-800">Aucun hébergement ne correspond</p>
            <p className="text-xs text-foreground-500 mt-1">Essayez un autre type ou une autre ville.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
            {visible.map((p) => {
              const meta = categoryMeta(categories, p.type);
              const cover = covers[p.id] || p.cover_image || '';
              const price = Number(p.price) || 0;
              return (
                <Link
                  key={p.id}
                  to={`/hebergement/${p.id}`}
                  className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-all duration-200 group no-underline flex flex-col"
                >
                  <div className="relative h-52 bg-background-100 overflow-hidden">
                    {cover ? (
                      <img src={cover} alt={p.name} title={`${p.name} — ${meta.label}`} className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-foreground-300">
                        <i className="ri-image-line text-4xl"></i>
                      </div>
                    )}
                    <span className="absolute top-3 left-3 px-2 py-0.5 rounded-full text-[11px] font-medium bg-background-50/90 text-foreground-700 backdrop-blur-sm flex items-center gap-1">
                      <i className={meta.icon}></i>{meta.label}
                    </span>
                  </div>
                  <div className="p-4 flex flex-col flex-1">
                    <h3 className="text-sm font-semibold text-foreground-900 line-clamp-1 group-hover:text-primary-600 transition-colors">{p.name}</h3>
                    <p className="text-xs text-foreground-500 mt-1 truncate">
                      <i className="ri-map-pin-line mr-1"></i>
                      {[p.city, p.country].filter(Boolean).join(', ') || 'Localisation non renseignée'}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-3 text-[11px] text-foreground-600">
                      <span className="px-2 py-0.5 rounded-full bg-background-100 flex items-center gap-1"><i className="ri-user-line"></i>{p.capacity}</span>
                      <span className="px-2 py-0.5 rounded-full bg-background-100 flex items-center gap-1"><i className="ri-hotel-bed-line"></i>{p.bed_count}</span>
                    </div>
                    <div className="mt-auto pt-4 flex items-end justify-between">
                      <div className="text-base font-bold font-heading text-primary-600">
                        {price.toLocaleString()} <span className="text-xs font-normal text-foreground-400">{currency} / nuit</span>
                      </div>
                      <span className="text-[10px] text-foreground-400">Réserver</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}