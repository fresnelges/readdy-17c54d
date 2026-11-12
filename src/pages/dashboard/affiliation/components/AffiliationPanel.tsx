import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useMemberWording } from '@/hooks/useMemberWording';
import { getCommerceId } from '@/lib/ownership';
import {
  decideAffiliation,
  fetchAffiliations,
  removeAffiliation,
  requestAffiliation,
  searchCommerces,
  type AffiliationRow,
  type CommerceSearchResult,
} from '@/lib/affiliation';
import { avatarOr } from '@/lib/defaultImages';

interface Props {
  /** Version compacte utilisée dans les paramètres. */
  compact?: boolean;
}

const STATUS_META: Record<string, { label: string; className: string; icon: string }> = {
  pending: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900', icon: 'ri-time-line' },
  approved: { label: 'Validée', className: 'bg-accent-100 text-accent-900', icon: 'ri-check-line' },
  rejected: { label: 'Refusée', className: 'bg-red-100 text-red-700', icon: 'ri-close-line' },
};

export default function AffiliationPanel({ compact = false }: Props) {
  const { user } = useAuth();
  const wording = useMemberWording();
  const myId = getCommerceId(user) || user?.id || 0;

  const [term, setTerm] = useState('');
  const [results, setResults] = useState<CommerceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [received, setReceived] = useState<AffiliationRow[]>([]);
  const [sent, setSent] = useState<AffiliationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!myId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAffiliations(myId);
      setReceived(data.received);
      setSent(data.sent);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les affiliations.');
    } finally {
      setLoading(false);
    }
  }, [myId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Recherche différée (400 ms) pour ne pas interroger la base à chaque touche.
  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setResults([]);
      setSearched(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await searchCommerces(q, myId);
        setResults(rows);
        setSearched(true);
      } catch {
        setResults([]);
        setSearched(true);
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [term, myId]);

  const affiliatedIds = useMemo(
    () => new Set(sent.map((s) => s.commerce_id)),
    [sent],
  );

  const pendingReceived = received.filter((r) => r.status === 'pending');
  const approvedReceived = received.filter((r) => r.status === 'approved');
  const approvedSent = sent.filter((s) => s.status === 'approved');
  const pendingSent = sent.filter((s) => s.status === 'pending');

  const handleRequest = async (commerce: CommerceSearchResult) => {
    if (!user) return;
    setBusyId(commerce.id);
    setFeedback(null);
    try {
      await requestAffiliation(user, commerce, message);
      setMessage('');
      setFeedback({ type: 'success', text: `Demande envoyée à ${commerce.nomcommerce || commerce.name || 'ce commerce'}.` });
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : "La demande n'a pas pu être envoyée." });
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (row: AffiliationRow, status: 'approved' | 'rejected') => {
    setBusyId(row.id);
    setFeedback(null);
    try {
      await decideAffiliation(row.id, status);
      setFeedback({
        type: 'success',
        text: status === 'approved'
          ? `${row.requester_name || 'Ce compte'} rejoint votre liste de ${wording.lowerPlural}.`
          : 'Demande refusée.',
      });
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Action impossible.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (row: AffiliationRow) => {
    setBusyId(row.id);
    setFeedback(null);
    try {
      await removeAffiliation(row.id);
      setFeedback({ type: 'success', text: 'Affiliation supprimée.' });
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Suppression impossible.' });
    } finally {
      setBusyId(null);
    }
  };

  const nameOf = (row: AffiliationRow) =>
    row.requester_name || row.requester_email || `Compte #${row.requester_id}`;

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {feedback && (
        <div className={`px-4 py-3 rounded-lg text-sm font-medium ${feedback.type === 'success' ? 'bg-accent-50 text-accent-800' : 'bg-red-50 text-red-600'}`}>
          {feedback.text}
        </div>
      )}

      {/* ── S'affilier à un commerce ─────────────────────────── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <div className="flex items-start gap-3 mb-4">
          <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-links-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground-950">S&apos;affilier à un commerce</h3>
            <p className="text-xs text-foreground-500 mt-0.5 leading-relaxed">
              Recherchez le nom du commerce, puis envoyez votre demande. Le commerce la valide et vous
              apparaissez ensuite dans sa liste de {wording.lowerPlural}.
            </p>
          </div>
        </div>

        <div className="relative">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Nom du commerce (ex : Boulangerie Al Amal)"
            className="w-full pl-10 pr-10 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 transition-colors"
          />
          {searching && (
            <i className="ri-loader-4-line animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-primary-500 text-sm"></i>
          )}
        </div>

        <div className="mt-3">
          <label className="block text-xs font-semibold text-foreground-500 mb-1.5">Message (facultatif)</label>
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={180}
            placeholder="Ex : Je souhaite rejoindre votre réseau de partenaires."
            className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 transition-colors"
          />
        </div>

        {results.length > 0 && (
          <ul className="mt-3 divide-y divide-background-200/70 border border-background-200/70 rounded-lg overflow-hidden">
            {results.map((commerce) => {
              const already = affiliatedIds.has(commerce.id);
              return (
                <li key={commerce.id} className="flex items-center gap-3 px-3 py-2.5 bg-background-50">
                  <span className="w-9 h-9 rounded-full overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                    <img src={avatarOr(commerce.image)} alt={commerce.nomcommerce || ''} className="w-full h-full object-cover" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground-900 truncate">
                      {commerce.nomcommerce || commerce.name || `Commerce #${commerce.id}`}
                    </p>
                    <p className="text-[11px] text-foreground-500 truncate">
                      {[commerce.Ville, commerce.Pays].filter(Boolean).join(', ') || commerce.user_name || ''}
                    </p>
                  </div>
                  {already ? (
                    <span className="px-2.5 py-1 rounded-full bg-background-200/70 text-foreground-600 text-[11px] font-semibold whitespace-nowrap">
                      Déjà demandé
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRequest(commerce)}
                      disabled={busyId === commerce.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <i className={busyId === commerce.id ? 'ri-loader-4-line animate-spin' : 'ri-user-add-line'}></i>
                      S&apos;affilier
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!searching && searched && results.length === 0 && (
          <p className="mt-3 text-xs text-foreground-400">Aucun commerce trouvé pour « {term.trim()} ».</p>
        )}
      </section>

      {/* ── Demandes reçues ──────────────────────────────────── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-inbox-archive-line text-primary-600"></i>
            Demandes reçues
          </h3>
          <span className="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold whitespace-nowrap">
            {pendingReceived.length} en attente
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
          </div>
        ) : error ? (
          <div className="text-center py-6">
            <p className="text-sm text-foreground-600 mb-2">{error}</p>
            <button onClick={() => void load()} className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold cursor-pointer hover:bg-primary-600 transition-colors">
              Réessayer
            </button>
          </div>
        ) : pendingReceived.length === 0 ? (
          <p className="text-xs text-foreground-400 py-3">Aucune demande en attente.</p>
        ) : (
          <ul className="space-y-2">
            {pendingReceived.map((row) => (
              <li key={row.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg bg-background-100/70 border border-background-200/70">
                <span className="w-9 h-9 rounded-full overflow-hidden bg-background-50 flex items-center justify-center flex-shrink-0">
                  <img src={avatarOr(row.requester_image)} alt={nameOf(row)} className="w-full h-full object-cover" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground-900 truncate">{nameOf(row)}</p>
                  {row.message && <p className="text-[11px] text-foreground-500 line-clamp-2">{row.message}</p>}
                  <p className="text-[11px] text-foreground-400 mt-0.5">
                    {new Date(row.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDecision(row, 'approved')}
                    disabled={busyId === row.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-accent-600 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <i className="ri-check-line"></i> Accepter
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecision(row, 'rejected')}
                    disabled={busyId === row.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-50 border border-background-200/70 text-foreground-600 text-xs font-semibold whitespace-nowrap hover:bg-background-100 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <i className="ri-close-line"></i> Refuser
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Mes affiliés validés ─────────────────────────────── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
            <i className="ri-team-line text-accent-600"></i>
            Mes {wording.lowerPlural} affiliés
          </h3>
          <span className="px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold whitespace-nowrap">
            {approvedReceived.length} validé{approvedReceived.length > 1 ? 's' : ''}
          </span>
        </div>

        {approvedReceived.length === 0 ? (
          <p className="text-xs text-foreground-400 py-2">
            Aucun affilié validé pour le moment. Ils apparaîtront aussi dans la liste des {wording.lowerPlural}.
          </p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {approvedReceived.map((row) => (
              <li key={row.id} className="flex items-center gap-2.5 p-2.5 rounded-lg bg-background-100/70 border border-background-200/70">
                <span className="w-8 h-8 rounded-full overflow-hidden bg-background-50 flex items-center justify-center flex-shrink-0">
                  <img src={avatarOr(row.requester_image)} alt={nameOf(row)} className="w-full h-full object-cover" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground-900 truncate">{nameOf(row)}</p>
                  <p className="text-[11px] text-foreground-500 truncate">{row.requester_user_name || row.requester_email || ''}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemove(row)}
                  disabled={busyId === row.id}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                  title="Retirer cet affilié"
                >
                  <i className="ri-user-unfollow-line text-sm"></i>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Mes affiliations envoyées ────────────────────────── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2 mb-3">
          <i className="ri-send-plane-line text-secondary-600"></i>
          Mes demandes envoyées
        </h3>

        {sent.length === 0 ? (
          <p className="text-xs text-foreground-400">
            Vous n&apos;avez encore envoyé aucune demande d&apos;affiliation.
          </p>
        ) : (
          <ul className="divide-y divide-background-200/70">
            {sent.map((row) => {
              const meta = STATUS_META[row.status] || STATUS_META.pending;
              return (
                <li key={row.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground-900 truncate">
                      {row.commerce_name || `Commerce #${row.commerce_id}`}
                    </p>
                    <p className="text-[11px] text-foreground-400">
                      {new Date(row.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${meta.className}`}>
                    <i className={meta.icon}></i>
                    {meta.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRemove(row)}
                    disabled={busyId === row.id}
                    className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                    title="Annuler"
                  >
                    <i className="ri-delete-bin-line text-sm"></i>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {pendingSent.length > 0 && (
          <p className="mt-3 text-[11px] text-foreground-400 flex items-start gap-1.5">
            <i className="ri-information-line mt-0.5"></i>
            {pendingSent.length} demande{pendingSent.length > 1 ? 's' : ''} en attente de validation par le commerce.
          </p>
        )}
      </section>
    </div>
  );
}