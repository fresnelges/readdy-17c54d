import { useCallback, useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  catalogCounts,
  clearDraftCatalog,
  publishCatalog,
} from '@/lib/referencement';

export default function DraftSection() {
  const { site } = useReferencementSite();
  const [counts, setCounts] = useState({ published: 0, draft: 0 });
  const [busy, setBusy] = useState<'publish' | 'clear' | ''>('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!site) return;
    try {
      setCounts(await catalogCounts(site.id));
    } catch {
      setCounts({ published: 0, draft: 0 });
    }
  }, [site]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!site) return null;

  const apiKey = site.api_key || '';
  const verified = site.status === 'verified';

  const publish = async () => {
    setBusy('publish');
    setError('');
    setMessage('');
    try {
      const result = await publishCatalog(apiKey);
      setMessage(
        result.published > 0
          ? `${result.published} fiche(s) publiée(s) : elles apparaissent maintenant dans le chat IA.`
          : 'Aucune fiche en brouillon à publier.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication impossible.');
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    setBusy('clear');
    setError('');
    setMessage('');
    try {
      const result = await clearDraftCatalog(apiKey);
      setMessage(result.deleted > 0 ? `${result.deleted} brouillon(s) supprimé(s).` : 'Aucun brouillon.');
      setConfirmClear(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-draft-line text-secondary-900 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Mode brouillon · tester sans publier</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Un brouillon est un article reçu par Zifek mais <strong className="font-semibold">jamais affiché</strong>{' '}
            dans le chat IA. Idéal pour vérifier votre branchement avant d’être visible du public.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg bg-background-100 p-3">
          <p className="text-[11px] text-foreground-500">Fiches publiées</p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">{counts.published}</p>
        </div>
        <div className="rounded-lg bg-background-100 p-3">
          <p className="text-[11px] text-foreground-500">Brouillons</p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">{counts.draft}</p>
        </div>
        <div className="rounded-lg bg-background-100 p-3">
          <p className="text-[11px] text-foreground-500">Statut du site</p>
          <p className="text-[11px] font-semibold text-foreground-900 mt-1">
            {verified ? 'Vérifié — peut publier' : 'Non vérifié — brouillon uniquement'}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={publish}
          disabled={busy !== '' || !verified || counts.draft === 0}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <i className={busy === 'publish' ? 'ri-loader-4-line animate-spin' : 'ri-upload-cloud-2-line'}></i>
          Publier mes brouillons
        </button>
        {confirmClear ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={remove}
              disabled={busy !== ''}
              className="h-10 px-4 box-border rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Confirmer la suppression
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="h-10 px-3 box-border rounded-full border border-background-200/70 text-foreground-600 text-xs whitespace-nowrap cursor-pointer"
            >
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={busy !== '' || counts.draft === 0}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <i className="ri-delete-bin-line"></i>
            Vider les brouillons
          </button>
        )}
      </div>

      {!verified && (
        <p className="text-[11px] text-accent-800 mt-3">
          Vous pouvez importer en brouillon dès maintenant. La publication deviendra possible après la
          validation de votre site par Zifek.
        </p>
      )}
      {message && <p className="text-[11px] text-primary-800 mt-3">{message}</p>}
      {error && <p className="text-[11px] text-red-700 mt-3">{error}</p>}
    </section>
  );
}