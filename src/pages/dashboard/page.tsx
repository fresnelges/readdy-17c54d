import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { getCommerceId } from '@/lib/ownership';
import { buildSubdomain, buildSubdomainHost } from '@/lib/domain';
import InstallAppCard from '@/components/feature/InstallAppCard';
import SiteClosedBanner from '@/pages/dashboard/components/SiteClosedBanner';

interface DashboardStats {
  todayVisits: number;
  totalVisits: number;
  todayOrders: number;
  todayRevenue: number;
  totalCustomers: number;
  aiSearchUnread: number;
}

const EMPTY_STATS: DashboardStats = {
  todayVisits: 0,
  totalVisits: 0,
  todayOrders: 0,
  todayRevenue: 0,
  totalCustomers: 0,
  aiSearchUnread: 0,
};

/**
 * Tableau de bord marchand — version compacte.
 * Priorité : quatre indicateurs lisibles d'un coup d'œil, un raccourci
 * vers l'action utile, et rien d'autre. Les détails vivent dans les pages
 * dédiées (analytics, commandes, paiements, clients).
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const merchantId = user ? getCommerceId(user) : null;
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [statsLoading, setStatsLoading] = useState(true);
  const [customDomain, setCustomDomain] = useState<string | null>(null);
  const [domainActive, setDomainActive] = useState(false);
  const [copied, setCopied] = useState('');
  const [contentCount, setContentCount] = useState<number | null>(null);
  const [storeDone, setStoreDone] = useState(false);
  const [paymentDone, setPaymentDone] = useState(false);

  // Indicateurs du jour.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const fetchStats = async () => {
      setStatsLoading(true);
      try {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayISO = todayStart.toISOString();
        const commerceId = getCommerceId(user);

        const [visitRes, totalVisitRes, commandeRes, aiUnreadRes] = await Promise.all([
          supabase
            .from('visitesiteweb')
            .select('*', { count: 'exact', head: true })
            .eq('boutique_nom', user.nomcommerce)
            .gte('date', todayISO),
          supabase
            .from('visitesiteweb')
            .select('*', { count: 'exact', head: true })
            .eq('boutique_nom', user.nomcommerce),
          commerceId
            ? supabase
                .from('commande')
                .select('nomclient, email, tel, user_id, totalttc, date_time')
                .eq('idvendeur', commerceId)
                .order('date_time', { ascending: false })
                .limit(1000)
            : Promise.resolve({ data: [] as Array<{ nomclient: string | null; email: string | null; tel: string | null; user_id: string | null; totalttc: string | null; date_time: string | null }> }),
          supabase
            .from('core_notifications')
            .select('*', { count: 'exact', head: true })
            .eq('recipient_user_id', user.id)
            .eq('type', 'ai_customer_search')
            .eq('status', 'pending'),
        ]);

        if (cancelled) return;

        const rows = (commandeRes.data || []) as Array<{
          nomclient: string | null;
          email: string | null;
          tel: string | null;
          user_id: string | null;
          totalttc: string | null;
          date_time: string | null;
        }>;

        let todayOrders = 0;
        let todayRevenue = 0;
        const seen = new Set<string>();
        for (const c of rows) {
          const d = c.date_time ? new Date(c.date_time) : null;
          if (d && d >= todayStart) {
            todayOrders += 1;
            const amount = parseFloat(String(c.totalttc ?? '0'));
            if (!Number.isNaN(amount)) todayRevenue += amount;
          }
          const key = (c.user_id || c.email || c.tel || c.nomclient || '').trim().toLowerCase();
          if (key) seen.add(key);
        }

        setStats({
          todayVisits: visitRes.count || 0,
          totalVisits: totalVisitRes.count || 0,
          todayOrders,
          todayRevenue,
          totalCustomers: seen.size,
          aiSearchUnread: aiUnreadRes.count || 0,
        });
      } catch {
        /* les indicateurs ne doivent pas bloquer la page */
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    };

    void fetchStats();
    return () => { cancelled = true; };
  }, [user]);

  // Contenu publié : sert uniquement à l'étape « contenu ajouté ».
  useEffect(() => {
    if (!user) return;
    const commerceId = getCommerceId(user);
    if (!commerceId) return;
    let cancelled = false;
    (async () => {
      try {
        const [prod, serv] = await Promise.all([
          supabase.from('product_items').select('id', { count: 'exact', head: true }).eq('idcommerce', commerceId),
          supabase.from('nospartenairesservices').select('id', { count: 'exact', head: true }).eq('idcommerce', commerceId),
        ]);
        if (!cancelled) setContentCount((prod.count || 0) + (serv.count || 0));
      } catch {
        if (!cancelled) setContentCount(0);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  // Boutique personnalisée + moyen de paiement actif.
  useEffect(() => {
    if (!user) return;
    const commerceId = getCommerceId(user);
    if (!commerceId) return;
    let cancelled = false;
    (async () => {
      try {
        const [homeRes, themeRes, txRes] = await Promise.all([
          supabase.from('merchant_home_config').select('idcommerce').eq('idcommerce', commerceId).maybeSingle(),
          supabase.from('sitewebthemeactuelle').select('id').eq('idcommerce', commerceId).eq('status', 'active').limit(1).maybeSingle(),
          supabase.from('transactions').select('id').eq('id_receiver', commerceId).limit(1).maybeSingle(),
        ]);
        if (cancelled) return;
        setStoreDone(Boolean(homeRes.data) || Boolean(themeRes.data));
        setPaymentDone(Boolean(txRes.data));
      } catch {
        /* best-effort */
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  // Domaine personnalisé.
  useEffect(() => {
    if (!user) return;
    supabase
      .from('websitedomain')
      .select('domaine, verified, is_active')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.domaine) {
          setCustomDomain(data.domaine.replace(/^https?:\/\//, '').replace(/\/+$/, ''));
          setDomainActive(!!data.is_active);
        }
      })
      .catch(() => {});
  }, [user]);

  const copy = (value: string, key: string) => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(''), 2000);
    }).catch(() => {});
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <div className="text-center">
          <i className="ri-loader-4-line animate-spin text-3xl text-primary-500 mb-4 block"></i>
          <p className="text-foreground-500">Chargement...</p>
        </div>
      </div>
    );
  }

  const shopUrl = buildSubdomain(user.user_name);
  const myLinksUrl = user.user_name ? `${shopUrl}/mylinks` : '';

  const tiles = [
    {
      icon: 'ri-eye-line',
      label: 'Visites aujourd’hui',
      value: stats.todayVisits.toLocaleString(),
      sub: `${stats.totalVisits.toLocaleString()} au total`,
      color: 'bg-primary-100 text-primary-700',
      link: '/dashboard/analytics',
    },
    {
      icon: 'ri-file-list-3-line',
      label: 'Commandes du jour',
      value: stats.todayOrders.toLocaleString(),
      sub: 'Depuis minuit',
      color: 'bg-accent-100 text-accent-700',
      link: '/dashboard/orders',
    },
    {
      icon: 'ri-money-dollar-circle-line',
      label: 'Revenus du jour',
      value: `${stats.todayRevenue.toLocaleString()} ${user.monaie}`,
      sub: `Solde ${(user.solde || 0).toLocaleString()} ${user.monaie}`,
      color: 'bg-secondary-100 text-secondary-700',
      link: '/dashboard/payments',
    },
    {
      icon: 'ri-user-line',
      label: 'Clients',
      value: stats.totalCustomers.toLocaleString(),
      sub: 'Enregistrés',
      color: 'bg-background-200/70 text-foreground-700',
      link: '/dashboard/customers',
    },
  ];

  const steps = [
    { done: (contentCount || 0) > 0, label: 'Contenu', icon: 'ri-shopping-bag-3-line', to: '/dashboard/products/new' },
    { done: storeDone, label: 'Boutique', icon: 'ri-palette-line', to: '/dashboard/store' },
    { done: domainActive, label: 'Domaine', icon: 'ri-global-line', to: '/dashboard/settings?tab=domain' },
    { done: paymentDone, label: 'Paiement', icon: 'ri-bank-card-line', to: '/dashboard/payments' },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done);
  const progress = Math.round((doneCount / steps.length) * 100);

  const quickLinks: Array<{ icon: string; label: string; link: string; badge?: number }> = [
    { icon: 'ri-add-line', label: 'Produit', link: '/dashboard/products/new' },
    { icon: 'ri-service-line', label: 'Service', link: '/dashboard/services/new' },
    { icon: 'ri-file-list-3-line', label: 'Commandes', link: '/dashboard/orders' },
    { icon: 'ri-calendar-check-line', label: 'Réservations', link: '/dashboard/apps/zcalendar' },
    { icon: 'ri-article-line', label: 'Blog', link: '/dashboard/blog' },
    { icon: 'ri-robot-2-line', label: 'Recherches IA', link: '/dashboard/socle?tab=notifications', badge: stats.aiSearchUnread },
    { icon: 'ri-plug-line', label: 'Mes intégrations', link: '/dashboard/settings?tab=integrations' },
  ];

  return (
    <div className="p-4 md:p-6 max-w-[1400px]">
      <SiteClosedBanner userId={user.id} />

      {/* En-tête compact */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950 truncate">
            Bonjour, {user.name.split(' ')[0]}
          </h1>
          <p className="text-xs text-foreground-500 truncate">
            {user.nomcommerce} · {user.monaie}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={shopUrl}
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-background-200/70 bg-background-50 text-[11px] font-medium text-foreground-700 hover:border-primary-300/70 whitespace-nowrap"
          >
            <i className="ri-global-line text-primary-600"></i>
            {buildSubdomainHost(user.user_name)}
            <i className="ri-external-link-line text-foreground-400"></i>
          </a>
          <button
            onClick={() => copy(shopUrl, 'shop')}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-background-200/70 bg-background-50 text-foreground-500 hover:text-primary-600 cursor-pointer"
            title="Copier le lien de la boutique"
          >
            <i className={`text-sm ${copied === 'shop' ? 'ri-check-line text-accent-600' : 'ri-file-copy-line'}`}></i>
          </button>
        </div>
      </div>

      {/* Indicateurs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            to={tile.link}
            className="group bg-background-50 border border-background-200/70 rounded-lg p-3 hover:border-primary-300/70 transition-colors cursor-pointer min-w-0"
          >
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`w-7 h-7 rounded-md ${tile.color} flex items-center justify-center flex-shrink-0`}>
                <i className={`${tile.icon} text-sm`}></i>
              </span>
              <span className="text-[11px] text-foreground-500 truncate">{tile.label}</span>
            </div>
            <p className="text-base md:text-lg font-bold font-heading text-foreground-950 truncate">
              {statsLoading ? (
                <span className="inline-block w-12 h-5 bg-background-200/70 rounded animate-pulse"></span>
              ) : (
                tile.value
              )}
            </p>
            <p className="text-[10px] text-foreground-400 truncate mt-0.5">{tile.sub}</p>
          </Link>
        ))}
      </div>

      {/* Progression de mise en route — une seule ligne */}
      {contentCount !== null && doneCount < steps.length && nextStep && (
        <div className="mb-4 rounded-lg border border-primary-200/60 bg-primary-50/40 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-8 h-8 rounded-full bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
              <i className="ri-rocket-2-line"></i>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs font-semibold text-foreground-900">Mise en route · {doneCount}/{steps.length}</p>
                <div className="flex items-center gap-1.5">
                  {steps.map((step) => (
                    <span
                      key={step.label}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                        step.done ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-500'
                      }`}
                      title={step.label}
                    >
                      <i className={step.done ? 'ri-check-line' : step.icon}></i>
                      {step.label}
                    </span>
                  ))}
                </div>
              </div>
              <div className="h-1.5 rounded-full bg-background-200/70 overflow-hidden mt-1.5 max-w-xs">
                <div className="h-full rounded-full bg-primary-500 transition-all duration-500" style={{ width: `${progress}%` }}></div>
              </div>
            </div>
          </div>
          <Link
            to={nextStep.to}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors flex-shrink-0"
          >
            <i className={nextStep.icon}></i>
            Continuer : {nextStep.label}
          </Link>
        </div>
      )}

      {/* Raccourcis */}
      <div className="mb-4">
        <div className="flex flex-wrap gap-1.5">
          {quickLinks.map((action) => (
            <Link
              key={action.label}
              to={action.link}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-background-200/70 bg-background-50 text-[11px] font-medium text-foreground-700 hover:border-primary-300/70 hover:text-primary-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <i className={action.icon}></i>
              {action.label}
              {typeof action.badge === 'number' && action.badge > 0 && (
                <span className="min-w-[16px] h-4 px-1 rounded-full bg-accent-500 text-background-50 text-[9px] font-bold flex items-center justify-center">
                  {action.badge > 99 ? '99+' : action.badge}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      {/* Liens de la boutique */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-3 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold whitespace-nowrap">Sous-domaine</span>
            <span className="text-xs text-foreground-800 truncate">{buildSubdomainHost(user.user_name)}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {customDomain && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap ${
                  domainActive ? 'bg-accent-100 text-accent-900' : 'bg-amber-100 text-amber-800'
                }`}
              >
                <i className={domainActive ? 'ri-shield-check-line' : 'ri-time-line'}></i>
                {customDomain}
              </span>
            )}
            {myLinksUrl && (
              <button
                onClick={() => copy(myLinksUrl, 'mylinks')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background-100 text-foreground-600 text-[10px] font-medium whitespace-nowrap hover:bg-background-200/70 cursor-pointer"
              >
                <i className={copied === 'mylinks' ? 'ri-check-line text-accent-600' : 'ri-links-line'}></i>
                MyLinks
              </button>
            )}
            <Link
              to="/dashboard/settings?tab=domain"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-foreground-500 hover:text-foreground-800 whitespace-nowrap"
            >
              <i className="ri-settings-3-line"></i>Domaine
            </Link>
          </div>
        </div>
      </div>

      <InstallAppCard variant="merchant" />
    </div>
  );
}