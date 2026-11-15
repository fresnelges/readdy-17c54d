import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import {
  createTeam,
  deleteTeam,
  listPlayers,
  listTeams,
  updateTeam,
  type Sport,
  type SportTeam,
} from '@/lib/sportTeam';
import { sportBasePath } from './base';

// ─────────────────────────────────────────────────────────────
// SPORT TEAM — équipes d'un sport
// ─────────────────────────────────────────────────────────────

interface TeamForm {
  name: string;
  category: string;
  season: string;
  coach: string;
  description: string;
}

const EMPTY_FORM: TeamForm = {
  name: '',
  category: '',
  season: String(new Date().getFullYear()),
  coach: '',
  description: '',
};

export default function SportTeamTeamsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { sportId } = useParams();
  const base = sportBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);
  const idSport = Number(sportId || 0);

  const [sport, setSport] = useState<Sport | null>(null);
  const [teams, setTeams] = useState<SportTeam[]>([]);
  const [playerCounts, setPlayerCounts] = useState<Map<number, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState<TeamForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SportTeam | null>(null);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const load = useCallback(async () => {
    if (!ownerId || !idSport) return;
    setLoading(true);
    setError('');
    try {
      const [sportRes, teamList] = await Promise.all([
        supabase.from('sport_team_sports').select('*').eq('id', idSport).eq('owner_id', ownerId).maybeSingle(),
        listTeams(idSport, ownerId),
      ]);
      if (sportRes.error) throw sportRes.error;
      setSport((sportRes.data as Sport) || null);
      setTeams(teamList);

      const counts = new Map<number, number>();
      await Promise.all(
        teamList.map(async (team) => {
          const players = await listPlayers(team.id, ownerId);
          counts.set(team.id, players.length);
        }),
      );
      setPlayerCounts(counts);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les équipes.');
    } finally {
      setLoading(false);
    }
  }, [ownerId, idSport]);

  useEffect(() => {
    void load();
  }, [load]);

  const seasons = useMemo(
    () => Array.from(new Set(teams.map((t) => t.season || '').filter(Boolean))).sort(),
    [teams],
  );

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const openEdit = (team: SportTeam) => {
    setEditingId(team.id);
    setForm({
      name: team.name,
      category: team.category || '',
      season: team.season || '',
      coach: team.coach || '',
      description: team.description || '',
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.name.trim() || !idSport) return;
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await updateTeam(ownerId, editingId, form);
        flash('Équipe mise à jour.');
      } else {
        const newId = await createTeam(ownerId, idSport, form);
        flash('Équipe créée. Ouvrez-la pour composer votre effectif.');
        setForm(null);
        setEditingId(null);
        await load();
        navigate(`${base}/${idSport}/team/${newId}`);
        return;
      }
      setForm(null);
      setEditingId(null);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTeam(ownerId, deleteTarget.id);
      setDeleteTarget(null);
      flash('Équipe supprimée.');
      await load();
    } catch {
      setError('La suppression a échoué.');
      setDeleteTarget(null);
    }
  };

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex items-center gap-2 text-[11px] text-foreground-500 mb-3 flex-wrap">
        <Link to={base} className="hover:text-foreground-900 no-underline inline-flex items-center gap-1">
          <i className="ri-arrow-left-line"></i>Sports
        </Link>
        <i className="ri-arrow-right-s-line text-foreground-300"></i>
        <span className="font-semibold text-foreground-800">{sport?.title || 'Sport'}</span>
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden mb-5">
        <div className="relative h-32 md:h-40 bg-background-100">
          <img
            src={
              sport?.image_url ||
              'https://readdy.ai/api/search-image?query=abstract%20sporty%20texture%20with%20warm%20tones%20and%20soft%20light&width=1200&height=400&seq=sportteam-banner&orientation=landscape'
            }
            alt={sport?.title || 'Sport'}
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/20 to-transparent"></div>
          <div className="absolute inset-0 flex items-end p-4 md:p-5">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-background-50/80 font-semibold">Discipline</p>
              <h1 className="text-lg md:text-2xl font-bold font-heading text-background-50 truncate">{sport?.title || 'Sport'}</h1>
              <p className="text-[11px] text-background-50/80 mt-0.5 truncate max-w-xl">
                {sport?.description || 'Gérez vos équipes et leurs effectifs.'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-3 text-[11px] text-foreground-600 flex-wrap">
            <span className="inline-flex items-center gap-1"><i className="ri-team-line"></i>{teams.length} équipe(s)</span>
            {seasons.length > 0 && (
              <span className="inline-flex items-center gap-1"><i className="ri-calendar-line"></i>{seasons.join(' · ')}</span>
            )}
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>Créer une équipe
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
          <button onClick={() => setError('')} className="cursor-pointer" title="Fermer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : teams.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-16 px-6 text-center">
          <span className="w-14 h-14 rounded-full bg-accent-100 text-accent-900 flex items-center justify-center mx-auto mb-3">
            <i className="ri-team-line text-2xl"></i>
          </span>
          <p className="text-sm font-semibold text-foreground-900">Aucune équipe dans ce sport</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">
            Créez une équipe (sénior, U17, féminine…) puis composez son effectif.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
          >
            <i className="ri-add-line"></i>Créer une équipe
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {teams.map((team) => (
            <div key={team.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-foreground-950 truncate">{team.name}</h3>
                  <p className="text-[11px] text-foreground-500 truncate">
                    {[team.category, team.season].filter(Boolean).join(' · ') || 'Catégorie libre'}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                  <i className="ri-shield-star-line text-base"></i>
                </span>
              </div>
              <div className="flex items-center gap-3 mt-3 text-[11px] text-foreground-600">
                <span className="inline-flex items-center gap-1"><i className="ri-user-3-line"></i>{playerCounts.get(team.id) || 0} joueur(s)</span>
                {team.coach && <span className="inline-flex items-center gap-1 truncate"><i className="ri-user-star-line"></i>{team.coach}</span>}
              </div>
              <div className="flex items-center gap-2 mt-4">
                <Link
                  to={`${base}/${idSport}/team/${team.id}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 transition-colors no-underline whitespace-nowrap"
                >
                  <i className="ri-arrow-right-line"></i>Gérer l&apos;équipe
                </Link>
                <button
                  type="button"
                  onClick={() => openEdit(team)}
                  className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 hover:text-foreground-900 transition-colors cursor-pointer"
                  title="Modifier"
                >
                  <i className="ri-edit-line text-sm"></i>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(team)}
                  className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                  title="Supprimer"
                >
                  <i className="ri-delete-bin-line text-sm"></i>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <form
            onSubmit={save}
            className="relative w-full sm:max-w-xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-team-line text-primary-500"></i>
                {editingId ? 'Modifier l’équipe' : 'Nouvelle équipe'}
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
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom de l’équipe *</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  placeholder="Ex : Équipe fanion"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Catégorie</label>
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Senior, U17, Féminine…"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Saison</label>
                <input
                  value={form.season}
                  onChange={(e) => setForm({ ...form, season: e.target.value })}
                  placeholder="2026"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Entraîneur</label>
                <input
                  value={form.coach}
                  onChange={(e) => setForm({ ...form, coach: e.target.value })}
                  placeholder="Nom de l’entraîneur"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  maxLength={500}
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>
            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !form.name.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer' : 'Créer l’équipe'}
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
                <h3 className="text-sm font-semibold text-foreground-950">Supprimer cette équipe ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  « {deleteTarget.name} », ses postes, joueurs, compositions et actions seront supprimés définitivement.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">
                Annuler
              </button>
              <button onClick={() => void confirmDelete()} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}