import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  ensurePersonalCode,
  fetchReferralFilleuls,
  fetchReferralStat,
  type ReferralFilleul,
  type ReferralStat,
} from '@/lib/referralCode';
import {
  fetchMyPartnerRequest,
  fetchPartnerSettings,
  listTutorials,
  partnerStatusLabel,
  submitPartnerRequest,
  type PartnerRequest,
  type PartnerSettings,
  type PartnerTutorial,
} from '@/lib/zifekPartner';

interface Props {
  /** true quand la page est affichée à l'intérieur d'un tableau de bord. */
  embedded?: boolean;
}

function youtubeId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  return match ? match[1] : null;
}

export default function ZifekPartnerSpace({ embedded = false }: Props) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<PartnerSettings | null>(null);
  const [request, setRequest] = useState<PartnerRequest | null>(null);
  const [tutorials, setTutorials] = useState<PartnerTutorial[]>([]);
  const [stat, setStat] = useState<ReferralStat | null>(null);
  const [code, setCode] = useState('');
  const [filleuls, setFilleuls] = useState<ReferralFilleul[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeTutorialId, setActiveTutorialId] = useState<number | null>(null);

  const [form, setForm] = useState({ activity: '', phone: '', motivation: '', audience: '' });
  const [submitting, setSubmitting] = useState(false);

  const userId = user?.id;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsValue, tutorialsValue] = await Promise.all([
        fetchPartnerSettings(),
        listTutorials({ publishedOnly: true }),
      ]);
      setSettings(settingsValue);
      setTutorials(tutorialsValue);
      if (userId) {
        const [myRequest, filleulList] = await Promise.all([
          fetchMyPartnerRequest(userId),
          fetchReferralFilleuls(userId),
        ]);
        setRequest(myRequest);
        setFilleuls(filleulList);
        const personalCode = await ensurePersonalCode({
          userId,
          userName: user?.user_name,
          displayName: user?.nomcommerce || user?.name,
        });
        if (personalCode) setCode(personalCode);
        const referral = await fetchReferralStat(userId, personalCode || '');
        setStat(referral);
        if (!personalCode && referral.code) setCode(referral.code);
      }
    } catch {
      setError('Le programme partenaire est momentanément indisponible. Réessayez dans un instant.');
    } finally {
      setLoading(false);
    }
  }, [userId, user?.user_name, user?.nomcommerce, user?.name]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = request?.status || 'none';
  const approved = status === 'approved';
  const levels = settings?.levels || [];
  const joinedCount = stat?.fichuls ?? 0;

  // Le lecteur intégré affiche le tutoriel choisi, ou le premier publié.
  const activeTutorial = useMemo(() => {
    if (tutorials.length === 0) return null;
    return tutorials.find((item) => item.id === activeTutorialId) || tutorials[0];
  }, [tutorials, activeTutorialId]);

  const currentLevel = useMemo(() => {
    const followers = stat?.fichuls ?? 0;
    const sorted = [...levels].sort((a, b) => a.percent - b.percent);
    let active = sorted[0] || null;
    sorted.forEach((level) => {
      const threshold = Number((String(level.min).match(/\d+/) || ['0'])[0]) || 0;
      if (followers >= threshold) active = level;
    });
    return active;
  }, [levels, stat?.fichuls]);

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const shareUrl = useMemo(() => {
    if (!code || typeof window === 'undefined') return '';
    return `${window.location.origin}/register-client?ref=${encodeURIComponent(code)}`;
  }, [code]);

  const shareMessage = useMemo(
    () =>
      `Rejoins Zifek avec mon code ${code || ''} et développe ton activité en ligne : ${shareUrl}`,
    [code, shareUrl],
  );

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const emailHref = `mailto:?subject=${encodeURIComponent('Rejoins Zifek avec mon code')}&body=${encodeURIComponent(
    shareMessage,
  )}`;

  const submit = async () => {
    if (!userId) return;
    if (!form.activity.trim() || !form.motivation.trim()) {
      setError('Indiquez votre activité et votre motivation pour envoyer la demande.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitPartnerRequest({
        userId,
        activity: form.activity,
        phone: form.phone,
        motivation: form.motivation,
        audience: Number(form.audience.replace(/\s/g, '')) || 0,
      });
      const refreshed = await fetchMyPartnerRequest(userId);
      setRequest(refreshed);
      setForm({ activity: '', phone: '', motivation: '', audience: '' });
    } catch {
      setError("La demande n'a pas pu être envoyée. Réessayez dans un instant.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`space-y-5 ${embedded ? '' : 'mx-auto w-full max-w-6xl px-4 py-8 md:px-6'}`}>
      {!embedded && (
        <div className="flex items-center gap-2">
          <Link
            to="/mon-compte"
            className="flex items-center gap-1.5 rounded-full bg-background-100 px-3 py-1.5 text-xs font-medium text-foreground-600 no-underline hover:bg-background-200/70"
          >
            <i className="ri-arrow-left-line"></i>
            Mon compte
          </Link>
          <Link
            to="/dashboard"
            className="flex items-center gap-1.5 rounded-full bg-background-100 px-3 py-1.5 text-xs font-medium text-foreground-600 no-underline hover:bg-background-200/70"
          >
            <i className="ri-store-2-line"></i>
            Tableau de bord
          </Link>
        </div>
      )}

      {/* En-tête du programme */}
      <section className="relative overflow-hidden rounded-2xl bg-foreground-950 px-5 py-7 text-background-50 md:px-8 md:py-9">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-accent-500/20"></div>
        <div className="absolute -bottom-14 -left-10 h-44 w-44 rounded-full bg-secondary-500/15"></div>
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-background-50/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em]">
            <i className="ri-hand-heart-line"></i>
            Programme partenaire
          </span>
          <h1 className="mt-3 text-2xl font-bold font-heading md:text-3xl">
            {settings?.title || 'Programme ZIFEK Partenaire'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-background-50/75">
            {settings?.description ||
              'Présentez Zifek autour de vous, suivez vos filleuls et touchez une commission sur chaque abonnement.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                approved
                  ? 'bg-accent-500 text-background-50'
                  : status === 'pending'
                    ? 'bg-secondary-500 text-background-50'
                    : status === 'rejected'
                      ? 'bg-background-50/15 text-background-50'
                      : 'bg-background-50 text-foreground-950'
              }`}
            >
              <i
                className={
                  approved
                    ? 'ri-verified-badge-line'
                    : status === 'pending'
                      ? 'ri-time-line'
                      : status === 'rejected'
                        ? 'ri-close-circle-line'
                        : 'ri-add-circle-line'
                }
              ></i>
              {partnerStatusLabel(status)}
            </span>
            {currentLevel && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-background-50/10 px-3 py-1.5 text-[11px] font-medium">
                <i className="ri-medal-line"></i>
                {currentLevel.label} · {currentLevel.percent}%
              </span>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <i className="ri-error-warning-line mt-0.5"></i>
          <span className="flex-1">{error}</span>
          <button onClick={load} className="font-semibold whitespace-nowrap cursor-pointer hover:underline">
            Réessayer
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <>
          {/* Paliers de commission */}
          <section>
            <h2 className="mb-2 text-sm font-bold font-heading text-foreground-950">Vos pourcentages</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {levels.map((level) => (
                <div
                  key={`${level.label}-${level.percent}`}
                  className="rounded-xl border border-background-200/60 bg-background-50 p-3"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-accent-100 text-accent-800">
                      <i className="ri-percent-line text-sm"></i>
                    </span>
                    <span className="text-lg font-bold font-heading text-foreground-950 sm:text-xl">{level.percent}%</span>
                  </div>
                  <p className="mt-1.5 truncate text-[11px] font-semibold text-foreground-900">{level.label}</p>
                  <p className="truncate text-[10px] text-foreground-500">Dès {level.min || '0 filleul'}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Code de parrainage */}
          <section className="rounded-2xl border border-background-200/60 bg-background-50 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary-100 text-secondary-900">
                <i className="ri-link"></i>
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold font-heading text-foreground-950">Votre code de parrainage</h2>
                <p className="text-[11px] text-foreground-500">
                  Le même code que dans vos paramètres. Partagez-le pour gagner des commissions.
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-dashed border-background-300/80 bg-background-100/60 px-3 py-2.5">
                <i className="ri-key-2-line text-foreground-500"></i>
                <span className="min-w-0 flex-1 truncate font-mono text-sm font-bold tracking-wide text-foreground-900">
                  {code || '—'}
                </span>
              </div>
              <button
                onClick={copyCode}
                disabled={!code}
                className="flex items-center justify-center gap-1.5 rounded-full bg-foreground-950 px-4 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-50"
              >
                <i className={copied ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>

            {/* Partage du code par WhatsApp et e-mail */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                Partager
              </span>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-500 px-3 py-1.5 text-[11px] font-semibold text-background-50 no-underline whitespace-nowrap hover:bg-accent-600"
              >
                <i className="ri-whatsapp-line"></i>
                WhatsApp
              </a>
              <a
                href={emailHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-secondary-100 px-3 py-1.5 text-[11px] font-semibold text-secondary-900 no-underline whitespace-nowrap hover:bg-secondary-200/70"
              >
                <i className="ri-mail-send-line"></i>
                E-mail
              </a>
            </div>

            {/* Nombre de personnes arrivées grâce au code de parrainage */}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-3 rounded-xl bg-accent-100/70 px-4 py-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-accent-500 text-background-50">
                  <i className="ri-group-line"></i>
                </span>
                <span className="min-w-0">
                  <span className="block text-xl font-bold font-heading text-foreground-950">
                    {loading ? '—' : joinedCount}
                  </span>
                  <span className="block text-[11px] font-medium text-foreground-600">
                    {joinedCount > 1
                      ? 'personnes ont rejoint avec votre code'
                      : 'personne a rejoint avec votre code'}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-secondary-100/70 px-4 py-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-secondary-500 text-background-50">
                  <i className="ri-hand-coin-line"></i>
                </span>
                <span className="min-w-0">
                  <span className="block text-xl font-bold font-heading text-foreground-950">
                    {loading ? '—' : stat?.commissions ?? 0}
                  </span>
                  <span className="block text-[11px] font-medium text-foreground-600">
                    commissions enregistrées
                  </span>
                </span>
              </div>
            </div>

            {/* Historique détaillé des filleuls */}
            {filleuls.length > 0 && (
              <div className="mt-3 overflow-hidden rounded-xl border border-background-200/60">
                <div className="flex items-center justify-between gap-2 border-b border-background-200/50 bg-background-100/50 px-4 py-2.5">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground-600">
                    <i className="ri-group-line text-accent-600"></i>
                    Historique de mes filleuls ({filleuls.length})
                  </h3>
                  <span className="text-[10px] text-foreground-400">Inscription · Abonnement</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wider text-foreground-400">
                        <th className="px-4 py-2 font-semibold">Filleul</th>
                        <th className="px-3 py-2 font-semibold">Inscription</th>
                        <th className="px-3 py-2 font-semibold">Abonnement</th>
                        <th className="px-4 py-2 text-right font-semibold">Montant</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-background-200/40">
                      {filleuls.map((filleul) => (
                        <tr key={filleul.id} className="hover:bg-background-100/40">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-secondary-100 text-[10px] font-bold text-secondary-900">
                                {filleul.name.charAt(0).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-foreground-900">{filleul.name}</p>
                                {filleul.email && (
                                  <p className="truncate text-[10px] text-foreground-400">{filleul.email}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-foreground-600 whitespace-nowrap">
                            {filleul.inscription
                              ? new Date(filleul.inscription).toLocaleDateString('fr-FR')
                              : '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                filleul.subscriptionState === 'active'
                                  ? 'bg-accent-100 text-accent-900'
                                  : filleul.subscriptionState === 'pending'
                                    ? 'bg-secondary-100 text-secondary-900'
                                    : 'bg-background-200/70 text-foreground-600'
                              }`}
                            >
                              {filleul.subscriptionLabel}
                            </span>
                            {filleul.plan && (
                              <span className="ml-1 text-[10px] text-foreground-400">{filleul.plan}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right text-[11px] font-semibold text-foreground-800 whitespace-nowrap">
                            {filleul.montant > 0
                              ? `${filleul.montant.toLocaleString('fr-FR')} ${user?.monaie || 'MAD'}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Espace partenaire (accès complet une fois accepté) */}
          {approved ? (
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {[
                { label: 'Filleuls', value: stat?.fichuls ?? 0, icon: 'ri-group-line', tone: 'bg-secondary-100 text-secondary-900' },
                { label: 'Commissions', value: stat?.commissions ?? 0, icon: 'ri-hand-coin-line', tone: 'bg-accent-100 text-accent-800' },
                {
                  label: 'Gains cumulés',
                  value: `${(stat?.total ?? 0).toLocaleString('fr-FR')} ${user?.monaie || 'MAD'}`,
                  icon: 'ri-money-dollar-circle-line',
                  tone: 'bg-primary-100 text-primary-800',
                },
              ].map((card) => (
                <div key={card.label} className="flex items-center gap-3 rounded-xl border border-background-200/60 bg-background-50 p-4">
                  <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${card.tone}`}>
                    <i className={card.icon}></i>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base font-bold text-foreground-950">{card.value}</span>
                    <span className="block text-[11px] text-foreground-500">{card.label}</span>
                  </span>
                </div>
              ))}

              {stat && stat.recent.length > 0 && (
                <div className="sm:col-span-3 overflow-hidden rounded-xl border border-background-200/60 bg-background-50">
                  <div className="border-b border-background-200/50 px-4 py-3">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">
                      Dernières commissions
                    </h3>
                  </div>
                  <ul className="divide-y divide-background-200/40">
                    {stat.recent.map((row) => (
                      <li key={row.id} className="flex items-center gap-3 px-4 py-2.5">
                        <i className="ri-user-add-line text-foreground-400"></i>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-foreground-800">
                            {row.filleulName || 'Filleul'}
                          </p>
                          <p className="text-[10px] text-foreground-400">
                            {row.plan || 'Abonnement'} · {row.at ? new Date(row.at).toLocaleDateString('fr-FR') : ''}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-accent-700">
                          +{row.commission.toLocaleString('fr-FR')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="sm:col-span-3 flex flex-wrap gap-2">
                <Link
                  to="/dashboard/affiliation"
                  className="flex items-center gap-1.5 rounded-full bg-foreground-950 px-4 py-2.5 text-xs font-semibold text-background-50 no-underline whitespace-nowrap hover:bg-foreground-800"
                >
                  <i className="ri-links-line"></i>
                  Ouvrir mon espace affiliation
                </Link>
                <Link
                  to="/dashboard/settings"
                  className="flex items-center gap-1.5 rounded-full bg-background-100 px-4 py-2.5 text-xs font-semibold text-foreground-700 no-underline whitespace-nowrap hover:bg-background-200/70"
                >
                  <i className="ri-settings-3-line"></i>
                  Paramètres du code
                </Link>
              </div>
            </section>
          ) : status === 'pending' ? (
            <section className="flex items-start gap-3 rounded-2xl border border-secondary-200 bg-secondary-50/70 px-4 py-4">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-secondary-100 text-secondary-900">
                <i className="ri-time-line"></i>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground-900">Votre demande est en cours d'examen</p>
                <p className="mt-0.5 text-xs leading-relaxed text-foreground-600">
                  L'équipe Zifek vérifie votre profil. Dès qu'elle est acceptée, vous débloquez le suivi complet de vos
                  filleuls, vos commissions et les tutoriels avancés.
                </p>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-background-200/60 bg-background-50 p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-100 text-accent-800">
                  <i className="ri-user-add-line"></i>
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold font-heading text-foreground-950">
                    {status === 'rejected' ? 'Renvoyer ma demande' : 'Rejoindre le programme'}
                  </h2>
                  <p className="text-[11px] text-foreground-500">
                    Quelques informations suffisent. La validation est faite par l'équipe Zifek.
                  </p>
                </div>
              </div>

              {status === 'rejected' && request?.adminNote && (
                <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                  Motif : {request.adminNote}
                </p>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    Votre activité
                  </span>
                  <input
                    value={form.activity}
                    onChange={(event) => setForm({ ...form, activity: event.target.value })}
                    placeholder="Boutique, formateur, créateur de contenu…"
                    className="w-full box-border rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none"
                  />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    Téléphone (facultatif)
                  </span>
                  <input
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                    placeholder="+212 6 12 34 56 78"
                    className="w-full box-border rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none"
                  />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    Audience estimée
                  </span>
                  <input
                    value={form.audience}
                    onChange={(event) => setForm({ ...form, audience: event.target.value })}
                    inputMode="numeric"
                    placeholder="Nombre de personnes touchées"
                    className="w-full box-border rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none"
                  />
                </label>
                <label className="min-w-0 sm:col-span-2">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    Pourquoi rejoindre le programme ?
                  </span>
                  <textarea
                    value={form.motivation}
                    onChange={(event) => setForm({ ...form, motivation: event.target.value.slice(0, 600) })}
                    rows={4}
                    maxLength={600}
                    placeholder="Présentez votre projet en quelques lignes."
                    className="w-full box-border resize-none rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none"
                  ></textarea>
                  <span className="mt-1 block text-right text-[10px] text-foreground-400">
                    {form.motivation.length}/600
                  </span>
                </label>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  onClick={submit}
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-full bg-accent-500 px-5 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-50"
                >
                  {submitting ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
                  {submitting ? 'Envoi…' : 'Envoyer ma demande'}
                </button>
              </div>
            </section>
          )}

          {/* Tutoriels publiés par le SuperAdmin */}
          <section>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold font-heading text-foreground-950">Tutoriels & guides vidéo</h2>
              <span className="text-[11px] text-foreground-400">{tutorials.length}</span>
            </div>

            {tutorials.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-background-300/70 px-4 py-8 text-center">
                <span className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-background-100 text-foreground-500">
                  <i className="ri-play-circle-line text-xl"></i>
                </span>
                <p className="text-xs font-semibold text-foreground-700">Les tutoriels arrivent bientôt</p>
                <p className="mx-auto mt-1 max-w-sm text-[11px] text-foreground-400">
                  L'équipe Zifek prépare des vidéos pour vous aider à présenter la plateforme et à développer vos
                  filleuls.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {/* Lecteur vidéo intégré : la vidéo se regarde sur place */}
                {activeTutorial && (
                  <div className="overflow-hidden rounded-2xl border border-background-200/60 bg-background-50">
                    <div className="relative aspect-video w-full bg-foreground-950">
                      {activeTutorial.videoUrl ? (
                        youtubeId(activeTutorial.videoUrl) ? (
                          <iframe
                            key={activeTutorial.id}
                            src={`https://www.youtube.com/embed/${youtubeId(activeTutorial.videoUrl)}`}
                            title={activeTutorial.title}
                            className="h-full w-full"
                            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          ></iframe>
                        ) : (
                          <video
                            key={activeTutorial.id}
                            src={activeTutorial.videoUrl}
                            controls
                            playsInline
                            preload="metadata"
                            poster={activeTutorial.coverUrl || undefined}
                            className="h-full w-full bg-foreground-950 object-contain"
                          ></video>
                        )
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-background-50/60">
                          <i className="ri-video-off-line text-3xl"></i>
                          <span className="text-[11px]">Aucune vidéo attachée à ce tutoriel</span>
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-800">
                          <i className="ri-play-list-2-line"></i>
                          Tutoriel
                        </span>
                        {activeTutorial.videoUrl && !youtubeId(activeTutorial.videoUrl) && (
                          <a
                            href={activeTutorial.videoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-background-100 px-2.5 py-1 text-[10px] font-semibold text-foreground-700 no-underline hover:bg-background-200/70"
                          >
                            <i className="ri-external-link-line"></i>
                            Ouvrir en grand
                          </a>
                        )}
                      </div>
                      <h3 className="mt-2 text-sm font-bold font-heading text-foreground-950">{activeTutorial.title}</h3>
                      {activeTutorial.description && (
                        <p className="mt-1 text-xs leading-relaxed text-foreground-600">{activeTutorial.description}</p>
                      )}
                    </div>
                  </div>
                )}

                {/* Liste des tutoriels : petites vignettes compactes, 3 par 3 en mobile */}
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {tutorials.map((tutorial, index) => {
                    const isActive = activeTutorial?.id === tutorial.id;
                    return (
                      <button
                        key={tutorial.id}
                        onClick={() => setActiveTutorialId(tutorial.id)}
                        className={`relative flex w-full min-w-0 flex-col gap-1 rounded-lg border p-1 text-left cursor-pointer transition-colors ${
                          isActive
                            ? 'border-accent-300 bg-accent-100/60'
                            : 'border-background-200/60 bg-background-50 hover:border-foreground-300'
                        }`}
                      >
                        <span className="relative h-12 w-full flex-shrink-0 overflow-hidden rounded bg-background-100 sm:h-14">
                          {tutorial.coverUrl ? (
                            <img src={tutorial.coverUrl} alt={tutorial.title} className="h-full w-full object-cover" />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-foreground-300">
                              <i className="ri-video-line text-sm"></i>
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 w-full">
                          <span className="line-clamp-2 block text-[9px] font-bold leading-tight text-foreground-900 sm:text-[10px]">{tutorial.title}</span>
                          <span className="mt-0.5 hidden truncate text-[9px] text-foreground-400 sm:block">Tutoriel {index + 1}</span>
                        </span>
                        <i
                          className={`absolute right-1 top-1 text-sm ${
                            isActive ? 'ri-play-circle-fill text-accent-600' : 'ri-play-circle-line text-background-50 drop-shadow'
                          }`}
                        ></i>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </>
      )}


    </div>
  );
}