import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  REFERENCEMENT_API_BASE,
  KIND_OPTIONS,
  suggestMapping,
  testMapping,
} from '@/lib/referencement';
import MappingBuilder from '@/pages/referencement/settings/components/MappingBuilder';
import PullConnectorCard from '@/pages/referencement/settings/components/PullConnectorCard';

const EXAMPLE_SAMPLE = `{
  "id_prod": 87,
  "nom_produit": "Robe en lin brodée",
  "description": "Coupe fluide, lin lavé, finitions main.",
  "prix_ttc": "249,00 MAD",
  "photos": ["https://exemple.com/robe-1.jpg", "https://exemple.com/robe-2.jpg"],
  "stock_reel": 4,
  "categorie": "Femme",
  "ville": "Casablanca",
  "pays": "Maroc"
}`;

export default function ConnectorTab() {
  const { site } = useReferencementSite();
  const apiKey = site?.api_key || '';

  const [sampleText, setSampleText] = useState('');
  const [sample, setSample] = useState<Record<string, unknown> | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [detected, setDetected] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<{ path: string; value: unknown }[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const [confidence, setConfidence] = useState(0);
  const [kind, setKind] = useState('product');
  const [currency, setCurrency] = useState(site?.default_currency || 'MAD');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [priceDivisor, setPriceDivisor] = useState('1');
  const [resource, setResource] = useState('produits');
  const [preview, setPreview] = useState('');
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');

  const settings = useMemo(
    () => ({
      resource: resource.trim(),
      mapping,
      constants: { kind },
      transforms: { price_divisor: Number(priceDivisor) || 1 },
      defaults: {
        currency: currency.trim() || 'MAD',
        city: city.trim() || undefined,
        country: country.trim() || undefined,
      },
    }),
    [resource, mapping, kind, priceDivisor, currency, city, country],
  );

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      setCopied('');
    }
  };

  const applyRemoteSample = (
    row: Record<string, unknown>,
    suggestion: {
      mapping: Record<string, string>;
      unmatched: { path: string; value: unknown }[];
      confidence: number;
    },
  ) => {
    setSample(row);
    setSampleText(JSON.stringify(row, null, 2));
    setMapping(suggestion.mapping);
    setDetected(Object.keys(suggestion.mapping));
    setUnmatched(suggestion.unmatched);
    setConfidence(suggestion.confidence);
    setPaths(
      Array.from(
        new Set([
          ...Object.values(suggestion.mapping),
          ...suggestion.unmatched.map((entry) => entry.path),
        ]),
      ),
    );
    setPreview('');
  };

  const analyse = async () => {
    setError('');
    setWarning('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(sampleText);
    } catch {
      setError('Ce JSON est invalide : vérifiez les guillemets et les virgules.');
      return;
    }
    const row = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!row || typeof row !== 'object') {
      setError('Collez un objet JSON : une seule ligne de votre table suffit.');
      return;
    }
    setBusy(true);
    try {
      const result = await suggestMapping(row as Record<string, unknown>);
      setSample(row as Record<string, unknown>);
      setMapping(result.mapping);
      setDetected(Object.keys(result.mapping));
      setUnmatched(result.unmatched);
      setConfidence(result.confidence);
      setPaths(
        Array.from(
          new Set([
            ...Object.values(result.mapping),
            ...result.unmatched.map((entry) => entry.path),
          ]),
        ),
      );
      setPreview('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analyse impossible.');
    } finally {
      setBusy(false);
    }
  };

  const runTest = async () => {
    setError('');
    setWarning('');
    if (!sample) {
      setError('Analysez d’abord un exemple de vos données.');
      return;
    }
    setBusy(true);
    try {
      const result = await testMapping(apiKey, sample, settings);
      setPreview(result.item ? JSON.stringify(result.item, null, 2) : '');
      setWarning(result.warning || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test impossible.');
    } finally {
      setBusy(false);
    }
  };

  const pushSnippet = useMemo(() => {
    const body = {
      api_key: apiKey || 'VOTRE_CLE_API',
      resource: resource.trim() || 'produits',
      mapping,
      constants: { kind },
      transforms: { price_divisor: Number(priceDivisor) || 1 },
      defaults: settings.defaults,
      items: ['… vos lignes brutes, telles quelles …'],
    };
    return `POST ${REFERENCEMENT_API_BASE}/ingest\nContent-Type: application/json\n\n${JSON.stringify(body, null, 2)}`;
  }, [apiKey, resource, mapping, kind, priceDivisor, settings.defaults]);

  const jsSnippet = useMemo(
    () =>
      `// Une fois par jour, ou apres chaque modification de votre catalogue\nawait fetch('${REFERENCEMENT_API_BASE}/ingest', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({\n    api_key: '${apiKey || 'VOTRE_CLE_API'}',\n    resource: '${resource.trim() || 'produits'}',\n    mapping: ${JSON.stringify(mapping)},\n    constants: { kind: '${kind}' },\n    transforms: { price_divisor: ${Number(priceDivisor) || 1} },\n    defaults: ${JSON.stringify(settings.defaults)},\n    items: vosLignes,           // vos objets, sans renommer les champs\n  }),\n});`,
    [apiKey, resource, mapping, kind, priceDivisor, settings.defaults],
  );

  return (
    <div className="space-y-5">
      {/* Version guidee : le partenaire n'a pas besoin de cette page technique */}
      <div className="rounded-lg border border-primary-200 bg-primary-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-md bg-background-50 flex items-center justify-center flex-shrink-0">
            <i className="ri-magic-line text-primary-700 text-base"></i>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground-950">Le plus simple : la page « API »</p>
            <p className="text-[11px] text-foreground-600 mt-0.5">
              Tables à créer, fichier prêt à copier (HTML, React, PHP, Laravel) et test en brouillon — sans rien comprendre à cette page.
            </p>
          </div>
        </div>
        <Link
          to="/referencement/api"
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors flex-shrink-0"
        >
          Ouvrir la version guidée
          <i className="ri-arrow-right-line"></i>
        </Link>
      </div>
      {/* Principe */}
      <div className="bg-background-100 rounded-lg p-5">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-md bg-background-50 flex items-center justify-center flex-shrink-0">
            <i className="ri-plug-2-line text-primary-700 text-base"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Votre structure reste la vôtre</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Vos tables peuvent s’appeler <code className="font-mono text-[11px]">produits</code>,
              <code className="mx-1 font-mono text-[11px]">annonces</code> ou
              <code className="mx-1 font-mono text-[11px]">items_vente</code>, et vos colonnes
              <code className="mx-1 font-mono text-[11px]">prix_ttc</code> ou
              <code className="mx-1 font-mono text-[11px]">nom_produit</code> : vous ne renommez rien.
              Vous indiquez seulement à quelle information Zifek correspond chaque champ.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['Aucun changement de votre base', 'Ville et pays facultatifs', 'Import par envoi ou par lecture'].map((label) => (
                <span key={label} className="px-2 py-0.5 rounded-full bg-background-50 text-[11px] text-foreground-600">
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 1 · Exemple */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-foreground-950">1 · Un exemple de vos données</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Collez une seule ligne de votre table, telle quelle. Nous proposons la correspondance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSampleText(EXAMPLE_SAMPLE)}
            className="text-[11px] px-2.5 py-1.5 rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Voir un exemple
          </button>
        </div>

        <textarea
          value={sampleText}
          onChange={(event) => setSampleText(event.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={EXAMPLE_SAMPLE}
          className="mt-3 w-full box-border p-3 rounded-md border border-background-200/70 bg-background-50 font-mono text-[11px] text-foreground-900 placeholder:text-foreground-300 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 resize-y"
        />

        <div className="mt-3 flex flex-col sm:flex-row items-start sm:items-center gap-2">
          <button
            type="button"
            onClick={analyse}
            disabled={busy || !sampleText.trim()}
            className="h-10 px-4 box-border rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Analyse…' : 'Analyser et proposer'}
          </button>
          {sample && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-foreground-600">
              <i className="ri-checkbox-circle-line text-primary-600"></i>
              {detected.length} champs reconnus · fiabilité {confidence}%
            </span>
          )}
        </div>

        {error && <p className="text-xs text-red-700 mt-2">{error}</p>}

        {unmatched.length > 0 && (
          <div className="mt-3 pt-3 border-t border-background-200/60">
            <p className="text-[11px] text-foreground-500 mb-1.5">Champs de votre ligne non utilisés :</p>
            <div className="flex flex-wrap gap-1.5">
              {unmatched.slice(0, 14).map((entry) => (
                <span key={entry.path} className="px-2 py-0.5 rounded bg-background-100 font-mono text-[10px] text-foreground-600">
                  {entry.path}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2 · Correspondance */}
      {sample && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-foreground-950">2 · Correspondance des champs</h3>
          <p className="text-xs text-foreground-600 mt-1 mb-3">
            Corrigez si besoin. Seul le <strong className="font-semibold">titre</strong> est indispensable.
          </p>
          <MappingBuilder
            mapping={mapping}
            onChange={(next) => {
              setMapping(next);
              setDetected((current) => current.filter((key) => next[key]));
            }}
            detected={detected}
            paths={paths}
          />
        </div>
      )}

      {/* 3 · Réglages */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-foreground-950">3 · Réglages communs</h3>
        <p className="text-xs text-foreground-600 mt-1">
          Ces valeurs remplacent un champ absent. Elles ne bloquent jamais la publication.
        </p>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Ces lignes sont des</span>
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value)}
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 cursor-pointer"
            >
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Devise</span>
            <input
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              placeholder="MAD"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Diviseur de prix</span>
            <input
              value={priceDivisor}
              onChange={(event) => setPriceDivisor(event.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="1"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
            <span className="block text-[10px] text-foreground-400 mt-1">100 si vos prix sont en centimes.</span>
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Ville par défaut (facultatif)</span>
            <input
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Casablanca"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Pays par défaut (facultatif)</span>
            <input
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              placeholder="Maroc"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Nom de cette ressource</span>
            <input
              value={resource}
              onChange={(event) => setResource(event.target.value)}
              placeholder="produits"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
        </div>
      </div>

      {/* 4 · Test */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-foreground-950">4 · Vérifier le résultat</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Vous voyez exactement la fiche que le chat IA affichera.
            </p>
          </div>
          <button
            type="button"
            onClick={runTest}
            disabled={busy || !sample}
            className="h-10 px-4 box-border rounded-full bg-foreground-950 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Tester la correspondance
          </button>
        </div>
        {warning && <p className="text-xs text-accent-800 mt-2">{warning}</p>}
        {preview && (
          <pre className="mt-3 p-3 rounded-md bg-background-100 border border-background-200/70 text-[11px] leading-relaxed text-foreground-800 overflow-x-auto max-h-80">
{preview}
          </pre>
        )}
      </div>

      {/* 5 · Publication */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-foreground-950">5 · Publier en continu</h3>
        <p className="text-xs text-foreground-600 mt-1">
          Deux façons de faire, au choix. Vous pouvez en activer plusieurs (une par ressource).
        </p>

        <div className="mt-4 space-y-4">
          <div className="rounded-lg border border-background-200/70 overflow-hidden">
            <div className="px-4 py-3 bg-background-100 flex items-center gap-2">
              <i className="ri-upload-cloud-2-line text-secondary-700"></i>
              <span className="text-xs font-semibold text-foreground-900">A · Vous envoyez vos lignes</span>
              <span className="ml-auto text-[10px] text-foreground-500">recommandé</span>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-foreground-600">
                Vous envoyez vos objets bruts à Zifek, avec la correspondance ci-dessus. Zifek fait le reste.
              </p>
              <div className="rounded-md bg-background-950 text-background-50 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] opacity-70">Requête d’envoi</span>
                  <button
                    type="button"
                    onClick={() => copy(pushSnippet, 'push')}
                    className="text-[10px] px-2 py-0.5 rounded border border-background-50/30 hover:bg-background-50/10 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied === 'push' ? 'Copié' : 'Copier'}
                  </button>
                </div>
                <pre className="text-[10px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words max-h-64">
{pushSnippet}
                </pre>
              </div>
              <div className="rounded-md border border-background-200/70 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] text-foreground-500">Depuis votre site (JavaScript)</span>
                  <button
                    type="button"
                    onClick={() => copy(jsSnippet, 'js')}
                    className="text-[10px] px-2 py-0.5 rounded border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied === 'js' ? 'Copié' : 'Copier'}
                  </button>
                </div>
                <pre className="text-[10px] leading-relaxed text-foreground-700 overflow-x-auto whitespace-pre-wrap break-words max-h-64">
{jsSnippet}
                </pre>
              </div>
            </div>
          </div>

          <PullConnectorCard
            apiKey={apiKey}
            settings={settings}
            nameSuggestion={resource}
            onUseSample={applyRemoteSample}
          />
        </div>
      </div>
    </div>
  );
}