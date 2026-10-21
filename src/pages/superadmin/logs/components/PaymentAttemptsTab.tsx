import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { downloadCSV } from '@/lib/csv';
import type { PaymentAttemptRow } from '@/lib/paymentAttempts';

// ─────────────────────────────────────────────────────────────
// Journal des paiements — chaque tentative échouée d'un fournisseur
// (FeexPay en priorité) avec montant, opérateur, statut HTTP et réponse
// brute. Sert au diagnostic : on voit exactement ce que la passerelle a
// répondu, sans avoir à reproduire le paiement.
// ─────────────────────────────────────────────────────────────

type Period = '24h' | '7d' | '30d' | 'all';

const PERIOD_LABELS: Record<Period, string> = {
  '24h': '24 heures',
  '7d': '7 jours',
  '30d': '30 jours',
  all: 'Tout',
};

const PROVIDER_LABELS: Record<string, string> = {
  feexpay: 'FeexPay',
  stripe: 'Stripe',
  paypal: 'PayPal',
  toss: 'Toss',
  square: 'Square',
  cmi: 'CMI',
  wave: 'Wave',
};

const FLOW_LABELS: Record<string, string> = {
  subscription: 'Abonnement',
  shop_order: 'Commande boutique',
  other: 'Autre',
};

const STATUS_STYLE: Record<string, string> = {
  failed: 'bg-red-50 text-red-600',
  declined: 'bg-amber-50 text-amber-700',
  error: 'bg-red-100 text-red-700',
};

const STATUS_LABELS: Record<string, string> = {
  failed: 'Échec',
  declined: 'Refusé',
  error: 'Erreur',
};

