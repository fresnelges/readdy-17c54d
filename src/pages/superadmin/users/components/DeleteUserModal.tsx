import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

// ─────────────────────────────────────────────────────────────
// Suppression d'un compte SuperAdmin — trois avertissements successifs.
// 1) confirmation simple, 2) rappel de l'irréversibilité avec le nom du
// compte, 3) dernier avertissement, puis suppression réelle côté serveur.
// ─────────────────────────────────────────────────────────────

export interface DeletableUser {
  id: number;
  name: string;
  nomcommerce: string;
  email: string;
}

interface DeleteUserModalProps {
  user: DeletableUser;
  onClose: () => void;
  onDeleted: (userId: number) => void;
}

const STEPS = [
  {
    title: 'Supprimer ce compte ?',
    icon: 'ri-question-line',
    tone: 'bg-secondary-100 text-secondary-700',
  },
  {
    title: 'Cette action est irréversible',
    icon: 'ri-alert-line',
    tone: 'bg-amber-100 text-amber-700',
  },
  {
    title: 'Dernier avertissement',
    icon: 'ri-error-warning-line',
    tone: 'bg-red-100 text-red-600',
  },
];

export default function DeleteUserModal({ user, onClose, onDeleted }: DeleteUserModalProps) {
  const { user: caller } = useAuth();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const label = user.nomcommerce || user.name || `Compte #${user.id}`;

  const next = () => {
    setError('');
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    void remove();
  };

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      const { data, error: fnError } = await supabase.functions.invoke('admin-data', {
        body: { action: 'delete-user', userId: user.id, callerId: caller?.id ?? 0 },
      });
      if (fnError) throw new Error(fnError.message || 'Suppression impossible');
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error(String((data as { error: unknown }).error));
      }
      onDeleted(user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const current = STEPS[step];

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-foreground-950/50" onClick={busy ? undefined : onClose} aria-hidden="true"></div>
      <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start gap-3 mb-3">
          <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${current.tone}`}>
            <i className={`${current.icon} text-lg`}></i>
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold font-heading text-foreground-950">
              {current.title} <span className="text-foreground-400 font-medium">({step + 1}/3)</span>
            </h3>
            <p className="text-xs text-foreground-500 mt-0.5 truncate">{label}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 mb-3">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-primary-500' : 'bg-background-200/70'}`}
            ></span>
          ))}
        </div>

        <div className="rounded-lg bg-background-100/70 border border-background-200/60 px-3 py-2.5 text-[11px] text-foreground-600 space-y-1 mb-4">
          <p><span className="text-foreground-400">Compte :</span> <strong className="text-foreground-900">{label}</strong></p>
          {user.name && user.name !== label && <p><span className="text-foreground-400">Nom :</span> {user.name}</p>}
          {user.email && <p className="break-all"><span className="text-foreground-400">Email :</span> {user.email}</p>}
          <p><span className="text-foreground-400">Identifiant :</span> #{user.id}</p>
        </div>

        {step === 1 && (
          <div className="rounded-lg bg-amber-50 border border-amber-200/70 px-3 py-2.5 text-[11px] text-amber-800 mb-4">
            Une fois supprimé, le compte <strong>{label}</strong> ne pourra plus se connecter et ses accès
            (jeton MCP, Notion, boutique liée) seront coupés définitivement.
          </div>
        )}

        {step === 2 && (
          <div className="rounded-lg bg-red-50 border border-red-200/70 px-3 py-2.5 text-[11px] text-red-700 mb-4">
            Dernière étape. Le compte <strong>{label}</strong> sera supprimé immédiatement et
            <strong> cette action ne peut pas être annulée</strong>.
          </div>
        )}

        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-[11px] flex items-center gap-2">
            <i className="ri-error-warning-line"></i>
            <span className="flex-1">{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-60"
          >
            {step === 0 ? 'Non, annuler' : 'Annuler'}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={busy}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60 ${
              step === 2
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-primary-500 text-background-50 hover:bg-primary-600'
            }`}
          >
            {busy ? (
              <i className="ri-loader-4-line animate-spin"></i>
            ) : (
              <i className={step === 2 ? 'ri-delete-bin-line' : 'ri-arrow-right-line'}></i>
            )}
            {step === 2 ? 'Supprimer définitivement' : step === 0 ? 'Oui, continuer' : 'Je comprends, continuer'}
          </button>
        </div>
      </div>
    </div>
  );
}