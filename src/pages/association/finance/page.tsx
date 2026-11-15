import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { listAssociationMembers, resolveUserIdByEmail, type AssocMemberRow } from '@/lib/assocMembers';
import {
  MONTHS_FR,
  computeLatePayments,
  generateYearCotisations,
  getAssocSettings,
  getReminderSettings,
  sendMonthlyReminders,
  setRemindersEnabled,
  listCotisations,
  markCotisationPaid,
  periodKey,
  periodLabel,
  saveAssocSettings,
  saveMonthCotisations,
  type CotisationRow,
  type LatePayment,
} from '@/lib/assocContributions';
import { downloadCotisationReceipt, emailCotisationReceipt, type CotisationReceiptData } from '@/lib/assocReceipts';
import ContributionControls from './components/ContributionControls';
import MonthlyCotisationTable, { type DraftEntry } from './components/MonthlyCotisationTable';

// ─────────────────────────────────────────────────────────────
// /association/finance — Cotisations mensuelles
//
// • Montant de cotisation par défaut, mémorisé pour l'association.
// • Génération des 12 mois d'une année en un clic (mois existants conservés).
// • Reçu PDF téléchargeable et envoyé au membre par e-mail.
// • Retards de paiement et rappels.
// ─────────────────────────────────────────────────────────────

const today = new Date();

