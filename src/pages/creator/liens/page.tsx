import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import {
  createCreatorLink,
  creatorTrackingUrl,
  deleteCreatorLink,
  fetchCreatorEvents,
  fetchCreatorLinks,
  generatePromoCode,
  recordLinkClick,
  recordLinkSale,
  type CreatorLink,
  type CreatorLinkEvent,
} from '@/lib/creator';

interface ShopOption {
  id: number;
  user_name: string;
  nomcommerce: string | null;
  monaie: string | null;
}

const SHOP_TYPES = [2, 3, 4, 5, 7, 10, 11, 12, 13, 14, 15];

export default function CreatorLinksPage() {
  const { user } = useAuth();
  const currency = user?.monaie || 'MAD';
  const [links, setLinks] = useState<CreatorLink[]>([]);
  const [events, setEvents] = useState<CreatorLinkEvent[]>([]);
  const [shops, setShops] = useState<ShopOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ shopId: '', label: '', code: '', rate: '10', target: 'boutique' });
  const [sale, setSale] = useState<{ link: CreatorLink; amount: string } | null>(null);
  const [deleting, setDeleting] = useState<CreatorLink | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [l, e, shopsRes] = await Promise.all([
        fetchCreatorLinks(user.id),
        fetchCreatorEvents(user.id, 80),
        supabase
          .from('users')
          .select('id, user_name, nomcommerce, monaie')
          .in('typecompte', SHOP_TYPES)
          .eq('active', 1)
          .limit(200),
      ]);
      setLinks(l);
      setEvents(e);
      setShops((shopsRes.data || []) as ShopOption[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger tes liens.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(
    () => ({
      clicks: links.reduce((s, l) => s + Number(l.clicks || 0), 0),
      orders: links.reduce((s, l) => s + Number(l.orders_count || 0), 0),
      commission: links.reduce((s, l) => s + Number(l.commission_total || 0), 0),
    }),
    [links],
  );

  const openCreate = () => {
    const firstShop = shops[0];
    setForm({
      shopId: firstShop ? String(firstShop.id) : '',
      label: '',
      code: generatePromoCode(user?.user_name || ''),
      rate: '10',
      target: 'boutique',
    });
    setCreating(true);
  };

  const submit = async () => {
    if (!user) return;
    const shop = shops.find((s) => String(s.id) === form.shopId);
    if (!shop) {
      setError('Choisis une boutique pour générer ton lien.');
      return;
    }
    if (!form.label.trim()) {
      setError('Donne un nom à ce lien (ex. « Campagne mode »).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createCreatorLink(user.id, {
        code: form.code.trim() || generatePromoCode(user.user_name),
        label: form.label.trim(),
        shop_id: shop.id,
        shop_name: shop.nomcommerce || shop.user_name,
        target_type: form.target,
        target_id: null,
        destination_url: creatorTrackingUrl(shop.user_name, form.code.trim() || generatePromoCode(user.user_name)),
        commission_rate: Number(form.rate) || 0,
        status: 'active',
      });
      setCreating(false);
      setFeedback('Lien créé. Partage-le dès maintenant.');
      window.setTimeout(() => setFeedback(''), 3200);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "La création du lien a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const copy = (link: CreatorLink) => {
    const url = link.destination_url || '';
    if (!url) return;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(link.id);
      window.setTimeout(() => setCopied(null), 1800);
    }).catch(() => {});
  };

  const testClick = async (link: CreatorLink) => {
    try {
      await recordLinkClick(link);
      setFeedback('Clic enregistré (test).');
      window.setTimeout(() => setFeedback(''), 2200);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer le clic.');
    }
  };

  const submitSale = async () => {
    if (!sale) return;
    const amount = Number(sale.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Saisis un montant de commande valide.');
      return;
    }
    try {
      await recordLinkSale(sale.link, amount);
      setSale(null);
      setFeedback('Commande attribuée et commission calculée.');
      window.setTimeout(() => setFeedback(''), 3200);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer la commande.');
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteCreatorLink(deleting.id);
      setLinks((prev) => prev.filter((l) => l.id !== deleting.id));
      setDeleting(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleting(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">Mes liens & codes promo</h1>
          <p className="text-sm text-foreground-500 mt-1">Un lien personnel par commerce, avec suivi des clics et des gains.</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 px-4 h-10 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer w-fit"
        >
          <i className="ri-add-line"></i>Générer un lien / code
        </button>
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

      <div className="grid grid-cols-3 gap-3 mb-6">
        {[
          { label: 'Clics', value: totals.clicks, icon: 'ri-cursor-line', tone: 'bg-secondary-100 text-secondary-700' },
          { label: 'Commandes attribuées', value: totals.orders, icon: 'ri-shopping-bag-3-line', tone: 'bg-accent-100 text-accent-700' },
          { label: `Commissions (${currency})`, value: Math.round(totals.commission), icon: 'ri-money-dollar-circle-line', tone: 'bg-primary-100 text-primary-700' },
        ].map((k) => (
          <div key={k.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2.5 ${k.tone}`}>
              <i className={`${k.icon} text-sm`}></i>
            </span>
            <p className="text-xl font-bold font-heading text-foreground-950">{k.value.toLocaleString('fr-FR')}</p>
            <p className="text-[11px] text-foreground-500 mt-0.5">{k.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden mb-5">
        <div className="flex items-center justify-between px-5 h-12 border-b border-background-200/70">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-links-line text-primary-600"></i>Mes liens
            <span className="px-1.5 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[10px] font-semibold">{links.length}</span>
          </h2>
        </div>
        {loading ? (
          <div className="py-12 text-center"><i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i></div>
        ) : links.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
              <i className="ri-link-m text-xl"></i>
            </span>
            <p className="text-sm font-medium text-foreground-700">Aucun lien pour l&apos;instant</p>
            <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">
              Génère un lien vers une boutique Zifek : les clics, commandes et commissions seront suivis automatiquement.
            </p>
            <button onClick={openCreate} className="mt-3 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer">
              Créer mon premier lien
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="bg-background-100/70 text-left">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Lien</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Code</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Clics</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Cmd</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Commission</th>
                  <th className="px-4 py-2.5 w-40"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-background-200/70">
                {links.map((l) => (
                  <tr key={l.id} className="hover:bg-background-100/50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground-900">{l.label || l.code}</p>
                      <p className="text-[11px] text-foreground-500 truncate max-w-[260px]">{l.destination_url || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-background-100 text-foreground-800 text-[11px] font-bold tracking-wide whitespace-nowrap">{l.code}</span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-foreground-800">{Number(l.clicks || 0).toLocaleString('fr-FR')}</td>
                    <td className="px-4 py-3 text-foreground-700">{Number(l.orders_count || 0)}</td>
                    <td className="px-4 py-3 font-semibold text-primary-700 whitespace-nowrap">
                      {Number(l.commission_total || 0).toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button onClick={() => copy(l)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 transition-colors cursor-pointer" title="Copier le lien">
                          <i className={copied === l.id ? 'ri-check-line text-accent-600' : 'ri-file-copy-line text-sm'}></i>
                        </button>
                        <button onClick={() => void testClick(l)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 transition-colors cursor-pointer" title="Enregistrer un clic">
                          <i className="ri-cursor-line text-sm"></i>
                        </button>
                        <button onClick={() => setSale({ link: l, amount: '' })} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 transition-colors cursor-pointer" title="Enregistrer une commande">
                          <i className="ri-shopping-bag-3-line text-sm"></i>
                        </button>
                        <button onClick={() => setDeleting(l)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer" title="Supprimer">
                          <i className="ri-delete-bin-line text-sm"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="px-5 h-12 flex items-center border-b border-background-200/70">
            <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-history-line text-accent-600"></i>Historique des gains
            </h2>
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-foreground-500 py-8 text-center">Aucun mouvement enregistré.</p>
          ) : (
            <ul className="divide-y divide-background-200/70 max-h-[420px] overflow-y-auto">
              {events.map((e) => {
                const isSale = String(e.kind) === 'sale';
                return (
                  <li key={e.id} className="px-5 py-3 flex items-center gap-3">
                    <span className={`w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 ${isSale ? 'bg-accent-100 text-accent-700' : 'bg-background-100 text-foreground-600'}`}>
                      <i className={isSale ? 'ri-shopping-bag-3-line text-sm' : 'ri-cursor-line text-sm'}></i>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-foreground-900 truncate">{e.label || (isSale ? 'Vente' : 'Clic')}</p>
                      <p className="text-[11px] text-foreground-400">
                        {e.created_at ? new Date(e.created_at).toLocaleString('fr-FR') : ''}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      {isSale ? (
                        <>
                          <p className="text-xs font-bold text-accent-700">+{Number(e.commission || 0).toLocaleString('fr-FR')} {currency}</p>
                          <p className="text-[10px] text-foreground-500">vente {Number(e.amount || 0).toLocaleString('fr-FR')} {currency}</p>
                        </>
                      ) : (
                        <p className="text-[11px] text-foreground-500">clic</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-background-100/70 border border-background-200/70 rounded-lg p-5">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2 mb-3">
            <i className="ri-lightbulb-line text-primary-600"></i>Comment ça marche
          </h2>
          <ol className="space-y-2.5 text-xs text-foreground-600">
            <li className="flex gap-2"><span className="w-5 h-5 rounded-full bg-primary-500 text-background-50 flex items-center justify-center text-[10px] font-bold flex-shrink-0">1</span>Génère un lien vers une boutique Zifek.</li>
            <li className="flex gap-2"><span className="w-5 h-5 rounded-full bg-primary-500 text-background-50 flex items-center justify-center text-[10px] font-bold flex-shrink-0">2</span>Partage-le sur tes réseaux avec ton code promo.</li>
            <li className="flex gap-2"><span className="w-5 h-5 rounded-full bg-primary-500 text-background-50 flex items-center justify-center text-[10px] font-bold flex-shrink-0">3</span>Les clics et commandes sont attribués à ton lien.</li>
            <li className="flex gap-2"><span className="w-5 h-5 rounded-full bg-accent-500 text-background-50 flex items-center justify-center text-[10px] font-bold flex-shrink-0">4</span>Ta commission est calculée selon le taux choisi.</li>
          </ol>
          <Link to="/createur/professionnels" className="inline-flex items-center gap-1.5 mt-4 text-xs font-semibold text-primary-700 hover:text-primary-800 whitespace-nowrap">
            Trouver une boutique <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>

      {creating && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setCreating(false))}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70">
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70">
              <h3 className="text-sm font-bold text-foreground-950">Générer un lien / code promo</h3>
              <button onClick={() => (saving ? undefined : setCreating(false))} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Boutique partenaire *</label>
                <select
                  value={form.shopId}
                  onChange={(e) => setForm({ ...form, shopId: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  <option value="">— Choisir —</option>
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>{s.nomcommerce || s.user_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom de la campagne *</label>
                <input
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="Ex : Campagne mode"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Code promo</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm font-bold tracking-wide text-foreground-950 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Commission (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.rate}
                    onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Type de lien</label>
                <select
                  value={form.target}
                  onChange={(e) => setForm({ ...form, target: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  <option value="boutique">Boutique</option>
                  <option value="produit">Produit</option>
                  <option value="service">Service</option>
                </select>
              </div>
              <button
                onClick={() => void submit()}
                disabled={saving}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-link-m"></i>}
                Générer le lien
              </button>
            </div>
          </div>
        </div>
      )}

      {sale && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSale(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-bold text-foreground-950 mb-1">Enregistrer une commande</h3>
            <p className="text-xs text-foreground-500 mb-3">Lien : {sale.link.label || sale.link.code}</p>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Montant de la commande ({currency})</label>
            <input
              type="number"
              min={0}
              value={sale.amount}
              onChange={(e) => setSale({ ...sale, amount: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
            <p className="text-[11px] text-foreground-400 mt-1.5">
              Commission : {Math.round((Number(sale.amount) || 0) * Number(sale.link.commission_rate || 0)) / 100} {currency}
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setSale(null)} className="px-4 py-2 rounded-full text-sm text-foreground-600 hover:bg-background-100 cursor-pointer whitespace-nowrap">Annuler</button>
              <button onClick={() => void submitSale()} className="px-5 py-2 rounded-full text-sm font-semibold bg-primary-500 text-background-50 hover:bg-primary-600 cursor-pointer whitespace-nowrap">Enregistrer</button>
            </div>
          </div>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleting(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950 mb-1">Supprimer ce lien ?</h3>
            <p className="text-xs text-foreground-500 mb-4">« {deleting.label || deleting.code} » et son historique seront retirés.</p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="px-4 py-2 rounded-full text-sm text-foreground-600 hover:bg-background-100 cursor-pointer whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmDelete()} className="px-5 py-2 rounded-full text-sm font-semibold bg-red-500 text-white hover:bg-red-600 cursor-pointer whitespace-nowrap">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}