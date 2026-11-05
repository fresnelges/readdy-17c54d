import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  computeCreatorStats,
  fetchCreatorCollaborations,
  fetchCreatorEvents,
  fetchCreatorLinks,
  fetchOpenMissions,
  collabStatusMeta,
  type CreatorCollaboration,
  type CreatorLinkEvent,
  type CreatorLink,
  type OpenMission,
} from '@/lib/creator';

function money(value: number, currency: string): string {
  return `${Math.round(value).toLocaleString('fr-FR')} ${currency}`;
}

function daysLeft(date: string | null): string {
  if (!date) return 'Sans échéance';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Sans échéance';
  const diff = Math.ceil((d.getTime() - Date.now()) / 86400000);
  if (diff < 0) return `Échéance dépassée (${Math.abs(diff)} j)`;
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return 'Demain';
  return `Dans ${diff} jours`;
}

export default function CreatorHomePage() {
  const { user } = useAuth();
  const [links, setLinks] = useState<CreatorLink[]>([]);
  const [events, setEvents] = useState<CreatorLinkEvent[]>([]);
  const [collabs, setCollabs] = useState<CreatorCollaboration[]>([]);
  const [missions, setMissions] = useState<OpenMission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [l, e, c, m] = await Promise.all([
        fetchCreatorLinks(user.id),
        fetchCreatorEvents(user.id, 120),
        fetchCreatorCollaborations(user.id),
        fetchOpenMissions(6),
      ]);
      setLinks(l);
      setEvents(e);
      setCollabs(c);
      setMissions(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger votre activité.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => computeCreatorStats(links, events, collabs), [links, events, collabs]);
  const currency = user?.monaie || 'MAD';

  const todo = collabs
    .filter((c) => ['en_attente', 'acceptee', 'en_cours'].includes(String(c.status)))
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
    .slice(0, 4);

  const cards = [
    { icon: 'ri-money-dollar-circle-line', label: 'Revenus générés', value: money(stats.revenue, currency), tone: 'bg-primary-100 text-primary-700', to: '/createur/stats' },
    { icon: 'ri-team-line', label: 'Collaborations actives', value: String(stats.activeCollaborations), tone: 'bg-accent-100 text-accent-700', to: '/createur/missions' },
    { icon: 'ri-cursor-line', label: 'Clics générés', value: stats.clicks.toLocaleString('fr-FR'), tone: 'bg-secondary-100 text-secondary-700', to: '/createur/liens' },
    { icon: 'ri-checkbox-circle-line', label: 'Missions réalisées', value: String(stats.missionsDone), tone: 'bg-primary-50 text-primary-600', to: '/createur/stats' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">
          Bonjour, {user?.name?.split(' ')[0] || 'Créateur'} 👋
        </h1>
        <p className="text-sm text-foreground-500 mt-1">Voici ton activité cette semaine.</p>
      </div>

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        {cards.map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5 hover:border-primary-300/70 transition-colors cursor-pointer group"
          >
            <span className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${card.tone}`}>
              <i className={card.icon}></i>
            </span>
            <p className="text-xl md:text-2xl font-bold font-heading text-foreground-950 leading-tight">
              {loading ? <span className="inline-block w-16 h-6 rounded bg-background-200/70 animate-pulse"></span> : card.value}
            </p>
            <p className="text-[11px] md:text-xs text-foreground-500 mt-1">{card.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {/* À faire */}
        <div className="lg:col-span-2 bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 md:px-5 h-12 border-b border-background-200/70">
            <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-task-line text-accent-600"></i>À faire
            </h2>
            <Link to="/createur/missions" className="text-xs text-foreground-500 hover:text-foreground-800 whitespace-nowrap cursor-pointer">
              Tout voir <i className="ri-arrow-right-line"></i>
            </Link>
          </div>
          {loading ? (
            <div className="p-6 space-y-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-lg bg-background-100 animate-pulse"></div>)}
            </div>
          ) : todo.length === 0 ? (
            <div className="py-10 px-6 text-center">
              <span className="w-12 h-12 rounded-full bg-accent-50 text-accent-600 flex items-center justify-center mx-auto mb-3">
                <i className="ri-check-double-line text-xl"></i>
              </span>
              <p className="text-sm font-medium text-foreground-700">Rien en attente</p>
              <p className="text-xs text-foreground-500 mt-1">Toutes tes collaborations sont à jour.</p>
              <Link
                to="/createur/missions"
                className="inline-flex items-center gap-1.5 mt-3 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
              >
                <i className="ri-compass-3-line"></i>Découvrir les opportunités
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-background-200/70">
              {todo.map((c) => {
                const meta = collabStatusMeta(c.status);
                return (
                  <li key={c.id} className="px-4 md:px-5 py-3.5 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                      <i className="ri-megaphone-line"></i>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground-900 truncate">{c.title}</p>
                      <p className="text-[11px] text-foreground-500 truncate">
                        {c.shop_name || 'Boutique partenaire'} · {daysLeft(c.due_date)}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${meta.className}`}>{meta.label}</span>
                        {Number(c.amount) > 0 && (
                          <span className="text-[11px] font-semibold text-foreground-700">{money(Number(c.amount), String(c.currency || currency))}</span>
                        )}
                      </div>
                    </div>
                    <Link
                      to="/createur/missions"
                      className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:text-primary-800 whitespace-nowrap flex-shrink-0"
                    >
                      Détails <i className="ri-arrow-right-line"></i>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Accès rapides */}
        <div className="space-y-3">
          <Link
            to="/createur/liens"
            className="block bg-primary-500 text-background-50 rounded-lg p-5 hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-background-50/20 flex items-center justify-center mb-3">
              <i className="ri-links-line text-lg"></i>
            </span>
            <p className="text-sm font-bold">Mes liens & codes promo</p>
            <p className="text-[11px] opacity-90 mt-1 leading-relaxed">
              Génère ton lien personnel, suis tes clics, tes commandes et tes commissions.
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold mt-3">
              Ouvrir <i className="ri-arrow-right-line"></i>
            </span>
          </Link>
          <Link
            to="/createur/professionnels"
            className="block bg-background-50 border border-background-200/70 rounded-lg p-5 hover:border-accent-300 transition-colors cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center mb-3">
              <i className="ri-store-3-line text-lg"></i>
            </span>
            <p className="text-sm font-bold text-foreground-950">Professionnels</p>
            <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">
              Toutes les boutiques Zifek et leurs produits, services et offres à promouvoir.
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-700 mt-3">
              Explorer <i className="ri-arrow-right-line"></i>
            </span>
          </Link>
        </div>
      </div>

      {/* Opportunités */}
      <div className="bg-background-100/60 border border-background-200/70 rounded-lg p-4 md:p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-compass-3-line text-primary-600"></i>Découvrir les opportunités
          </h2>
          <Link to="/createur/missions" className="text-xs text-foreground-500 hover:text-foreground-800 whitespace-nowrap cursor-pointer">
            Voir toutes les missions <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-lg bg-background-50 animate-pulse"></div>)}
          </div>
        ) : missions.length === 0 ? (
          <p className="text-xs text-foreground-500 py-4 text-center">
            Aucune campagne publiée pour le moment. Reviens bientôt.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {missions.map((m) => (
              <Link
                key={m.id}
                to="/createur/missions"
                className="bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-primary-300/70 transition-colors cursor-pointer"
              >
                <span className="inline-flex px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold mb-2 whitespace-nowrap">
                  {(m.type_contenu || 'Contenu').toString()}
                </span>
                <p className="text-sm font-semibold text-foreground-900 line-clamp-2">{m.titre || 'Campagne'}</p>
                <p className="text-[11px] text-foreground-500 mt-1 truncate">{m.auteur_nom || 'Annonceur Zifek'}</p>
                <div className="flex items-center justify-between gap-2 mt-2.5">
                  <span className="text-xs font-bold text-primary-700">
                    {Number(m.tarif_1000_vues) > 0 ? `${Number(m.tarif_1000_vues).toLocaleString('fr-FR')} ${m.monaie || currency} / 1000 vues` : 'Rémunération à définir'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}