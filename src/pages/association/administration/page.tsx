import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { listAssociationMembers, type AssocMemberRow } from '@/lib/assocMembers';
import { pushNotification } from '@/lib/notifications';
import { exportAssocMinutes, type AssocMeetingRow } from '@/lib/assocExport';

// ─────────────────────────────────────────────────────────────
// /association/administration — AG & réunions
//
// Le formulaire de création reprend les champs demandés (objet, type, statut,
// date et heure, lieu, présents, ordre du jour) et permet de choisir À QUI
// envoyer la notification :
//   • les membres du bureau (membres qui ont un rôle : président, trésorier…)
//   • tous les membres
//   • personne
// Chaque destinataire reçoit la notification dans sa cloche et en push.
// ─────────────────────────────────────────────────────────────

interface Meeting {
  id: number;
  owner_id: number;
  title: string;
  meeting_type: string | null;
  status: string | null;
  scheduled_at: string | null;
  location: string | null;
  attendance_count: number | null;
  agenda: string | null;
  minutes: string | null;
  created_at?: string | null;
}

type NotifyAudience = 'none' | 'bureau' | 'tous';

interface MeetingForm {
  title: string;
  meeting_type: string;
  status: string;
  scheduled_at: string;
  location: string;
  attendance_count: string;
  agenda: string;
  minutes: string;
  notify: NotifyAudience;
}

const TYPE_META: Record<string, { label: string; className: string }> = {
  age: { label: 'AG', className: 'bg-primary-100 text-primary-800' },
  reunion: { label: 'Réunion', className: 'bg-secondary-100 text-secondary-900' },
  bureau: { label: 'Bureau', className: 'bg-accent-100 text-accent-900' },
  conseil: { label: 'Conseil', className: 'bg-background-200/70 text-foreground-700' },
  commission: { label: 'Commission', className: 'bg-background-200/70 text-foreground-700' },
};

const STATUS_META: Record<string, { label: string; className: string }> = {
  convocation: { label: 'Convocation', className: 'bg-secondary-100 text-secondary-900' },
  tenue: { label: 'Tenue', className: 'bg-accent-500 text-background-50' },
  archive: { label: 'Archivée', className: 'bg-background-200/70 text-foreground-700' },
};

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'age', label: 'Assemblée générale (AG)' },
  { value: 'reunion', label: 'Réunion' },
  { value: 'bureau', label: 'Réunion de bureau' },
  { value: 'conseil', label: 'Conseil' },
  { value: 'commission', label: 'Commission' },
];

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'convocation', label: 'Convocation' },
  { value: 'tenue', label: 'Tenue' },
  { value: 'archive', label: 'Archivée' },
];

