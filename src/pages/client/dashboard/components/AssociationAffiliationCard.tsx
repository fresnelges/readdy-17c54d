import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { removeAffiliation, requestAffiliation } from '@/lib/affiliation';
import { avatarOr } from '@/lib/defaultImages';
import { TYPE_COMPTE_ASSOCIATION } from '@/lib/accountType';

// ─────────────────────────────────────────────────────────────
// Paramètres du compte — « S'affilier à une association »
//
// Permet à n'importe quel compte (/mon-compte) de rejoindre une association
// présente sur Zifek : recherche par nom, envoi d'une demande, puis suivi
// du statut. L'association reçoit la demande dans son espace de gestion et
// valide ou refuse. Une fois validé, le compte apparaît parmi ses membres.
// ─────────────────────────────────────────────────────────────

interface AssociationResult {
  id: number;
  nomcommerce: string | null;
  name: string | null;
  user_name: string | null;
  Ville: string | null;
  Pays: string | null;
  image: string | null;
}

interface SentRow {
  id: number;
  commerce_id: number;
  commerce_name: string | null;
  status: string;
  created_at: string;
}

const STATUS_META: Record<string, { label: string; className: string; icon: string }> = {
  pending: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900', icon: 'ri-time-line' },
  approved: { label: 'Affilié', className: 'bg-accent-100 text-accent-900', icon: 'ri-check-line' },
  rejected: { label: 'Refusée', className: 'bg-background-200/70 text-foreground-600', icon: 'ri-close-line' },
};

