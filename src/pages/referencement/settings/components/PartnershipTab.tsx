import { useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  PARTNERSHIP_MODES,
  commissionPercentOf,
  partnershipModeOf,
  updatePartnershipMode,
  type PartnershipMode,
} from '@/lib/referencement';

export default function PartnershipTab() {
  const { site, reload } = useReferencementSite();
  const [mode, setMode] = useState<PartnershipMode>('lead');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const currentMode = partnershipModeOf(site);
  const percent = commissionPercentOf(site);

  useEffect(() => {
    setMode(currentMode);
    setMessage('');
    setError('');
  }, [currentMode]);

  if (!site) return null;

  const dirty = mode !== currentMode;

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await updatePartnershipMode(site.id, mode);
      await reload();
      setMessage(
        mode === 'percentage'
          ? "Mode « par pourcentage » enregistré : la commission s'applique sur le montant de chaque commande reçue via Zifek."
          : 'Mode « par lead » enregistré : aucun frais sur vos ventes.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-foreground-950">Comment travaillez-vous avec Zifek ?</h2>
        <p className="text-sm text-foreground-600 mt-1 leading-relaxed">
          Choisissez la formule qui vous convient. Vous pouvez en changer à tout moment : elle s&apos;applique
          immédiatement aux nouvelles commandes et réservations reçues via l&apos;assistant Zifek.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PARTNERSHIP_MODES.map((item) => {
          const active = mode === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => { setMode(item.value); setMessage(''); setError(''); }}
              aria-pressed={active}
              className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                active
                  ? 'border-primary-300 bg-primary-50/60'
                  : 'border-background-200/70 bg-background-50 hover:border-background-300/70 hover:bg-background-100/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                    active ? 'bg-primary-100 text-primary-700' : 'bg-background-100 text-foreground-500'
                  }`}
                >
                  <i className={`${item.icon} text-base leading-none`}></i>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-foreground-900">{item.label}</span>
                    {item.value === 'lead' && (
                      <span className="text-[10px] font-medium text-foreground-600 bg-background-100 px-1.5 py-0.5 rounded-full whitespace-nowrap">
                        Par défaut
                      </span>
                    )}
                    {active && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary-700 whitespace-nowrap">
                        <i className="ri-checkbox-circle-fill text-xs"></i>
                        Choisi
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-foreground-600 mt-1.5 leading-relaxed">{item.description}</p>
                  {item.value === 'percentage' && (
                    <p className="text-xs font-semibold text-accent-700 mt-2 flex items-center gap-1.5">
                      <i className="ri-percent-line"></i>
                      Taux actuel : {percent.toLocaleString('fr-FR')} % du montant de la commande
                    </p>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-background-200/70 bg-background-100/50 p-3 flex items-start gap-2">
        <i className="ri-information-line text-foreground-500 mt-0.5"></i>
        <p className="text-[11px] text-foreground-600 leading-relaxed">
          Le taux de commission est fixé par Zifek et peut être ajusté par l&apos;équipe Zifek
          (par défaut {percent.toLocaleString('fr-FR')} %). Vous n&apos;avez aucune démarche à faire :
          le montant est calculé automatiquement sur chaque commande reçue via Zifek.
        </p>
      </div>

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

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="h-10 px-5 rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer mon choix'}
        </button>
        {dirty && !saving && (
          <span className="text-xs text-foreground-500">Modification non enregistrée</span>
        )}
      </div>
    </div>
  );
}