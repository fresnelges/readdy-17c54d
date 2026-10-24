import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  getFeexPayActiveCountries,
  resolveFeexPayNetworks,
  type FeexPayConfig,
} from '@/lib/feexpay';
import { CURRENCIES, normalizeCurrency } from '@/lib/currency';

// ─────────────────────────────────────────────────────────────
// Recharge du portefeuille Zifek via Mobile Money (FeexPay).
// Même tunnel que le paiement d'abonnement : le client reçoit une
// demande de paiement sur son téléphone, la valide, et le solde est
// crédité automatiquement dès la confirmation de l'opérateur.
// ─────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  userId: number;
  currency: string;
  onClose: () => void;
  onCredited: () => void;
}

const PRESETS = [500, 1000, 2500, 5000];

export default function WalletTopUpModal({ open, userId, currency, onClose, onCredited }: Props) {
  const [config, setConfig] = useState<FeexPayConfig | null>(null);
  // Devise de la recharge : par défaut celle du compte (commerçant ou client),
  // modifiable si l'utilisateur souhaite recharger dans une autre devise.
  const [payCurrency, setPayCurrency] = useState(() => normalizeCurrency(currency || 'MAD'));
  const [amount, setAmount] = useState<number>(1000);
  const [country, setCountry] = useState('');
  const [network, setNetwork] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ reference: string; amount: number; currency: string; spent: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState('');
  const [success, setSuccess] = useState<{ amount: number; currency: string; balance: number | null } | null>(null);

  // La devise du compte est proposée par défaut à chaque ouverture.
  useEffect(() => {
    if (open) setPayCurrency(normalizeCurrency(currency || 'MAD'));
    else {
      setSuccess(null);
      setCheckMsg('');
      setError('');
    }
  }, [open, currency]);

  // Configuration FeexPay (pays / opérateurs activés par le SuperAdmin).
  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      const { data } = await supabase
        .from('payment_providers')
        .select('config, public_key, enabled')
        .eq('provider', 'feexpay')
        .maybeSingle();
      if (!active) return;
      const cfg = ((data?.config || {}) as FeexPayConfig) || null;
      setConfig(cfg);
      const countries = getFeexPayActiveCountries(cfg);
      const firstCountry = String(cfg?.country || '') || countries[0]?.code || '';
      setCountry((prev) => prev || firstCountry);
      const nets = resolveFeexPayNetworks(cfg).filter((o) => o.enabled && o.country === firstCountry);
      const defaultNet = String(cfg?.network || '');
      setNetwork((prev) => prev || (nets.some((o) => o.slug === defaultNet) ? defaultNet : nets[0]?.slug || ''));
    })();
    return () => { active = false; };
  }, [open]);

  const countries = getFeexPayActiveCountries(config);
  const operators = resolveFeexPayNetworks(config).filter((o) => o.enabled && o.country === country);

  const submit = useCallback(async () => {
    setError('');
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Indiquez un montant valide.');
      return;
    }
    if (!country || !network) {
      setError('Choisissez votre pays et votre opérateur Mobile Money.');
      return;
    }
    if (phone.trim().length < 8) {
      setError('Indiquez un numéro Mobile Money valide.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('zifek-wallet-topup', {
        body: {
          userId,
          amount,
          currency: payCurrency,
          country,
          network,
          method: 'mobile_money',
          phone,
        },
      });
      if (fnError) {
        let message = 'La recharge n’a pas pu être initiée.';
        const ctx = (fnError as { context?: { json?: () => Promise<{ error?: string }> } }).context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            const body = await ctx.json();
            if (body?.error) message = body.error;
          } catch { /* message par défaut */ }
        }
        throw new Error(message);
      }
      const res = data as { reference?: string } | null;
      setPending({ reference: String(res?.reference || ''), amount, currency: payCurrency, spent: Math.round(amount * 1.006 * 100) / 100 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La recharge n’a pas pu être initiée.');
    } finally {
      setSubmitting(false);
    }
  }, [amount, country, network, phone, userId, payCurrency]);

  /** Vérifie auprès de FeexPay si le paiement a abouti (le solde est alors crédité). */
  const checkStatus = useCallback(async (silent = false) => {
    if (!pending?.reference) return;
    if (!silent) setChecking(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('zifek-wallet-topup', {
        body: { action: 'verify', userId, reference: pending.reference },
      });
      if (fnError) {
        if (!silent) setCheckMsg('Vérification impossible pour le moment. Réessayez dans un instant.');
        return;
      }
      const res = data as {
        status?: string;
        creditedAmount?: number;
        creditedCurrency?: string;
        balance?: number;
        message?: string;
      } | null;
      const status = String(res?.status || 'pending').toLowerCase();
      if (status === 'paid') {
        const credited = Number(res?.creditedAmount) || pending.amount;
        setSuccess({
          amount: credited,
          currency: String(res?.creditedCurrency || pending.currency || currency),
          balance: Number.isFinite(Number(res?.balance)) ? Number(res?.balance) : null,
        });
        setPending(null);
        setCheckMsg('');
        onCredited();
      } else if (status === 'failed') {
        setCheckMsg(res?.message || 'Le paiement a été refusé ou annulé. Vérifiez votre solde Mobile Money puis réessayez.');
      } else if (!silent) {
        setCheckMsg(res?.message || 'Paiement pas encore confirmé. Validez la demande reçue sur votre téléphone.');
      }
    } catch {
      if (!silent) setCheckMsg('Vérification impossible pour le moment.');
    } finally {
      if (!silent) setChecking(false);
    }
  }, [pending, userId, currency, onCredited]);

  // Vérification automatique tant que le paiement est en attente.
  useEffect(() => {
    if (!pending?.reference) return;
    const first = window.setTimeout(() => { void checkStatus(true); }, 4000);
    const timer = window.setInterval(() => { void checkStatus(true); }, 6000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [pending?.reference, checkStatus]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 px-0 sm:px-4">
      <div className="w-full sm:max-w-md bg-background-50 rounded-t-2xl sm:rounded-2xl border border-background-200/70 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-background-200/70 sticky top-0 bg-background-50">
          <span className="w-9 h-9 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-wallet-3-line"></i>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold font-heading text-foreground-950">Recharger mon portefeuille</p>
            <p className="text-[11px] text-foreground-500">Paiement Mobile Money sécurisé</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 transition-colors cursor-pointer"
            aria-label="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        {success ? (
          <div className="p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-accent-100 flex items-center justify-center mx-auto mb-4">
              <i className="ri-checkbox-circle-fill text-3xl text-accent-600"></i>
            </div>
            <h3 className="text-lg font-bold font-heading text-accent-700">Recharge effectuée</h3>
            <p className="text-sm text-foreground-700 mt-2 leading-relaxed">
              <strong>{success.amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {success.currency}</strong>{' '}
              ont bien été crédités sur votre portefeuille.
            </p>
            {success.balance !== null && (
              <div className="mt-4 px-3 py-2.5 rounded-lg bg-background-100 text-xs text-foreground-600">
                Nouveau solde :{' '}
                <strong className="text-foreground-950">
                  {success.balance.toLocaleString('fr-FR')} {success.currency}
                </strong>
              </div>
            )}
            <p className="mt-3 text-[11px] text-foreground-500 leading-relaxed">
              Paiement FeexPay confirmé. Le crédit est visible immédiatement dans la devise de votre compte.
            </p>
            <button
              type="button"
              onClick={() => { onCredited(); onClose(); }}
              className="mt-5 w-full py-2.5 rounded-full bg-accent-600 text-background-50 text-sm font-bold hover:bg-accent-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className="ri-check-line mr-1.5"></i>
              Terminer
            </button>
          </div>
        ) : pending ? (
          <div className="p-4">
            <div className="text-center mb-4">
              <div className="w-14 h-14 rounded-full bg-secondary-100 text-secondary-700 flex items-center justify-center mx-auto mb-3">
                <i className="ri-smartphone-line text-2xl"></i>
              </div>
              <h3 className="text-base font-bold font-heading text-foreground-950">Paiement en cours</h3>
              <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
                Une demande de <strong>{pending.amount.toLocaleString('fr-FR')} {pending.currency}</strong> a été envoyée au{' '}
                <strong>{phone}</strong>. Validez-la sur votre téléphone : votre solde sera crédité aussitôt.
              </p>
            </div>

            <div className="px-3 py-2.5 bg-background-100/70 rounded-lg text-[11px] text-foreground-600 space-y-1 mb-3">
              <p className="flex items-center justify-between gap-3">
                <span>Référence</span>
                <span className="font-mono break-all text-right text-foreground-800">{pending.reference}</span>
              </p>
            </div>

            {checkMsg && (
              <div className={`mb-3 px-3 py-2.5 rounded-lg text-xs leading-relaxed ${
                checkMsg.startsWith('Paiement confirmé')
                  ? 'bg-accent-50 text-accent-700 border border-accent-200'
                  : checkMsg.startsWith('Le paiement a été refusé')
                    ? 'bg-red-50 text-red-600 border border-red-200'
                    : 'bg-background-100 text-foreground-600 border border-background-200/70'
              }`}>
                {checkMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { void checkStatus(false); }}
                disabled={checking}
                className="flex-1 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
              >
                {checking ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-refresh-line"></i>}
                Vérifier
              </button>
              <button
                type="button"
                onClick={() => { setPending(null); setCheckMsg(''); }}
                className="px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                Nouveau
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Montant à recharger</label>
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setAmount(p)}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      amount === p
                        ? 'bg-primary-500 text-background-50'
                        : 'bg-background-100 text-foreground-700 hover:bg-background-200/70'
                    }`}
                  >
                    {p.toLocaleString('fr-FR')}
                  </button>
                ))}
              </div>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  value={amount || ''}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2.5 pr-16 rounded-lg border border-background-200/70 bg-background-50 text-sm font-semibold text-foreground-900 focus:outline-none focus:border-primary-300"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-foreground-400">{payCurrency}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Devise</label>
              <select
                value={payCurrency}
                onChange={(e) => setPayCurrency(normalizeCurrency(e.target.value))}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.flag} {c.code} — {c.label}</option>
                ))}
              </select>
              <p className="text-[11px] text-foreground-400 mt-1.5 leading-relaxed">
                Devise de votre compte par défaut. Modifiez-la seulement si vous rechargez dans une autre devise.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Pays</label>
                <select
                  value={country}
                  onChange={(e) => {
                    const c = e.target.value;
                    setCountry(c);
                    const first = resolveFeexPayNetworks(config).find((o) => o.enabled && o.country === c);
                    setNetwork(first?.slug || '');
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  {countries.length === 0 && <option value="">— À configurer —</option>}
                  {countries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Opérateur</label>
                <select
                  value={network}
                  onChange={(e) => setNetwork(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  {operators.length === 0 && <option value="">— Aucun opérateur —</option>}
                  {operators.map((o) => <option key={`${o.country}-${o.slug}`} value={o.slug}>{o.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Numéro Mobile Money</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ex. 01 23 45 67 89"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
              <p className="text-[11px] text-foreground-400 mt-1.5 leading-relaxed">
                Le montant est prélevé sur votre compte Mobile Money. Votre solde Zifek est crédité dès la confirmation de l’opérateur.
              </p>
            </div>

            {error && (
              <div className="px-3 py-2.5 rounded-lg bg-red-50 text-red-600 text-xs flex items-start gap-2">
                <i className="ri-error-warning-line mt-0.5"></i>
                <span className="flex-1">{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => { void submit(); }}
              disabled={submitting}
              className="w-full py-3 rounded-full bg-primary-500 text-background-50 text-sm font-bold hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
            >
              {submitting ? <><i className="ri-loader-4-line animate-spin"></i>Envoi…</> : <><i className="ri-secure-payment-line"></i>Payer {amount ? `${amount.toLocaleString('fr-FR')} ${payCurrency}` : ''}</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}