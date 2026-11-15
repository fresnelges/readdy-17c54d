import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import ImagePicker from '@/components/feature/ImagePicker';
import {
  createSport,
  deleteSport,
  listAllTeams,
  listSports,
  updateSport,
  type Sport,
  type SportTeam,
} from '@/lib/sportTeam';
import { sportBasePath } from './base';

// ─────────────────────────────────────────────────────────────
// SPORT TEAM — liste des disciplines
// On crée un sport (titre + image de la bibliothèque Zifek), puis on
// entre dans le sport pour gérer ses équipes.
// ─────────────────────────────────────────────────────────────

interface SportForm {
  title: string;
  image_url: string;
  description: string;
}

const EMPTY_FORM: SportForm = { title: '', image_url: '', description: '' };

export default function SportTeamSportsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const base = sportBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);

  const [sports, setSports] = useState<Sport[]>([]);
  const [teams, setTeams] = useState<SportTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState<SportForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Sport | null>(null);
  const [search, setSearch] = useState('');

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [sportList, teamList] = await Promise.all([listSports(ownerId), listAllTeams(ownerId)]);
      setSports(sportList);
      setTeams(teamList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les sports.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const teamCount = useMemo(() => {
    const counts = new Map<number, number>();
    teams.forEach((t) => counts.set(Number(t.sport_id), (counts.get(Number(t.sport_id)) || 0) + 1));
    return counts;
  }, [teams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sports;
    return sports.filter((s) => `${s.title} ${s.description || ''}`.toLowerCase().includes(q));
  }, [sports, search]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const openEdit = (sport: Sport) => {
    setEditingId(sport.id);
    setForm({
      title: sport.title,
      image_url: sport.image_url || '',
      description: sport.description || '',
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await updateSport(ownerId, editingId, {
          title: form.title,
          image_url: form.image_url || null,
          description: form.description,
        });
        flash('Sport mis à jour.');
      } else {
        await createSport(ownerId, {
          title: form.title,
          image_url: form.image_url || null,
          description: form.description,
        });
        flash('Sport créé. Vous pouvez maintenant y ajouter vos équipes.');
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
      await deleteSport(ownerId, deleteTarget.id);
      setDeleteTarget(null);
      flash('Sport supprimé avec ses équipes.');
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
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">SPORT TEAM</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Choisissez une discipline, puis gérez toutes vos équipes, postes, joueurs et compositions.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
        >
          <i className="ri-add-line"></i>
          Créer un sport
        </button>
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Sports', value: sports.length, icon: 'ri-basketball-line', tone: 'bg-primary-100 text-primary-700' },
          { label: 'Équipes', value: teams.length, icon: 'ri-team-line', tone: 'bg-accent-100 text-accent-900' },
          { label: 'Saisons actives', value: new Set(teams.map((t) => t.season || '')).size, icon: 'ri-calendar-line', tone: 'bg-secondary-100 text-secondary-900' },
          { label: 'Encadrants', value: new Set(teams.map((t) => t.coach || '').filter(Boolean)).size, icon: 'ri-user-star-line', tone: 'bg-background-200/70 text-foreground-700' },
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

      <div className="relative max-w-sm mb-4">
        <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un sport…"
          className="w-full pl-9 pr-3 py-2 box-border rounded-full text-sm bg-background-50 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-16 px-6 text-center">
          <span className="w-14 h-14 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center mx-auto mb-3">
            <i className="ri-basketball-line text-2xl"></i>
          </span>
          <p className="text-sm font-semibold text-foreground-900">Aucun sport pour le moment</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">
            Créez votre première discipline (football, basket, handball…) avec une image de la bibliothèque Zifek.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
          >
            <i className="ri-add-line"></i>Créer un sport
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((sport) => (
            <div
              key={sport.id}
              className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden flex flex-col group"
            >
              <button
                type="button"
                onClick={() => navigate(`${base}/${sport.id}`)}
                className="relative h-36 bg-background-100 overflow-hidden cursor-pointer text-left"
              >
                <img
                  src={
                    sport.image_url ||
                    'https://readdy.ai/api/search-image?query=abstract%20sporty%20texture%20with%20warm%20tones%20and%20soft%20light&width=600&height=400&seq=sportteam-default&orientation=landscape'
                  }
                  alt={sport.title}
                  className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background-50/90 text-[10px] font-semibold text-foreground-800 backdrop-blur-sm">
                  <i className="ri-team-line"></i>
                  {teamCount.get(Number(sport.id)) || 0} équipe(s)
                </span>
              </button>
              <div className="p-4 flex flex-col flex-1">
                <h3 className="text-sm font-bold text-foreground-950 truncate">{sport.title}</h3>
                <p className="text-[11px] text-foreground-500 mt-1 line-clamp-2 flex-1">
                  {sport.description || 'Gérez vos équipes, postes et compositions.'}
                </p>
                <div className="flex items-center gap-2 mt-3">
                  <Link
                    to={`${base}/${sport.id}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 transition-colors no-underline whitespace-nowrap"
                  >
                    <i className="ri-arrow-right-line"></i>
                    Ouvrir
                  </Link>
                  <button
                    type="button"
                    onClick={() => openEdit(sport)}
                    className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 hover:text-foreground-900 transition-colors cursor-pointer"
                    title="Modifier"
                  >
                    <i className="ri-edit-line text-sm"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(sport)}
                    className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                    title="Supprimer"
                  >
                    <i className="ri-delete-bin-line text-sm"></i>
                  </button>
                </div>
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
                <i className="ri-basketball-line text-primary-500"></i>
                {editingId ? 'Modifier le sport' : 'Nouveau sport'}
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

            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Titre du sport *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  placeholder="Ex : Football, Basket-ball, Handball…"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Image du sport</label>
                <div className="flex items-center gap-3">
                  <div className="w-28 h-20 rounded-lg bg-background-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                    {form.image_url ? (
                      <img src={form.image_url} alt="Sport" className="w-full h-full object-cover object-top" />
                    ) : (
                      <i className="ri-image-line text-xl text-foreground-300"></i>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                    >
                      <i className="ri-image-line"></i>
                      Bibliothèque Zifek
                    </button>
                    {form.image_url && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, image_url: '' })}
                        className="inline-flex items-center gap-1 text-[11px] text-foreground-500 hover:text-red-600 cursor-pointer"
                      >
                        <i className="ri-close-line"></i>Retirer
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  maxLength={500}
                  placeholder="Catégorie, niveau, particularités…"
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>

            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !form.title.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer' : 'Créer le sport'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ImagePicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(url) => setForm((prev) => (prev ? { ...prev, image_url: url } : prev))}
        selectedUrl={form?.image_url || null}
      />

      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground-950">Supprimer ce sport ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  « {deleteTarget.title} » et ses {teamCount.get(deleteTarget.id) || 0} équipe(s) seront supprimés
                  définitivement, avec les postes, joueurs et compositions associés.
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