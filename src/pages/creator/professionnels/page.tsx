import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { fetchProShops, saveCreatorCollaboration, type ProShop } from '@/lib/creator';
import { avatarOr } from '@/lib/defaultImages';

const TYPE_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'produits', label: 'Produits' },
  { key: 'services', label: 'Services' },
];

export default function CreatorProfessionalsPage() {
  const { user } = useAuth();
  const currency = user?.monaie || 'MAD';
  const [shops, setShops] = useState<ProShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [pitch, setPitch] = useState<{ shop: ProShop; message: string; busy: boolean } | null>(null);
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setShops(await fetchProShops(60));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les boutiques.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      const hasProducts = s.products.length > 0;
      const hasServices = s.services.length > 0;
      if (filter === 'produits' && !hasProducts) return false;
      if (filter === 'services' && !hasServices) return false;
      if (!q) return true;
      return [s.nomcommerce, s.user_name, s.Ville, s.Pays, s.description,
        ...s.products.map((p) => p.name), ...s.services.map((v) => v.titre)]
        .map((v) => String(v || '').toLowerCase())
        .some((v) => v.includes(q));
    });
  }, [shops, search, filter]);

  const sendPitch = async () => {
    if (!pitch || !user) return;
    if (!pitch.message.trim()) {
      setError('Écris un court message de présentation.');
      return;
    }
    setPitch({ ...pitch, busy: true });
    try {
      await saveCreatorCollaboration(user.id, {
        title: `Demande de collaboration — ${pitch.shop.nomcommerce || pitch.shop.user_name}`,
        shop_id: pitch.shop.id,
        shop_name: pitch.shop.nomcommerce || pitch.shop.user_name,
        description: pitch.message.trim(),
        amount: 0,
        currency,
        status: 'en_attente',
      });
      setPitch(null);
      setFeedback('Demande de collaboration enregistrée dans « Mes collaborations ».');
      window.setTimeout(() => setFeedback(''), 3600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "La demande n'a pas pu être envoyée.");
      setPitch({ ...pitch, busy: false });
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">Professionnels</h1>
          <p className="text-sm text-foreground-500 mt-1">Toutes les boutiques Zifek, leurs produits et leurs services.</p>
        </div>
        <Link
          to="/createur/missions"
          className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full bg-background-100 border border-background-200/70 text-xs font-semibold text-foreground-700 whitespace-nowrap hover:bg-background-200/70 transition-colors w-fit"
        >
          <i className="ri-megaphone-line"></i>Mes collaborations
        </Link>
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 border border-accent-200/70 text-xs text-accent-800 flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-md">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une boutique, un produit, une ville…"
            className="w-full pl-9 pr-3 h-10 rounded-full bg-background-50 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full w-fit">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                filter === f.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-40 rounded-lg bg-background-100 animate-pulse"></div>)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-16 text-center">
          <span className="w-14 h-14 rounded-2xl bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-4">
            <i className="ri-store-3-line text-2xl"></i>
          </span>
          <h3 className="text-sm font-semibold text-foreground-800">Aucune boutique trouvée</h3>
          <p className="text-xs text-foreground-500 mt-1">Essaie un autre mot-clé ou un autre filtre.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((shop) => (
            <div key={shop.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden flex flex-col">
              <div className="p-4 flex items-start gap-3">
                <span className="w-11 h-11 rounded-lg overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                  <img src={avatarOr(shop.image || '')} alt={shop.nomcommerce || shop.user_name} className="w-full h-full object-cover" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground-900 truncate">{shop.nomcommerce || shop.user_name}</p>
                  <p className="text-[11px] text-foreground-500 truncate">
                    {[shop.Ville, shop.Pays].filter(Boolean).join(', ') || `@${shop.user_name}`}
                  </p>
                </div>
              </div>

              <div className="px-4 pb-3 flex-1">
                {shop.products.length > 0 && (
                  <div className="mb-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Produits</p>
                    <ul className="space-y-1">
                      {shop.products.slice(0, 3).map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-foreground-700">
                          <span className="truncate">{p.name}</span>
                          {p.price != null && (
                            <span className="font-semibold whitespace-nowrap">{Number(p.price).toLocaleString('fr-FR')} {p.currency || shop.monaie || currency}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {shop.services.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Services</p>
                    <ul className="space-y-1">
                      {shop.services.slice(0, 3).map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2 text-[11px] text-foreground-700">
                          <span className="truncate">{s.titre}</span>
                          {s.prix != null && (
                            <span className="font-semibold whitespace-nowrap">{Number(s.prix).toLocaleString('fr-FR')} {shop.monaie || currency}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {shop.products.length === 0 && shop.services.length === 0 && (
                  <p className="text-[11px] text-foreground-400">Catalogue en préparation.</p>
                )}
              </div>

              <div className="px-4 pb-4 flex items-center gap-2">
                <Link
                  to={`/business/${shop.user_name}`}
                  className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-full bg-background-100 border border-background-200/70 text-[11px] font-semibold text-foreground-700 whitespace-nowrap hover:bg-background-200/70 transition-colors"
                >
                  <i className="ri-store-2-line"></i>Voir la boutique
                </Link>
                <button
                  onClick={() => setPitch({ shop, message: '', busy: false })}
                  className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
                >
                  <i className="ri-send-plane-line"></i>Collaborer
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pitch && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (pitch.busy ? undefined : setPitch(null))}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70">
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70">
              <h3 className="text-sm font-bold text-foreground-950 truncate">Collaborer avec {pitch.shop.nomcommerce || pitch.shop.user_name}</h3>
              <button onClick={() => (pitch.busy ? undefined : setPitch(null))} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ton message</label>
              <textarea
                value={pitch.message}
                onChange={(e) => setPitch({ ...pitch, message: e.target.value })}
                rows={4}
                maxLength={800}
                placeholder="Présente ton audience, ton format de contenu et ce que tu proposes…"
                className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
              />
              <p className="text-[11px] text-foreground-500">
                La demande est enregistrée dans « Mes collaborations » pour que tu puisses suivre son avancement.
              </p>
              <button
                onClick={() => void sendPitch()}
                disabled={pitch.busy}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {pitch.busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
                Envoyer la demande
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}