import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import useDigitalDownloads from '@/hooks/useDigitalDownloads';
import { formatMoney } from '@/lib/credit';
import { listClientStoreAccounts, type ClientStoreAccount } from '@/lib/storeBalance';
import { fetchCreatorEarnings, type CreatorEarning } from '@/lib/missions';
import { DEFAULT_STORE_LOGO, storeLogoOr } from '@/lib/defaultImages';
import InstallAppCard from '@/components/feature/InstallAppCard';
import type { ZifekUser } from '@/hooks/useAuth';

interface CommandeRow {
  id: number;
  titre: string | null;
  date_time: string | null;
  totalttc: string | null;
  sp: string | null;
  quantite: number | null;
  monaie: string | null;
  statut_com_client: string | null;
  statut_com_vendeur: string | null;
  details: string | null;
}

interface FormationRow {
  id: number;
  titre: string | null;
  prix: string | number | null;
  status: string | null;
}

export type DashboardTab =
  | 'overview'
  | 'orders'
  | 'payments'
  | 'files'
  | 'downloads'
  | 'store'
  | 'messages'
  | 'outfits'
  | 'closet'
  | 'profile'
  | 'favorites'
  | 'chat'
  | 'revenues';

interface Props {
  user: ZifekUser;
  onOpenChat: () => void;
  onOpenTab: (tab: DashboardTab) => void;
}

function money(value: number, currency: string): string {
  return `${value.toLocaleString('fr-FR')} ${currency || ''}`.trim();
}

function fmtDate(d: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d;
  }
}

const STATUS_LABELS: Record<string, string> = {
  'En attente': 'En attente',
  'en attente': 'En attente',
  'Confirmée': 'Confirmée',
  'Expédiée': 'Expédiée',
  'Livrée': 'Livrée',
  'Annulée': 'Annulée',
};

