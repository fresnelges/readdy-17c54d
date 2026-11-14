import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { periodLabel } from '@/lib/assocContributions';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Reçu de cotisation
//
// • Génère un reçu PDF propre (une page A4) à partir des données du membre.
// • Permet de le télécharger, ou de l'envoyer au membre par e-mail
//   (fonction serveur « send-cotisation-receipt », via Resend).
// ─────────────────────────────────────────────────────────────

export interface CotisationReceiptData {
  orgName: string;
  orgOwnerName?: string | null;
  memberName: string;
  memberEmail?: string | null;
  period: string; // AAAA-MM
  amount: number;
  currency: string;
  paid: boolean;
  receiptNumber: string;
}

function formatAmount(amount: number, currency: string): string {
  return `${Number(amount || 0).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function formatToday(): string {
  return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Construit le PDF du reçu de cotisation. */
export function buildCotisationReceiptPdf(data: CotisationReceiptData): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 18;

  // Bandeau d'en-tête
  doc.setFillColor(180, 83, 9);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('ZIFEK', margin, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Espace association · Reçu de cotisation', margin, 19);

  doc.setTextColor(31, 41, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('REÇU DE COTISATION', margin, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  doc.text(`N° ${data.receiptNumber}`, pageWidth - margin, 38, { align: 'right' });
  doc.text(`Délivré le ${formatToday()}`, pageWidth - margin, 43, { align: 'right' });

  // Bloc association / membre
  let y = 54;
  doc.setDrawColor(229, 231, 235);
  doc.setFillColor(250, 249, 247);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 26, 3, 3, 'FD');
  doc.setTextColor(107, 114, 128);
  doc.setFontSize(8);
  doc.text('ASSOCIATION', margin + 6, y + 8);
  doc.text('MEMBRE', pageWidth / 2 + 4, y + 8);
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(doc.splitTextToSize(data.orgName || 'Mon association', pageWidth / 2 - margin - 12), margin + 6, y + 16);
  doc.text(
    doc.splitTextToSize(data.memberName || 'Membre', pageWidth / 2 - margin - 12),
    pageWidth / 2 + 4,
    y + 16,
  );
  if (data.memberEmail) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(data.memberEmail, pageWidth / 2 + 4, y + 22);
  }

  // Détail
  y += 38;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(55, 65, 81);
  const rows: Array<[string, string]> = [
    ['Période de cotisation', periodLabel(data.period)],
    ['Montant réglé', formatAmount(data.amount, data.currency)],
    ['Statut du règlement', data.paid ? 'Reçue — à jour' : 'En attente de règlement'],
    ['Mode de suivi', 'Cotisation mensuelle'],
  ];
  rows.forEach(([label, value], index) => {
    const rowY = y + index * 11;
    if (index % 2 === 0) {
      doc.setFillColor(250, 250, 249);
      doc.rect(margin, rowY - 6.5, pageWidth - margin * 2, 11, 'F');
    }
    doc.setTextColor(107, 114, 128);
    doc.setFontSize(9.5);
    doc.text(label, margin + 5, rowY);
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.text(value, pageWidth - margin - 5, rowY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
  });

  // Total
  y += rows.length * 11 + 12;
  doc.setFillColor(180, 83, 9);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 20, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('TOTAL DE LA COTISATION', margin + 6, y + 12.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(formatAmount(data.amount, data.currency), pageWidth - margin - 6, y + 13, { align: 'right' });

  // Mention + signature
  y += 32;
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const mention = data.paid
    ? 'Ce reçu atteste du règlement de la cotisation indiquée ci-dessus.'
    : 'Ce document récapitule une cotisation encore en attente de règlement.';
  doc.text(mention, margin, y);

  doc.setDrawColor(209, 213, 219);
  doc.roundedRect(pageWidth - margin - 62, y + 12, 62, 26, 2, 2, 'S');
  doc.setFontSize(8);
  doc.text('Le responsable / trésorier', pageWidth - margin - 31, y + 19, { align: 'center' });
  if (data.orgOwnerName) {
    doc.setFontSize(9);
    doc.setTextColor(55, 65, 81);
    doc.text(data.orgOwnerName, pageWidth - margin - 31, y + 28, { align: 'center' });
  }

  doc.setTextColor(156, 163, 175);
  doc.setFontSize(8);
  doc.text(
    'Document généré par ZIFEK — reçu téléchargeable et conservable par le membre.',
    margin,
    doc.internal.pageSize.getHeight() - 14,
  );

  return doc;
}

/** Nom de fichier lisible sans caractères interdits. */
export function receiptFileName(data: CotisationReceiptData): string {
  const safe = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();
  return `recu-cotisation-${safe(data.memberName || 'membre')}-${data.period}.pdf`;
}

/** Télécharge le reçu PDF sur l'appareil. */
export function downloadCotisationReceipt(data: CotisationReceiptData): void {
  const doc = buildCotisationReceiptPdf(data);
  doc.save(receiptFileName(data));
}

export interface ReceiptEmailResult {
  sent: boolean;
  message: string;
}

/**
 * Envoie le reçu PDF au membre par e-mail.
 * Le PDF est généré ici puis transmis à la fonction serveur qui l'envoie.
 */
export async function emailCotisationReceipt(data: CotisationReceiptData): Promise<ReceiptEmailResult> {
  if (!data.memberEmail) {
    return { sent: false, message: "Ce membre n'a pas d'adresse e-mail enregistrée." };
  }
  const doc = buildCotisationReceiptPdf(data);
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';
  if (!base64) return { sent: false, message: 'Impossible de générer le reçu PDF.' };

  try {
    const { data: result, error } = await supabase.functions.invoke('send-cotisation-receipt', {
      body: {
        to: data.memberEmail,
        memberName: data.memberName,
        orgName: data.orgName,
        period: periodLabel(data.period),
        amount: formatAmount(data.amount, data.currency),
        paid: data.paid,
        receiptNumber: data.receiptNumber,
        fileName: receiptFileName(data),
        pdfBase64: base64,
      },
    });
    if (error) {
      return {
        sent: false,
        message: "L'envoi de l'e-mail a échoué. Le reçu reste téléchargeable en PDF.",
      };
    }
    const payload = (result || {}) as { success?: boolean; error?: string };
    if (payload.success) return { sent: true, message: `Reçu envoyé à ${data.memberEmail}.` };
    return {
      sent: false,
      message:
        payload.error === 'email_not_configured'
          ? "L'envoi d'e-mails n'est pas encore configuré. Vous pouvez télécharger le reçu PDF."
          : "L'envoi de l'e-mail a échoué. Le reçu reste téléchargeable en PDF.",
    };
  } catch {
    return { sent: false, message: "L'envoi de l'e-mail a échoué. Le reçu reste téléchargeable en PDF." };
  }
}