import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { resolveStoreName } from '@/lib/display';
import { TYPE_COMPTE_VENDEUR } from '@/lib/marketplace';
import VendorProductForm, { type AnnonceItem } from './components/VendorProductForm';
import VendorStatsTab from './components/VendorStatsTab';
import VendorBannersTab from './components/VendorBannersTab';
import VendorAppsTab from './components/VendorAppsTab';
import { fetchVendorRelation, type VendorValidation } from '@/lib/marketplaceCatalog';

interface CommandeItem {
  id: number;
  titre: string | null;
  nomclient: string | null;
  quantite: number | null;
  totalttc: string | null;
  statut_com_vendeur: string | null;
  date_time: string | null;
  ville: string | null;
}

type Tab = 'produits' | 'commandes' | 'statistiques' | 'bannieres' | 'applications';

const ORDER_STATUSES = ['En attente', 'Confirmée', 'Livrée'] as const;
type OrderStatus = (typeof ORDER_STATUSES)[number];

function orderStatusOf(c: CommandeItem): OrderStatus {
  const raw = (c.statut_com_vendeur || '').trim();
  if (raw === 'Confirmée' || raw === 'Livrée') return raw;
  return 'En attente';
}

function statusColor(status: OrderStatus): string {
  if (status === 'Livrée') return 'var(--brand-green)';
  if (status === 'Confirmée') return 'var(--secondary-500)';
  return 'var(--accent-500)';
}

