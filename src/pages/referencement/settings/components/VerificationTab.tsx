import { useCallback, useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  latestVerification,
  requestVerification,
  submitVerificationCode,
  VERIFICATION_STEPS,
  type ReferencementVerification,
} from '@/lib/referencement';

function domainOf(value: string): string {
  const raw = value.trim().toLowerCase();
  if (!raw) return '';
  return raw.replace(/^https?:\/\//, '').split('/')[0].split('?')[0].replace(/^www\./, '');
}

function emailDomain(email: string): string {
  const at = email.trim().lastIndexOf('@');
  return at < 0 ? '' : email.trim().slice(at + 1).toLowerCase();
}

export default function VerificationTab() {
  const { site, reload, userId } = useReferencementSite();
  const [verification, setVerification] = useState<ReferencementVerification | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!site) return;
    try {
      const found = await latestVerification(site.id);
      setVerification(found);
      if (found?.email_target) setEmail((prev) => prev || found.email_target);
    } catch {
      setVerification(null);
    }
  }, [site]);

  useEffect(() => {
    if (!site) return;
    setEmail((prev) => prev || site.email || '');
    void load();
  }, [site, load]);

  if (!site) return null;

  const siteDomain = domainOf(site.site_url);
  const emailOk = Boolean(email) && emailDomain(email) === siteDomain;
  const verified = site.status === 'verified';
  const codeStage = Boolean(verification) && verification?.status === 'sent' && site.status !== 'verified';
  const waitingReview = site.status === 'code_submitted';
  const step = Math.max(0, Math.min(site.verification_step, VERIFICATION_STEPS.length - 1));

  const askVerification = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await requestVerification(site.id, email.trim(), userId);
      await reload();
      await load();
      setMessage('Demande envoyée. Zifek envoie maintenant un code à votre adresse.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demande impossible.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await submitVerificationCode(site.id, code.trim());
      await reload();
      await load();
      setMessage('Code enregistré. L’équipe Zifek contrôle votre site.');
      setCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code refusé.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div
        className={`rounded-lg border p-4 flex items-start gap-3 ${
          verified ? 'border-primary-200 bg-primary-100/50' : 'border-background-200/70 bg-background-100/60'
        }`}
      >
        <span
          className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
            verified ? 'bg-primary-500 text-white' : 'bg-background-50 text-foreground-500'
          }`}
        >
          <i className={verified ? 'ri-verified-badge-line' : 'ri-shield-check-line'}></i>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground-950 flex items-center gap-1.5">
            {verified ? 'Site vérifié' : 'Propriété du site non vérifiée'}
            {verified && <i className="ri-checkbox-circle-fill text-primary-500"></i>}
          </p>
          <p className="text-xs text-foreground-600 mt-1">
            {verified
              ? `Vérifié le ${site.verified_at ? new Date(site.verified_at).toLocaleDateString('fr-FR') : '—'}. Vos fiches peuvent être référencées dans l’assistant IA.`
              : 'Sans vérification, aucun de vos produits, services ou réservations n’apparaît dans l’assistant IA de Zifek.'}
          </p>
        </div>
      </div>

      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {VERIFICATION_STEPS.map((label, index) => {
          const done = index < step || verified;
          const current = index === step && !verified;
          return (
            <li
              key={label}
              className={`rounded-lg border p-3 ${
                done
                  ? 'border-primary-200 bg-primary-100/40'
                  : current
                    ? 'border-accent-300 bg-accent-100/50'
                    : 'border-background-200/70 bg-background-50'
              }`}
            >
              <span className="text-[11px] font-semibold text-foreground-500">Étape {index + 1}</span>
              <p className="text-xs text-foreground-800 mt-1 leading-snug">{label}</p>
            </li>
          );
        })}
      </ol>

      {!verified && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 space-y-4">
          <div>
            <label htmlFor="verify_email" className="block text-sm font-medium text-foreground-700 mb-1.5">
              Adresse e-mail liée à votre site
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="verify_email"
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(''); setMessage(''); }}
                placeholder={`contact@${siteDomain || 'votre-site.com'}`}
                className="flex-1 min-w-0 h-11 px-4 box-border rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
              />
              <button
                type="button"
                onClick={askVerification}
                disabled={busy || !emailOk || waitingReview}
                className="h-11 px-5 box-border rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy ? 'Envoi...' : 'Se faire vérifier'}
              </button>
            </div>
            <p className={`text-[11px] mt-1.5 ${emailOk ? 'text-primary-700' : 'text-foreground-500'}`}>
              <i className={`${emailOk ? 'ri-checkbox-circle-line' : 'ri-information-line'} mr-1`}></i>
              L’adresse doit se terminer par <strong>@{siteDomain || 'votre-domaine'}</strong> — c’est la preuve que vous possédez le site.
            </p>
          </div>

          {codeStage && (
            <div className="pt-4 border-t border-background-200/60">
              <label htmlFor="verify_code" className="block text-sm font-medium text-foreground-700 mb-1.5">
                Code reçu par e-mail
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="verify_code"
                  value={code}
                  onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                  inputMode="numeric"
                  placeholder="123456"
                  className="flex-1 min-w-0 h-11 px-4 box-border rounded-md border border-background-200/70 bg-background-50 text-sm tracking-[0.3em] text-foreground-950 placeholder:tracking-normal placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
                />
                <button
                  type="button"
                  onClick={confirmCode}
                  disabled={busy || code.length !== 6}
                  className="h-11 px-5 box-border rounded-full bg-foreground-950 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Valider le code
                </button>
              </div>
            </div>
          )}

          {waitingReview && (
            <p className="text-xs text-secondary-900 bg-secondary-100 border border-secondary-200 rounded-md p-3">
              <i className="ri-time-line mr-1"></i>
              Code bien reçu. L’équipe Zifek vérifie maintenant votre site et les types de produits vendus.
            </p>
          )}

          {verification?.delivery === 'pending' && !codeStage && (
            <p className="text-xs text-accent-900 bg-accent-100 border border-accent-200 rounded-md p-3">
              <i className="ri-hourglass-line mr-1"></i>
              Demande enregistrée. Zifek envoie le code de vérification à votre adresse.
            </p>
          )}

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-md p-3">
              <i className="ri-error-warning-line mr-1"></i>{error}
            </p>
          )}
          {message && (
            <p className="text-sm text-primary-800 bg-primary-100/60 border border-primary-200 rounded-md p-3">
              <i className="ri-checkbox-circle-line mr-1"></i>{message}
            </p>
          )}
        </div>
      )}

      {verified && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 text-sm text-foreground-700">
          <p className="flex items-center gap-2 font-medium text-foreground-900">
            <i className="ri-checkbox-circle-fill text-primary-500"></i>
            Badge de vérification actif
          </p>
          <p className="text-xs text-foreground-600 mt-2">
            Vos fiches sont éligibles à la recherche de l’assistant IA Zifek. Elles restent
            toutefois soumises à la pertinence de la demande de l’utilisateur.
          </p>
        </div>
      )}
    </div>
  );
}