function sinceISO(period: Period): string | null {
  if (period === 'all') return null;
  const hours = period === '24h' ? 24 : period === '7d' ? 24 * 7 : 24 * 30;
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function relative(iso: string): string {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

function amountLabel(value: number | null, currency: string | null): string {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency || ''}`.trim();
}

function prettyEndpoint(endpoint: string | null): string {
  if (!endpoint) return '—';
  try {
    const url = new URL(endpoint);
    return `${url.pathname}`;
  } catch {
    return endpoint;
  }
}

export default function PaymentAttemptsTab() {
  const [rows, setRows] = useState<PaymentAttemptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('7d');
  const [provider, setProvider] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let query = supabase
        .from('payment_attempt_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const since = sinceISO(period);
      if (since) query = query.gte('created_at', since);
      const { data, error } = await query;
      if (error) throw error;
      setRows((data as PaymentAttemptRow[]) || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Impossible de charger le journal des paiements');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    const timer = window.setInterval(() => void fetchRows(), 60000);
    return () => window.clearInterval(timer);
  }, [fetchRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (provider !== 'all' && row.provider !== provider) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const haystack = `${row.provider} ${row.operator || ''} ${row.country || ''} ${row.error_message || ''} ${row.reference || ''} ${row.raw_response || ''} ${row.endpoint || ''} ${row.user_label || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [rows, provider, statusFilter, search]);

  const stats = useMemo(() => {
    const now = Date.now();
    const last24h = rows.filter((r) => now - new Date(r.created_at).getTime() < 86400000);
    const operators = new Map<string, number>();
    rows.forEach((r) => {
      const key = r.operator || 'inconnu';
      operators.set(key, (operators.get(key) || 0) + 1);
    });
    const topOperator = Array.from(operators.entries()).sort((a, b) => b[1] - a[1])[0];
    const xofTotal = rows
      .filter((r) => (r.gateway_currency || '').toUpperCase() === 'XOF')
      .reduce((sum, r) => sum + (Number(r.gateway_amount) || 0), 0);
    const providers = new Set(rows.map((r) => r.provider));
    return {
      total: rows.length,
      last24h: last24h.length,
      topOperator: topOperator ? `${topOperator[0]} (${topOperator[1]})` : '—',
      xofTotal,
      providers: providers.size,
    };
  }, [rows]);

  const providers = useMemo(() => Array.from(new Set(rows.map((r) => r.provider))), [rows]);

  const exportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      'Date', 'Fournisseur', 'Parcours', 'Statut', 'Montant', 'Devise',
      'Montant_envoye', 'Devise_envoyee', 'Operateur', 'Pays', 'Telephone_masque',
      'Statut_HTTP', 'Endpoint', 'Reference', 'Abonnement', 'Commande',
      'Code_erreur', 'Message_erreur', 'Reponse_brute', 'Utilisateur',
    ];
    const csvRows = filtered.map((r) => [
      new Date(r.created_at).toISOString(),
      PROVIDER_LABELS[r.provider] || r.provider,
      FLOW_LABELS[r.flow || 'other'] || r.flow || '',
      STATUS_LABELS[r.status] || r.status,
      r.amount != null ? String(r.amount) : '',
      r.currency || '',
      r.gateway_amount != null ? String(r.gateway_amount) : '',
      r.gateway_currency || '',
      r.operator || '',
      r.country || '',
      r.phone || '',
      r.http_status != null ? String(r.http_status) : '',
      r.endpoint || '',
      r.reference || '',
      r.subscription_id != null ? String(r.subscription_id) : '',
      r.order_id != null ? String(r.order_id) : '',
      r.error_code || '',
      r.error_message || '',
      r.raw_response || '',
      r.user_label || r.user_id || '',
    ]);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    downloadCSV(`zifek-paiements-echoues-${stamp}.csv`, headers, csvRows);
  };

  return (
    <div>
      <div className="mb-5 rounded-lg border border-secondary-200/70 bg-secondary-50/60 px-4 py-3 flex items-start gap-3">
        <span className="w-8 h-8 rounded-lg bg-secondary-100 text-secondary-800 flex items-center justify-center flex-shrink-0">
          <i className="ri-secure-payment-line text-sm"></i>
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground-900">Chaque échec de paiement est désormais tracé</p>
          <p className="text-[11px] text-foreground-600 mt-0.5">
            FeexPay, Mobile Money et carte incluse : montant, opérateur, statut HTTP et réponse brute du fournisseur.
            Les erreurs sont également visibles dans l’onglet « Erreurs plateforme ».
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        {[
          { icon: 'ri-error-warning-line', label: 'Échecs sur la période', value: stats.total.toLocaleString(), sub: `${stats.providers} fournisseur(s) concerné(s)`, color: 'bg-red-50 text-red-600' },
          { icon: 'ri-time-line', label: 'Dernières 24 h', value: stats.last24h.toLocaleString(), sub: 'Tentatives refusées', color: 'bg-amber-50 text-amber-700' },
          { icon: 'ri-smartphone-line', label: 'Opérateur le plus touché', value: stats.topOperator, sub: 'Nombre de refus', color: 'bg-primary-100 text-primary-700' },
          { icon: 'ri-money-dollar-circle-line', label: 'Montant concerné (XOF)', value: stats.xofTotal.toLocaleString('fr-FR'), sub: 'Somme envoyée à la passerelle', color: 'bg-accent-100 text-accent-700' },
        ].map((card) => (
          <div key={card.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <div className={`w-8 h-8 rounded-lg ${card.color} flex items-center justify-center mb-2`}>
              <i className={`${card.icon} text-sm`}></i>
            </div>
            <div className="text-lg font-bold font-heading text-foreground-950 truncate">{card.value}</div>
            <div className="text-xs text-foreground-500">{card.label}</div>
            <div className="text-[11px] text-foreground-400 mt-0.5">{card.sub}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-5">
        <div className="flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70">
          {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                period === p ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'
              }`}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70">
          {[{ key: 'all', label: 'Tous' }, ...providers.map((p) => ({ key: p, label: PROVIDER_LABELS[p] || p }))].map((f) => (
            <button
              key={f.key}
              onClick={() => setProvider(f.key)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                provider === f.key ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70">
          {[
            { key: 'all', label: 'Tout statut' },
            { key: 'failed', label: 'Échecs' },
            { key: 'declined', label: 'Refus' },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === f.key ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-0">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une erreur, un opérateur, une référence…"
            className="w-full h-9 pl-9 pr-3 rounded-full border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
        </div>

        <button
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-background-200/70 bg-background-50 text-[11px] font-medium text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
        >
          <i className="ri-file-excel-2-line"></i>
          Exporter CSV
          <span className="text-foreground-400">({filtered.length})</span>
        </button>

        <button
          onClick={() => void fetchRows()}
          className="w-9 h-9 flex items-center justify-center rounded-full border border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer flex-shrink-0"
          title="Rafraîchir"
        >
          <i className={`ri-refresh-line text-sm ${loading ? 'animate-spin' : ''}`}></i>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center justify-center py-16 border border-background-200/70 rounded-lg bg-background-50">
          <i className="ri-error-warning-line text-4xl text-red-400 mb-3"></i>
          <p className="text-sm text-foreground-600 mb-3">{loadError}</p>
          <button onClick={() => void fetchRows()} className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-medium cursor-pointer hover:bg-primary-600 transition-colors">
            Réessayer
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 border border-background-200/70 rounded-lg bg-background-50">
          <i className="ri-shield-check-line text-4xl text-accent-400 mb-3 block"></i>
          <p className="text-sm font-medium text-foreground-700">Aucun paiement échoué sur cette période</p>
          <p className="text-xs text-foreground-500 mt-1">Les prochains refus FeexPay (ou autre moyen) apparaîtront ici avec la réponse brute du fournisseur.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((row) => {
            const isOpen = expanded === row.id;
            return (
              <div key={row.id} className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden">
                <button
                  onClick={() => setExpanded(isOpen ? null : row.id)}
                  className="w-full text-left px-4 py-3 flex items-start gap-3 cursor-pointer"
                >
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${STATUS_STYLE[row.status] || 'bg-background-100 text-foreground-600'}`}>
                    <i className="ri-error-warning-line text-sm"></i>
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-700 font-medium whitespace-nowrap">
                        {PROVIDER_LABELS[row.provider] || row.provider}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary-100 text-secondary-800 font-medium whitespace-nowrap">
                        {FLOW_LABELS[row.flow || 'other'] || row.flow}
                      </span>
                      {row.operator && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 font-medium whitespace-nowrap">
                          {row.operator}
                        </span>
                      )}
                      {row.http_status != null && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-background-200/70 text-foreground-600 font-mono whitespace-nowrap">
                          HTTP {row.http_status}
                        </span>
                      )}
                      <span className="text-[10px] text-foreground-400 whitespace-nowrap">{relative(row.created_at)}</span>
                    </div>
                    <p className="text-xs text-foreground-800 break-words line-clamp-2">{row.error_message || 'Échec du paiement'}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10px] text-foreground-400">
                      <span className="font-semibold text-foreground-700">
                        {amountLabel(row.amount, row.currency)}
                        {row.gateway_amount != null && (row.gateway_currency || '').toUpperCase() !== (row.currency || '').toUpperCase() && (
                          <span className="text-foreground-400 font-normal"> → {amountLabel(row.gateway_amount, row.gateway_currency)}</span>
                        )}
                      </span>
                      {row.country && <span>pays : {row.country}</span>}
                      {row.phone && <span className="font-mono">{row.phone}</span>}
                      {row.reference && <span className="truncate max-w-[220px] font-mono">{row.reference}</span>}
                    </div>
                  </div>
                  <i className={`${isOpen ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} text-foreground-400 flex-shrink-0`}></i>
                </button>

                {isOpen && (
                  <div className="border-t border-background-200/70 bg-background-100/30 px-4 py-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Montant demandé</p>
                        <p className="text-xs text-foreground-800">{amountLabel(row.amount, row.currency)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Montant envoyé</p>
                        <p className="text-xs text-foreground-800">{amountLabel(row.gateway_amount, row.gateway_currency)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Date exacte</p>
                        <p className="text-xs text-foreground-800">{shortDate(row.created_at)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Opérateur / méthode</p>
                        <p className="text-xs text-foreground-800">{row.operator || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Utilisateur</p>
                        <p className="text-xs text-foreground-800 break-all">{row.user_label || row.user_id || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Code erreur</p>
                        <p className="text-xs text-foreground-800 font-mono">{row.error_code || '—'}</p>
                      </div>
                      <div className="md:col-span-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Endpoint appelé</p>
                        <p className="text-[11px] text-foreground-600 font-mono break-all">{row.endpoint || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Référence</p>
                        <p className="text-[11px] text-foreground-600 font-mono break-all">{row.reference || '—'}</p>
                      </div>
                    </div>

                    <div className="mb-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Réponse brute du fournisseur</p>
                      <pre className="whitespace-pre-wrap break-words rounded-md bg-background-50 border border-background-200/70 p-3 text-[11px] text-foreground-700 font-mono max-h-64 overflow-auto">
{row.raw_response || '(aucune réponse enregistrée)'}
                      </pre>
                    </div>

                    {row.request_payload && (
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-400 mb-1">Requête envoyée (sans secret)</p>
                        <pre className="whitespace-pre-wrap break-words rounded-md bg-background-50 border border-background-200/70 p-3 text-[11px] text-foreground-700 font-mono max-h-48 overflow-auto">
{JSON.stringify(row.request_payload, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}