export default function VendeurEspacePage() {
  const { user } = useAuth();
  const { tenant, theme } = useTenant();

  const [tab, setTab] = useState<Tab>('produits');
  const [validation, setValidation] = useState<VendorValidation | null>(null);
  const [produits, setProduits] = useState<AnnonceItem[]>([]);
  const [commandes, setCommandes] = useState<CommandeItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AnnonceItem | null>(null);
  const [deleting, setDeleting] = useState<AnnonceItem | null>(null);
  const [copied, setCopied] = useState(false);

  const storeName = resolveStoreName(tenant, theme);
  const isVendor = !!user && (user.typecompte === TYPE_COMPTE_VENDEUR || user.type === 'Vendeur');

  // Lien public de la boutique du vendeur (page /boutique/:id du site marketplace).
  const copyShopLink = async () => {
    if (!user) return;
    const base = String(__BASE_PATH__ || '/').replace(/\/$/, '');
    const url = `${window.location.origin}${base}/boutique/${user.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [prodRes, cmdRes] = await Promise.all([
        supabase.from('annonce').select('*').eq('idvendeur', user.id).order('created', { ascending: false }),
        supabase.from('commande').select('id, titre, nomclient, quantite, totalttc, statut_com_vendeur, date_time, ville').eq('idvendeur', user.id).order('date_time', { ascending: false }),
      ]);
      if (prodRes.error) throw prodRes.error;
      setProduits((prodRes.data as AnnonceItem[]) || []);
      setCommandes((cmdRes.data as CommandeItem[]) || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    document.title = 'Mon espace vendeur';
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // État de validation de la demande de vente auprès de la marketplace.
  useEffect(() => {
    if (!user || !tenant?.id) return;
    let active = true;
    fetchVendorRelation(Number(tenant.id), user.id)
      .then((rel) => { if (active) setValidation(rel?.validation ?? null); })
      .catch(() => {});
    return () => { active = false; };
  }, [user, tenant?.id]);

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await supabase.from('annonce').delete().eq('id', deleting.id);
      setProduits((p) => p.filter((x) => x.id !== deleting.id));
    } catch {
      /* silent */
    } finally {
      setDeleting(null);
    }
  };

  const togglePublish = async (item: AnnonceItem) => {
    const next = item.publique === 1 ? 0 : 1;
    setProduits((p) => p.map((x) => (x.id === item.id ? { ...x, publique: next } : x)));
    try {
      await supabase.from('annonce').update({ publique: next }).eq('id', item.id);
    } catch {
      setProduits((p) => p.map((x) => (x.id === item.id ? { ...x, publique: item.publique } : x)));
    }
  };

  const updateOrderStatus = async (id: number, status: OrderStatus) => {
    const previous = commandes;
    setCommandes((prev) => prev.map((c) => (c.id === id ? { ...c, statut_com_vendeur: status } : c)));
    try {
      const { error: upErr } = await supabase
        .from('commande')
        .update({ statut_com_vendeur: status })
        .eq('id', id);
      if (upErr) throw upErr;
    } catch {
      setCommandes(previous);
      setError('Impossible de mettre à jour le statut de la commande.');
    }
  };

  const filteredCommandes = commandes.filter(
    (c) => statusFilter === 'all' || orderStatusOf(c) === statusFilter,
  );
  const statusCounts = ORDER_STATUSES.reduce<Record<string, number>>((acc, s) => {
    acc[s] = commandes.filter((c) => orderStatusOf(c) === s).length;
    return acc;
  }, {});

  // ── Not logged in ──
  if (!user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-4">
            <i className="ri-lock-line text-2xl text-foreground-400"></i>
          </div>
          <h1 className="text-xl font-bold font-heading text-foreground-950 mb-2">Connexion requise</h1>
          <p className="text-sm text-foreground-500 mb-6">
            Connectez-vous à votre compte vendeur pour accéder à votre espace.
          </p>
          <Link
            to="/vendeur/inscription"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
          >
            <i className="ri-store-2-line"></i>
            Créer un compte vendeur
          </Link>
        </div>
      </div>
    );
  }

  // ── Logged in but not a vendor ──
  if (!isVendor) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-4">
            <i className="ri-store-2-line text-2xl text-foreground-400"></i>
          </div>
          <h1 className="text-xl font-bold font-heading text-foreground-950 mb-2">Espace vendeur</h1>
          <p className="text-sm text-foreground-500 mb-6">
            Vous êtes connecté(e) en tant que client. Pour vendre sur {storeName}, créez un compte vendeur.
          </p>
          <Link
            to="/vendeur/inscription"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
          >
            <i className="ri-store-2-line"></i>
            Devenir vendeur
          </Link>
        </div>
      </div>
    );
  }

  const publishedCount = produits.filter((p) => p.publique === 1).length;

  return (
    <div className="min-h-screen bg-background-50">
      {/* En-tête */}
      <section className="border-b border-background-200/70 bg-background-100/40">
        <div className="w-full px-4 md:px-6 max-w-7xl mx-auto py-8 md:py-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-store-2-line text-xl text-background-50"></i>
              </div>
              <div>
                <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
                  {user.nomcommerce || user.name}
                </h1>
                <p className="text-sm text-foreground-500">Espace vendeur · {storeName}</p>
              </div>
            </div>
            <div className="flex items-center gap-6">
              <div>
                <div className="text-lg font-bold text-foreground-950">{produits.length}</div>
                <div className="text-[11px] text-foreground-500 uppercase tracking-wide">Produits</div>
              </div>
              <div>
                <div className="text-lg font-bold text-accent-600">{publishedCount}</div>
                <div className="text-[11px] text-foreground-500 uppercase tracking-wide">Publiés</div>
              </div>
              <div>
                <div className="text-lg font-bold text-foreground-950">{commandes.length}</div>
                <div className="text-[11px] text-foreground-500 uppercase tracking-wide">Commandes</div>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              to={`/boutique/${user.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
            >
              <i className="ri-external-link-line"></i>
              Voir ma boutique publique
            </Link>
            <button
              onClick={copyShopLink}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-sm font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className={copied ? 'ri-check-line' : 'ri-link'}></i>
              {copied ? 'Lien copié !' : 'Copier le lien'}
            </button>
          </div>
        </div>
      </section>

      <section className="py-8">
        <div className="w-full px-4 md:px-6 max-w-7xl mx-auto">
          {validation && validation !== 'approuve' && (
            <div className={`mb-5 px-4 py-3 rounded-lg border text-xs flex items-start gap-2 ${validation === 'refuse' ? 'bg-red-50 border-red-100 text-red-700' : 'bg-accent-100/70 border-accent-200 text-accent-900'}`}>
              <i className={validation === 'refuse' ? 'ri-alert-line mt-0.5' : 'ri-time-line mt-0.5'}></i>
              <span>
                {validation === 'refuse'
                  ? 'Votre demande de vente n\u2019a pas été acceptée pour le moment. Un avertissement vous a été adressé par la marketplace.'
                  : 'Votre demande de vente est en attente de validation. Vos annonces ne sont pas encore visibles publiquement sur la marketplace.'}
              </span>
            </div>
          )}

          {/* Tabs + action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div className="flex flex-wrap items-center gap-1 bg-background-100 rounded-full p-1 w-fit">
              <button
                onClick={() => setTab('produits')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'produits' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className="ri-shopping-bag-line"></i>
                Mes produits
              </button>
              <button
                onClick={() => setTab('commandes')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'commandes' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className="ri-shopping-cart-line"></i>
                Mes commandes
              </button>
              <button
                onClick={() => setTab('statistiques')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'statistiques' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className="ri-line-chart-line"></i>
                Statistiques
              </button>
              <button
                onClick={() => setTab('bannieres')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'bannieres' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className="ri-image-2-line"></i>
                Bannières
              </button>
              <button
                onClick={() => setTab('applications')}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'applications' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className="ri-apps-2-line"></i>
                Applications
              </button>
            </div>

            {tab === 'produits' && (
              <button
                onClick={() => { setEditing(null); setShowForm(true); }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-add-line"></i>
                Nouvelle annonce
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-100 text-xs text-red-700 flex items-center gap-2">
              <i className="ri-error-warning-line"></i>
              {error}
            </div>
          )}

          {!loading && tab === 'commandes' && commandes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-5">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-foreground-950 text-background-50'
                    : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                }`}
              >
                Toutes ({commandes.length})
              </button>
              {ORDER_STATUSES.map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    statusFilter === s
                      ? 'bg-foreground-950 text-background-50'
                      : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: statusColor(s) }} />
                  {s} ({statusCounts[s] || 0})
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : tab === 'produits' ? (
            produits.length === 0 ? (
              <EmptyState
                icon="ri-shopping-bag-line"
                title="Aucun produit pour le moment"
                text="Publiez votre première annonce pour commencer à vendre."
                action={{ label: 'Nouvelle annonce', onClick: () => { setEditing(null); setShowForm(true); } }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {produits.map((p) => (
                  <div key={p.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden group">
                    <div className="aspect-[4/3] bg-background-100 relative">
                      {p.image ? (
                        <img src={p.image} alt={p.titre} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <i className="ri-image-line text-3xl text-foreground-300"></i>
                        </div>
                      )}
                      <span className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        p.publique === 1 ? 'bg-accent-500 text-background-50' : 'bg-foreground-900/70 text-background-50'
                      }`}>
                        {p.publique === 1 ? 'Publié' : 'Brouillon'}
                      </span>
                    </div>
                    <div className="p-4">
                      <h3 className="text-sm font-semibold text-foreground-900 truncate mb-1">{p.titre}</h3>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-bold text-primary-600">
                          {p.prix ? `${Number(p.prix).toLocaleString()} ${tenant?.monaie || 'MAD'}` : '—'}
                        </span>
                        {p.ville && (
                          <span className="text-[11px] text-foreground-400 flex items-center gap-1">
                            <i className="ri-map-pin-line"></i>
                            {p.ville}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => { setEditing(p); setShowForm(true); }}
                          className="flex-1 h-8 rounded-md bg-background-100 hover:bg-background-200/70 text-[11px] font-medium text-foreground-700 transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <i className="ri-edit-line"></i>Modifier
                        </button>
                        <button
                          onClick={() => togglePublish(p)}
                          title={p.publique === 1 ? 'Masquer' : 'Publier'}
                          className="w-8 h-8 rounded-md bg-background-100 hover:bg-background-200/70 text-foreground-600 transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <i className={p.publique === 1 ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
                        </button>
                        <button
                          onClick={() => setDeleting(p)}
                          title="Supprimer"
                          className="w-8 h-8 rounded-md bg-background-100 hover:bg-red-50 text-foreground-500 hover:text-red-500 transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <i className="ri-delete-bin-line"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tab === 'statistiques' ? (
            <VendorStatsTab
              vendorId={user.id}
              annonceIds={produits.map((p) => p.id)}
              currency={tenant?.monaie || 'MAD'}
            />
          ) : tab === 'bannieres' ? (
            <VendorBannersTab marketplaceId={tenant?.id} vendorId={user.id} annonces={produits} />
          ) : tab === 'applications' ? (
            <VendorAppsTab marketplaceId={tenant?.id} vendorId={user.id} />
          ) : filteredCommandes.length === 0 ? (
            <EmptyState
              icon="ri-shopping-cart-line"
              title="Aucune commande pour le moment"
              text={
                statusFilter === 'all'
                  ? 'Les commandes portant sur vos produits apparaîtront ici.'
                  : `Aucune commande avec le statut « ${statusFilter} ».`
              }
            />
          ) : (
            <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead>
                    <tr className="bg-background-100/60 text-left">
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Produit</th>
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Client</th>
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Qté</th>
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Total</th>
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Statut</th>
                      <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCommandes.map((c) => {
                      const status = orderStatusOf(c);
                      return (
                        <tr key={c.id} className="border-t border-background-200/70">
                          <td className="px-4 py-3 text-sm text-foreground-900">{c.titre || '—'}</td>
                          <td className="px-4 py-3 text-sm text-foreground-600">{c.nomclient || '—'}</td>
                          <td className="px-4 py-3 text-sm text-foreground-600">{c.quantite ?? 1}</td>
                          <td className="px-4 py-3 text-sm font-semibold text-foreground-900">
                            {c.totalttc ? `${Number(c.totalttc).toLocaleString()} ${tenant?.monaie || 'MAD'}` : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="relative inline-flex items-center">
                              <span
                                className="absolute left-2.5 w-2 h-2 rounded-full pointer-events-none"
                                style={{ backgroundColor: statusColor(status) }}
                              />
                              <select
                                value={status}
                                onChange={(e) => updateOrderStatus(c.id, e.target.value as OrderStatus)}
                                className="pl-6 pr-6 py-1.5 rounded-full text-[11px] font-medium bg-background-100 text-foreground-800 border border-background-200/70 focus:outline-none focus:border-primary-300 cursor-pointer appearance-none"
                              >
                                {ORDER_STATUSES.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                              <i className="ri-arrow-down-s-line absolute right-1.5 text-foreground-400 pointer-events-none text-sm"></i>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-foreground-500">
                            {c.date_time ? new Date(c.date_time).toLocaleDateString('fr-FR') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Formulaire */}
      {showForm && user && (
        <VendorProductForm
          user={user}
          marketplaceId={tenant?.id}
          editing={editing}
          onClose={() => { setShowForm(false); setEditing(null); }}
          onSaved={() => { setShowForm(false); setEditing(null); loadData(); }}
        />
      )}

      {/* Confirmation suppression */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative w-full max-w-sm bg-background-50 border border-background-200/70 rounded-xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line text-red-500 text-lg"></i>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground-950">Supprimer l&apos;annonce ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">Cette action est irréversible.</p>
              </div>
            </div>
            <p className="text-xs text-foreground-600 mb-5">
              <strong>{deleting.titre}</strong> sera définitivement supprimé.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setDeleting(null)}
                className="px-4 py-2 rounded-full text-sm font-medium text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={confirmDelete}
                className="px-5 py-2 rounded-full text-sm font-semibold bg-red-500 text-white hover:bg-red-600 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2"
              >
                <i className="ri-delete-bin-line"></i>
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ icon, title, text, action }: {
  icon: string;
  title: string;
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
        <i className={`${icon} text-2xl text-foreground-400`}></i>
      </div>
      <h3 className="text-base font-semibold text-foreground-900 mb-1">{title}</h3>
      <p className="text-sm text-foreground-500 max-w-xs mb-5">{text}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
        >
          <i className="ri-add-line"></i>
          {action.label}
        </button>
      )}
    </div>
  );
}