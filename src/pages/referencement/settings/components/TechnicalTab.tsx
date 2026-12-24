import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import { REFERENCEMENT_API_BASE, regenerateApiKey, updateSite } from '@/lib/referencement';

const PARTNER_SQL = `-- ZIFEK — tables à créer de VOTRE côté (site partenaire)
-- Elles reçoivent tout ce que Zifek vous transmet.

create table if not exists zifek_partner_clients (
  id            bigserial primary key,
  zifek_user_id bigint,
  full_name     text,
  email         text,
  phone         text,
  city          text,
  country       text,
  created_at    timestamptz default now()
);

create table if not exists zifek_partner_orders (
  id             bigserial primary key,
  zifek_order_id text unique,
  zifek_user_id  bigint,
  client_name    text,
  client_email   text,
  client_phone   text,
  items          jsonb default '[]'::jsonb,
  total          numeric(12,2),
  currency       text default 'MAD',
  status         text default 'pending',
  cancellation_requested boolean default false,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);

create table if not exists zifek_partner_reservations (
  id                  bigserial primary key,
  zifek_reservation_id text unique,
  zifek_user_id       bigint,
  client_name         text,
  client_phone        text,
  service_name        text,
  slot_at             timestamptz,
  guests              int,
  status              text default 'pending',
  cancellation_requested boolean default false,
  created_at          timestamptz default now()
);

create table if not exists zifek_partner_visits (
  id         bigserial primary key,
  zifek_user_id bigint,
  source     text,
  keyword    text,
  page       text,
  visited_at timestamptz default now()
);

create table if not exists zifek_partner_impressions (
  id          bigserial primary key,
  query       text not null,
  item_id     bigint,
  item_title  text,
  position    int,
  clicked     boolean default false,
  created_at  timestamptz default now()
);

create table if not exists zifek_partner_search_keywords (
  id         bigserial primary key,
  keyword    text not null,
  hits       int default 0,
  last_seen  timestamptz default now(),
  unique (keyword)
);

create table if not exists zifek_partner_events (
  id         bigserial primary key,
  event_id   bigint unique,
  event_type text not null,
  payload    jsonb default '{}'::jsonb,
  received_at timestamptz default now()
);`;

const ENDPOINTS = [
  { method: 'GET', path: '/schema', desc: 'Modèle universel : champs attendus, alias acceptés, champs facultatifs.' },
  { method: 'POST', path: '/mapping/suggest', desc: 'Proposer une correspondance depuis un exemple de votre ligne.' },
  { method: 'POST', path: '/mapping/test', desc: 'Vérifier la fiche obtenue, sans rien publier.' },
  { method: 'POST', path: '/ingest', desc: 'Envoyer vos lignes brutes + la correspondance : Zifek normalise.' },
  { method: 'GET', path: '/portfolio?site_id=…', desc: 'Vos projets déjà réalisés, affichés dans le chat IA.' },
  { method: 'POST', path: '/portfolio/sync', desc: 'Publier vos projets réalisés (même correspondance de champs).' },
  { method: 'GET', path: '/calendar?site_id=…', desc: 'Votre calendrier de réservation et les places restantes.' },
  { method: 'POST', path: '/calendar/sync', desc: 'Publier vos créneaux (date, heure, capacité).' },
  { method: 'POST', path: '/calendar/book', desc: 'Réserver un créneau : le commerçant est notifié immédiatement.' },
  { method: 'POST', path: '/catalog/sync', desc: 'Publier des fiches déjà au format Zifek (site vérifié requis).' },
  { method: 'GET', path: '/catalog?api_key=…', desc: 'Relire votre catalogue tel que Zifek le voit.' },
  { method: 'POST', path: '/catalog/clear', desc: 'Désactiver tout votre catalogue.' },
  { method: 'GET', path: '/connectors?api_key=…', desc: 'Vos connexions enregistrées et les derniers imports.' },
  { method: 'POST', path: '/connectors/save', desc: 'Enregistrer une connexion par lecture (adresse JSON de votre catalogue).' },
  { method: 'POST', path: '/connectors/sync', desc: 'Lancer une lecture immédiate de cette connexion.' },
  { method: 'GET', path: '/events?api_key=…&ack=1', desc: 'Récupérer les commandes, réservations, visites et mots-clés.' },
  { method: 'POST', path: '/events', desc: 'Envoyer un événement (statut, annulation demandée par le client…).' },
  { method: 'GET', path: '/search?q=mot-clé', desc: 'Tester ce que la recherche IA renvoie pour vous.' },
  { method: 'POST', path: '/mcp', desc: 'Serveur MCP (JSON-RPC) : tools/list, tools/call.' },
];