export default function OverviewTab({ user, onOpenChat, onOpenTab }: Props) {
  const [orders, setOrders] = useState<CommandeRow[]>([]);
  const [formations, setFormations] = useState<FormationRow[]>([]);
  const [storeAccounts, setStoreAccounts] = useState<ClientStoreAccount[]>([]);
  const [earnings, setEarnings] = useState<CreatorEarning[]>([]);
  const [loading, setLoading] = useState(true);
  const { downloads } = useDigitalDownloads(user?.id);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        // Rapprochement de la commande avec le compte connecté :
        // par id de compte, par email ou par téléphone (selon ce qui a été saisi au checkout).
        const filters: string[] = [];
        if (user.id != null) filters.push(`user_id.eq.${user.id}`);
        if (user.email) {
          filters.push(`email.eq.${user.email}`);
          filters.push(`user_id.eq.${user.email}`);
        }
        if (user.telephone) {
          filters.push(`tel.eq.${user.telephone}`);
          filters.push(`user_id.eq.${user.telephone}`);
        }

        let ordersQuery = supabase
          .from('commande')
          .select('id, titre, date_time, totalttc, sp, quantite, monaie, statut_com_client, statut_com_vendeur, details')
          .order('date_time', { ascending: false })
          .limit(30);
        if (filters.length > 0) ordersQuery = ordersQuery.or(filters.join(','));

        const { data: ordersData } = await ordersQuery;
        if (!cancelled) setOrders((ordersData as CommandeRow[]) || []);

        const { data: accessData } = await supabase
          .from('cours_access')
          .select('cours_id')
          .eq('iduser', user.id);
        const ids = ((accessData as { cours_id: number }[]) || []).map((a) => a.cours_id).filter(Boolean);
        if (ids.length > 0) {
          const { data: formData } = await supabase
            .from('formations')
            .select('id, titre, prix, status')
            .in('id', ids);
          if (!cancelled) setFormations((formData as FormationRow[]) || []);
        }

        // Soldes magasin : les fonds détenus chez chaque commerçant.
        const storeRows = await listClientStoreAccounts(user.id);
        if (!cancelled) setStoreAccounts(storeRows);

        // Gains créateur : missions de visibilité validées par les commerces.
        try {
          const earningRows = await fetchCreatorEarnings(user.id);
          if (!cancelled) setEarnings(earningRows);
        } catch {
          if (!cancelled) setEarnings([]);
        }
      } catch {
        /* en cas d'erreur, on affiche les sections vides */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [user]);

  const currency = user.monaie || 'MAD';
  const { equivalence } = useDisplayCurrency(currency);
  const totalSpent = orders.reduce((sum, o) => {
    const v = parseFloat(String(o.totalttc ?? o.sp ?? '0'));
    return sum + (isNaN(v) ? 0 : v);
  }, 0);

  const stats: {
    icon: string;
    label: string;
    value: string | number;
    color: string;
    sub?: string | null;
    tab?: DashboardTab;
  }[] = [
    { icon: 'ri-shopping-bag-3-line', label: 'Commandes', value: orders.length, color: 'bg-accent-100 text-accent-700', tab: 'orders' },
    { icon: 'ri-money-dollar-circle-line', label: 'Total dépensé', value: money(totalSpent, currency), sub: equivalence(totalSpent), color: 'bg-primary-100 text-primary-700' },
    { icon: 'ri-book-open-line', label: 'Cours & formations', value: formations.length, color: 'bg-secondary-100 text-secondary-700' },
    { icon: 'ri-download-cloud-2-line', label: 'Téléchargements', value: downloads.length, color: 'bg-foreground-100 text-foreground-700', tab: 'downloads' },
  ];

  // Accès rapides : les raccourcis que le client utilise le plus, en un clic.
  const quickAccess: { icon: string; label: string; desc: string; color: string; onClick: () => void }[] = [
    { icon: 'ri-receipt-line', label: 'Mes commandes', desc: 'Suivre mes achats', color: 'bg-accent-100 text-accent-700', onClick: () => onOpenTab('orders') },
    { icon: 'ri-wallet-3-line', label: 'Historique des paiements', desc: 'Reçus & transactions', color: 'bg-primary-100 text-primary-700', onClick: () => onOpenTab('payments') },
    { icon: 'ri-store-2-line', label: 'Soldes magasin', desc: 'Mes crédits en boutique', color: 'bg-primary-100 text-primary-700', onClick: () => onOpenTab('store') },
    { icon: 'ri-heart-3-line', label: 'Mes favoris', desc: 'Vos coups de cœur', color: 'bg-secondary-100 text-secondary-700', onClick: () => onOpenTab('favorites') },
    { icon: 'ri-chat-smile-3-line', label: 'Messages', desc: 'Échanges avec les marchands', color: 'bg-secondary-100 text-secondary-700', onClick: () => onOpenTab('messages') },
    { icon: 'ri-folder-3-line', label: 'Mes fichiers', desc: 'Documents & médias', color: 'bg-background-200/80 text-foreground-700', onClick: () => onOpenTab('files') },
    { icon: 'ri-shirt-line', label: 'Mon Dressing', desc: 'Tenues & armoire', color: 'bg-accent-100 text-accent-700', onClick: () => onOpenTab('outfits') },
    { icon: 'ri-robot-2-line', label: 'Assistant IA', desc: 'Trouver & commander', color: 'bg-primary-100 text-primary-700', onClick: onOpenChat },
    { icon: 'ri-money-dollar-circle-line', label: 'Mes gains créateur', desc: 'Revenus des missions', color: 'bg-accent-100 text-accent-700', onClick: () => onOpenTab('revenues') },
  ];

  return (
    <div className="max-w-4xl xl:max-w-5xl mx-auto space-y-6">
      {/* Welcome */}
      <div>
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
          Bonjour, {user.name?.split(' ')[0] || user.user_name} 👋
        </h2>
        <p className="text-sm text-foreground-500 mt-1">
          Voici le récapitulatif de votre compte Zifek : vos commandes, achats et formations.
        </p>
      </div>

      {/* Installer l'application + notifications */}
      <InstallAppCard variant="client" />

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {stats.map((s, i) => (
          <button
            type="button"
            key={i}
            onClick={s.tab ? () => onOpenTab(s.tab as DashboardTab) : undefined}
            className={`text-left bg-background-50 border border-background-200/40 rounded-xl p-4 ${
              s.tab ? 'cursor-pointer hover:border-foreground-300/60 hover:bg-background-100/40 transition-colors' : 'cursor-default'
            }`}
          >
            <div className={`w-9 h-9 rounded-lg ${s.color} flex items-center justify-center mb-3`}>
              <i className={`${s.icon} text-lg`}></i>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-lg md:text-xl font-bold font-heading text-foreground-950 truncate">{s.value}</span>
              {s.tab && <i className="ri-arrow-right-up-line text-foreground-400 text-sm flex-shrink-0"></i>}
            </div>
            {s.sub && (
              <div className="text-[10px] text-foreground-400 mt-0.5 truncate">{s.sub}</div>
            )}
            <div className="text-xs text-foreground-500 mt-0.5">{s.label}</div>
          </button>
        ))}
      </div>

      {/* Accès rapides */}
      <div>
        <h3 className="text-sm font-bold font-heading text-foreground-950 mb-3">Accès rapide</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {quickAccess.map((q, i) => (
            <button
              type="button"
              key={i}
              onClick={q.onClick}
              className="text-left flex items-center gap-3 bg-background-50 border border-background-200/40 rounded-xl p-3.5 cursor-pointer hover:border-foreground-300/60 hover:bg-background-100/40 transition-colors"
            >
              <span className={`w-10 h-10 rounded-lg ${q.color} flex items-center justify-center flex-shrink-0`}>
                <i className={`${q.icon} text-lg`}></i>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground-900 leading-tight">{q.label}</span>
                <span className="block text-[11px] text-foreground-500 leading-tight">{q.desc}</span>
              </span>
              <i className="ri-arrow-right-s-line text-foreground-400 text-lg flex-shrink-0"></i>
            </button>
          ))}
        </div>
      </div>

      {/* Mes gains créateur (missions validées) */}
      <div className="bg-background-50 border border-background-200/40 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-background-200/40">
          <h3 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-money-dollar-circle-line text-accent-500"></i>
            Mes gains créateur
          </h3>
          <button onClick={() => onOpenTab('revenues')} className="text-xs text-foreground-500 hover:text-foreground-800 cursor-pointer whitespace-nowrap">
            Voir tout
          </button>
        </div>
        {(() => {
          const validated = earnings.filter((e) => e.statut === 'validee');
          const totals = validated.reduce<Record<string, number>>((acc, e) => {
            const key = e.monaie || 'MAD';
            acc[key] = (acc[key] || 0) + (Number(e.montantDu) || 0);
            return acc;
          }, {});
          const currencies = Object.keys(totals);
          const pending = earnings.filter((e) => e.statut === 'acceptee' || e.statut === 'livree').length;
          if (earnings.length === 0) {
            return (
              <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                <div className="w-12 h-12 rounded-full bg-accent-100 flex items-center justify-center mb-3">
                  <i className="ri-megaphone-line text-xl text-accent-600"></i>
                </div>
                <p className="text-sm text-foreground-500">Aucun gain pour le moment.</p>
                <p className="text-xs text-foreground-400 mt-1">Postulez à une campagne de visibilité pour commencer à gagner.</p>
              </div>
            );
          }
          return (
            <div className="p-5">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                {currencies.length === 0 ? (
                  <span className="text-2xl font-bold font-heading text-foreground-950">{formatMoney(0, 'MAD')}</span>
                ) : (
                  currencies.map((cur) => (
                    <span key={cur} className="text-2xl font-bold font-heading text-accent-700">
                      {formatMoney(totals[cur], cur)}
                    </span>
                  ))
                )}
              </div>
              <p className="text-xs text-foreground-500 mt-1">
                {validated.length} mission{validated.length > 1 ? 's' : ''} validée{validated.length > 1 ? 's' : ''}
                {pending > 0 ? ` · ${pending} en attente de validation` : ''}
              </p>
            </div>
          );
        })()}
      </div>

      {/* Mes soldes magasin */}
      <div className="bg-background-50 border border-background-200/40 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-background-200/40">
          <h3 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-store-2-line text-secondary-500"></i>
            Mes soldes magasin
          </h3>
          {storeAccounts.length > 0 && (
            <button onClick={() => onOpenTab('store')} className="text-xs text-foreground-500 hover:text-foreground-800 cursor-pointer whitespace-nowrap">
              Voir tout
            </button>
          )}
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
          </div>
        ) : storeAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-secondary-100 flex items-center justify-center mb-3">
              <i className="ri-store-2-line text-xl text-secondary-600"></i>
            </div>
            <p className="text-sm text-foreground-500">Aucun solde magasin pour le moment.</p>
            <p className="text-xs text-foreground-400 mt-1">Les fonds déposés chez vos commerçants apparaîtront ici.</p>
          </div>
        ) : (
          <div className="divide-y divide-background-200/40">
            {storeAccounts.slice(0, 5).map((a) => (
              <button
                key={a.creditCustomerId}
                onClick={() => onOpenTab('store')}
                className="w-full flex items-center gap-3 px-5 py-3.5 text-left cursor-pointer hover:bg-background-100/40 transition-colors"
              >
                <div className="w-9 h-9 rounded-full bg-secondary-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                  <img
                    src={storeLogoOr(a.merchantImage)}
                    alt={a.merchantName}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      const img = e.target as HTMLImageElement;
                      if (img.src !== DEFAULT_STORE_LOGO) img.src = DEFAULT_STORE_LOGO;
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground-900 truncate">{a.merchantName}</p>
                  <p className="text-xs text-foreground-400">Utilisable chez ce commerce uniquement</p>
                </div>
                <span className="text-sm font-bold text-secondary-700 whitespace-nowrap">{formatMoney(a.store, a.currency)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* AI Assistant CTA */}
      <button
        onClick={onOpenChat}
        className="w-full text-left bg-foreground-950 text-background-50 rounded-xl p-5 flex items-center gap-4 cursor-pointer hover:bg-foreground-800 transition-colors"
      >
        <div className="w-12 h-12 rounded-full bg-accent-500 flex items-center justify-center flex-shrink-0">
          <i className="ri-robot-2-line text-white text-xl"></i>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold font-heading text-base">Assistant IA Zifek</p>
          <p className="text-xs text-background-50/70 mt-0.5">
            Demandez ce que vous cherchez (service, réservation, produit…) — l&apos;IA vous répond à partir de toute la plateforme.
          </p>
        </div>
        <i className="ri-arrow-right-line text-lg flex-shrink-0"></i>
      </button>

      {/* Commandes */}
      <div className="bg-background-50 border border-background-200/40 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-background-200/40">
          <h3 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-shopping-bag-3-line text-accent-500"></i>
            Mes commandes &amp; achats
          </h3>
          {orders.length > 0 && (
            <button onClick={() => onOpenTab('orders')} className="text-xs text-foreground-500 hover:text-foreground-800 cursor-pointer whitespace-nowrap">
              Voir tout
            </button>
          )}
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mb-3">
              <i className="ri-shopping-bag-3-line text-xl text-foreground-400"></i>
            </div>
            <p className="text-sm text-foreground-500">Aucune commande pour le moment.</p>
            <p className="text-xs text-foreground-400 mt-1">Vos achats sur les sites Zifek apparaîtront ici.</p>
          </div>
        ) : (
          <div className="divide-y divide-background-200/40">
            {orders.slice(0, 6).map((o) => {
              const value = parseFloat(String(o.totalttc ?? o.sp ?? '0'));
              return (
                <div key={o.id} className="flex items-center gap-3 px-5 py-3.5">
                  <div className="w-9 h-9 rounded-lg bg-background-100 flex items-center justify-center flex-shrink-0">
                    <i className="ri-receipt-line text-foreground-500"></i>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground-900 truncate">
                      {o.titre || o.details || `Commande #${o.id}`}
                    </p>
                    <p className="text-xs text-foreground-400">
                      {fmtDate(o.date_time)} · {STATUS_LABELS[o.statut_com_client || o.statut_com_vendeur || ''] || o.statut_com_client || o.statut_com_vendeur || 'En cours'}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className="text-sm font-bold text-foreground-900 whitespace-nowrap block">
                      {money(isNaN(value) ? 0 : value, o.monaie || currency)}
                    </span>
                    {equivalence(isNaN(value) ? 0 : value, o.monaie || currency) && (
                      <span className="text-[10px] text-foreground-400 whitespace-nowrap block">
                        {equivalence(isNaN(value) ? 0 : value, o.monaie || currency)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Formations */}
      <div className="bg-background-50 border border-background-200/40 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-background-200/40">
          <h3 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-book-open-line text-primary-500"></i>
            Mes cours &amp; formations
          </h3>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
          </div>
        ) : formations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <div className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mb-3">
              <i className="ri-book-open-line text-xl text-foreground-400"></i>
            </div>
            <p className="text-sm text-foreground-500">Aucune formation pour le moment.</p>
          </div>
        ) : (
          <div className="divide-y divide-background-200/40">
            {formations.map((f) => (
              <div key={f.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="w-9 h-9 rounded-lg bg-secondary-100 flex items-center justify-center flex-shrink-0">
                  <i className="ri-play-circle-line text-secondary-700"></i>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground-900 truncate">{f.titre || `Formation #${f.id}`}</p>
                  <p className="text-xs text-foreground-400">
                    {Number(f.prix) > 0 ? money(Number(f.prix), currency) : 'Gratuit'}
                  </p>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-accent-50 text-accent-700 font-medium whitespace-nowrap">
                  Accès actif
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}