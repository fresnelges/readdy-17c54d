import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { PARTNER_VIDEO_LIMIT_LABEL, uploadMediaFile, uploadPartnerVideo } from '@/hooks/useUpload';
import {
  deleteTutorial,
  fetchPartnerSettings,
  listPartnerRequests,
  listTutorials,
  partnerStatusLabel,
  savePartnerSettings,
  saveTutorial,
  updatePartnerRequest,
  type PartnerLevel,
  type PartnerRequest,
  type PartnerSettings,
  type PartnerTutorial,
} from '@/lib/zifekPartner';

interface RequestUser {
  id: number;
  name: string | null;
  nomcommerce: string | null;
  email: string | null;
  user_name: string | null;
}

interface TutorialDraft {
  id?: number;
  title: string;
  description: string;
  coverUrl: string;
  videoUrl: string;
  sortOrder: string;
  published: boolean;
}

const EMPTY_DRAFT: TutorialDraft = {
  title: '',
  description: '',
  coverUrl: '',
  videoUrl: '',
  sortOrder: '0',
  published: true,
};

type TabKey = 'requests' | 'tutorials' | 'settings';

export default function SuperAdminPartnerPage() {
  const [tab, setTab] = useState<TabKey>('requests');
  const [settings, setSettings] = useState<PartnerSettings | null>(null);
  const [requests, setRequests] = useState<PartnerRequest[]>([]);
  const [users, setUsers] = useState<Record<number, RequestUser>>({});
  const [tutorials, setTutorials] = useState<PartnerTutorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  const [draft, setDraft] = useState<TutorialDraft | null>(null);
  const [uploading, setUploading] = useState<'cover' | 'video' | null>(null);
  const [uploadStatus, setUploadStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<{ title: string; description: string; percent: string; isOpen: boolean; levels: PartnerLevel[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    // Chaque requête est isolée : un échec sur les réglages ou les tutoriels
    // ne doit JAMAIS empêcher l'affichage des demandes reçues.
    const [settingsResult, requestsResult, tutorialsResult] = await Promise.allSettled([
      fetchPartnerSettings(),
      listPartnerRequests(),
      listTutorials(),
    ]);

    if (settingsResult.status === 'fulfilled') {
      const settingsValue = settingsResult.value;
      setSettings(settingsValue);
      setSettingsDraft({
        title: settingsValue.title,
        description: settingsValue.description,
        percent: String(settingsValue.commissionPercent),
        isOpen: settingsValue.isOpen,
        levels: settingsValue.levels,
      });
    }

    const requestsValue = requestsResult.status === 'fulfilled' ? requestsResult.value : [];
    setRequests(requestsValue);
    setTutorials(tutorialsResult.status === 'fulfilled' ? tutorialsResult.value : []);

    if (requestsResult.status === 'rejected') {
      setNotice('Les demandes n’ont pas pu être chargées. Réessayez.');
    }

    const ids = Array.from(new Set(requestsValue.map((row) => row.userId).filter((id) => id > 0)));
    if (ids.length > 0) {
      try {
        const { data } = await supabase
          .from('users')
          .select('id, name, nomcommerce, email, user_name')
          .in('id', ids);
        const map: Record<number, RequestUser> = {};
        ((data as RequestUser[] | null) || []).forEach((row) => {
          map[Number(row.id)] = row;
        });
        setUsers(map);
      } catch {
        /* le nom du compte reste affiché sous la forme « Compte #id » */
      }
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((row) => row.status === 'pending').length,
      approved: requests.filter((row) => row.status === 'approved').length,
      rejected: requests.filter((row) => row.status === 'rejected').length,
    }),
    [requests],
  );

  const visibleRequests = useMemo(
    () => (filter === 'all' ? requests : requests.filter((row) => row.status === filter)),
    [requests, filter],
  );

  const displayName = (userId: number) => {
    const row = users[userId];
    return row?.nomcommerce || row?.name || row?.user_name || `Compte #${userId}`;
  };

  const review = async (row: PartnerRequest, status: 'approved' | 'rejected') => {
    try {
      await updatePartnerRequest({ id: row.id, status, adminNote: notes[row.id] || row.adminNote });
      setRequests((prev) => prev.map((item) => (item.id === row.id ? { ...item, status, adminNote: notes[row.id] || item.adminNote } : item)));
      setNotice(status === 'approved' ? 'Demande acceptée.' : 'Demande refusée.');
      setTimeout(() => setNotice(null), 3000);
    } catch {
      setNotice('La mise à jour a échoué.');
    }
  };

  const uploadFile = async (kind: 'cover' | 'video', file: File) => {
    setUploading(kind);
    setUploadStatus('');
    try {
      if (kind === 'cover') {
        const url = await uploadMediaFile(file, 'partenaire/covers');
        setDraft((prev) => (prev ? { ...prev, coverUrl: url } : prev));
      } else {
        const url = await uploadPartnerVideo(file, (info) => {
          setUploadStatus(info.message);
        });
        setDraft((prev) => (prev ? { ...prev, videoUrl: url } : prev));
        setNotice('Vidéo prête : elle a été compressée si nécessaire avant l’envoi.');
        window.setTimeout(() => setNotice(null), 4000);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "L'envoi a échoué.");
    } finally {
      setUploading(null);
      setUploadStatus('');
    }
  };

  const persistTutorial = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      setNotice('Le titre du tutoriel est obligatoire.');
      return;
    }
    setSaving(true);
    try {
      await saveTutorial({
        id: draft.id,
        title: draft.title,
        description: draft.description,
        coverUrl: draft.coverUrl,
        videoUrl: draft.videoUrl,
        sortOrder: Number(draft.sortOrder) || 0,
        published: draft.published,
      });
      setDraft(null);
      const refreshed = await listTutorials();
      setTutorials(refreshed);
      setNotice('Tutoriel enregistré.');
      setTimeout(() => setNotice(null), 3000);
    } catch {
      setNotice("L'enregistrement du tutoriel a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const removeTutorial = async (tutorial: PartnerTutorial) => {
    if (!window.confirm(`Supprimer le tutoriel « ${tutorial.title} » ?`)) return;
    try {
      await deleteTutorial(tutorial.id);
      setTutorials((prev) => prev.filter((row) => row.id !== tutorial.id));
    } catch {
      setNotice('La suppression a échoué.');
    }
  };

  const persistSettings = async () => {
    if (!settingsDraft) return;
    setSaving(true);
    try {
      await savePartnerSettings({
        title: settingsDraft.title,
        description: settingsDraft.description,
        commissionPercent: Number(settingsDraft.percent) || 0,
        isOpen: settingsDraft.isOpen,
        levels: settingsDraft.levels,
      });
      setSettings(await fetchPartnerSettings());
      setNotice('Réglages du programme enregistrés.');
      setTimeout(() => setNotice(null), 3000);
    } catch {
      setNotice("L'enregistrement des réglages a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full box-border rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-100 text-accent-800">
          <i className="ri-hand-heart-line text-lg"></i>
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold font-heading text-foreground-950">ZIFEK PARTENAIRE</h1>
          <p className="text-[11px] text-foreground-500">Demandes d'adhésion, tutoriels et réglages du programme.</p>
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 rounded-full bg-background-100 px-3 py-2 text-[11px] font-semibold text-foreground-700 cursor-pointer hover:bg-background-200/70"
        >
          <i className="ri-refresh-line"></i>
          Actualiser
        </button>
      </div>

      {notice && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-accent-100/80 px-3 py-2 text-[11px] text-accent-900">
          <i className="ri-information-line mt-0.5"></i>
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} className="cursor-pointer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      <div className="mt-4 flex w-fit items-center gap-0.5 rounded-full bg-background-100 p-1">
        {([
          { key: 'requests', label: 'Demandes', icon: 'ri-user-received-line', count: counts.pending },
          { key: 'tutorials', label: 'Tutoriels', icon: 'ri-play-circle-line', count: tutorials.length },
          { key: 'settings', label: 'Réglages', icon: 'ri-settings-3-line', count: 0 },
        ] as { key: TabKey; label: string; icon: string; count: number }[]).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              tab === item.key ? 'bg-background-50 text-foreground-900' : 'text-foreground-500'
            }`}
          >
            <i className={item.icon}></i>
            {item.label}
            {item.count > 0 && (
              <span className="rounded-full bg-accent-500 px-1.5 text-[9px] font-bold text-background-50">{item.count}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : tab === 'requests' ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {([
              { key: 'all', label: 'Toutes', count: counts.all },
              { key: 'pending', label: 'En attente', count: counts.pending },
              { key: 'approved', label: 'Acceptées', count: counts.approved },
              { key: 'rejected', label: 'Refusées', count: counts.rejected },
            ] as { key: typeof filter; label: string; count: number }[]).map((item) => (
              <button
                key={item.key}
                onClick={() => setFilter(item.key)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  filter === item.key
                    ? 'bg-foreground-950 text-background-50'
                    : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                }`}
              >
                {item.label} ({item.count})
              </button>
            ))}
          </div>

          {visibleRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-background-300/70 px-4 py-10 text-center">
              <i className="ri-inbox-line text-2xl text-foreground-300"></i>
              <p className="mt-2 text-xs text-foreground-500">Aucune demande dans cette catégorie.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleRequests.map((row) => (
                <div key={row.id} className="rounded-xl border border-background-200/60 bg-background-50 p-4">
                  <div className="flex flex-wrap items-start gap-2">
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-secondary-100 text-secondary-900 text-xs font-bold">
                      {displayName(row.userId).charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground-950">{displayName(row.userId)}</p>
                      <p className="truncate text-[11px] text-foreground-400">{users[row.userId]?.email || `Compte #${row.userId}`}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        row.status === 'approved'
                          ? 'bg-accent-100 text-accent-800'
                          : row.status === 'rejected'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-secondary-100 text-secondary-900'
                      }`}
                    >
                      {partnerStatusLabel(row.status)}
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
                    <p><span className="text-foreground-400">Activité :</span> <span className="text-foreground-800">{row.activity || '—'}</span></p>
                    <p><span className="text-foreground-400">Audience :</span> <span className="text-foreground-800">{row.audience || 0}</span></p>
                    <p><span className="text-foreground-400">Téléphone :</span> <span className="text-foreground-800">{row.phone || '—'}</span></p>
                  </div>
                  <p className="mt-1.5 text-[10px] text-foreground-400">
                    <i className="ri-calendar-line mr-1"></i>
                    Demande reçue le{' '}
                    {row.createdAt ? new Date(row.createdAt).toLocaleDateString('fr-FR') : '—'}
                  </p>
                  {row.motivation && (
                    <p className="mt-2 rounded-lg bg-background-100/70 px-3 py-2 text-[11px] leading-relaxed text-foreground-700">
                      {row.motivation}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      value={notes[row.id] ?? row.adminNote}
                      onChange={(event) => setNotes({ ...notes, [row.id]: event.target.value })}
                      placeholder="Note interne / motif (facultatif)"
                      className={`${inputClass} sm:flex-1`}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => review(row, 'approved')}
                        className="flex items-center gap-1.5 rounded-full bg-accent-500 px-3.5 py-2 text-[11px] font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600"
                      >
                        <i className="ri-check-line"></i>
                        Accepter
                      </button>
                      <button
                        onClick={() => review(row, 'rejected')}
                        className="flex items-center gap-1.5 rounded-full bg-background-100 px-3.5 py-2 text-[11px] font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                      >
                        <i className="ri-close-line"></i>
                        Refuser
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'tutorials' ? (
        <div className="mt-4 space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => setDraft({ ...EMPTY_DRAFT })}
              className="flex items-center gap-1.5 rounded-full bg-foreground-950 px-4 py-2.5 text-[11px] font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800"
            >
              <i className="ri-add-line"></i>
              Ajouter un tutoriel
            </button>
          </div>

          {tutorials.length === 0 ? (
            <div className="rounded-xl border border-dashed border-background-300/70 px-4 py-10 text-center">
              <i className="ri-play-circle-line text-2xl text-foreground-300"></i>
              <p className="mt-2 text-xs text-foreground-500">Aucun tutoriel publié pour le moment.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tutorials.map((tutorial) => (
                <div key={tutorial.id} className="flex flex-col overflow-hidden rounded-xl border border-background-200/60 bg-background-50">
                  <div className="h-32 w-full overflow-hidden bg-background-100">
                    {tutorial.coverUrl ? (
                      <img src={tutorial.coverUrl} alt={tutorial.title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-foreground-300">
                        <i className="ri-video-line text-2xl"></i>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-3">
                    <p className="line-clamp-2 text-xs font-bold text-foreground-900">{tutorial.title}</p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-foreground-500">{tutorial.description || '—'}</p>
                    <p className="mt-1.5 text-[10px] text-foreground-400">
                      Ordre {tutorial.sortOrder} · {tutorial.published ? 'Publié' : 'Brouillon'}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() =>
                          setDraft({
                            id: tutorial.id,
                            title: tutorial.title,
                            description: tutorial.description,
                            coverUrl: tutorial.coverUrl,
                            videoUrl: tutorial.videoUrl,
                            sortOrder: String(tutorial.sortOrder),
                            published: tutorial.published,
                          })
                        }
                        className="flex-1 rounded-full bg-background-100 px-3 py-1.5 text-[11px] font-semibold text-foreground-700 cursor-pointer hover:bg-background-200/70"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={() => removeTutorial(tutorial)}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-foreground-400 cursor-pointer hover:text-red-600"
                        title="Supprimer"
                      >
                        <i className="ri-delete-bin-6-line text-xs"></i>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {settingsDraft && (
            <div className="rounded-xl border border-background-200/60 bg-background-50 p-4">
              <h2 className="text-sm font-bold font-heading text-foreground-950">Réglages du programme</h2>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="min-w-0 sm:col-span-2">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Titre</span>
                  <input
                    value={settingsDraft.title}
                    onChange={(event) => setSettingsDraft({ ...settingsDraft, title: event.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="min-w-0 sm:col-span-2">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Description</span>
                  <textarea
                    value={settingsDraft.description}
                    onChange={(event) => setSettingsDraft({ ...settingsDraft, description: event.target.value })}
                    rows={3}
                    className={`${inputClass} resize-none`}
                  ></textarea>
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Commission par défaut (%)</span>
                  <input
                    value={settingsDraft.percent}
                    onChange={(event) => setSettingsDraft({ ...settingsDraft, percent: event.target.value })}
                    inputMode="decimal"
                    className={inputClass}
                  />
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={settingsDraft.isOpen}
                    onChange={(event) => setSettingsDraft({ ...settingsDraft, isOpen: event.target.checked })}
                    className="h-4 w-4 cursor-pointer accent-accent-600"
                  />
                  <span className="text-xs font-medium text-foreground-700">Programme ouvert aux candidatures</span>
                </label>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Paliers de commission</h3>
                  <button
                    onClick={() =>
                      setSettingsDraft({
                        ...settingsDraft,
                        levels: [...settingsDraft.levels, { label: 'Nouveau palier', min: '0 filleul', percent: 10 }],
                      })
                    }
                    className="rounded-full bg-background-100 px-3 py-1.5 text-[10px] font-semibold text-foreground-700 cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-add-line mr-1"></i>Ajouter
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {settingsDraft.levels.map((level, index) => (
                    <div key={index} className="grid grid-cols-1 gap-2 rounded-lg border border-background-200/60 p-2.5 sm:grid-cols-[1fr_1fr_90px_32px]">
                      <input
                        value={level.label}
                        onChange={(event) => {
                          const next = [...settingsDraft.levels];
                          next[index] = { ...level, label: event.target.value };
                          setSettingsDraft({ ...settingsDraft, levels: next });
                        }}
                        placeholder="Nom du palier"
                        className={inputClass}
                      />
                      <input
                        value={level.min}
                        onChange={(event) => {
                          const next = [...settingsDraft.levels];
                          next[index] = { ...level, min: event.target.value };
                          setSettingsDraft({ ...settingsDraft, levels: next });
                        }}
                        placeholder="10 filleuls"
                        className={inputClass}
                      />
                      <input
                        value={String(level.percent)}
                        onChange={(event) => {
                          const next = [...settingsDraft.levels];
                          next[index] = { ...level, percent: Number(event.target.value) || 0 };
                          setSettingsDraft({ ...settingsDraft, levels: next });
                        }}
                        inputMode="decimal"
                        className={inputClass}
                      />
                      <button
                        onClick={() =>
                          setSettingsDraft({
                            ...settingsDraft,
                            levels: settingsDraft.levels.filter((_, i) => i !== index),
                          })
                        }
                        className="flex h-9 w-8 items-center justify-center rounded-md text-foreground-400 cursor-pointer hover:text-red-600"
                        title="Retirer"
                      >
                        <i className="ri-close-line"></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  onClick={persistSettings}
                  disabled={saving}
                  className="flex items-center gap-2 rounded-full bg-accent-500 px-5 py-2.5 text-[11px] font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-50"
                >
                  {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                  Enregistrer
                </button>
              </div>
            </div>
          )}
          {settings && (
            <p className="text-[11px] text-foreground-400">
              {settings.levels.length} palier(s) · commission par défaut {settings.commissionPercent}% · programme{' '}
              {settings.isOpen ? 'ouvert' : 'fermé'}.
            </p>
          )}
        </div>
      )}

      {draft && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-foreground-950/50" onClick={() => setDraft(null)} aria-hidden="true" />
          <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-background-50 p-4 sm:max-w-xl sm:rounded-2xl sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold font-heading text-foreground-950">
                {draft.id ? 'Modifier le tutoriel' : 'Nouveau tutoriel'}
              </h3>
              <button
                onClick={() => setDraft(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-foreground-500 cursor-pointer hover:bg-background-100"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <div className="space-y-3">
              <label className="block min-w-0">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Titre</span>
                <input
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  placeholder="Comment présenter Zifek à un commerce"
                  className={inputClass}
                />
              </label>
              <label className="block min-w-0">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Description</span>
                <textarea
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  rows={3}
                  className={`${inputClass} resize-none`}
                ></textarea>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Image de couverture</span>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-background-300/80 px-3 py-2.5 text-[11px] text-foreground-600 hover:bg-background-100/60">
                    {uploading === 'cover' ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-image-add-line"></i>}
                    <span className="truncate">{draft.coverUrl ? 'Remplacer l’image' : 'Choisir une image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void uploadFile('cover', file);
                      }}
                    />
                  </label>
                </div>
                <div>
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Fichier vidéo</span>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-background-300/80 px-3 py-2.5 text-[11px] text-foreground-600 hover:bg-background-100/60">
                    {uploading === 'video' ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-video-upload-line"></i>}
                    <span className="truncate">{draft.videoUrl ? 'Remplacer la vidéo' : 'Choisir une vidéo'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                      className="hidden"
                      disabled={uploading !== null}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void uploadFile('video', file);
                        event.target.value = '';
                      }}
                    />
                  </label>
                  <p className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-foreground-400">
                    <i className="ri-information-line mt-0.5"></i>
                    <span>{PARTNER_VIDEO_LIMIT_LABEL} maximum. La vidéo est compressée automatiquement avant l’envoi.</span>
                  </p>
                  {uploading === 'video' && uploadStatus && (
                    <p className="mt-1 rounded-md bg-accent-100/70 px-2 py-1.5 text-[10px] font-medium text-accent-900">
                      {uploadStatus}
                    </p>
                  )}
                </div>
              </div>

              <label className="block min-w-0">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                  Ou lien vidéo (YouTube, Vimeo, MP4)
                </span>
                <input
                  value={draft.videoUrl}
                  onChange={(event) => setDraft({ ...draft, videoUrl: event.target.value })}
                  placeholder="https://..."
                  className={inputClass}
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Ordre d'affichage</span>
                  <input
                    value={draft.sortOrder}
                    onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })}
                    inputMode="numeric"
                    className={inputClass}
                  />
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={draft.published}
                    onChange={(event) => setDraft({ ...draft, published: event.target.checked })}
                    className="h-4 w-4 cursor-pointer accent-accent-600"
                  />
                  <span className="text-xs font-medium text-foreground-700">Publier immédiatement</span>
                </label>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDraft(null)}
                className="rounded-full px-4 py-2.5 text-xs font-medium text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-100"
              >
                Annuler
              </button>
              <button
                onClick={persistTutorial}
                disabled={saving || uploading !== null}
                className="flex items-center gap-2 rounded-full bg-foreground-950 px-4 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-50"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}