export default function TechnicalTab() {
  const { site, reload } = useReferencementSite();
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [webhook, setWebhook] = useState('');
  const [savedWebhook, setSavedWebhook] = useState(false);
  const [error, setError] = useState('');

  if (!site) return null;

  const apiKey = site.api_key || '';
  const masked = apiKey ? `${apiKey.slice(0, 8)}••••••••${apiKey.slice(-4)}` : '—';

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      setCopied('');
    }
  };

  const rotate = async () => {
    setBusy(true);
    setError('');
    try {
      await regenerateApiKey(site.id);
      await reload();
      setShowKey(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Régénération impossible.');
    } finally {
      setBusy(false);
    }
  };

  const saveWebhook = async () => {
    setBusy(true);
    setError('');
    try {
      await updateSite(site.id, { webhook_url: webhook.trim() });
      await reload();
      setSavedWebhook(true);
      setTimeout(() => setSavedWebhook(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        zifek: {
          type: 'http',
          url: `${REFERENCEMENT_API_BASE}/mcp`,
          headers: { 'x-zifek-api-key': apiKey || 'VOTRE_CLE_API' },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="space-y-5">
      {/* Clé API */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-foreground-950">Clé API de votre site</h3>
        <p className="text-xs text-foreground-600 mt-1">
          Cette clé identifie votre site. Ne la partagez pas publiquement : elle permet de publier
          votre catalogue et de lire vos événements.
        </p>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <div className="flex-1 min-w-0 h-11 px-3 box-border rounded-md border border-background-200/70 bg-background-100 flex items-center font-mono text-xs text-foreground-800 overflow-hidden">
            <span className="truncate">{showKey ? apiKey : masked}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="h-11 w-11 box-border rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer flex items-center justify-center"
              aria-label={showKey ? 'Masquer la clé' : 'Afficher la clé'}
            >
              <i className={showKey ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
            </button>
            <button
              type="button"
              onClick={() => copy(apiKey, 'key')}
              className="h-11 px-4 box-border rounded-md border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
            >
              {copied === 'key' ? 'Copié' : 'Copier'}
            </button>
            <button
              type="button"
              onClick={rotate}
              disabled={busy}
              className="h-11 px-4 box-border rounded-md bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Régénérer
            </button>
          </div>
        </div>
        {error && <p className="text-xs text-red-700 mt-2">{error}</p>}
      </div>

      {/* Endpoint */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-foreground-950">Point d’entrée API</h3>
        <div className="mt-2 flex flex-col sm:flex-row gap-2">
          <code className="flex-1 min-w-0 h-11 px-3 box-border rounded-md bg-background-100 border border-background-200/70 flex items-center font-mono text-[11px] text-foreground-800 overflow-x-auto">
            {REFERENCEMENT_API_BASE}
          </code>
          <button
            type="button"
            onClick={() => copy(REFERENCEMENT_API_BASE, 'base')}
            className="h-11 px-4 box-border rounded-md border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
          >
            {copied === 'base' ? 'Copié' : 'Copier'}
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-foreground-500">
                <th className="py-2 pr-3 font-medium">Méthode</th>
                <th className="py-2 pr-3 font-medium">Route</th>
                <th className="py-2 font-medium">Rôle</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((endpoint) => (
                <tr key={endpoint.path} className="border-t border-background-200/60">
                  <td className="py-2 pr-3">
                    <span className="inline-flex px-1.5 py-0.5 rounded bg-background-100 text-foreground-700 font-mono text-[10px]">
                      {endpoint.method}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-foreground-800 whitespace-nowrap">{endpoint.path}</td>
                  <td className="py-2 text-foreground-600">{endpoint.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exemple de publication */}
      <div className="bg-background-950/95 text-background-50 rounded-lg p-5 overflow-hidden">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold">Publier une fiche (exemple)</h3>
          <button
            type="button"
            onClick={() =>
              copy(
                `curl -X POST "${REFERENCEMENT_API_BASE}/catalog/sync" \\
  -H "Content-Type: application/json" \\
  -d '{"api_key":"${apiKey}","items":[{"external_id":"SKU-1","kind":"product","title":"Robe rouge","description":"Coton bio","price":250,"currency":"MAD","stock":12,"image":"https://…/robe.jpg","category":"Mode","keywords":"robe rouge coton","url":"https://votre-site.com/p/1"}]}'`,
                'curl',
              )
            }
            className="text-[11px] px-2 py-1 rounded border border-background-50/30 hover:bg-background-50/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied === 'curl' ? 'Copié' : 'Copier'}
          </button>
        </div>
        <pre className="text-[11px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words">
{`POST ${REFERENCEMENT_API_BASE}/catalog/sync

{
  "api_key": "${apiKey || 'VOTRE_CLE_API'}",
  "items": [{
    "external_id": "SKU-1",
    "kind": "product",            // product | service | reservation
    "title": "Robe rouge",
    "description": "Coton bio",
    "details": { "tailles": ["S", "M"] },
    "price": 250,
    "currency": "MAD",
    "stock": 12,
    "image": "https://…/robe.jpg",
    "images": ["https://…/1.jpg"],
    "video": null,
    "file_url": null,
    "category": "Mode",
    "keywords": "robe rouge coton",
    "url": "https://votre-site.com/p/1",
    "city": "Casablanca"
  }]
}`}
        </pre>
      </div>

      {/* Webhook */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-foreground-950">Webhook (optionnel)</h3>
        <p className="text-xs text-foreground-600 mt-1">
          Zifek peut pousser chaque événement vers cette adresse. Sans webhook, utilisez
          <code className="mx-1 font-mono text-[11px]">GET /events</code> pour les récupérer.
        </p>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            value={webhook || site.webhook_url || ''}
            onChange={(e) => setWebhook(e.target.value)}
            placeholder="https://votre-site.com/api/zifek/events"
            className="flex-1 min-w-0 h-11 px-3 box-border rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
          />
          <button
            type="button"
            onClick={saveWebhook}
            disabled={busy}
            className="h-11 px-5 box-border rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60"
          >
            {savedWebhook ? 'Enregistré' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {/* MCP */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground-950">Connexion MCP</h3>
          <button
            type="button"
            onClick={() => copy(mcpConfig, 'mcp')}
            className="text-[11px] px-2 py-1 rounded border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied === 'mcp' ? 'Copié' : 'Copier la configuration'}
          </button>
        </div>
        <p className="text-xs text-foreground-600 mt-1">
          Outils exposés : <code className="font-mono text-[11px]">search_referenced_items</code>,
          <code className="mx-1 font-mono text-[11px]">push_catalog</code>,
          <code className="font-mono text-[11px]">pull_events</code>.
        </p>
        <pre className="mt-3 p-3 rounded-md bg-background-100 border border-background-200/70 text-[11px] text-foreground-800 overflow-x-auto">
{mcpConfig}
        </pre>
        <p className="text-[11px] text-foreground-500 mt-2">
          Outils ajoutés pour les structures différentes :
          <code className="mx-1 font-mono text-[11px]">describe_catalog_schema</code>,
          <code className="mx-1 font-mono text-[11px]">ingest_partner_items</code>,
          <code className="mx-1 font-mono text-[11px]">get_partner_portfolio</code> et
          <code className="font-mono text-[11px]">list_partner_availability</code>.
        </p>
      </div>

      {/* Schéma SQL */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-foreground-950">Tables à créer de votre côté</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Schéma prêt à exécuter sur votre base pour recevoir clients, commandes, réservations, visites et mots-clés.
            </p>
            <Link
              to="/referencement/api"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800 mt-2"
            >
              Version MySQL ou SQLite, et fichiers prêts à copier
              <i className="ri-arrow-right-line"></i>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copy(PARTNER_SQL, 'sql')}
              className="text-[11px] px-2.5 py-1.5 rounded-md border border-background-200/70 text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied === 'sql' ? 'Copié' : 'Copier le SQL'}
            </button>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([PARTNER_SQL], { type: 'text/sql;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'zifek-partenaire-schema.sql';
                link.click();
                URL.revokeObjectURL(url);
              }}
              className="text-[11px] px-2.5 py-1.5 rounded-md bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Télécharger .sql
            </button>
          </div>
        </div>
        <pre className="mt-3 p-3 rounded-md bg-background-100 border border-background-200/70 text-[10px] leading-relaxed text-foreground-700 overflow-x-auto max-h-72">
{PARTNER_SQL}
        </pre>
      </div>
    </div>
  );
}