export default function AssociationFinancePage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);
  const currency = user?.monaie || 'MAD';
  const orgName = user?.nomcommerce || user?.name || 'Mon association';

  const [year, setYear] = useState(today.getFullYear());
  const [monthIndex, setMonthIndex] = useState(today.getMonth());
  const [members, setMembers] = useState<AssocMemberRow[]>([]);
  const [rows, setRows] = useState<CotisationRow[]>([]);
  const [draft, setDraft] = useState<Record<string, DraftEntry>>({});
  const [defaultAmount, setDefaultAmount] = useState('');
  const [savingDefault, setSavingDefault] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');
  const [emailing, setEmailing] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderBusy, setReminderBusy] = useState(false);
  const autoReminderDone = useRef(false);

  const period = periodKey(year, monthIndex);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 5000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [memberList, cotisations] = await Promise.all([
        listAssociationMembers(ownerId),
        listCotisations(ownerId),
      ]);
      setMembers(memberList.filter((m) => (m.status || 'actif') !== 'suspendu'));
      setRows(cotisations);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les cotisations.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Montant de cotisation par défaut enregistré par l'association.
  useEffect(() => {
    if (!ownerId) return;
    let alive = true;
    getAssocSettings(ownerId)
      .then((settings) => {
        if (!alive) return;
        if (settings.defaultCotisation != null) setDefaultAmount(String(settings.defaultCotisation));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ownerId]);

  // Alimente le brouillon du mois sélectionné à partir des données enregistrées.
  useEffect(() => {
    setDraft((prev) => {
      const next: Record<string, DraftEntry> = {};
      members.forEach((member) => {
        const found = rows.find(
          (r) => String(r.category || '') === period && String(r.label || '').toLowerCase() === member.full_name.toLowerCase(),
        );
        const previous = prev[member.full_name];
        next[member.full_name] = {
          amount: found?.amount != null ? String(found.amount) : (previous?.amount ?? defaultAmount),
          paid: found ? found.validated === true : (previous?.paid ?? false),
        };
      });
      return next;
    });
  }, [members, rows, period, defaultAmount]);

  const monthRows = useMemo(() => rows.filter((r) => String(r.category || '') === period), [rows, period]);

  // Réglage des rappels mensuels.
  useEffect(() => {
    if (!ownerId) return;
    getReminderSettings(ownerId)
      .then((settings) => setReminderEnabled(settings.enabled))
      .catch(() => undefined);
  }, [ownerId]);

  // Rappel automatique : une seule fois par mois, aux membres dont la
  // cotisation du mois courant n'a pas été reçue.
  useEffect(() => {
    if (!ownerId || loading || autoReminderDone.current) return;
    if (members.length === 0) return;
    const rowsOfMonth = rows.filter((r) => String(r.category || '') === period);
    if (rowsOfMonth.length === 0) return;
    autoReminderDone.current = true;
    void (async () => {
      try {
        const result = await sendMonthlyReminders(ownerId, orgName, currency, members, rowsOfMonth);
        if (!result.alreadyDone && result.sent > 0) {
          flash(`${result.sent} rappel(s) mensuel(s) envoyé(s) automatiquement aux membres en attente.`);
        }
      } catch {
        autoReminderDone.current = false;
      }
    })();
  }, [ownerId, loading, members, rows, period, orgName, currency]);

  const toggleReminders = async (value: boolean) => {
    setReminderEnabled(value);
    try {
      await setRemindersEnabled(ownerId, value);
      flash(value ? 'Rappels mensuels automatiques activés.' : 'Rappels mensuels automatiques désactivés.');
    } catch {
      setReminderEnabled(!value);
      setError("Le réglage des rappels n'a pas pu être enregistré.");
    }
  };

  const sendRemindersNow = async () => {
    if (reminderBusy || !ownerId) return;
    setReminderBusy(true);
    setError('');
    try {
      const result = await sendMonthlyReminders(ownerId, orgName, currency, members, monthRows, true);
      flash(
        result.sent > 0
          ? `${result.sent} rappel(s) envoyé(s) pour ${periodLabel(period)}${result.skipped > 0 ? ` (${result.skipped} membre(s) sans compte Zifek)` : ''}.`
          : 'Aucun membre à relancer pour ce mois.',
      );
    } catch {
      setError("Les rappels n'ont pas pu être envoyés.");
    } finally {
      setReminderBusy(false);
    }
  };

  const monthTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    rows.forEach((r) => {
      const key = String(r.category || '');
      if (!key) return;
      totals[key] = (totals[key] || 0) + Number(r.amount || 0);
    });
    return totals;
  }, [rows]);

  const summary = useMemo(() => {
    const expected = monthRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const received = monthRows.filter((r) => r.validated).reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const missing = monthRows.filter((r) => !r.validated).length;
    return { expected, received, pending: expected - received, missing, count: monthRows.length };
  }, [monthRows]);

  const latePayments = useMemo(() => computeLatePayments(rows), [rows]);
  const lateTotal = latePayments.reduce((sum, l) => sum + l.amount, 0);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => `${m.full_name} ${m.email || ''} ${m.role || ''}`.toLowerCase().includes(q));
  }, [members, search]);

  const setEntry = (name: string, patch: Partial<DraftEntry>) => {
    setDraft((prev) => ({
      ...prev,
      [name]: { amount: patch.amount ?? prev[name]?.amount ?? '', paid: patch.paid ?? prev[name]?.paid ?? false },
    }));
  };

  const applyDefault = () => {
    const value = Number(defaultAmount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Saisissez un montant de cotisation valide avant d’appliquer.');
      return;
    }
    setDraft((prev) => {
      const next: Record<string, DraftEntry> = { ...prev };
      members.forEach((m) => {
        next[m.full_name] = { amount: String(value), paid: next[m.full_name]?.paid ?? false };
      });
      return next;
    });
    setError('');
    flash('Montant appliqué à tous les membres du mois. Pensez à enregistrer.');
  };

  const saveDefault = async () => {
    if (!ownerId) return;
    const value = Number(defaultAmount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Saisissez un montant de cotisation valide à enregistrer.');
      return;
    }
    setSavingDefault(true);
    setError('');
    try {
      await saveAssocSettings(ownerId, value, currency);
      flash(`Montant de cotisation par défaut enregistré : ${value.toLocaleString('fr-FR')} ${currency}.`);
    } catch {
      setError("Le montant par défaut n'a pas pu être enregistré.");
    } finally {
      setSavingDefault(false);
    }
  };

  const markAllPaid = () => {
    setDraft((prev) => {
      const next: Record<string, DraftEntry> = {};
      Object.entries(prev).forEach(([name, entry]) => {
        next[name] = { ...entry, paid: true };
      });
      return next;
    });
  };

  const save = async () => {
    if (!ownerId) return;
    setSaving(true);
    setError('');
    try {
      const entries = members
        .map((m) => {
          const entry = draft[m.full_name];
          return { member: m.full_name, amount: Number(entry?.amount || 0), paid: !!entry?.paid };
        })
        .filter((entry) => entry.amount > 0 || entry.paid);

      if (entries.length === 0) {
        setError('Indiquez au moins un montant de cotisation pour ce mois.');
        return;
      }
      await saveMonthCotisations(ownerId, period, entries);
      await load();
      flash(`Cotisations de ${periodLabel(period)} enregistrées.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const generateYear = async () => {
    if (!ownerId) return;
    const value = Number(defaultAmount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Définissez d’abord un montant de cotisation par défaut.');
      setConfirmGenerate(false);
      return;
    }
    if (members.length === 0) {
      setError('Ajoutez des membres avant de générer les cotisations.');
      setConfirmGenerate(false);
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const result = await generateYearCotisations(ownerId, year, members, value);
      await load();
      flash(
        result.created > 0
          ? `${result.created} cotisation(s) générée(s) pour ${year} (${result.skipped} déjà existante(s), non modifiées).`
          : `Toutes les cotisations de ${year} existent déjà : aucune duplication.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'La génération annuelle a échoué.');
    } finally {
      setGenerating(false);
      setConfirmGenerate(false);
    }
  };

  const markReceived = async (id: number) => {
    try {
      await markCotisationPaid(id);
      await load();
      flash('Cotisation marquée comme reçue.');
    } catch {
      setError('Mise à jour impossible.');
    }
  };

  const remind = async (payment: LatePayment) => {
    try {
      const member = members.find((m) => m.full_name.toLowerCase() === payment.member.toLowerCase());
      const userId = await resolveUserIdByEmail(member?.email);
      if (!userId) {
        setError('Ce membre n’a pas de compte Zifek associé : impossible d’envoyer une notification.');
        return;
      }
      await supabase.from('notifications').insert({
        user_id: userId,
        sender_id: ownerId,
        publication_id: 0,
        type: 'payment',
        message: `Cotisation de ${periodLabel(payment.period)} en attente : ${payment.amount.toLocaleString('fr-FR')} ${currency}. Merci de régulariser auprès de ${orgName}.`,
        is_read: 0,
      });
      flash('Rappel envoyé au membre.');
    } catch {
      setError('Le rappel n’a pas pu être envoyé.');
    }
  };

  const buildReceipt = (member: AssocMemberRow, amount: number): CotisationReceiptData => ({
    orgName,
    orgOwnerName: user?.name || null,
    memberName: member.full_name,
    memberEmail: member.email,
    period,
    amount,
    currency,
    paid: !!draft[member.full_name]?.paid,
    receiptNumber: `COT-${period.replace('-', '')}-${member.id}`,
  });

  const downloadReceipt = (member: AssocMemberRow, amount: number) => {
    if (amount <= 0) return;
    downloadCotisationReceipt(buildReceipt(member, amount));
    flash(`Reçu PDF de ${member.full_name} généré.`);
  };

  const sendReceipt = async (member: AssocMemberRow, amount: number) => {
    if (amount <= 0 || emailing) return;
    setEmailing(member.full_name);
    setError('');
    try {
      const result = await emailCotisationReceipt(buildReceipt(member, amount));
      if (result.sent) flash(result.message);
      else setError(result.message);
    } finally {
      setEmailing('');
    }
  };

  const years = useMemo(() => {
    const base = today.getFullYear();
    return [base - 1, base, base + 1];
  }, []);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Cotisations mensuelles</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Cycle mensuel : montant par défaut, génération de l’année, encaissements, retards et reçus PDF.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/association/membres"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors no-underline"
          >
            <i className="ri-team-line"></i>Membres
          </Link>
          <Link
            to="/association/finances"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold whitespace-nowrap hover:bg-secondary-200 transition-colors no-underline"
          >
            <i className="ri-file-list-3-line"></i>Toutes les écritures
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" title="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
            <i className="ri-notification-badge-line"></i>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground-950">Rappel mensuel automatique</p>
            <p className="text-[11px] text-foreground-500 max-w-xl">
              Au début de chaque mois, ZIFEK prévient automatiquement les membres dont la cotisation du mois reste
              impayée (notification dans leur espace).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void toggleReminders(!reminderEnabled)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              reminderEnabled ? 'bg-accent-100 text-accent-900 hover:bg-accent-200' : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
            }`}
            title={reminderEnabled ? 'Désactiver les rappels' : 'Activer les rappels'}
          >
            <i className={reminderEnabled ? 'ri-toggle-fill' : 'ri-toggle-line'}></i>
            {reminderEnabled ? 'Activé' : 'Désactivé'}
          </button>
          <button
            type="button"
            onClick={() => void sendRemindersNow()}
            disabled={reminderBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 cursor-pointer"
          >
            {reminderBusy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
            Envoyer les rappels du mois
          </button>
        </div>
      </div>

      <ContributionControls
        year={year}
        years={years}
        onYearChange={setYear}
        monthIndex={monthIndex}
        onMonthChange={setMonthIndex}
        monthTotals={monthTotals}
        currency={currency}
        defaultAmount={defaultAmount}
        onDefaultChange={setDefaultAmount}
        onSaveDefault={() => void saveDefault()}
        savingDefault={savingDefault}
        onApplyAll={applyDefault}
        onMarkAllPaid={markAllPaid}
        onGenerateYear={() => setConfirmGenerate(true)}
        generating={generating}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
          <p className="text-[11px] text-foreground-500">Attendu — {periodLabel(period)}</p>
          <p className="text-lg font-bold font-heading text-foreground-950 mt-1">
            {summary.expected.toLocaleString('fr-FR')} {currency}
          </p>
          <p className="text-[10px] text-foreground-400 mt-0.5">{summary.count} cotisation(s) enregistrée(s)</p>
        </div>
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
          <p className="text-[11px] text-foreground-500">Reçu</p>
          <p className="text-lg font-bold font-heading text-accent-700 mt-1">
            {summary.received.toLocaleString('fr-FR')} {currency}
          </p>
        </div>
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
          <p className="text-[11px] text-foreground-500">En attente ce mois</p>
          <p className="text-lg font-bold font-heading text-foreground-900 mt-1">
            {summary.pending.toLocaleString('fr-FR')} {currency}
          </p>
          <p className="text-[10px] text-foreground-400 mt-0.5">{summary.missing} membre(s) non réglé(s)</p>
        </div>
        <div className="bg-secondary-100 rounded-lg p-4">
          <p className="text-[11px] text-secondary-900/80">Retards cumulés</p>
          <p className="text-lg font-bold font-heading text-secondary-900 mt-1">
            {lateTotal.toLocaleString('fr-FR')} {currency}
          </p>
          <p className="text-[10px] text-secondary-900/70 mt-0.5">{latePayments.length} cotisation(s) en retard</p>
        </div>
      </div>

      <MonthlyCotisationTable
        period={period}
        periodLabelValue={periodLabel(period)}
        members={members}
        filteredMembers={filteredMembers}
        draft={draft}
        onEntryChange={setEntry}
        onSave={() => void save()}
        saving={saving}
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        currency={currency}
        onDownloadReceipt={downloadReceipt}
        onEmailReceipt={(member, amount) => void sendReceipt(member, amount)}
        emailing={emailing}
      />

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-alarm-warning-line text-secondary-700"></i>
            Retards de paiement
          </h2>
          <span className="text-[11px] text-foreground-500">{latePayments.length} ligne(s)</span>
        </div>
        {latePayments.length === 0 ? (
          <div className="py-10 text-center">
            <i className="ri-checkbox-circle-line text-2xl text-accent-500"></i>
            <p className="mt-2 text-sm text-foreground-600">Aucun retard : toutes les cotisations échues sont reçues.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="bg-background-100/70 text-left">
                  {['Mois', 'Membre', 'Montant', ''].map((label, i) => (
                    <th
                      key={label || `col-${i}`}
                      className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500 whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-background-200/70">
                {latePayments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-background-100/50 transition-colors">
                    <td className="px-4 py-2.5 text-xs font-semibold text-foreground-800 whitespace-nowrap">
                      {periodLabel(payment.period)}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-foreground-800 truncate max-w-[240px]">{payment.member}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-secondary-900 whitespace-nowrap">
                      {payment.amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => void remind(payment)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                          title="Envoyer un rappel"
                        >
                          <i className="ri-notification-3-line"></i>Rappel
                        </button>
                        <button
                          type="button"
                          onClick={() => void markReceived(payment.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold hover:bg-accent-600 cursor-pointer whitespace-nowrap"
                          title="Marquer comme reçue"
                        >
                          <i className="ri-check-line"></i>Reçue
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

      <p className="text-[11px] text-foreground-400 mt-4 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Chaque cotisation crée une écriture dans les finances de l’association, exportable en PDF depuis
        <Link to="/association/finances" className="text-primary-600 no-underline ml-1">Finances &amp; trésorerie</Link>.
      </p>

      {confirmGenerate && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setConfirmGenerate(false)}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-base font-bold font-heading text-foreground-950 flex items-center gap-2">
              <i className="ri-magic-line text-primary-500"></i>
              Générer les cotisations de {year}
            </h3>
            <p className="text-xs text-foreground-600 mt-2 leading-relaxed">
              ZIFEK va créer la cotisation des 12 mois de {year} pour <strong>{members.length} membre(s)</strong> au
              montant de <strong>{Number(defaultAmount || 0).toLocaleString('fr-FR')} {currency}</strong>, en statut
              « non reçue ».
            </p>
            <p className="text-[11px] text-foreground-500 mt-2 flex items-start gap-1.5">
              <i className="ri-information-line mt-0.5"></i>
              Les mois déjà générés ne sont ni modifiés ni dupliqués.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmGenerate(false)}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void generateYear()}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {generating ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
                Générer {MONTHS_FR.length} mois
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}