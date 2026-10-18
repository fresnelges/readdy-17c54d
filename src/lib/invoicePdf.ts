import { jsPDF } from 'jspdf';
import { formatDate, formatMoney, type FinanceInvoice, type FinanceInvoiceItem } from '@/lib/finance';
import type { CompanyProfile } from '@/lib/companyProfile';

// ─────────────────────────────────────────────────────────────
// Génération PDF des factures et devis, structurée en 5 blocs :
// en-tête vendeur · client · références · lignes · totaux & paiement
// ─────────────────────────────────────────────────────────────

export function buildInvoicePdf(
  invoice: FinanceInvoice,
  items: FinanceInvoiceItem[],
  profile: CompanyProfile,
): jsPDF {
  const isQuote = invoice.doc_type === 'quote';
  const cur = invoice.currency || 'MAD';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  let y = 48;

  // ── Bloc 1 : en-tête vendeur ──────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(profile.company_name || 'Mon entreprise', M, y);
  y += 15;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  const legal: string[] = [];
  if (profile.legal_form) legal.push(profile.legal_form);
  if (profile.address) legal.push(profile.address);
  const cityLine = [profile.postal_code, profile.city].filter(Boolean).join(' ');
  if (cityLine) legal.push(cityLine);
  if (profile.country) legal.push(profile.country);
  if (profile.phone) legal.push(`Tél : ${profile.phone}`);
  if (profile.email) legal.push(profile.email);
  legal.forEach((line) => { doc.text(String(line), M, y); y += 10.5; });

  const ids: string[] = [];
  if (profile.ice) ids.push(`ICE : ${profile.ice}`);
  if (profile.if_number) ids.push(`IF : ${profile.if_number}`);
  if (profile.rc_number) ids.push(`RC : ${profile.rc_number}`);
  if (profile.tp_number) ids.push(`TP : ${profile.tp_number}`);
  ids.forEach((line) => { doc.text(String(line), M, y); y += 10.5; });

  // Titre + références (bloc 3 côté droit)
  doc.setTextColor(0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(isQuote ? 'DEVIS' : 'FACTURE', W - M, 48, { align: 'right' });
  doc.setFontSize(10);
  doc.text(`N° ${invoice.number}`, W - M, 66, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  let ry = 80;
  doc.text(`Date d'émission : ${formatDate(invoice.issue_date)}`, W - M, ry, { align: 'right' }); ry += 10.5;
  if (invoice.sale_date) { doc.text(`Date de la vente : ${formatDate(invoice.sale_date)}`, W - M, ry, { align: 'right' }); ry += 10.5; }
  if (invoice.due_date) {
    doc.text(`${isQuote ? 'Validité' : 'Échéance'} : ${formatDate(invoice.due_date)}`, W - M, ry, { align: 'right' }); ry += 10.5;
  }
  if (invoice.reference) { doc.text(`Réf. : ${invoice.reference}`, W - M, ry, { align: 'right' }); ry += 10.5; }

  y = Math.max(y, ry) + 10;

  // ── Bloc 2 : client ───────────────────────────────────────
  const clientLines: string[] = [];
  if (invoice.customer_name) clientLines.push(invoice.customer_name);
  if (invoice.customer_address) clientLines.push(invoice.customer_address);
  if (invoice.customer_phone) clientLines.push(`Tél : ${invoice.customer_phone}`);
  if (invoice.customer_email) clientLines.push(invoice.customer_email);
  if (invoice.customer_ice) clientLines.push(`ICE client : ${invoice.customer_ice}`);

  const clientH = 20 + clientLines.length * 10.5;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 228);
  doc.roundedRect(M, y, W - M * 2, clientH, 4, 4, 'FD');
  doc.setTextColor(90);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.text(isQuote ? 'CLIENT / PROSPECT' : 'FACTURÉ À', M + 10, y + 12);
  doc.setTextColor(20);
  doc.setFontSize(9);
  let cy = y + 24;
  clientLines.forEach((line) => { doc.text(String(line), M + 10, cy); cy += 10.5; });
  y += clientH + 16;

  doc.setTextColor(0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setFillColor(245, 245, 245);
  doc.rect(M, y - 11, W - M * 2, 16, 'F');
  const cDesc = M + 6;
  const cQty = W - 300;
  const cPu = W - 220;
  const cRem = W - 145;
  const cTot = W - M - 6;
  doc.text('Désignation', cDesc, y);
  doc.text('Qté', cQty, y, { align: 'right' });
  doc.text('P.U. HT', cPu, y, { align: 'right' });
  doc.text('Remise', cRem, y, { align: 'right' });
  doc.text('Total HT', cTot, y, { align: 'right' });
  y += 16;

  // ── Bloc 4 : détail des biens & services ──────────────────
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  items.forEach((it) => {
    if (y > H - 180) { doc.addPage(); y = 60; }
    const net = Math.max(0, (Number(it.quantity) || 0) * (Number(it.unit_price) || 0) - (Number(it.discount) || 0));
    const desc = doc.splitTextToSize(it.description || '', 220)[0] || '';
    doc.text(desc, cDesc, y);
    doc.text(String(it.quantity), cQty, y, { align: 'right' });
    doc.text(formatMoney(Number(it.unit_price), cur), cPu, y, { align: 'right' });
    doc.text(Number(it.discount) > 0 ? formatMoney(Number(it.discount), cur) : '—', cRem, y, { align: 'right' });
    doc.text(formatMoney(net, cur), cTot, y, { align: 'right' });
    y += 14;
  });

  doc.setDrawColor(235, 235, 235);
  doc.line(M, y, W - M, y);
  y += 18;

  // ── Bloc 5 : totaux & modalités de paiement ───────────────
  if (y > H - 190) { doc.addPage(); y = 60; }
  const labelX = W - 240;
  const valueX = W - M - 6;
  doc.setFontSize(9);
  const rows: [string, number][] = [['Total HT', Number(invoice.subtotal)]];
  if (Number(invoice.discount) > 0) rows.push(['Remise globale', -Number(invoice.discount)]);
  rows.push([
    Number(invoice.tax_rate) > 0 ? `TVA ${invoice.tax_rate} %` : 'TVA (exonéré)',
    Number(invoice.tax_amount),
  ]);
  rows.forEach(([label, value]) => {
    doc.text(label, labelX, y);
    doc.text(formatMoney(value, cur), valueX, y, { align: 'right' });
    y += 13;
  });
  doc.setDrawColor(200, 200, 200);
  doc.line(labelX, y - 6, valueX, y - 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(isQuote ? 'TOTAL DEVIS TTC' : 'TOTAL TTC', labelX, y + 6);
  doc.text(formatMoney(Number(invoice.total), cur), valueX, y + 6, { align: 'right' });
  y += 30;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  if (invoice.payment_terms) { doc.text(`Conditions de paiement : ${invoice.payment_terms}`, M, y); y += 11; }
  if (invoice.payment_method) { doc.text(`Mode de paiement : ${invoice.payment_method}`, M, y); y += 11; }
  if (profile.bank_name || profile.rib) {
    doc.text(`Banque : ${profile.bank_name || '—'}${profile.rib ? ` — RIB : ${profile.rib}` : ''}`, M, y);
    y += 11;
  }
  if (invoice.notes) {
    const notes = doc.splitTextToSize(`Notes : ${invoice.notes}`, W - M * 2);
    doc.text(notes, M, y);
    y += notes.length * 10.5 + 4;
  }
  const mentions = invoice.legal_mentions || profile.legal_mentions;
  if (mentions) {
    const m = doc.splitTextToSize(mentions, W - M * 2);
    doc.text(m, M, y);
  }

  if (profile.invoice_footer) {
    doc.setFontSize(7.5);
    doc.setTextColor(140);
    doc.text(profile.invoice_footer, W / 2, H - 32, { align: 'center' });
  }

  return doc;
}

export function downloadInvoicePdf(
  invoice: FinanceInvoice,
  items: FinanceInvoiceItem[],
  profile: CompanyProfile,
): void {
  buildInvoicePdf(invoice, items, profile).save(`${invoice.number}.pdf`);
}