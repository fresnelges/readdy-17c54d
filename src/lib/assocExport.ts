// ─────────────────────────────────────────────────────────────
// ZIFEK — Exports PDF de l'espace Association
//
// Les rapports ne peuvent pas être produits côté serveur (application
// uniquement navigateur) : on génère donc un document mis en page dans un
// nouvel onglet, puis on ouvre l'impression du navigateur. L'utilisateur
// obtient un vrai PDF via « Enregistrer au format PDF ».
// ─────────────────────────────────────────────────────────────

export interface AssocExportMeta {
  orgName: string;
  currency: string;
  userName?: string | null;
}

export interface AssocFinanceRow {
  kind?: string | null;
  label?: string | null;
  amount?: number | null;
  entry_date?: string | null;
  receipt_url?: string | null;
  validated?: boolean | null;
  note?: string | null;
}

export interface AssocMeetingRow {
  title?: string | null;
  meeting_type?: string | null;
  /** Date de la réunion (colonne `scheduled_at` en base). */
  scheduled_at?: string | null;
  meeting_date?: string | null;
  location?: string | null;
  agenda?: string | null;
  minutes?: string | null;
  status?: string | null;
}

const KIND_LABELS: Record<string, string> = {
  cotisation: 'Cotisation',
  contribution: 'Contribution',
  subvention: 'Subvention',
  depense: 'Dépense',
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(value: unknown, currency: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency}`;
}

function formatDate(value: unknown): string {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Feuille de style commune aux documents imprimés. */
const DOC_CSS = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 36px 48px;
    font-family: "Inter", "Helvetica Neue", Arial, sans-serif;
    color: #1f2937;
    background: #ffffff;
    font-size: 12px;
    line-height: 1.55;
  }
  header.doc-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    border-bottom: 2px solid #b45309;
    padding-bottom: 14px;
    margin-bottom: 22px;
  }
  .doc-brand { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #b45309; font-weight: 700; }
  h1 { font-size: 19px; margin: 4px 0 2px; }
  .doc-sub { font-size: 11px; color: #6b7280; }
  .doc-meta { text-align: right; font-size: 10px; color: #6b7280; }
  .kpis { display: flex; gap: 10px; margin: 0 0 22px; }
  .kpi { flex: 1; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; }
  .kpi span { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #6b7280; }
  .kpi strong { display: block; font-size: 15px; margin-top: 3px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
  thead th {
    text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .06em;
    color: #6b7280; border-bottom: 1px solid #e5e7eb; padding: 7px 8px;
  }
  tbody td { padding: 7px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
  tbody tr:nth-child(even) { background: #fcfbf9; }
  .right { text-align: right; white-space: nowrap; }
  .amount-in { color: #15803d; font-weight: 600; }
  .amount-out { color: #b91c1c; font-weight: 600; }
  .minutes { border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px; page-break-inside: avoid; }
  .minutes h2 { font-size: 13px; margin: 0 0 4px; }
  .minutes .sub { font-size: 10px; color: #6b7280; margin-bottom: 8px; }
  .minutes p { white-space: pre-line; margin: 0; }
  footer.doc-foot { margin-top: 26px; border-top: 1px solid #e5e7eb; padding-top: 10px; font-size: 9px; color: #9ca3af; }
  @media print { body { padding: 12mm 14mm; } }
`;

/** Ouvre un document prêt à être imprimé / enregistré en PDF. */
function openPrintable(title: string, bodyHtml: string): void {
  const win = window.open('', '_blank');
  if (!win) {
    // Popup bloquée : on prévient l'utilisateur sans casser la page.
    // eslint-disable-next-line no-alert
    window.alert("Votre navigateur a bloqué l'ouverture du document. Autorisez les fenêtres pop-up pour exporter en PDF.");
    return;
  }
  win.document.open();
  win.document.write(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>${DOC_CSS}</style>
</head>
<body>${bodyHtml}
<script>
  window.onload = function () { window.focus(); setTimeout(function () { window.print(); }, 250); };
</script>
</body>
</html>`);
  win.document.close();
}

function headHtml(title: string, subtitle: string, meta: AssocExportMeta): string {
  const now = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<header class="doc-head">
    <div>
      <div class="doc-brand">Zifek · Espace association</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="doc-sub">${escapeHtml(subtitle)}</div>
    </div>
    <div class="doc-meta">
      ${escapeHtml(meta.orgName || 'Mon association')}<br />
      Édité le ${escapeHtml(now)}${meta.userName ? `<br />par ${escapeHtml(meta.userName)}` : ''}
    </div>
  </header>`;
}

function footHtml(): string {
  return `<footer class="doc-foot">Document généré automatiquement depuis l'espace de gestion de l'association. Les montants sont exprimés dans la devise du compte.</footer>`;
}

/** Rapport financier : recettes, dépenses, solde et détail des écritures. */
export function exportAssocFinanceReport(rows: AssocFinanceRow[], meta: AssocExportMeta): void {
  const income = rows
    .filter((r) => ['cotisation', 'contribution', 'subvention'].includes(String(r.kind)))
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const expense = rows
    .filter((r) => String(r.kind) === 'depense')
    .reduce((s, r) => s + Number(r.amount || 0), 0);
  const balance = income - expense;

  const body = rows
    .map((r) => {
      const isExpense = String(r.kind) === 'depense';
      return `<tr>
        <td>${escapeHtml(formatDate(r.entry_date))}</td>
        <td>${escapeHtml(KIND_LABELS[String(r.kind)] || r.kind || '—')}</td>
        <td>${escapeHtml(r.label || r.note || '—')}</td>
        <td>${r.validated ? 'Validé' : 'En attente'}</td>
        <td class="right ${isExpense ? 'amount-out' : 'amount-in'}">${isExpense ? '−' : '+'}${escapeHtml(money(r.amount, meta.currency))}</td>
      </tr>`;
    })
    .join('');

  const bodyHtml = `${headHtml(
    'Rapport financier',
    'Cotisations, contributions, subventions et dépenses',
    meta,
  )}
  <div class="kpis">
    <div class="kpi"><span>Recettes</span><strong>${escapeHtml(money(income, meta.currency))}</strong></div>
    <div class="kpi"><span>Dépenses</span><strong>${escapeHtml(money(expense, meta.currency))}</strong></div>
    <div class="kpi"><span>Solde de trésorerie</span><strong>${escapeHtml(money(balance, meta.currency))}</strong></div>
  </div>
  <table>
    <thead>
      <tr><th>Date</th><th>Nature</th><th>Libellé</th><th>État</th><th class="right">Montant</th></tr>
    </thead>
    <tbody>${body || '<tr><td colspan="5">Aucune écriture enregistrée.</td></tr>'}</tbody>
  </table>
  ${footHtml()}`;

  openPrintable('Rapport financier', bodyHtml);
}

/** Procès-verbaux : ordre du jour et compte rendu de chaque réunion. */
export function exportAssocMinutes(rows: AssocMeetingRow[], meta: AssocExportMeta): void {
  const blocks = rows
    .map((r) => {
      const date = formatDate(r.meeting_date || r.scheduled_at);
      const place = r.location ? ` · ${escapeHtml(r.location)}` : '';
      const agenda = r.agenda
        ? `<p><strong>Ordre du jour</strong><br />${escapeHtml(r.agenda)}</p>`
        : '';
      const minutes = r.minutes
        ? `<p><strong>Compte rendu</strong><br />${escapeHtml(r.minutes)}</p>`
        : '<p><em>Compte rendu non encore saisi.</em></p>';
      return `<section class="minutes">
        <h2>${escapeHtml(r.title || 'Réunion')}</h2>
        <div class="sub">${escapeHtml(String(r.meeting_type || 'Réunion'))} · ${escapeHtml(date)}${place} · ${escapeHtml(r.status || '—')}</div>
        ${agenda}
        ${minutes}
      </section>`;
    })
    .join('');

  const bodyHtml = `${headHtml(
    'Procès-verbaux des réunions',
    'Assemblées générales, réunions de bureau et de commissions',
    meta,
  )}
  ${blocks || '<p>Aucune réunion enregistrée.</p>'}
  ${footHtml()}`;

  openPrintable('Procès-verbaux', bodyHtml);
}