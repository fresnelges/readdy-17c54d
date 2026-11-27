import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { md5 } from '@/lib/md5';
import {
  ensurePersonalCode,
  fetchPersonalCodeState,
  fetchReferralFilleuls,
  fetchReferralStat,
  regeneratePersonalCode,
  setPersonalCodeActive,
  type ReferralFilleul,
  type ReferralStat,
} from '@/lib/referralCode';
import AssociationAffiliationCard from '@/pages/client/dashboard/components/AssociationAffiliationCard';

// ─────────────────────────────────────────────────────────────
// Paramètres du compte (espace /mon-compte).
//  • Modification des informations personnelles / coordonnées.
//  • Changement de mot de passe.
//  • Code de parrainage personnel (username + 1 à 3 chiffres), avec
//    lien de partage, nombre de filleuls et gains cumulés.
// Disponible pour TOUS les types de comptes.
// ─────────────────────────────────────────────────────────────

const inputClass =
  'w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-accent-300';

interface FormState {
  name: string;
  email: string;
  telephone: string;
  Pays: string;
  Ville: string;
  Quartier: string;
  adresse: string;
  description: string;
}

export default function AccountSettingsTab() {
  const { user, updateUser } = useAuth();

  const [form, setForm] = useState<FormState>({
    name: user?.name || '',
    email: user?.email || '',
    telephone: user?.telephone || '',
    Pays: user?.Pays || '',
    Ville: user?.Ville || '',
    Quartier: user?.Quartier || '',
    adresse: user?.adresse || '',
    description: user?.description || '',
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [stat, setStat] = useState<ReferralStat>({ code: user?.referral_code || '', fichuls: 0, commissions: 0, total: 0, recent: [] });
  const [filleuls, setFilleuls] = useState<ReferralFilleul[]>([]);
  const [statLoading, setStatLoading] = useState(true);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [codeActive, setCodeActive] = useState(true);
  const [codeAction, setCodeAction] = useState<'regenerate' | 'toggle' | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeNotice, setCodeNotice] = useState('');

  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || '',
      email: user.email || '',
      telephone: user.telephone || '',
      Pays: user.Pays || '',
      Ville: user.Ville || '',
      Quartier: user.Quartier || '',
      adresse: user.adresse || '',
      description: user.description || '',
    });
  }, [user]);

  const loadReferral = useCallback(async () => {
    if (!user) return;
    setStatLoading(true);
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
      const state = await fetchPersonalCodeState(user.id);
      setCodeActive(state.actif);
      if (data.code && data.code !== user.referral_code) updateUser({ referral_code: data.code });
    } catch {
      setStat((prev) => ({ ...prev, code: prev.code || user.referral_code || '' }));
    } finally {
      setStatLoading(false);
    }
  }, [user, updateUser]);

  useEffect(() => {
    void loadReferral();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const shareLink = useMemo(() => {
    if (!stat.code) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/register-client?ref=${encodeURIComponent(stat.code)}`;
  }, [stat.code]);

  const copyValue = async (value: string, which: 'code' | 'link') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('La copie automatique est indisponible. Sélectionnez le texte à la main.');
    }
  };

  const runCodeAction = async () => {
    if (!user || !codeAction) return;
    setCodeBusy(true);
    setError('');
    setCodeNotice('');
    try {
      if (codeAction === 'regenerate') {
        const nextCode = await regeneratePersonalCode({
          userId: user.id,
          userName: user.user_name,
          displayName: user.nomcommerce || user.name,
        });
        setStat((prev) => ({ ...prev, code: nextCode }));
        setCodeActive(true);
        updateUser({ referral_code: nextCode });
        setCodeNotice('Nouveau code généré. Vos filleuls existants restent rattachés.');
      } else {
        const nextActive = !codeActive;
        await setPersonalCodeActive({
          userId: user.id,
          active: nextActive,
          userName: user.user_name,
          displayName: user.nomcommerce || user.name,
          code: stat.code,
        });
        setCodeActive(nextActive);
        setCodeNotice(
          nextActive
            ? 'Votre code est de nouveau actif : de nouveaux filleuls peuvent l’utiliser.'
            : 'Votre code est désactivé : plus aucune nouvelle inscription ne peut l’utiliser.',
        );
      }
      setCodeAction(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre à jour votre code.');
    } finally {
      setCodeBusy(false);
    }
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setError('');
    setNotice('');
    if (!form.name.trim()) {
      setError('Le nom ne peut pas être vide.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Veuillez saisir une adresse email valide.');
      return;
    }
    setSaving(true);
    try {
      const { error: updateError } = await supabase
        .from('users')
        .update({
          name: form.name.trim(),
          email: form.email.trim(),
          telephone: form.telephone.trim(),
          Pays: form.Pays.trim(),
          Ville: form.Ville.trim(),
          Quartier: form.Quartier.trim(),
          adresse: form.adresse.trim(),
          description: form.description.trim(),
        })
        .eq('id', user.id);
      if (updateError) throw updateError;
      updateUser({
        name: form.name.trim(),
        email: form.email.trim(),
        telephone: form.telephone.trim(),
        Pays: form.Pays.trim(),
        Ville: form.Ville.trim(),
        Quartier: form.Quartier.trim(),
        adresse: form.adresse.trim(),
        description: form.description.trim(),
      });
      setNotice('Vos informations ont été enregistrées.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer vos informations.");
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setPwError('');
    if (pwNext.length < 6) {
      setPwError('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (pwNext !== pwConfirm) {
      setPwError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setPwSaving(true);
    try {
      const { data } = await supabase
        .from('users')
        .select('password')
        .eq('id', user.id)
        .maybeSingle();
      const stored = String((data as { password?: string } | null)?.password || '');
      let ok = false;
      if (stored.startsWith('$2')) {
        const { default: bcrypt } = await import('bcryptjs');
        ok = bcrypt.compareSync(pwCurrent, stored);
      } else {
        ok = md5(pwCurrent) === stored;
      }
      if (!ok) {
        setPwError('Le mot de passe actuel est incorrect.');
        return;
      }
      const { default: bcrypt } = await import('bcryptjs');
      const nextHash = bcrypt.hashSync(pwNext, bcrypt.genSaltSync(10));
      const { error: updateError } = await supabase
        .from('users')
        .update({ password: nextHash })
        .eq('id', user.id);
      if (updateError) throw updateError;
      setPwCurrent('');
      setPwNext('');
      setPwConfirm('');
      setPwOpen(false);
      setNotice('Votre mot de passe a été modifié.');
    } catch (err: unknown) {
      setPwError(err instanceof Error ? err.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setPwSaving(false);
    }
  };

  if (!user) return null;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Paramètres du compte</h2>
        <p className="text-xs text-foreground-500 mt-1">
          Modifiez vos informations, votre mot de passe et partagez votre code de parrainage.
        </p>
      </div>

      {(notice || error) && (
        <div
          className={`flex items-start gap-2 px-4 py-2.5 rounded-lg text-xs ${
            error ? 'bg-red-50 text-red-700' : 'bg-accent-100/80 text-accent-900'
          }`}
        >
          <i className={error ? 'ri-error-warning-line mt-0.5' : 'ri-checkbox-circle-line mt-0.5'}></i>
          <span className="flex-1">{error || notice}</span>
          <button
            type="button"
            onClick={() => { setError(''); setNotice(''); }}
            className="cursor-pointer"
            title="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      {/* Code de parrainage */}
      <section className="rounded-xl border border-background-200/60 bg-background-50 overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/50 flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-primary-100 text-primary-800 flex items-center justify-center flex-shrink-0">
            <i className="ri-share-circle-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold font-heading text-foreground-950">Mon code de parrainage</h3>
            <p className="text-[11px] text-foreground-500">
              Partagez-le : chaque filleul qui s’inscrit vous rapporte une commission lors de son paiement.
            </p>
          </div>
        </div>

        <div className="p-4 md:p-5 grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-400 mb-1.5">
              Votre code personnel
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 h-11 px-3 rounded-md border border-dashed border-primary-300 bg-primary-50/60 flex items-center">
                {statLoading ? (
                  <i className="ri-loader-4-line animate-spin text-foreground-400"></i>
                ) : (
                  <span className="font-mono font-bold text-base text-foreground-950 truncate">
                    {stat.code || '—'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => copyValue(stat.code, 'code')}
                disabled={!stat.code}
                className="h-11 px-3 rounded-md bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50 flex items-center gap-1.5"
              >
                <i className={copied === 'code' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                {copied === 'code' ? 'Copié' : 'Copier'}
              </button>
            </div>

            <div className="mt-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-400 mb-1.5">
                Lien d’invitation
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 h-10 px-3 rounded-md bg-background-100 flex items-center">
                  <span className="text-[11px] text-foreground-600 truncate">{shareLink || '—'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyValue(shareLink, 'link')}
                  disabled={!shareLink}
                  className="h-10 px-3 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <i className={copied === 'link' ? 'ri-check-line' : 'ri-link'}></i>
                  {copied === 'link' ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
              Votre code commence par votre nom d’utilisateur, suivi de 1 à 3 chiffres. Il est unique et personnel.
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                  codeActive ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-600'
                }`}
              >
                <i className={codeActive ? 'ri-checkbox-circle-line' : 'ri-pause-circle-line'}></i>
                {codeActive ? 'Code actif' : 'Code désactivé'}
              </span>
              <button
                type="button"
                onClick={() => { setCodeNotice(''); setCodeAction('regenerate'); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 transition-colors"
              >
                <i className="ri-refresh-line"></i>
                Régénérer
              </button>
              <button
                type="button"
                onClick={() => { setCodeNotice(''); setCodeAction('toggle'); }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  codeActive
                    ? 'bg-secondary-100 text-secondary-900 hover:bg-secondary-200/70'
                    : 'bg-accent-100 text-accent-900 hover:bg-accent-200/70'
                }`}
              >
                <i className={codeActive ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
                {codeActive ? 'Désactiver' : 'Réactiver'}
              </button>
            </div>

            {codeNotice && (
              <p className="text-[11px] text-accent-800 bg-accent-100/70 rounded-md px-3 py-2 mt-3 flex items-start gap-1.5">
                <i className="ri-information-line mt-0.5"></i>
                <span>{codeNotice}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 content-start">
            <div className="rounded-lg border border-background-200/50 px-3 py-2.5">
              <div className="text-lg font-bold font-heading text-foreground-950">{stat.fichuls}</div>
              <div className="text-[10px] text-foreground-500">Filleul(s)</div>
            </div>
            <div className="rounded-lg border border-background-200/50 px-3 py-2.5">
              <div className="text-lg font-bold font-heading text-accent-700">{stat.total.toLocaleString('fr-FR')}</div>
              <div className="text-[10px] text-foreground-500">Gains cumulés</div>
            </div>
            <div className="col-span-2 rounded-lg bg-secondary-100/70 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-secondary-900">
                <i className="ri-information-line"></i>
                {stat.commissions} commission(s) versée(s)
              </div>
              <p className="text-[10px] text-secondary-900/80 mt-0.5">
                Le crédit arrive sur votre portefeuille dès que le paiement d’un filleul est validé.
              </p>
            </div>
          </div>
        </div>

        {filleuls.length > 0 && (
          <div className="border-t border-background-200/50">
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-foreground-400">
                Mes filleuls ({filleuls.length})
              </h4>
              <span className="text-[10px] text-foreground-400">Inscription · abonnement</span>
            </div>
            <ul className="divide-y divide-background-200/40 max-h-72 overflow-y-auto">
              {filleuls.map((filleul) => (
                <li key={filleul.id} className="flex items-center gap-3 px-4 py-2.5">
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
          <div className="border-t border-background-200/50">
            <ul className="divide-y divide-background-200/40">
              {stat.recent.map((row) => (
                <li key={row.id} className="flex items-center gap-3 px-4 py-2.5">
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
          </div>
        )}
      </section>

      {codeAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
          onClick={() => { if (!codeBusy) setCodeAction(null); }}
        >
          <div
            className="bg-background-50 rounded-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-background-200/60">
              <h3 className="text-sm font-bold font-heading text-foreground-950">
                {codeAction === 'regenerate' ? 'Régénérer mon code' : codeActive ? 'Désactiver mon code' : 'Réactiver mon code'}
              </h3>
              <button
                type="button"
                onClick={() => { if (!codeBusy) setCodeAction(null); }}
                className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 cursor-pointer"
              >
                <i className="ri-close-line text-lg"></i>
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="rounded-lg bg-secondary-100/70 px-3 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-secondary-900">
                  Filleuls concernés
                </div>
                <div className="text-xl font-bold font-heading text-secondary-900">{filleuls.length}</div>
                <p className="text-[11px] text-secondary-900/80 mt-0.5">
                  Compte(s) déjà rattaché(s) à votre code actuel.
                </p>
              </div>

              <p className="text-xs text-foreground-600 leading-relaxed">
                {codeAction === 'regenerate'
                  ? 'Un nouveau code (nom d’utilisateur + chiffres) remplacera le code actuel. Vos filleuls existants restent rattachés : leurs commissions continuent d’arriver sur votre portefeuille, et l’ancien code ne sera plus accepté pour de nouvelles inscriptions.'
                  : codeActive
                    ? 'Votre code restera visible mais ne pourra plus être utilisé pour de nouvelles inscriptions. Les commissions des filleuls déjà rattachés continuent d’être versées.'
                    : 'Votre code redeviendra utilisable pour de nouvelles inscriptions et vos commissions reprendront normalement.'}
              </p>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCodeAction(null)}
                  disabled={codeBusy}
                  className="flex-1 px-4 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={runCodeAction}
                  disabled={codeBusy}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {codeBusy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
                  Confirmer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Affiliation à une association */}
      <AssociationAffiliationCard />

      {/* Informations personnelles */}
      <section className="rounded-xl border border-background-200/60 bg-background-50 overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/50">
          <h3 className="text-sm font-bold font-heading text-foreground-950">Informations personnelles</h3>
          <p className="text-[11px] text-foreground-500">Ces informations restent privées et servent à vous contacter.</p>
        </div>
        <form onSubmit={saveProfile} className="p-4 md:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Nom complet</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
                placeholder="Votre nom"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
                placeholder="vous@exemple.com"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Téléphone</label>
              <input
                type="tel"
                value={form.telephone}
                onChange={(e) => setForm({ ...form, telephone: e.target.value })}
                className={inputClass}
                placeholder="+212 6XX XXX XXX"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Nom d’utilisateur</label>
              <input
                value={`@${user.user_name}`}
                readOnly
                className={`${inputClass} bg-background-100 text-foreground-500 cursor-not-allowed`}
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Pays</label>
              <input
                value={form.Pays}
                onChange={(e) => setForm({ ...form, Pays: e.target.value })}
                className={inputClass}
                placeholder="Maroc"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Ville</label>
              <input
                value={form.Ville}
                onChange={(e) => setForm({ ...form, Ville: e.target.value })}
                className={inputClass}
                placeholder="Casablanca"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Quartier</label>
              <input
                value={form.Quartier}
                onChange={(e) => setForm({ ...form, Quartier: e.target.value })}
                className={inputClass}
                placeholder="Quartier"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Adresse</label>
              <input
                value={form.adresse}
                onChange={(e) => setForm({ ...form, adresse: e.target.value })}
                className={inputClass}
                placeholder="Rue, numéro…"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">À propos de moi</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 500) })}
              rows={3}
              className={`${inputClass} h-auto py-2 resize-none`}
              placeholder="Quelques mots sur vous (facultatif)"
            />
            <p className="text-[10px] text-foreground-400 mt-1">{form.description.length}/500 caractères</p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-60 flex items-center gap-2"
            >
              {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
              Enregistrer les modifications
            </button>
          </div>
        </form>
      </section>

      {/* Mot de passe */}
      <section className="rounded-xl border border-background-200/60 bg-background-50 overflow-hidden">
        <button
          type="button"
          onClick={() => setPwOpen((value) => !value)}
          className="w-full px-4 py-3 flex items-center gap-2 cursor-pointer text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
            <i className="ri-lock-password-line"></i>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold font-heading text-foreground-950">Mot de passe</span>
            <span className="block text-[11px] text-foreground-500">Modifiez le mot de passe de connexion à votre compte.</span>
          </span>
          <i className={`ri-arrow-down-s-line text-foreground-400 transition-transform ${pwOpen ? 'rotate-180' : ''}`}></i>
        </button>

        {pwOpen && (
          <form onSubmit={changePassword} className="px-4 pb-4 md:px-5 md:pb-5 space-y-3 border-t border-background-200/50 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Mot de passe actuel</label>
                <input
                  type="password"
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  className={inputClass}
                  autoComplete="current-password"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Nouveau mot de passe</label>
                <input
                  type="password"
                  value={pwNext}
                  onChange={(e) => setPwNext(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Confirmer</label>
                <input
                  type="password"
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>
            </div>
            {pwError && (
              <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {pwError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pwSaving}
                className="px-5 py-2.5 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-60 flex items-center gap-2"
              >
                {pwSaving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-key-2-line"></i>}
                Modifier le mot de passe
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}