export default function AssociationAffiliationCard() {
  const { user } = useAuth();
  const myId = Number(user?.id) || 0;

  const [term, setTerm] = useState('');
  const [results, setResults] = useState<AssociationResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [sent, setSent] = useState<SentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSent = useCallback(async () => {
    if (!myId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('merchant_affiliations')
        .select('id, commerce_id, commerce_name, status, created_at')
        .eq('requester_id', myId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setSent((data || []) as SentRow[]);
    } catch {
      setSent([]);
    } finally {
      setLoading(false);
    }
  }, [myId]);

  useEffect(() => {
    void loadSent();
  }, [loadSent]);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setResults([]);
      setSearched(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('users')
          .select('id, nomcommerce, name, user_name, "Ville", "Pays", image')
          .eq('active', 1)
          .eq('typecompte', TYPE_COMPTE_ASSOCIATION)
          .or(`nomcommerce.ilike.%${q}%,name.ilike.%${q}%,user_name.ilike.%${q}%`)
          .neq('id', myId)
          .order('nomcommerce', { ascending: true })
          .limit(10);
        if (error) throw error;
        setResults((data || []) as AssociationResult[]);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
        setSearched(true);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [term, myId]);

  const statusById = new Map(sent.map((row) => [Number(row.commerce_id), row]));

  const join = async (association: AssociationResult) => {
    if (!user) return;
    setBusyId(association.id);
    setFeedback(null);
    try {
      await requestAffiliation(
        {
          id: Number(user.id),
          name: user.name,
          email: user.email,
          user_name: user.user_name,
          image: user.image,
          typecompte: user.typecompte,
        },
        { id: association.id, nomcommerce: association.nomcommerce, name: association.name },
        message,
      );
      setMessage('');
      setFeedback({
        type: 'success',
        text: `Demande envoyée à ${association.nomcommerce || association.name || 'cette association'}. Vous serez averti dès sa validation.`,
      });
      await loadSent();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : "La demande n'a pas pu être envoyée.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (row: SentRow) => {
    setBusyId(row.id);
    setFeedback(null);
    try {
      await removeAffiliation(row.id);
      setFeedback({ type: 'success', text: 'Demande annulée.' });
      await loadSent();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : "L'annulation a échoué.",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!user) return null;

  return (
    <section className="rounded-xl border border-background-200/60 bg-background-50 overflow-hidden">
      <div className="px-4 py-3 border-b border-background-200/50 flex items-center gap-2">
        <span className="w-8 h-8 rounded-lg bg-accent-100 text-accent-800 flex items-center justify-center flex-shrink-0">
          <i className="ri-team-line"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold font-heading text-foreground-950">S’affilier à une association</h3>
          <p className="text-[11px] text-foreground-500">
            Rejoignez une association présente sur Zifek : recherchez-la, envoyez votre demande, l’association la valide.
          </p>
        </div>
      </div>

      <div className="p-4 md:p-5 space-y-3">
        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[11px] ${
              feedback.type === 'success' ? 'bg-accent-100/80 text-accent-900' : 'bg-background-100 text-foreground-700'
            }`}
          >
            <i
              className={`mt-0.5 ${
                feedback.type === 'success' ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'
              }`}
            ></i>
            <span className="flex-1">{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer" title="Fermer">
              <i className="ri-close-line"></i>
            </button>
          </div>
        )}

        <div className="relative">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-sm text-foreground-400"></i>
          <input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Nom de l’association (ex : Association Al Amal)"
            className="w-full box-border h-10 pl-10 pr-9 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-accent-300"
          />
          {searching && (
            <i className="ri-loader-4-line animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-sm text-foreground-400"></i>
          )}
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-foreground-600">Message (facultatif)</label>
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={180}
            placeholder="Ex : Je souhaite devenir membre de votre association."
            className="w-full box-border h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-accent-300"
          />
        </div>

        {results.length > 0 && (
          <ul className="divide-y divide-background-200/60 overflow-hidden rounded-lg border border-background-200/60">
            {results.map((association) => {
              const existing = statusById.get(Number(association.id));
              const meta = existing ? STATUS_META[existing.status] || STATUS_META.pending : null;
              return (
                <li key={association.id} className="flex items-center gap-3 bg-background-50 px-3 py-2.5">
                  <span className="h-9 w-9 flex-shrink-0 overflow-hidden rounded-full bg-background-100 flex items-center justify-center">
                    <img
                      src={avatarOr(association.image)}
                      alt={association.nomcommerce || association.name || 'Association'}
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground-900">
                      {association.nomcommerce || association.name || `Association #${association.id}`}
                    </p>
                    <p className="truncate text-[11px] text-foreground-500">
                      {[association.Ville, association.Pays].filter(Boolean).join(', ') ||
                        association.user_name ||
                        ''}
                    </p>
                  </div>
                  {meta ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap ${meta.className}`}
                    >
                      <i className={meta.icon}></i>
                      {meta.label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void join(association)}
                      disabled={busyId === association.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary-500 px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap text-background-50 transition-colors hover:bg-primary-600 disabled:opacity-60 cursor-pointer"
                    >
                      <i className={busyId === association.id ? 'ri-loader-4-line animate-spin' : 'ri-user-add-line'}></i>
                      Rejoindre
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!searching && searched && results.length === 0 && (
          <p className="text-[11px] text-foreground-400">
            Aucune association trouvée pour « {term.trim()} ». Vérifiez le nom saisi.
          </p>
        )}

        <div className="rounded-lg bg-background-100/70 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-400">
              Mes affiliations
            </h4>
            {loading && <i className="ri-loader-4-line animate-spin text-foreground-400"></i>}
          </div>
          {!loading && sent.length === 0 ? (
            <p className="mt-1 text-[11px] text-foreground-400">
              Vous n’êtes affilié à aucune association pour le moment.
            </p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {sent.map((row) => {
                const meta = STATUS_META[row.status] || STATUS_META.pending;
                return (
                  <li key={row.id} className="flex items-center gap-2 rounded-md bg-background-50 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground-800">
                        {row.commerce_name || `Association #${row.commerce_id}`}
                      </p>
                      <p className="text-[10px] text-foreground-400">
                        {row.created_at
                          ? `Demande du ${new Date(row.created_at).toLocaleDateString('fr-FR', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })}`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${meta.className}`}
                    >
                      <i className={meta.icon}></i>
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void cancel(row)}
                      disabled={busyId === row.id}
                      title={row.status === 'pending' ? 'Annuler la demande' : 'Se retirer'}
                      className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-foreground-400 cursor-pointer hover:bg-background-100 hover:text-foreground-800 disabled:opacity-50"
                    >
                      <i className="ri-close-line text-sm"></i>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}