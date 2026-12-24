import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { transferLoyaltyPoints } from '@/lib/loyalty';

// ─────────────────────────────────────────────────────────────
// Écran « Mon code » (espace client).
// Affiche le code personnel réel du client, la remise associée,
// son nombre d'utilisations et la remise totale accordée.
// Permet aussi de transférer des points à un autre utilisateur,
// UNIQUEMENT dans le commerce où ils ont été gagnés.
// ─────────────────────────────────────────────────────────────

interface CodeRow {
  code: string;
  pourcentage: number | null;
  actif: boolean | null;
  valid_until: string | null;
  usage_count: number | null;
  total_discount: number | null;
  description: string | null;
  code_kind: string | null;
}

interface MerchantBalance {
  commerceId: number;
  name: string;
  points: number;
}

interface MovementRow {
  type: string | null;
  points: number | null;
  idcommerce: number | null;
}

function money(value: number): string {
  return Number(value || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

export default function MyCodePage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [row, setRow] = useState<CodeRow | null>(null);
  const [merchants, setMerchants] = useState<MerchantBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const [commerceId, setCommerceId] = useState('');
  const [receiver, setReceiver] = useState('');
  const [points, setPoints] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const userId = Number(user.id);
      const { data: profile } = await supabase
        .from('users')
        .select('referral_code')
        .eq('id', userId)
        .maybeSingle();

      const ownCode = String((profile as { referral_code?: string } | null)?.referral_code || '').toUpperCase();
      setCode(ownCode);

      if (ownCode) {
        const { data: codeRow } = await supabase
          .from('parrainage_codes')
          .select('code, pourcentage, actif, valid_until, usage_count, total_discount, description, code_kind')
          .ilike('code', ownCode)
          .maybeSingle();
        setRow((codeRow as CodeRow) || null);
      } else {
        setRow(null);
      }

      const { data: movements } = await supabase
        .from('pointtransactions')
        .select('type, points, idcommerce')
        .eq('user_id', userId)
        .limit(2000);

      const balances = new Map<number, number>();
      ((movements || []) as MovementRow[]).forEach((m) => {
        const key = Number(m.idcommerce) || 0;
        const value = Math.abs(Number(m.points) || 0);
        const current = balances.get(key) || 0;
        if (m.type === 'earn') balances.set(key, current + value);
        else if (m.type === 'redeem' || m.type === 'transfer') balances.set(key, current - value);
      });

      const ids = [...balances.keys()].filter((id) => id > 0);
      const names = new Map<number, string>();
      if (ids.length > 0) {
        const { data: sellers } = await supabase
          .from('users')
          .select('id, name, nomcommerce')
          .in('id', ids);
        ((sellers || []) as { id: number; name: string | null; nomcommerce: string | null }[]).forEach((s) => {
          names.set(Number(s.id), s.nomcommerce || s.name || `Commerce #${s.id}`);
        });
      }

      setMerchants(
        [...balances.entries()]
          .map(([id, value]) => ({
            commerceId: id,
            name: names.get(id) || `Commerce #${id}`,
            points: Math.max(0, Math.floor(value)),
          }))
          .filter((m) => m.points > 0)
          .sort((a, b) => b.points - a.points),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
      setMerchants([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/login-client', { replace: true });
      return;
    }
    void load();
  }, [authLoading, user, navigate, load]);

  const selectedMerchant = useMemo(
    () => merchants.find((m) => String(m.commerceId) === commerceId) || null,
    [merchants, commerceId],
  );

  const expiresAt = row?.valid_until ? new Date(row.valid_until) : null;
  const expired = expiresAt ? expiresAt.getTime() < Date.now() : false;
  const active = row ? row.actif !== false && !expired : false;
  const percent = Number(row?.pourcentage) || 0;

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Copie impossible : sélectionnez le code à la main.' });
    }
  };

  const submitTransfer = async () => {
    setFeedback(null);
    if (!selectedMerchant) {
      setFeedback({ type: 'error', text: 'Choisissez le commerce concerné.' });
      return;
    }
    if (!receiver.trim()) {
      setFeedback({ type: 'error', text: 'Indiquez le destinataire (email, nom d’utilisateur ou téléphone).' });
      return;
    }
    const safeReceiver = receiver.trim().replace(/[%_(),]/g, '');
    if (!safeReceiver) {
      setFeedback({ type: 'error', text: 'Ce destinataire n’est pas valide.' });
      return;
    }
    setSending(true);
    try {
      const { data: receiverRow, error: receiverError } = await supabase
        .from('users')
        .select('id, name, nomcommerce, email')
        .or(`email.ilike.${safeReceiver},user_name.ilike.${safeReceiver}`)
        .limit(1)
        .maybeSingle();
      if (receiverError || !receiverRow) {
        setFeedback({ type: 'error', text: 'Aucun compte ne correspond à ce destinataire.' });
        return;
      }
      const result = await transferLoyaltyPoints({
        merchantId: selectedMerchant.commerceId,
        senderUserId: Number(user?.id),
        receiverUserId: Number((receiverRow as { id: number }).id),
        points: Number(points),
        note: note || undefined,
      });
      if (!result.success) {
        setFeedback({ type: 'error', text: result.error || 'Transfert impossible.' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `${Number(points)} point(s) transféré(s) à ${(receiverRow as { nomcommerce?: string; name?: string }).nomcommerce || (receiverRow as { name?: string }).name || 'ce client'}. Votre solde chez ${selectedMerchant.name} : ${result.senderBalance ?? 0} point(s).`,
      });
      setReceiver('');
      setPoints('');
      setNote('');
      await load();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Transfert impossible.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-background-50 text-foreground-950">
      <header className="border-b border-background-200/70 bg-background-50">
        <div className="max-w-3xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/mon-compte" className="inline-flex items-center gap-2 text-sm font-semibold text-foreground-800 hover:text-foreground-950">
            <i className="ri-arrow-left-line"></i>
            Mon espace
          </Link>
          <span className="text-sm font-heading font-bold text-foreground-950">Mon code</span>
          <span className="w-16"></span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 md:px-6 py-6 md:py-8 space-y-4">
        {loading ? (
          <div className="py-20 flex items-center justify-center text-foreground-400">
            <i className="ri-loader-4-line animate-spin text-2xl"></i>
          </div>
        ) : (
          <>
            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
            )}

            {/* Carte du code personnel */}
            <section className="bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-foreground-500">Mon code personnel</p>
                  <p className="mt-2 text-2xl md:text-3xl font-heading font-bold tracking-wider text-foreground-950 break-all">
                    {code || '—'}
                  </p>
                  <p className="text-[11px] text-foreground-500 mt-1">
                    {code
                      ? 'Partagez ce code : il enregistre automatiquement votre filleul.'
                      : 'Aucun code personnel n’est encore attribué à ce compte.'}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${active ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-600'}`}>
                  <i className={active ? 'ri-checkbox-circle-line' : 'ri-pause-circle-line'}></i>
                  {active ? 'Actif' : expired ? 'Expiré' : 'Inactif'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-background-100 p-3">
                  <p className="text-[11px] text-foreground-500">Remise associée</p>
                  <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">
                    {percent.toLocaleString('fr-FR')} %
                  </p>
                </div>
                <div className="rounded-lg bg-background-100 p-3">
                  <p className="text-[11px] text-foreground-500">Utilisations</p>
                  <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">
                    {Number(row?.usage_count) || 0}
                  </p>
                </div>
                <div className="rounded-lg bg-background-100 p-3">
                  <p className="text-[11px] text-foreground-500">Remise totale accordée</p>
                  <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">
                    {money(Number(row?.total_discount) || 0)}
                  </p>
                </div>
                <div className="rounded-lg bg-background-100 p-3">
                  <p className="text-[11px] text-foreground-500">Nature</p>
                  <p className="text-sm font-semibold text-foreground-900 mt-1">
                    {row?.code_kind === 'discount' ? 'Code de réduction' : 'Code de parrainage'}
                  </p>
                </div>
              </div>

              {expiresAt && (
                <p className={`mt-3 text-[11px] rounded-lg px-3 py-2 ${expired ? 'bg-red-50 text-red-700' : 'bg-secondary-100 text-secondary-900'}`}>
                  <i className="ri-calendar-line mr-1"></i>
                  {expired ? 'Ce code a expiré le ' : 'Ce code expire le '}
                  {expiresAt.toLocaleDateString('fr-FR')}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyCode}
                  disabled={!code}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50 transition-colors"
                >
                  <i className={copied ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                  {copied ? 'Code copié' : 'Copier mon code'}
                </button>
                {code && (
                  <Link
                    to={`/register?ref=${encodeURIComponent(code)}`}
                    className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors"
                  >
                    <i className="ri-share-forward-line"></i>
                    Inviter un filleul
                  </Link>
                )}
              </div>
            </section>

            {/* Transfert de points */}
            <section className="bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-6">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
                  <i className="ri-arrow-left-right-line text-secondary-900 text-base"></i>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground-950">Transférer mes points</h2>
                  <p className="text-xs text-foreground-600 mt-1">
                    Les points restent liés à leur commerce d’origine : un client ne peut transférer
                    que les points gagnés chez le commerce choisi, et le destinataire ne pourra les
                    utiliser que chez ce même commerce.
                  </p>
                </div>
              </div>

              {merchants.length === 0 ? (
                <p className="mt-4 text-xs text-foreground-500 rounded-lg bg-background-100 px-3 py-2.5">
                  <i className="ri-information-line mr-1"></i>
                  Vous n’avez encore aucun point disponible à transférer.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="transfer-commerce" className="block text-xs font-semibold text-foreground-600 mb-1.5">
                      Commerce concerné
                    </label>
                    <select
                      id="transfer-commerce"
                      value={commerceId}
                      onChange={(e) => setCommerceId(e.target.value)}
                      className="w-full box-border h-11 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
                    >
                      <option value="">Choisir un commerce</option>
                      {merchants.map((m) => (
                        <option key={m.commerceId} value={m.commerceId}>
                          {m.name} — {m.points} point(s)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label htmlFor="transfer-receiver" className="block text-xs font-semibold text-foreground-600 mb-1.5">
                        Destinataire
                      </label>
                      <input
                        id="transfer-receiver"
                        type="text"
                        name="receiver"
                        value={receiver}
                        onChange={(e) => setReceiver(e.target.value)}
                        placeholder="Email, nom d’utilisateur ou téléphone"
                        className="w-full box-border h-11 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                      />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="transfer-points" className="block text-xs font-semibold text-foreground-600 mb-1.5">
                        Points à transférer
                      </label>
                      <input
                        id="transfer-points"
                        type="number"
                        name="points"
                        min={1}
                        max={selectedMerchant ? selectedMerchant.points : undefined}
                        value={points}
                        onChange={(e) => setPoints(e.target.value)}
                        placeholder={selectedMerchant ? `Max ${selectedMerchant.points}` : '0'}
                        className="w-full box-border h-11 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="transfer-note" className="block text-xs font-semibold text-foreground-600 mb-1.5">
                      Message (facultatif)
                    </label>
                    <input
                      id="transfer-note"
                      type="text"
                      name="note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={120}
                      placeholder="Ex. Cadeau d’anniversaire"
                      className="w-full box-border h-11 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                    />
                  </div>

                  {feedback && (
                    <p className={`text-xs rounded-lg px-3 py-2 ${feedback.type === 'success' ? 'bg-accent-100 text-accent-900' : 'bg-red-50 text-red-700'}`}>
                      <i className={`${feedback.type === 'success' ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'} mr-1`}></i>
                      {feedback.text}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={submitTransfer}
                    disabled={sending}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 box-border rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60 transition-colors"
                  >
                    {sending ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
                    Transférer les points
                  </button>
                </div>
              )}
            </section>

            <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5">
              <h2 className="text-sm font-semibold text-foreground-950">Mes points par commerce</h2>
              {merchants.length === 0 ? (
                <p className="text-xs text-foreground-500 mt-2">Aucun point disponible pour le moment.</p>
              ) : (
                <ul className="mt-3 divide-y divide-background-200/60">
                  {merchants.map((m) => (
                    <li key={m.commerceId} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-xs font-medium text-foreground-800 truncate">{m.name}</span>
                      <span className="text-xs font-bold text-foreground-950 whitespace-nowrap">{m.points} pts</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}