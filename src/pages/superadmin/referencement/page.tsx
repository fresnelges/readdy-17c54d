import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  listAllSites,
  listAllTypeOptions,
  listAllVerifications,
  rejectVerification,
  sendVerificationCode,
  setSitePartnershipAsSuperAdmin,
  setTypeReferencementAllowed,
  partnershipModeOf,
  commissionPercentOf,
  STATUS_LABELS,
  validateVerification,
  type PartnershipMode,
  type ReferencementSite,
  type ReferencementVerification,
  type SiteTypeOption,
} from '@/lib/referencement';

function statusBadge(site: ReferencementSite) {
  const meta = STATUS_LABELS[site.status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${meta.tone}`}>
      <i className={`${meta.icon} text-[10px]`}></i>
      {meta.label}
    </span>
  );
}

export default function SuperAdminReferencementPage() {
  const { user } = useAuth();
  const actorId = Number(user?.id) || 0;

  const [sites, setSites] = useState<ReferencementSite[]>([]);
  const [verifications, setVerifications] = useState<ReferencementVerification[]>([]);
  const [types, setTypes] = useState<SiteTypeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<{ email: string; code: string } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ReferencementVerification | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [tab, setTab] = useState<'demandes' | 'sites' | 'types' | 'partenariat'>('demandes');
  // Réglage du partenariat : brouillon par site (mode + taux de commission).
  const [partnershipDrafts, setPartnershipDrafts] = useState<Record<number, { mode: PartnershipMode; percent: string }>>({});
  const [partnershipBusy, setPartnershipBusy] = useState<number | null>(null);
  const [partnershipNotice, setPartnershipNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [siteRows, verificationRows, typeRows] = await Promise.all([
        listAllSites(),
        listAllVerifications(),
        listAllTypeOptions(),
      ]);
      setSites(siteRows);
      setVerifications(verificationRows);
      setTypes(typeRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const latestBySite = useMemo(() => {
    const map = new Map<number, ReferencementVerification>();
    verifications.forEach((verification) => {
      if (!map.has(verification.site_id)) map.set(verification.site_id, verification);
    });
    return map;
  }, [verifications]);

  const pending = useMemo(
    () => sites.filter((site) => site.status !== 'verified' && site.verification_step > 0),
    [sites],
  );

  const handleSend = async (verification: ReferencementVerification) => {
    setBusyId(verification.id);
    setError('');
    try {
      const result = await sendVerificationCode(verification.id, actorId);
      await load();
      if (result.code) setRevealed({ email: verification.email_target, code: result.code });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleValidate = async (verification: ReferencementVerification) => {
    setBusyId(verification.id);
    setError('');
    try {
      await validateVerification(verification.id, actorId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    setError('');
    try {
      await rejectVerification(rejectTarget.id, actorId, rejectReason.trim() || 'Vérification refusée.');
      setRejectTarget(null);
      setRejectReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refus impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleType = async (type: SiteTypeOption) => {
    setTypes((prev) =>
      prev.map((item) => (item.id === type.id ? { ...item, referencement_allowed: !type.referencement_allowed } : item)),
    );
    try {
      await setTypeReferencementAllowed(type.id, !type.referencement_allowed);
    } catch (err) {
      setTypes((prev) =>
        prev.map((item) => (item.id === type.id ? { ...item, referencement_allowed: type.referencement_allowed } : item)),
      );
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const partnershipValue = (site: ReferencementSite) =>
    partnershipDrafts[site.id] ?? {
      mode: partnershipModeOf(site),
      percent: String(commissionPercentOf(site)),
    };

  const setPartnershipDraft = (
    site: ReferencementSite,
    patch: Partial<{ mode: PartnershipMode; percent: string }>,
  ) => {
    setPartnershipDrafts((prev) => ({
      ...prev,
      [site.id]: {
        ...(prev[site.id] ?? { mode: partnershipModeOf(site), percent: String(commissionPercentOf(site)) }),
        ...patch,
      },
    }));
    setPartnershipNotice('');
  };

  const savePartnership = async (site: ReferencementSite) => {
    const draft = partnershipValue(site);
    const percent = Number(String(draft.percent).replace(',', '.'));
    if (!Number.isFinite(percent) || percent < 0 || percent > 50) {
      setError('Le taux de commission doit être un nombre entre 0 et 50 %.');
      return;
    }
    setPartnershipBusy(site.id);
    setError('');
    setPartnershipNotice('');
    try {
      const updated = await setSitePartnershipAsSuperAdmin({
        actorId,
        siteId: site.id,
        mode: draft.mode,
        percent,
      });
      setSites((prev) => prev.map((row) => (row.id === site.id ? { ...row, ...updated } : row)));
      setPartnershipDrafts((prev) => {
        const next = { ...prev };
        delete next[site.id];
        return next;
      });
      setPartnershipNotice(`Partenariat de ${site.site_name} enregistré.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setPartnershipBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-extrabold text-foreground-950">Référencement des sites</h1>
          <p className="text-sm text-foreground-600 mt-1">
            Vérification des propriétaires de sites, contrôle manuel et ouverture des types de compte au référencement.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="h-10 px-4 rounded-md border border-background-200/70 text-sm text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <i className="ri-refresh-line mr-1.5"></i>
          Rafraîchir
        </button>
      </div>

      {revealed && (
        <div className="rounded-lg border border-accent-300 bg-accent-100/60 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-accent-900 font-semibold">Code à transmettre au propriétaire</p>
            <p className="text-sm text-foreground-900 mt-1">
              {revealed.email} · <span className="font-mono text-base tracking-[0.25em]">{revealed.code}</span>
            </p>
            <p className="text-[11px] text-foreground-600 mt-1">
              Aucun e-mail n’a pu être envoyé : transmettez ce code par WhatsApp ou par téléphone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRevealed(null)}
            className="h-9 px-3 rounded-md bg-background-50 border border-background-200/70 text-xs font-semibold text-foreground-700 cursor-pointer whitespace-nowrap"
          >
            Masquer
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          <i className="ri-error-warning-line mr-1"></i>{error}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full w-full overflow-x-auto">
        {[
          { key: 'demandes', label: `Demandes (${pending.length})`, icon: 'ri-shield-check-line' },
          { key: 'sites', label: `Sites (${sites.length})`, icon: 'ri-global-line' },
          { key: 'partenariat', label: 'Partenariat', icon: 'ri-percent-line' },
          { key: 'types', label: 'Types de site', icon: 'ri-price-tag-3-line' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as typeof tab)}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
              tab === item.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-600'
            }`}
          >
            <i className={`${item.icon} text-sm`}></i>
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-20 flex items-center justify-center text-foreground-400">
          <i className="ri-loader-4-line animate-spin text-2xl"></i>
        </div>
      ) : tab === 'demandes' ? (
        pending.length === 0 ? (
          <div className="bg-background-50 border border-background-200/70 rounded-lg py-14 text-center">
            <span className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-3">
              <i className="ri-shield-check-line text-xl text-foreground-400"></i>
            </span>
            <p className="text-sm text-foreground-700 font-medium">Aucune demande en attente</p>
            <p className="text-xs text-foreground-500 mt-1">Les nouvelles demandes de vérification apparaîtront ici.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pending.map((site) => {
              const verification = latestBySite.get(site.id);
              return (
                <div key={site.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-foreground-950">{site.site_name}</p>
                        {statusBadge(site)}
                      </div>
                      <p className="text-xs text-foreground-600 mt-1 break-all">{site.site_url}</p>
                      <p className="text-xs text-foreground-500 mt-1">
                        <i className="ri-user-line mr-1"></i>{site.owner_name || '—'}
                        <span className="mx-1.5">·</span>
                        <i className="ri-mail-line mr-1"></i>{site.email}
                        {site.phone ? <><span className="mx-1.5">·</span><i className="ri-whatsapp-line mr-1"></i>{site.phone}</> : null}
                      </p>
                      <p className="text-xs text-foreground-500 mt-1">
                        Type : {site.type_label || 'non précisé'}
                        {verification ? ` · Code ${verification.status === 'sent' ? 'envoyé' : verification.status === 'code_submitted' ? 'saisi' : verification.status}` : ''}
                      </p>
                      {verification?.code_submitted && (
                        <p className="text-[11px] text-secondary-900 bg-secondary-100 border border-secondary-200 rounded-md px-2 py-1 inline-block mt-2">
                          Code saisi par le propriétaire : <strong className="font-mono">{verification.code_submitted}</strong>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => verification && handleSend(verification)}
                        disabled={!verification || busyId === verification?.id}
                        className="h-9 px-3 rounded-md bg-background-100 text-foreground-800 text-xs font-semibold whitespace-nowrap hover:bg-background-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <i className="ri-mail-send-line mr-1"></i>
                        Lancer / relancer
                      </button>
                      <button
                        type="button"
                        onClick={() => verification && handleValidate(verification)}
                        disabled={!verification || busyId === verification?.id}
                        className="h-9 px-3 rounded-md bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <i className="ri-check-line mr-1"></i>
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => verification && setRejectTarget(verification)}
                        disabled={!verification}
                        className="h-9 px-3 rounded-md border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'sites' ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-background-100/70 text-foreground-500">
                <tr className="text-left">
                  <th className="px-4 py-2.5 font-medium">Site</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Propriétaire</th>
                  <th className="px-4 py-2.5 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((site) => (
                  <tr key={site.id} className="border-t border-background-200/60">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-foreground-900">{site.site_name}</p>
                      <p className="text-[11px] text-foreground-500 break-all">{site.site_url}</p>
                    </td>
                    <td className="px-4 py-2.5 text-foreground-600">{site.type_label || '—'}</td>
                    <td className="px-4 py-2.5 text-foreground-600">
                      <p>{site.owner_name || '—'}</p>
                      <p className="text-[11px] text-foreground-500">{site.email}</p>
                    </td>
                    <td className="px-4 py-2.5">{statusBadge(site)}</td>
                  </tr>
                ))}
                {sites.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-foreground-500">
                      Aucun site référencé pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'partenariat' ? (
        <div className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground-900">Mode de partenariat de chaque site</p>
              <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
                « Par lead » par défaut. En « par pourcentage », Zifek prélève le taux indiqué sur le montant de
                chaque commande reçue. Seul le SuperAdmin peut modifier ce taux.
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-foreground-600 whitespace-nowrap">
              <span className="px-2 py-1 rounded-full bg-background-100">
                Lead : {sites.filter((row) => partnershipModeOf(row) === 'lead').length}
              </span>
              <span className="px-2 py-1 rounded-full bg-accent-100 text-accent-900">
                Pourcentage : {sites.filter((row) => partnershipModeOf(row) === 'percentage').length}
              </span>
            </div>
          </div>

          {partnershipNotice && (
            <div className="rounded-lg border border-primary-200 bg-primary-100/60 p-3 text-sm text-primary-800">
              <i className="ri-checkbox-circle-line mr-1"></i>{partnershipNotice}
            </div>
          )}

          {sites.length === 0 ? (
            <div className="bg-background-50 border border-background-200/70 rounded-lg py-14 text-center">
              <p className="text-sm text-foreground-700 font-medium">Aucun site partenaire</p>
              <p className="text-xs text-foreground-500 mt-1">Les sites apparaîtront ici dès la première inscription.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sites.map((site) => {
                const draft = partnershipValue(site);
                const activeMode = partnershipModeOf(site);
                const activePercent = commissionPercentOf(site);
                const draftPercent = Number(String(draft.percent).replace(',', '.'));
                const dirty = draft.mode !== activeMode || draftPercent !== activePercent;
                return (
                  <div key={site.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-foreground-950 truncate">{site.site_name}</p>
                        <p className="text-[11px] text-foreground-500 break-all">{site.site_url}</p>
                        <p className="text-[11px] text-foreground-500 mt-1">
                          Actuel :&nbsp;
                          {activeMode === 'percentage'
                            ? `pourcentage · ${activePercent.toLocaleString('fr-FR')} % par commande`
                            : 'lead · aucun frais sur les ventes'}
                          {dirty ? ' · modification non enregistrée' : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 p-1 bg-background-100 rounded-full">
                          {(['lead', 'percentage'] as PartnershipMode[]).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setPartnershipDraft(site, { mode })}
                              aria-pressed={draft.mode === mode}
                              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                                draft.mode === mode
                                  ? 'bg-background-50 text-foreground-950'
                                  : 'text-foreground-600 hover:text-foreground-900'
                              }`}
                            >
                              {mode === 'lead' ? 'Par lead' : 'Pourcentage'}
                            </button>
                          ))}
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step="0.5"
                            value={draft.percent}
                            onChange={(e) => setPartnershipDraft(site, { percent: e.target.value })}
                            disabled={draft.mode !== 'percentage'}
                            aria-label={`Taux de commission de ${site.site_name}`}
                            className="w-20 h-9 box-border pl-3 pr-7 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-950 focus:outline-none focus:border-primary-300 disabled:opacity-50"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-foreground-400 pointer-events-none">%</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => { void savePartnership(site); }}
                          disabled={!dirty || partnershipBusy === site.id}
                          className="h-9 px-3 rounded-md bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {partnershipBusy === site.id ? 'Enregistrement...' : 'Enregistrer'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-background-50 border border-background-200/70 rounded-lg">
          <div className="px-4 py-3 border-b border-background-200/60">
            <p className="text-sm font-semibold text-foreground-900">Types de compte proposés à l’inscription référenceur</p>
            <p className="text-xs text-foreground-500 mt-1">
              Seuls les types activés ici apparaissent dans le champ « Type de site ».
            </p>
          </div>
          <ul className="divide-y divide-background-200/60">
            {types.map((type) => (
              <li key={type.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-foreground-800 truncate">{type.nom}</p>
                  <p className="text-[11px] text-foreground-500">
                    {type.capacites || 'autre'}
                    {type.actif === false ? ' · type désactivé' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleType(type)}
                  role="switch"
                  aria-checked={Boolean(type.referencement_allowed)}
                  aria-label={`Autoriser ${type.nom}`}
                  className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                    type.referencement_allowed ? 'bg-primary-500' : 'bg-background-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                      type.referencement_allowed ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-foreground-950/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-bold text-foreground-950">Refuser la vérification</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Le motif est visible par le propriétaire dans ses paramètres.
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Le site ne présente pas les produits déclarés, ou le domaine ne correspond pas."
              className="mt-3 w-full box-border px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
            />
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => { setRejectTarget(null); setRejectReason(''); }}
                className="h-9 px-4 rounded-md border border-background-200/70 text-xs font-semibold text-foreground-700 cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={busyId === rejectTarget.id}
                className="h-9 px-4 rounded-md bg-foreground-950 text-background-50 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}