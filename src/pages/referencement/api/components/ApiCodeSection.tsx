import { useMemo, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import CodeBlock from '@/pages/referencement/api/components/CodeBlock';
import {
  buildApiTemplates,
  type ApiTemplateKey,
} from '@/lib/partnerApiTemplates';
import { REFERENCEMENT_API_BASE } from '@/lib/referencement';

export default function ApiCodeSection() {
  const { site } = useReferencementSite();
  const [templateKey, setTemplateKey] = useState<ApiTemplateKey>('php');
  const [draft, setDraft] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const templates = useMemo(
    () =>
      buildApiTemplates({
        apiBase: REFERENCEMENT_API_BASE,
        apiKey: site?.api_key || '',
        siteName: site?.site_name || 'Mon site',
        siteUrl: (site?.site_url || 'https://votre-site.com').replace(/\/$/, ''),
        draft,
      }),
    [site?.api_key, site?.site_name, site?.site_url, draft],
  );

  const active = templates.find((entry) => entry.key === templateKey) || templates[0];
  const pageUrl = active.address;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      setCopiedUrl(false);
    }
  };

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-accent-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-code-s-slash-line text-accent-800 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Étape 2 · La page API de votre site</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Choisissez la technologie de votre site. Le fichier proposé est complet : il donne vos
            articles à l’assistant IA et enregistre les commandes reçues. Vous ne changez que vos
            accès et le nom de vos colonnes.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {templates.map((entry) => (
          <button
            key={entry.key}
            type="button"
            onClick={() => setTemplateKey(entry.key)}
            className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer min-w-0 ${
              templateKey === entry.key
                ? 'border-primary-300 bg-primary-50'
                : 'border-background-200/70 bg-background-50 hover:bg-background-100'
            }`}
          >
            <i
              className={`${entry.icon} text-base ${
                templateKey === entry.key ? 'text-primary-700' : 'text-foreground-500'
              }`}
            ></i>
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold text-foreground-900 truncate">
                {entry.label}
              </span>
              <span className="block text-[10px] text-foreground-500 truncate">{entry.hint}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-lg bg-background-100 p-4">
        <p className="text-xs text-foreground-700">{active.summary}</p>
        <ol className="mt-2 space-y-1">
          {active.steps.map((step, index) => (
            <li key={step} className="flex items-start gap-2 text-[11px] text-foreground-600">
              <span className="w-4 h-4 rounded-full bg-background-50 text-foreground-700 flex items-center justify-center text-[9px] font-semibold flex-shrink-0 mt-0.5">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-background-200/70 p-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-foreground-900">Mode brouillon</p>
          <p className="text-[11px] text-foreground-600 mt-0.5">
            Activé, vos imports sont enregistrés mais <strong className="font-semibold">invisibles</strong>{' '}
            dans le chat IA. Vous testez tranquillement, puis vous publiez.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft((value) => !value)}
          className={`relative h-7 w-12 rounded-full transition-colors flex-shrink-0 cursor-pointer ${
            draft ? 'bg-accent-500' : 'bg-background-300'
          }`}
          aria-label="Activer ou désactiver le mode brouillon"
        >
          <span
            className={`absolute top-0.5 w-6 h-6 rounded-full bg-background-50 transition-all ${
              draft ? 'left-[22px]' : 'left-0.5'
            }`}
          ></span>
        </button>
      </div>

      <div className="mt-4">
        <CodeBlock
          title={`Modèle ${active.label}`}
          description="Le fichier contient déjà votre clé API et l’adresse de Zifek."
          badge={draft ? 'brouillon' : 'publication'}
          code={active.code}
          filename={active.filename}
          maxHeight="max-h-[26rem]"
        />
      </div>

      <div className="mt-4 rounded-lg border border-background-200/70 p-3">
        <p className="text-[11px] font-semibold text-foreground-900">Étape 3 · Déclarer l’adresse dans Zifek</p>
        {pageUrl ? (
          <>
            <p className="text-[11px] text-foreground-600 mt-1">
              Une fois le fichier en place, collez son adresse dans le champ{' '}
              <strong className="font-semibold">« Tester directement l’adresse de mon site »</strong> juste
              en dessous, puis cliquez sur « Tester » : aucun détour par la page Connexion. Voici
              l’adresse de votre page :
            </p>
            <div className="mt-2 flex flex-col sm:flex-row gap-2">
              <code className="flex-1 min-w-0 px-3 h-10 box-border rounded-md bg-background-100 border border-background-200/70 flex items-center font-mono text-[11px] text-foreground-800 overflow-x-auto">
                {pageUrl}
              </code>
              <button
                type="button"
                onClick={copyUrl}
                className="h-10 px-4 box-border rounded-md border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
              >
                {copiedUrl ? 'Copié' : 'Copier'}
              </button>
            </div>
            <p className="text-[10px] text-foreground-500 mt-2">
              Dans Zifek, le « chemin des lignes » est <code className="font-mono">items</code>.
            </p>
          </>
        ) : (
          <p className="text-[11px] text-foreground-600 mt-1">
            Avec ce modèle, c’est votre site qui envoie son catalogue : il n’y a aucune adresse à
            déclarer. Appelez simplement <code className="font-mono">pushCatalog(vosProduits)</code>{' '}
            après un ajout ou une modification, et Zifek est à jour.
          </p>
        )}
      </div>
    </section>
  );
}