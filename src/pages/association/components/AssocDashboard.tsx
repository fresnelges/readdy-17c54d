import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { computeLatePayments, listCotisations, periodKey, periodLabel, type CotisationRow } from '@/lib/assocContributions';
import { listAssociationMembers } from '@/lib/assocMembers';

interface AssocDashboardProps {
  ownerId: number;
  currency: string;
}

interface MeetingLite {
  id: number;
  title: string;
  meeting_type: string | null;
  scheduled_at: string | null;
  status: string | null;
}

// Tableau de bord de synthèse : membres, cotisations, retards et réunions.
export default function AssocDashboard({ ownerId, currency }: AssocDashboardProps) {
  const [memberCount, setMemberCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [cotisations, setCotisations] = useState<CotisationRow[]>([]);
  const [meetings, setMeetings] = useState<MeetingLite[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const [members, rows, meetingRows] = await Promise.all([
        listAssociationMembers(ownerId).catch(() => []),
        listCotisations(ownerId).catch(() => []),
        supabase
          .from('assoc_meetings')
          .select('id, title, meeting_type, scheduled_at, status')
          .eq('owner_id', ownerId)
          .order('scheduled_at', { ascending: true })
          .limit(20),
      ]);
      setMemberCount(members.length);
      setActiveCount(members.filter((m) => (m.status || 'actif') === 'actif').length);
      setCotisations(rows);
      setMeetings(((meetingRows.data || []) as MeetingLite[]).filter((m) => !!m.scheduled_at));
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const today = new Date();
  const currentPeriod = periodKey(today.getFullYear(), today.getMonth());

  const monthRows = useMemo(
    () => cotisations.filter((r) => String(r.category || '') === currentPeriod),
    [cotisations, currentPeriod],
  );
  const monthExpected = monthRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const monthReceived = monthRows.filter((r) => r.validated).reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const late = useMemo(() => computeLatePayments(cotisations), [cotisations]);
  const lateTotal = late.reduce((sum, l) => sum + l.amount, 0);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return meetings
      .filter((m) => m.scheduled_at && new Date(m.scheduled_at).getTime() >= now - 86400000)
      .slice(0, 3);
  }, [meetings]);

  const stats = [
    {
      icon: 'ri-team-line',
      label: 'Membres',
      value: String(memberCount),
      hint: `${activeCount} actif(s)`,
      tone: 'bg-primary-100 text-primary-700',
    },
    {
      icon: 'ri-wallet-3-line',
      label: `Cotisations reçues — ${periodLabel(currentPeriod)}`,
      value: `${monthReceived.toLocaleString('fr-FR')} ${currency}`,
      hint: `${monthExpected > 0 ? Math.round((monthReceived / monthExpected) * 100) : 0}% de ${monthExpected.toLocaleString('fr-FR')} ${currency}`,
      tone: 'bg-accent-100 text-accent-900',
    },
    {
      icon: 'ri-alarm-warning-line',
      label: 'Retards de cotisation',
      value: String(late.length),
      hint: `${lateTotal.toLocaleString('fr-FR')} ${currency} en attente`,
      tone: 'bg-secondary-100 text-secondary-900',
    },
    {
      icon: 'ri-calendar-check-line',
      label: 'Réunions à venir',
      value: String(upcoming.length),
      hint: upcoming[0]?.scheduled_at
        ? `Prochaine le ${new Date(upcoming[0].scheduled_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
        : 'Aucune planifiée',
      tone: 'bg-background-200/70 text-foreground-700',
    },
  ];

  return (
    <section className="mb-5">
      <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-dashboard-3-line text-primary-500"></i>
            Tableau de bord
          </h2>
          <p className="text-[11px] text-foreground-500 mt-0.5">
            Vue d’ensemble des membres, des cotisations du mois et des réunions.
          </p>
        </div>
        <Link
          to="/association/finance"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 transition-colors no-underline whitespace-nowrap"
        >
          <i className="ri-arrow-right-up-line"></i>Gérer les cotisations
        </Link>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <div className="flex items-start justify-between gap-2">
              <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.tone}`}>
                <i className={stat.icon}></i>
              </span>
              {loading && <i className="ri-loader-4-line animate-spin text-foreground-300"></i>}
            </div>
            <p className="text-lg md:text-xl font-bold font-heading text-foreground-950 mt-3 leading-tight truncate">
              {stat.value}
            </p>
            <p className="text-[11px] text-foreground-500 mt-0.5 line-clamp-2">{stat.label}</p>
            <p className="text-[10px] text-foreground-400 mt-1 truncate">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3">
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
          <h3 className="text-xs font-bold text-foreground-900 flex items-center gap-1.5 mb-2.5">
            <i className="ri-calendar-event-line text-primary-500"></i>
            Prochaines réunions
          </h3>
          {upcoming.length === 0 ? (
            <p className="text-[11px] text-foreground-400 py-3">
              Aucune réunion planifiée.
              <Link to="/association/administration" className="text-primary-600 no-underline ml-1">
                Planifier une AG
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-background-200/60">
              {upcoming.map((meeting) => (
                <li key={meeting.id} className="flex items-start justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground-900 truncate">{meeting.title}</p>
                    <p className="text-[10px] text-foreground-400 mt-0.5">
                      {meeting.scheduled_at
                        ? new Date(meeting.scheduled_at).toLocaleDateString('fr-FR', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })
                        : '—'}
                    </p>
                  </div>
                  <span className="inline-flex px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
                    {meeting.status === 'tenue' ? 'Tenue' : 'Convocation'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
          <h3 className="text-xs font-bold text-foreground-900 flex items-center gap-1.5 mb-2.5">
            <i className="ri-flashlight-line text-accent-600"></i>
            Actions rapides
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              { to: '/association/finance', icon: 'ri-wallet-3-line', title: 'Cotisations', desc: 'Mois, retards, reçus' },
              { to: '/association/membres', icon: 'ri-team-line', title: 'Membres', desc: 'Répertoire et rôles' },
              { to: '/association/administration', icon: 'ri-survey-line', title: 'AG & réunions', desc: 'Convocations et PV' },
              { to: '/association/appstore', icon: 'ri-apps-2-line', title: 'AppStore', desc: 'Installer des apps' },
            ].map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="flex items-start gap-2 p-2.5 rounded-lg bg-background-100/70 hover:bg-background-200/60 transition-colors no-underline"
              >
                <i className={`${action.icon} text-sm text-foreground-600 mt-0.5`}></i>
                <span className="min-w-0">
                  <span className="block text-[11px] font-semibold text-foreground-900">{action.title}</span>
                  <span className="block text-[10px] text-foreground-400 truncate">{action.desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}