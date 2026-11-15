import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ACTION_TYPES,
  PLAYER_STATUSES,
  actionMeta,
  type PlayerAction,
  type TeamPlayer,
  type TeamPosition,
} from '@/lib/sportTeam';

interface PlayerDetailModalProps {
  player: TeamPlayer;
  positions: TeamPosition[];
  actions: PlayerAction[];
  onClose: () => void;
  onUpdate: (patch: Partial<{ full_name: string; email: string; phone: string; jersey_number: number | null; status: string; notes: string; position_id: number | null }>) => Promise<void>;
  onAddAction: (input: { action_type: string; minute: string; match_label: string; match_date: string; notes: string }) => Promise<void>;
  onDeleteAction: (action: PlayerAction) => Promise<void>;
  onDelete: () => void;
}

/** Fiche d'un joueur : informations, poste et historique de ses actions. */
export default function PlayerDetailModal({
  player,
  positions,
  actions,
  onClose,
  onUpdate,
  onAddAction,
  onDeleteAction,
  onDelete,
}: PlayerDetailModalProps) {
  const [fullName, setFullName] = useState(player.full_name);
  const [email, setEmail] = useState(player.email || '');
  const [phone, setPhone] = useState(player.phone || '');
  const [jersey, setJersey] = useState(player.jersey_number != null ? String(player.jersey_number) : '');
  const [status, setStatus] = useState(player.status || 'actif');
  const [positionId, setPositionId] = useState(player.position_id ? String(player.position_id) : '');
  const [notes, setNotes] = useState(player.notes || '');
  const [savingInfo, setSavingInfo] = useState(false);

  const [actionType, setActionType] = useState('but');
  const [minute, setMinute] = useState('');
  const [matchLabel, setMatchLabel] = useState('');
  const [matchDate, setMatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [actionNotes, setActionNotes] = useState('');
  const [savingAction, setSavingAction] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setFullName(player.full_name);
    setEmail(player.email || '');
    setPhone(player.phone || '');
    setJersey(player.jersey_number != null ? String(player.jersey_number) : '');
    setStatus(player.status || 'actif');
    setPositionId(player.position_id ? String(player.position_id) : '');
    setNotes(player.notes || '');
  }, [player]);

  const playerActions = actions.filter((a) => Number(a.player_id) === player.id);
  const stats = ACTION_TYPES.map((type) => ({
    ...type,
    count: playerActions.filter((a) => a.action_type === type.value).length,
  })).filter((s) => s.count > 0);

  const saveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingInfo(true);
    setError('');
    try {
      await onUpdate({
        full_name: fullName,
        email,
        phone,
        jersey_number: jersey ? Number(jersey) : null,
        status,
        position_id: positionId ? Number(positionId) : null,
        notes,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "La fiche n'a pas pu être enregistrée.");
    } finally {
      setSavingInfo(false);
    }
  };

  const submitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction(true);
    setError('');
    try {
      await onAddAction({ action_type: actionType, minute, match_label: matchLabel, match_date: matchDate, notes: actionNotes });
      setMinute('');
      setMatchLabel('');
      setActionNotes('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'action n'a pas pu être enregistrée.");
    } finally {
      setSavingAction(false);
    }
  };

  const positionName = positions.find((p) => p.id === Number(player.position_id))?.name || 'Sans poste';
  const inputClass =
    'w-full px-2.5 py-1.5 box-border rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/45" onClick={onClose}></div>
      <div className="relative w-full sm:max-w-3xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-background-50 border-b border-background-200/70 px-5 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-sm font-bold flex-shrink-0">
              {player.full_name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground-950 truncate flex items-center gap-1.5">
                {player.full_name}
                {player.is_captain && <i className="ri-shield-star-line text-accent-600 text-xs" title="Capitaine"></i>}
              </p>
              <p className="text-[10px] text-foreground-500 truncate">
                {positionName}{player.jersey_number != null ? ` · N° ${player.jersey_number}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Link
              to={`/sportteam/joueur/${player.id}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-primary-100 text-primary-700 text-[10px] font-semibold no-underline hover:bg-primary-200/70 transition-colors whitespace-nowrap"
              title="Ouvrir la fiche publique du joueur"
            >
              <i className="ri-external-link-line"></i>Fiche publique
            </Link>
            <button
              type="button"
              onClick={onDelete}
              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
              title="Retirer de l’équipe"
            >
              <i className="ri-delete-bin-line text-sm"></i>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"
              title="Fermer"
            >
              <i className="ri-close-line text-foreground-500"></i>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {stats.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {stats.map((s) => (
                <span key={s.value} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold">
                  <i className={s.icon}></i>{s.label} · {s.count}
                </span>
              ))}
            </div>
          )}

          <form onSubmit={saveInfo} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="sm:col-span-2 min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Nom complet</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className={inputClass} />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Poste</label>
              <select value={positionId} onChange={(e) => setPositionId(e.target.value)} className={`${inputClass} cursor-pointer`}>
                <option value="">Sans poste</option>
                {positions.map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Numéro</label>
              <input type="number" min={0} max={99} value={jersey} onChange={(e) => setJersey(e.target.value)} className={inputClass} />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">E-mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Téléphone</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Statut</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClass} cursor-pointer`}>
                {PLAYER_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">Notes</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observations…" className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingInfo}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {savingInfo ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                Enregistrer la fiche
              </button>
            </div>
          </form>

          <div className="border-t border-background-200/70 pt-4">
            <h4 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5 mb-2">
              <i className="ri-history-line text-primary-500"></i>Actions du joueur
            </h4>

            <form onSubmit={submitAction} className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <div className="col-span-2 sm:col-span-1 min-w-0">
                <select value={actionType} onChange={(e) => setActionType(e.target.value)} className={`${inputClass} cursor-pointer`}>
                  {ACTION_TYPES.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <input type="number" min={0} max={130} value={minute} onChange={(e) => setMinute(e.target.value)} placeholder="Minute" className={inputClass} />
              </div>
              <div className="min-w-0">
                <input value={matchLabel} onChange={(e) => setMatchLabel(e.target.value)} placeholder="Match" className={inputClass} />
              </div>
              <div className="min-w-0">
                <input type="date" value={matchDate} onChange={(e) => setMatchDate(e.target.value)} className={inputClass} />
              </div>
              <div className="col-span-2 sm:col-span-3 min-w-0">
                <input value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} placeholder="Détail (facultatif)" className={inputClass} />
              </div>
              <button
                type="submit"
                disabled={savingAction}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-secondary-500 text-background-50 text-[11px] font-semibold hover:bg-secondary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {savingAction ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-add-line"></i>}
                Ajouter
              </button>
            </form>

            {playerActions.length === 0 ? (
              <p className="text-[11px] text-foreground-500 py-4 text-center">
                Aucune action enregistrée pour ce joueur.
              </p>
            ) : (
              <ul className="divide-y divide-background-200/70 rounded-lg border border-background-200/70 overflow-hidden max-h-64 overflow-y-auto">
                {playerActions.map((action) => {
                  const meta = actionMeta(action.action_type);
                  return (
                    <li key={action.id} className="flex items-center gap-2 px-3 py-2">
                      <i className={`${meta.icon} text-xs text-primary-600`}></i>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-foreground-900 truncate">
                          {meta.label}
                          {action.minute != null ? ` · ${action.minute}'` : ''}
                        </p>
                        <p className="text-[10px] text-foreground-500 truncate">
                          {[action.match_label, action.match_date, action.notes].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteAction(action)}
                        className="w-6 h-6 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer flex-shrink-0"
                        title="Supprimer l’action"
                      >
                        <i className="ri-close-line text-xs"></i>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {error && <p className="text-[11px] text-red-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}