function toInputDateTime(value: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function emptyForm(): MeetingForm {
  return {
    title: '',
    meeting_type: 'reunion',
    status: 'convocation',
    scheduled_at: '',
    location: '',
    attendance_count: '',
    agenda: '',
    minutes: '',
    notify: 'bureau',
  };
}

export default function AssociationAdministrationPage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);
  const orgName = user?.nomcommerce || user?.name || 'Mon association';
  const currency = user?.monaie || 'MAD';

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [members, setMembers] = useState<AssocMemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState<MeetingForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const [exporting, setExporting] = useState(false);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 5000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [meetingRes, memberList] = await Promise.all([
        supabase
          .from('assoc_meetings')
          .select('id, owner_id, title, meeting_type, status, scheduled_at, location, attendance_count, agenda, minutes, created_at')
          .eq('owner_id', ownerId)
          .order('scheduled_at', { ascending: false }),
        listAssociationMembers(ownerId),
      ]);
      if (meetingRes.error) throw meetingRes.error;
      setMeetings((meetingRes.data || []) as Meeting[]);
      setMembers(memberList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les réunions.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const bureauMembers = useMemo(
    () => members.filter((m) => !!m.role && (m.status || 'actif') !== 'suspendu'),
    [members],
  );
  const activeMembers = useMemo(
    () => members.filter((m) => (m.status || 'actif') !== 'suspendu'),
    [members],
  );

  const recipientsFor = (audience: NotifyAudience) => {
    if (audience === 'bureau') return bureauMembers;
    if (audience === 'tous') return activeMembers;
    return [];
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
  };

  const openEdit = (meeting: Meeting) => {
    setEditingId(meeting.id);
    setForm({
      title: meeting.title,
      meeting_type: meeting.meeting_type || 'reunion',
      status: meeting.status || 'convocation',
      scheduled_at: toInputDateTime(meeting.scheduled_at),
      location: meeting.location || '',
      attendance_count: meeting.attendance_count != null ? String(meeting.attendance_count) : '',
      agenda: meeting.agenda || '',
      minutes: meeting.minutes || '',
      notify: 'none',
    });
  };

  const notifyRecipients = async (audience: NotifyAudience, title: string, dateLabel: string) => {
    const recipients = recipientsFor(audience);
    const emails = recipients.map((r) => (r.email || '').trim()).filter(Boolean);
    if (emails.length === 0) return 0;

    const { data } = await supabase
      .from('users')
      .select('id, email')
      .in('email', emails);
    const accounts = (data || []) as { id: number; email: string }[];
    if (accounts.length === 0) return 0;

    const message = `Convocation : « ${title} »${dateLabel ? ` le ${dateLabel}` : ''}. Consultez l'espace association de ${orgName} pour l'ordre du jour.`;
    for (const account of accounts) {
      // eslint-disable-next-line no-await-in-loop
      await pushNotification({
        userId: Number(account.id),
        senderId: ownerId,
        type: 'system',
        message,
      });
    }
    return accounts.length;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        owner_id: ownerId,
        title: form.title.trim(),
        meeting_type: form.meeting_type,
        status: form.status,
        scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null,
        location: form.location.trim() || null,
        attendance_count: form.attendance_count === '' ? null : Number(form.attendance_count),
        agenda: form.agenda.trim() || null,
        minutes: form.minutes.trim() || null,
      };
      if (editingId) {
        const { error: updateError } = await supabase
          .from('assoc_meetings')
          .update(payload)
          .eq('id', editingId)
          .eq('owner_id', ownerId);
        if (updateError) throw updateError;
        flash('Réunion mise à jour.');
      } else {
        const { error: insertError } = await supabase.from('assoc_meetings').insert(payload);
        if (insertError) throw insertError;
        flash('Réunion créée.');
      }

      let sent = 0;
      if (form.notify !== 'none') {
        const dateLabel = form.scheduled_at
          ? new Date(form.scheduled_at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })
          : '';
        sent = await notifyRecipients(form.notify, form.title.trim(), dateLabel);
      }

      setForm(null);
      setEditingId(null);
      await load();
      if (form.notify !== 'none') {
        flash(
          sent > 0
            ? `Réunion enregistrée. ${sent} notification(s) envoyée(s).`
            : 'Réunion enregistrée. Aucun destinataire n’a de compte Zifek associé.',
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error: deleteError } = await supabase
        .from('assoc_meetings')
        .delete()
        .eq('id', deleteTarget.id)
        .eq('owner_id', ownerId);
      if (deleteError) throw deleteError;
      setDeleteTarget(null);
      flash('Réunion supprimée.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setDeleteTarget(null);
    }
  };

  const exportMinutes = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows: AssocMeetingRow[] = meetings.map((m) => ({
        title: m.title,
        meeting_type: TYPE_META[m.meeting_type || 'reunion']?.label || m.meeting_type,
        scheduled_at: m.scheduled_at,
        location: m.location,
        agenda: m.agenda,
        minutes: m.minutes,
        status: STATUS_META[m.status || 'convocation']?.label || m.status,
      }));
      exportAssocMinutes(rows, { orgName, currency, userName: user?.name });
    } finally {
      setExporting(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  const recipientCount = form ? recipientsFor(form.notify).length : 0;

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">AG &amp; réunions</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Convocations, ordres du jour, présences et procès-verbaux — avec notification des membres du bureau.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void exportMinutes()}
            disabled={exporting || meetings.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <i className={exporting ? 'ri-loader-4-line animate-spin' : 'ri-file-pdf-2-line'}></i>
            Procès-verbaux (PDF)
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>
            Créer une AG / réunion
          </button>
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Réunions planifiées', value: meetings.filter((m) => m.status === 'convocation').length, icon: 'ri-calendar-check-line', tone: 'bg-primary-100 text-primary-700' },
          { label: 'Réunions tenues', value: meetings.filter((m) => m.status === 'tenue').length, icon: 'ri-checkbox-circle-line', tone: 'bg-accent-100 text-accent-900' },
          { label: 'Membres du bureau', value: bureauMembers.length, icon: 'ri-shield-user-line', tone: 'bg-secondary-100 text-secondary-900' },
          { label: 'Membres notifiables', value: activeMembers.filter((m) => !!m.email).length, icon: 'ri-notification-3-line', tone: 'bg-background-200/70 text-foreground-700' },
        ].map((card) => (
          <div key={card.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2.5 ${card.tone}`}>
              <i className={`${card.icon} text-sm`}></i>
            </span>
            <p className="text-lg font-bold font-heading text-foreground-950 leading-tight">{card.value}</p>
            <p className="text-[11px] text-foreground-500 mt-0.5">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-calendar-2-line text-primary-500"></i>
            Historique des réunions
          </h2>
          <span className="text-[11px] text-foreground-500">{meetings.length}</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : meetings.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
              <i className="ri-calendar-check-line text-xl"></i>
            </span>
            <p className="text-sm text-foreground-600">Aucune réunion enregistrée.</p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
            >
              <i className="ri-add-line"></i>Planifier la première réunion
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-background-200/70">
            {meetings.map((meeting) => {
              const typeMeta = TYPE_META[meeting.meeting_type || 'reunion'] || TYPE_META.reunion;
              const statusMeta = STATUS_META[meeting.status || 'convocation'] || STATUS_META.convocation;
              return (
                <li key={meeting.id} className="px-4 py-3.5 hover:bg-background-100/50 transition-colors">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-700 flex items-center justify-center flex-shrink-0">
                      <i className="ri-calendar-event-line"></i>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-foreground-950 truncate max-w-[320px]">{meeting.title}</p>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${typeMeta.className}`}>
                          {typeMeta.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-foreground-500">
                        <span className="inline-flex items-center gap-1">
                          <i className="ri-time-line"></i>
                          {meeting.scheduled_at
                            ? new Date(meeting.scheduled_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
                            : 'Date à définir'}
                        </span>
                        {meeting.location && (
                          <span className="inline-flex items-center gap-1">
                            <i className="ri-map-pin-line"></i>{meeting.location}
                          </span>
                        )}
                        {meeting.attendance_count != null && (
                          <span className="inline-flex items-center gap-1">
                            <i className="ri-group-line"></i>{meeting.attendance_count} présent(s)
                          </span>
                        )}
                      </div>
                      {meeting.agenda && (
                        <p className="text-[11px] text-foreground-500 mt-1 line-clamp-2">Ordre du jour : {meeting.agenda}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(meeting)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors cursor-pointer"
                        title="Modifier"
                      >
                        <i className="ri-edit-line text-sm"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(meeting)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                        title="Supprimer"
                      >
                        <i className="ri-delete-bin-line text-sm"></i>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="text-[11px] text-foreground-400 mt-4 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Les « membres du bureau » sont les membres qui possèdent un rôle (président, trésorier, secrétaire…).
        Attribuez les rôles depuis <Link to="/association/users" className="text-primary-600 no-underline">Gestion d&apos;utilisateurs</Link> ou
        la page <Link to="/association/membres" className="text-primary-600 no-underline">Membres</Link>.
      </p>

      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <form
            onSubmit={save}
            className="relative w-full sm:max-w-2xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-calendar-check-line text-primary-500"></i>
                {editingId ? 'Modifier la réunion' : 'Ajouter — AG & réunions'}
              </h3>
              <button
                type="button"
                onClick={() => (saving ? undefined : setForm(null))}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"
                title="Fermer"
              >
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Objet de la réunion *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  placeholder="Ex : Assemblée générale ordinaire 2026"
                  className={inputClass}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Type</label>
                <select
                  value={form.meeting_type}
                  onChange={(e) => setForm({ ...form, meeting_type: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Statut</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Date et heure</label>
                <input
                  type="datetime-local"
                  value={form.scheduled_at}
                  onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Lieu</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Siège de l’association / visioconférence"
                  className={inputClass}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Présents</label>
                <input
                  type="number"
                  min={0}
                  value={form.attendance_count}
                  onChange={(e) => setForm({ ...form, attendance_count: e.target.value })}
                  placeholder="Nombre de présents"
                  className={inputClass}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ordre du jour</label>
                <textarea
                  value={form.agenda}
                  onChange={(e) => setForm({ ...form, agenda: e.target.value })}
                  rows={2}
                  maxLength={2000}
                  placeholder="Points à traiter…"
                  className={`${inputClass} resize-none`}
                />
              </div>

              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Procès-verbal</label>
                <textarea
                  value={form.minutes}
                  onChange={(e) => setForm({ ...form, minutes: e.target.value })}
                  rows={2}
                  maxLength={2000}
                  placeholder="Compte rendu (facultatif)"
                  className={`${inputClass} resize-none`}
                />
              </div>

              {/* Notification */}
              <div className="sm:col-span-2 min-w-0 rounded-lg bg-background-100/70 border border-background-200/70 p-3">
                <p className="text-xs font-semibold text-foreground-700 flex items-center gap-1.5 mb-2">
                  <i className="ri-notification-3-line text-primary-600"></i>
                  Envoyer la notification à
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { value: 'bureau' as NotifyAudience, label: 'Membres du bureau', count: bureauMembers.length },
                    { value: 'tous' as NotifyAudience, label: 'Tous les membres', count: activeMembers.length },
                    { value: 'none' as NotifyAudience, label: 'Personne', count: 0 },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setForm({ ...form, notify: option.value })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        form.notify === option.value
                          ? 'bg-primary-500 text-background-50'
                          : 'bg-background-50 text-foreground-600 hover:bg-background-200/70'
                      }`}
                    >
                      <i className={form.notify === option.value ? 'ri-check-line' : 'ri-notification-2-line'}></i>
                      {option.label}
                      {option.value !== 'none' && (
                        <span className={`text-[10px] ${form.notify === option.value ? 'text-background-50/80' : 'text-foreground-400'}`}>
                          {option.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-foreground-500 mt-2 leading-relaxed">
                  {form.notify === 'bureau'
                    ? `${recipientCount} membre(s) du bureau recevront la convocation (cloche + notification push).`
                    : form.notify === 'tous'
                      ? `${recipientCount} membre(s) recevront la convocation.`
                      : 'Aucune notification ne sera envoyée.'}
                </p>
              </div>
            </div>

            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !form.title.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer' : 'Créer et notifier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground-950">Supprimer cette réunion ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  « {deleteTarget.title} » et son procès-verbal seront définitivement supprimés.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}