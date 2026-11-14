import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import DataRecordModule from '@/components/feature/DataRecordModule';
import { ASSOC_SECTIONS, getAssocSection } from '@/pages/association/sections';
import AssociationOrganigramPage from '@/pages/association/organigramme/page';
import AssocDashboard from '@/pages/association/components/AssocDashboard';
import AffiliationPanel from '@/pages/dashboard/affiliation/components/AffiliationPanel';
import {
  exportAssocFinanceReport,
  exportAssocMinutes,
  type AssocFinanceRow,
  type AssocMeetingRow,
} from '@/lib/assocExport';

interface OrgTotals {
  members: number;
  organs: number;
  meetings: number;
  projects: number;
  income: number;
  expense: number;
}

export default function AssociationPage() {
  const { user } = useAuth();
  const params = useParams();
  const section = getAssocSection(params.section);
  const [totals, setTotals] = useState<OrgTotals>({ members: 0, organs: 0, meetings: 0, projects: 0, income: 0, expense: 0 });
  const [refreshKey, setRefreshKey] = useState(0);

  const loadTotals = useCallback(async () => {
    if (!user) return;
    try {
      const [members, organs, meetings, projects, finances] = await Promise.all([
        supabase.from('assoc_members').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
        supabase.from('assoc_organs').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
        supabase.from('assoc_meetings').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
        supabase.from('assoc_projects').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
        supabase.from('assoc_finances').select('kind, amount').eq('owner_id', user.id),
      ]);
      const rows = (finances.data || []) as Array<{ kind: string | null; amount: number | null }>;
      const income = rows
        .filter((r) => ['cotisation', 'contribution', 'subvention'].includes(String(r.kind)))
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      const expense = rows
        .filter((r) => String(r.kind) === 'depense')
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      setTotals({
        members: members.count || 0,
        organs: organs.count || 0,
        meetings: meetings.count || 0,
        projects: projects.count || 0,
        income,
        expense,
      });
    } catch {
      /* best-effort : les modules affichent leurs propres erreurs */
    }
  }, [user]);

  useEffect(() => {
    void loadTotals();
  }, [loadTotals, refreshKey]);

  const currency = user?.monaie || 'MAD';
  const balance = useMemo(() => totals.income - totals.expense, [totals]);
  const onChanged = () => setRefreshKey((k) => k + 1);

  // 📄 Export PDF : rapport financier (recettes / dépenses / solde + détail)
  // et procès-verbaux des réunions. Les données sont relues à la demande pour
  // que le document soit toujours à jour.
  const [exporting, setExporting] = useState<'finance' | 'minutes' | null>(null);
  const orgName = user?.nomcommerce || user?.name || 'Mon association';

  const exportFinance = async () => {
    if (!user || exporting) return;
    setExporting('finance');
    try {
      const { data } = await supabase
        .from('assoc_finances')
        .select('kind, label, amount, category, entry_date, receipt_url, validated')
        .eq('owner_id', user.id)
        .order('entry_date', { ascending: false });
      exportAssocFinanceReport((data || []) as AssocFinanceRow[], {
        orgName,
        currency,
        userName: user.name,
      });
    } catch {
      /* l'export ne doit rien casser */
    } finally {
      setExporting(null);
    }
  };

  const exportMinutes = async () => {
    if (!user || exporting) return;
    setExporting('minutes');
    try {
      const { data } = await supabase
        .from('assoc_meetings')
        .select('title, meeting_type, scheduled_at, location, agenda, minutes, status')
        .eq('owner_id', user.id)
        .order('scheduled_at', { ascending: false });
      exportAssocMinutes((data || []) as AssocMeetingRow[], {
        orgName,
        currency,
        userName: user.name,
      });
    } catch {
      /* l'export ne doit rien casser */
    } finally {
      setExporting(null);
    }
  };

  const kpis = [
    { icon: 'ri-team-line', label: 'Membres', value: String(totals.members), tone: 'bg-primary-100 text-primary-700' },
    { icon: 'ri-organization-chart', label: 'Organes', value: String(totals.organs), tone: 'bg-accent-100 text-accent-700' },
    { icon: 'ri-calendar-check-line', label: 'Réunions', value: String(totals.meetings), tone: 'bg-secondary-100 text-secondary-700' },
    { icon: 'ri-projector-line', label: 'Projets', value: String(totals.projects), tone: 'bg-background-200/70 text-foreground-700' },
    { icon: 'ri-wallet-3-line', label: 'Solde', value: `${balance.toLocaleString('fr-FR')} ${currency}`, tone: 'bg-primary-50 text-primary-700' },
  ];

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      {section.key === 'organigramme' && <AssociationOrganigramPage />}

      {section.key === 'affiliation' && (
        <div className="max-w-5xl">
          <AffiliationPanel />
        </div>
      )}

      {section.key === 'gouvernance' && (
        <>
          <AssocDashboard ownerId={Number(user?.id || 0)} currency={currency} />

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-5">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${kpi.tone}`}>
                  <i className={kpi.icon}></i>
                </span>
                <p className="text-lg md:text-xl font-bold font-heading text-foreground-950 leading-tight truncate">{kpi.value}</p>
                <p className="text-[11px] text-foreground-500 mt-1">{kpi.label}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
            <Link
              to="/association/appstore"
              className="bg-background-50 border border-primary-200/70 rounded-lg p-4 hover:border-primary-300 transition-colors cursor-pointer flex items-start gap-3"
            >
              <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                <i className="ri-apps-2-line"></i>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground-900">AppStore</p>
                <p className="text-[11px] text-foreground-500 line-clamp-2">
                  Installez Zifek Finance, GestionPro, Communauté et les autres applications dans votre espace.
                </p>
              </div>
            </Link>
            <Link
              to="/association/users"
              className="bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-primary-300 transition-colors cursor-pointer flex items-start gap-3"
            >
              <span className="w-9 h-9 rounded-lg bg-accent-100 text-accent-900 flex items-center justify-center flex-shrink-0">
                <i className="ri-user-settings-line"></i>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground-900">Gestion d&apos;utilisateurs</p>
                <p className="text-[11px] text-foreground-500 line-clamp-2">
                  Créez les rôles de votre association et attribuez-les à vos membres.
                </p>
              </div>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
            {ASSOC_SECTIONS.filter((s) => ['administration', 'communication', 'archives'].includes(s.key)).map((s) => (
              <Link
                key={s.key}
                to={`/association/${s.key}`}
                className="bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-primary-300/70 transition-colors cursor-pointer flex items-start gap-3"
              >
                <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-700 flex items-center justify-center flex-shrink-0">
                  <i className={s.icon}></i>
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground-900">{s.short}</p>
                  <p className="text-[11px] text-foreground-500 line-clamp-2">{s.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {section.finance && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <p className="text-xs text-foreground-500">
            Rapport financier et justificatifs — exportables en PDF pour l'assemblée.
          </p>
          <button
            type="button"
            onClick={() => void exportFinance()}
            disabled={exporting !== null}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-foreground-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <i className={exporting === 'finance' ? 'ri-loader-4-line animate-spin' : 'ri-file-pdf-2-line'}></i>
            Exporter le rapport financier (PDF)
          </button>
        </div>
      )}

      {section.key === 'administration' && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3 bg-background-50 border border-background-200/70 rounded-lg p-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-900">Procès-verbaux des réunions</p>
            <p className="text-xs text-foreground-500 mt-0.5">
              Éditez le recueil des procès-verbaux (ordre du jour et comptes rendus) en PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void exportMinutes()}
            disabled={exporting !== null}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <i className={exporting === 'minutes' ? 'ri-loader-4-line animate-spin' : 'ri-file-pdf-2-line'}></i>
            Exporter les procès-verbaux (PDF)
          </button>
        </div>
      )}

      {section.finance && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <p className="text-[11px] text-foreground-500">Cotisations & subventions</p>
            <p className="text-xl font-bold font-heading text-accent-700 mt-1">{totals.income.toLocaleString('fr-FR')} {currency}</p>
          </div>
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <p className="text-[11px] text-foreground-500">Dépenses</p>
            <p className="text-xl font-bold font-heading text-foreground-900 mt-1">{totals.expense.toLocaleString('fr-FR')} {currency}</p>
          </div>
          <div className="bg-primary-500 text-background-50 rounded-lg p-4">
            <p className="text-[11px] opacity-90">Solde de trésorerie</p>
            <p className="text-xl font-bold font-heading mt-1">{balance.toLocaleString('fr-FR')} {currency}</p>
          </div>
        </div>
      )}

      {section.security && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 mb-5">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2 mb-3">
            <i className="ri-shield-keyhole-line text-primary-600"></i>Protection du compte
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { icon: 'ri-lock-password-line', title: 'Authentification', desc: 'Accès protégé par identifiant et mot de passe.', tone: 'bg-accent-100 text-accent-700' },
              { icon: 'ri-shield-user-line', title: 'Rôles & permissions', desc: 'Chaque membre dispose du niveau d’accès de son rôle.', tone: 'bg-primary-100 text-primary-700' },
              { icon: 'ri-database-2-line', title: 'Sauvegardes', desc: 'Les données sont hébergées et sauvegardées côté serveur.', tone: 'bg-secondary-100 text-secondary-700' },
              { icon: 'ri-file-shield-2-line', title: 'Données personnelles', desc: 'Accès limité aux membres autorisés (RGPD).', tone: 'bg-background-200/70 text-foreground-700' },
            ].map((item) => (
              <div key={item.title} className="rounded-lg bg-background-100/70 p-3.5">
                <span className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${item.tone}`}>
                  <i className={`${item.icon} text-sm`}></i>
                </span>
                <p className="text-xs font-semibold text-foreground-900">{item.title}</p>
                <p className="text-[11px] text-foreground-500 mt-0.5 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`space-y-4 ${section.key === 'organigramme' || section.key === 'affiliation' ? 'hidden' : ''}`}>
        {section.modules.map((mod) => (
          <DataRecordModule
            key={`${mod.table}-${mod.title}-${refreshKey}`}
            {...mod}
            ownerId={user?.id || 0}
            currency={currency}
            onChanged={onChanged}
          />
        ))}
      </div>

      <p className={`text-[11px] text-foreground-400 mt-5 ${section.key === 'organigramme' || section.key === 'affiliation' ? 'hidden' : ''}`}>
        Toutes les données sont enregistrées sur votre espace sécurisé et accessibles uniquement par votre association.
      </p>
    </div>
  );
}