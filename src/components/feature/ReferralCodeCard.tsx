import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  ensurePersonalCode,
  fetchReferralFilleuls,
  fetchReferralStat,
  type ReferralFilleul,
  type ReferralStat,
} from '@/lib/referralCode';

// ─────────────────────────────────────────────────────────────
// Carte « Mon code de parrainage » — utilisable dans les paramètres
// de tous les types de comptes (client, marchand, revendeur…).
// Affiche le code personnel, le lien de partage, les filleuls et les gains.
// ─────────────────────────────────────────────────────────────

const EMPTY: ReferralStat = { code: '', fichuls: 0, commissions: 0, total: 0, recent: [] };

export default function ReferralCodeCard() {
  const { user, updateUser } = useAuth();
  const [stat, setStat] = useState<ReferralStat>(EMPTY);
  const [filleuls, setFilleuls] = useState<ReferralFilleul[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      let code = user.referral_code || '';
      if (!code) {
        const created = await ensurePersonalCode({
          userId: user.id,
          userName: user.user_name,
          displayName: user.nomcommerce || user.name,
        });
        if (created) {
          code = created;
          updateUser({ referral_code: created });
        }
      }
      const [data, list] = await Promise.all([
        fetchReferralStat(user.id, code),
        fetchReferralFilleuls(user.id),
      ]);
      setStat(data);
      setFilleuls(list);
      if (data.code && data.code !== user.referral_code) updateUser({ referral_code: data.code });
    } catch {
      setError('Impossible de charger vos informations de parrainage.');
    } finally {
      setLoading(false);
    }
  }, [user, updateUser]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const shareLink = useMemo(() => {
    if (!stat.code) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/register-client?ref=${encodeURIComponent(stat.code)}`;
  }, [stat.code]);

  const copy = async (value: string, which: 'code' | 'link') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('La copie automatique est indisponible sur ce navigateur.');
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
      <div className="flex items-center gap-2.5 mb-4">
        <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-800 flex items-center justify-center flex-shrink-0">
          <i className="ri-share-circle-line"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-800">Mon code de parrainage</h3>
          <p className="text-xs text-foreground-500">
            Chaque filleul inscrit avec votre code vous rapporte une commission sur son abonnement.
          </p>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-3">{error}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
        <div className="space-y-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-400 mb-1.5">
              Votre code
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 h-11 px-3 rounded-md border border-dashed border-primary-300 bg-primary-50/60 flex items-center">
                {loading ? (
                  <i className="ri-loader-4-line animate-spin text-foreground-400"></i>
                ) : (
                  <span className="font-mono font-bold text-base text-foreground-950 truncate">
                    {stat.code || '—'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => copy(stat.code, 'code')}
                disabled={!stat.code}
                className="h-11 px-3 rounded-md bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50 flex items-center gap-1.5"
              >
                <i className={copied === 'code' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                {copied === 'code' ? 'Copié' : 'Copier'}
              </button>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-400 mb-1.5">
              Lien d’invitation
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 h-10 px-3 rounded-md bg-background-100 flex items-center">
                <span className="text-[11px] text-foreground-600 truncate">{shareLink || '—'}</span>
              </div>
              <button
                type="button"
                onClick={() => copy(shareLink, 'link')}
                disabled={!shareLink}
                className="h-10 px-3 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-50 flex items-center gap-1.5"
              >
                <i className={copied === 'link' ? 'ri-check-line' : 'ri-link'}></i>
                {copied === 'link' ? 'Copié' : 'Copier'}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-foreground-500 leading-relaxed">
            Votre code commence par votre nom d’utilisateur, suivi de 1 à 3 chiffres. Il est unique et personnel.
            Le filleul le saisit à l’inscription ; votre portefeuille est crédité dès que son paiement est validé.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 content-start">
          <div className="rounded-lg border border-background-200/60 px-3 py-2.5">
            <div className="text-lg font-bold font-heading text-foreground-950">{stat.fichuls}</div>
            <div className="text-[10px] text-foreground-500">Filleul(s)</div>
          </div>
          <div className="rounded-lg border border-background-200/60 px-3 py-2.5">
            <div className="text-lg font-bold font-heading text-accent-700">{stat.total.toLocaleString('fr-FR')}</div>
            <div className="text-[10px] text-foreground-500">Gains cumulés</div>
          </div>
          <div className="col-span-2 rounded-lg bg-secondary-100/70 px-3 py-2.5 text-[11px] font-semibold text-secondary-900 flex items-center gap-1.5">
            <i className="ri-information-line"></i>
            {stat.commissions} commission(s) versée(s)
          </div>
        </div>
      </div>

      {filleuls.length > 0 && (
        <div className="mt-4 border-t border-background-200/50 pt-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-foreground-400">
              Mes filleuls ({filleuls.length})
            </h4>
            <span className="text-[10px] text-foreground-400">Inscription · abonnement</span>
          </div>
          <ul className="divide-y divide-background-200/40 max-h-64 overflow-y-auto">
            {filleuls.map((filleul) => (
              <li key={filleul.id} className="flex items-center gap-2.5 py-2">
                <span className="w-7 h-7 rounded-full bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                  <i className="ri-user-line text-xs"></i>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground-800 truncate">{filleul.name}</p>
                  <p className="text-[10px] text-foreground-400 truncate">
                    {filleul.inscription
                      ? `Inscrit le ${new Date(filleul.inscription).toLocaleDateString('fr-FR')}`
                      : 'Date inconnue'}
                    {filleul.email ? ` · ${filleul.email}` : ''}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
                    filleul.subscriptionState === 'active'
                      ? 'bg-accent-100 text-accent-900'
                      : filleul.subscriptionState === 'pending'
                        ? 'bg-secondary-100 text-secondary-900'
                        : 'bg-background-100 text-foreground-600'
                  }`}
                >
                  {filleul.subscriptionLabel}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {stat.recent.length > 0 && (
        <ul className="mt-4 divide-y divide-background-200/40 border-t border-background-200/50">
          {stat.recent.map((row) => (
            <li key={row.id} className="flex items-center gap-3 py-2.5">
              <i className="ri-user-add-line text-foreground-400 text-sm"></i>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-foreground-800 truncate">
                  {row.filleulName || 'Filleul'}
                  {row.plan ? <span className="text-foreground-400"> · {row.plan}</span> : null}
                </p>
                <p className="text-[10px] text-foreground-400">
                  {row.at ? new Date(row.at).toLocaleDateString('fr-FR') : '—'}
                </p>
              </div>
              <span className="text-xs font-bold text-accent-700 whitespace-nowrap">
                +{row.commission.toLocaleString('fr-FR')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}