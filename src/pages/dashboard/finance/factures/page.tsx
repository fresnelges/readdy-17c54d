import { useMemo, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';
import { useFinance } from '@/hooks/useFinance';
import { useCompanyProfile } from '@/hooks/useCompanyProfile';
import {
  INVOICE_STATUSES,
  INVOICE_STATUS_META,
  formatDate,
  formatMoney,
  type FinanceInvoice,
  type FinanceInvoiceItem,
  type InvoiceStatus,
} from '@/lib/finance';
import { buildInvoiceNumber } from '@/lib/companyProfile';
import { buildExcelDocument } from '@/lib/excelExport';
import { getOrganizationByCommerce } from '@/lib/zifekCore';
import { ensureNumberingConfig, reserveEntityNumber } from '@/lib/coreSystem';
import { emitCoreActivity } from '@/lib/coreEventHooks';
import { usePermissions } from '@/hooks/usePermissions';
import { dispatchCoreAction, newIdempotencyKey } from '@/lib/coreActionBridge';
import { useMerchantCurrency } from '@/hooks/useMerchantCurrency';
import { FinanceSection, FinanceEmpty, FinanceModal, Field, inputClass, FinanceStatCard } from '../components/FinanceUI';

const emptyItem = (): FinanceInvoiceItem => ({ description: '', quantity: 1, unit_price: 0, subtotal: 0 });

export default function FinanceFacturesPage() {
  const { user } = useAuth();
  const finance = useFinance();
  const company = useCompanyProfile();
  const { has } = usePermissions();
  const navigate = useNavigate();
  const { currency, invoices, loading, settings } = finance;
  // Devise unique du marchand (définie dans Paramètres → Profil).
  const merchantCurrency = useMerchantCurrency();

  const [modalOpen, setModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [creatingExcel, setCreatingExcel] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [discount, setDiscount] = useState('');
  const [taxRate, setTaxRate] = useState(String(settings?.default_tax_rate ?? 0));
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<FinanceInvoiceItem[]>([emptyItem()]);
  // Clé d'idempotence mémorisée le temps d'un envoi (retry-safe, spec 47).
  const idemKeyRef = useRef<string>('');

  const [defaultTax, setDefaultTax] = useState(String(settings?.default_tax_rate ?? 0));

  const filtered = statusFilter === 'all' ? invoices : invoices.filter((i) => i.status === statusFilter);

  const preview = useMemo(() => {
    const subtotal = items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0);
    const disc = parseFloat(discount) || 0;
    const rate = parseFloat(taxRate) || 0;
    const taxable = Math.max(0, subtotal - disc);
    const tax = (taxable * rate) / 100;
    return { subtotal, disc, taxable, tax, total: taxable + tax, rate };
  }, [items, discount, taxRate]);

  const counts = useMemo(() => {
    const paid = invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + i.total, 0);
    const unpaid = invoices.filter((i) => ['sent', 'partially_paid', 'overdue'].includes(i.status)).reduce((s, i) => s + Math.max(0, i.total - i.amount_paid), 0);
    return { paid, unpaid };
  }, [invoices]);

  const updateItem = (idx: number, patch: Partial<FinanceInvoiceItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const openCreate = () => {
    idemKeyRef.current = '';
    setCustomerName(''); setCustomerPhone(''); setCustomerEmail('');
    setIssueDate(new Date().toISOString().slice(0, 10)); setDueDate('');
    setDiscount(''); setTaxRate(String(settings?.default_tax_rate ?? 0)); setNotes('');
    setItems([emptyItem()]);
    setModalOpen(true);
  };

  const submit = async () => {
    if (!customerName.trim()) { setMsg('Nom du client requis'); return; }
    const validItems = items.filter((it) => it.description.trim());
    if (validItems.length === 0) { setMsg('Ajoutez au moins une ligne'); return; }
    setBusy(true);
    try {
      // Numérotation centrale (socle) : FAC-2026-00001 configurable par l'entreprise.
      // Repli sur l'ancien compteur du profil entreprise si le socle est indisponible.
      let number: string;
      try {
        const org = user ? await getOrganizationByCommerce(getCommerceId(user)) : null;
        if (org) {
          await ensureNumberingConfig({
            tenantId: org.tenant_id,
            organizationId: org.id,
            entityType: 'invoice',
            prefix: settings?.invoice_prefix || 'FAC',
            padding: 5,
            useYear: true,
          });
          number = (await reserveEntityNumber(org.id, 'invoice')) || (await company.reserveInvoiceNumber(buildInvoiceNumber)).number;
        } else {
          number = (await company.reserveInvoiceNumber(buildInvoiceNumber)).number;
        }
      } catch {
        number = (await company.reserveInvoiceNumber(buildInvoiceNumber)).number;
      }
      // ── Action Layer (46) : création de facture idempotente (47). ──
      if (!idemKeyRef.current) idemKeyRef.current = newIdempotencyKey('invoice');

      const actionResult = await dispatchCoreAction({
        commerceId: getCommerceId(user),
        actionKey: 'create_invoice',
        entityType: 'invoice',
        permission: 'finance.write',
        canAccess: has,
        idempotencyKey: idemKeyRef.current,
        idempotencyScope: 'invoices',
        source: 'finance',
        actorUserId: user?.id ?? null,
        actorName: user?.name ?? null,
        parameters: { number, customer: customerName.trim(), total: preview.total },
        execute: async () => {
          const created = await finance.createInvoice({
            number,
            customer_name: customerName.trim(),
            customer_phone: customerPhone || null,
            customer_email: customerEmail || null,
            issue_date: issueDate,
            due_date: dueDate || null,
            discount: parseFloat(discount) || 0,
            tax_rate: parseFloat(taxRate) || 0,
            notes: notes || null,
            items: validItems,
          });
          await emitCoreActivity({
            commerceId: getCommerceId(user),
            eventKey: 'invoice.created',
            entityType: 'invoice',
            entityId: created.id,
            title: `Facture ${created.number} créée`,
            description: `${customerName.trim()} · ${formatMoney(created.total, created.currency || currency)}`,
            amount: created.total,
            currency: created.currency || currency,
            payload: { number: created.number, customer: customerName.trim() },
            actorName: user?.name ?? null,
            actorUserId: user?.id ?? null,
            source: 'finance',
          });
          return { entityId: created.id, result: { invoice_id: created.id, number: created.number } };
        },
      });

      if (!actionResult.ok) {
        throw new Error(actionResult.error || 'Échec de la création de la facture.');
      }
      idemKeyRef.current = '';
      setModalOpen(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erreur');
    } finally { setBusy(false); }
  };

  const handleOpenInExcel = async () => {
    if (!user || filtered.length === 0) return;
    setCreatingExcel(true);
    try {
      const headers = ['N°', 'Client', 'Téléphone', 'Email', 'Émission', 'Échéance', 'Sous-total', 'Remise', 'TVA %', 'Total', 'Payé', 'Statut'];
      const rows = filtered.map((inv) => [
        inv.number || '',
        inv.customer_name || '',
        inv.customer_phone || '',
        inv.customer_email || '',
        formatDate(inv.issue_date),
        inv.due_date ? formatDate(inv.due_date) : '',
        String(Number(inv.subtotal)),
        String(Number(inv.discount)),
        String(Number(inv.tax_rate)),
        String(Number(inv.total)),
        String(Number(inv.amount_paid)),
        INVOICE_STATUS_META[inv.status]?.label || inv.status,
      ]);
      await buildExcelDocument(
        user.id,
        `Factures ${new Date().toISOString().slice(0, 10)}`,
        headers,
        rows,
        { sheetName: 'Factures' },
      );
      navigate('/dashboard/file-manager');
    } catch {
      /* erreur déjà gérée côté documents */
    } finally {
      setCreatingExcel(false);
    }
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      await finance.saveSettings({ invoice_prefix: settings?.invoice_prefix || 'FAC', default_tax_rate: parseFloat(defaultTax) || 0, currency: merchantCurrency });
      setSettingsOpen(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erreur');
    } finally { setBusy(false); }
  };

  const exportInvoicePdf = async (inv: FinanceInvoice) => {
    try {
      const { data: rows } = await supabase.from('finance_invoice_items').select('*').eq('invoice_id', inv.id);
      const items = (rows || []) as FinanceInvoiceItem[];
      const p = company.profile;
      const cur = inv.currency || currency;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const W = doc.internal.pageSize.getWidth();
      let y = 54;

      doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
      doc.text(p.company_name || 'Mon entreprise', 40, y);
      doc.setFontSize(16); doc.setTextColor(190, 60, 40);
      doc.text('FACTURE', W - 40, y, { align: 'right' });
      doc.setTextColor(0);
      y += 18;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110);
      const infoLines = [
        p.address, [p.postal_code, p.city].filter(Boolean).join(' '), p.country,
        p.phone ? `Tél : ${p.phone}` : '', p.email,
        p.ice ? `ICE : ${p.ice}` : '', p.if_number ? `IF : ${p.if_number}` : '',
        p.rc_number ? `RC : ${p.rc_number}` : '', p.tp_number ? `TP : ${p.tp_number}` : '',
      ].filter(Boolean);
      infoLines.forEach((line) => { doc.text(String(line), 40, y); y += 11; });
      doc.setTextColor(0);

      let ry = 72;
      doc.setFontSize(10); doc.setFont('helvetica', 'bold');
      doc.text(`N° ${inv.number}`, W - 40, ry, { align: 'right' }); ry += 13;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(`Date : ${formatDate(inv.issue_date)}`, W - 40, ry, { align: 'right' }); ry += 11;
      if (inv.due_date) { doc.text(`Échéance : ${formatDate(inv.due_date)}`, W - 40, ry, { align: 'right' }); ry += 11; }
      if (inv.customer_name) { doc.text(`Client : ${inv.customer_name}`, W - 40, ry, { align: 'right' }); ry += 11; }

      y = Math.max(y, ry) + 20;
      const colX = [40, W - 200, W - 120, W - 40];
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
      doc.setFillColor(245, 245, 245); doc.rect(36, y - 12, W - 72, 16, 'F');
      doc.text('Description', colX[0], y);
      doc.text('Qté', colX[1], y, { align: 'right' });
      doc.text('P.U.', colX[2], y, { align: 'right' });
      doc.text('Total', colX[3], y, { align: 'right' });
      y += 16;
      doc.setFont('helvetica', 'normal');
      items.forEach((it) => {
        const lineTotal = (Number(it.quantity) || 0) * (Number(it.unit_price) || 0);
        const desc = doc.splitTextToSize(it.description || '', W - 280)[0] || '';
        doc.text(desc, colX[0], y);
        doc.text(String(it.quantity), colX[1], y, { align: 'right' });
        doc.text(formatMoney(Number(it.unit_price), cur), colX[2], y, { align: 'right' });
        doc.text(formatMoney(lineTotal, cur), colX[3], y, { align: 'right' });
        y += 15;
      });

      y += 6;
      const rows2: [string, number][] = [
        ['Sous-total', Number(inv.subtotal)],
        ...(Number(inv.discount) > 0 ? [['Remise', -Number(inv.discount)]] as [string, number][] : []),
        ...(Number(inv.tax_rate) > 0 ? [[`TVA (${inv.tax_rate}%)`, Number(inv.tax_amount)]] as [string, number][] : []),
      ];
      doc.setFontSize(9);
      rows2.forEach(([label, value]) => {
        doc.text(label, W - 200, y);
        doc.text(formatMoney(value, cur), W - 40, y, { align: 'right' });
        y += 13;
      });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
      doc.text('TOTAL', W - 200, y);
      doc.text(formatMoney(Number(inv.total), cur), W - 40, y, { align: 'right' });

      if (p.payment_terms || p.bank_name || p.rib) {
        y += 26; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
        if (p.payment_terms) { doc.text(`Conditions : ${p.payment_terms}`, 40, y); y += 11; }
        if (p.bank_name) { doc.text(`Banque : ${p.bank_name}${p.rib ? ` — RIB : ${p.rib}` : ''}`, 40, y); y += 11; }
        if (p.legal_mentions) { doc.text(p.legal_mentions, 40, y); }
        doc.setTextColor(0);
      }
      if (p.invoice_footer) {
        doc.setFontSize(8); doc.setTextColor(140);
        doc.text(p.invoice_footer, W / 2, doc.internal.pageSize.getHeight() - 40, { align: 'center' });
      }
      doc.save(`${inv.number}.pdf`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erreur export PDF');
    }
  };

  const changeInvoiceStatus = async (inv: FinanceInvoice, status: InvoiceStatus) => {
    if (status === inv.status) return;
    try {
      await finance.updateInvoiceStatus(inv.id, status);
      if (status === 'paid') {
        await emitCoreActivity({
          commerceId: getCommerceId(user),
          eventKey: 'invoice.paid',
          entityType: 'invoice',
          entityId: inv.id,
          title: `Facture ${inv.number} payée`,
          description: `${inv.customer_name || 'Client'} · ${formatMoney(inv.total, inv.currency || currency)}`,
          amount: inv.total,
          currency: inv.currency || currency,
          payload: { number: inv.number },
          actorName: user?.name ?? null,
          actorUserId: user?.id ?? null,
          source: 'finance',
        });
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Erreur');
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center py-20"><i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i></div>;
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FinanceStatCard label="Factures" value={String(invoices.length)} icon="ri-file-text-line" tone="secondary" />
        <FinanceStatCard label="Encaissé" value={formatMoney(counts.paid, currency)} icon="ri-check-double-line" tone="primary" />
        <FinanceStatCard label="À encaisser" value={formatMoney(counts.unpaid, currency)} icon="ri-time-line" tone="accent" />
        <FinanceStatCard label="TVA par défaut" value={`${settings?.default_tax_rate ?? 0} %`} icon="ri-percent-line" tone="secondary" hint="Configurable" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={openCreate} className="flex items-center gap-1.5 px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer">
          <i className="ri-add-line"></i>Nouvelle facture
        </button>
        <button onClick={handleOpenInExcel} disabled={creatingExcel || filtered.length === 0} className="flex items-center gap-1.5 px-3.5 py-2 bg-accent-500 text-background-50 rounded-full text-sm font-medium whitespace-nowrap hover:bg-accent-600 disabled:opacity-50 transition-colors cursor-pointer">
          {creatingExcel ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-file-excel-2-line"></i>}Ouvrir dans Excel
        </button>
        <Link to="/dashboard/finance/parametres" className="flex items-center gap-1.5 px-3.5 py-2 bg-background-50 border border-background-200/70 text-foreground-700 rounded-full text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer no-underline">
          <i className="ri-settings-3-line"></i>Paramètres facturation
        </Link>
      </div>

      {msg && <div className="px-4 py-2.5 rounded-lg bg-secondary-50 text-secondary-800 text-sm">{msg}</div>}

      <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 w-fit overflow-x-auto max-w-full">
        {(['all', ...INVOICE_STATUSES] as ('all' | InvoiceStatus)[]).map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${statusFilter === s ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}>
            {s === 'all' ? 'Toutes' : INVOICE_STATUS_META[s].label}
          </button>
        ))}
      </div>

      <FinanceSection title={`Factures (${filtered.length})`} icon="ri-file-text-line">
        {filtered.length === 0 ? (
          <FinanceEmpty icon="ri-file-text-line" title="Aucune facture" hint="Créez une facture reliée à vos clients, produits ou services." action={
            <button onClick={openCreate} className="px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm font-medium cursor-pointer hover:bg-primary-600 transition-colors whitespace-nowrap">Nouvelle facture</button>
          } />
        ) : (
          <div className="divide-y divide-background-200/70">
            {filtered.map((inv) => {
              const meta = INVOICE_STATUS_META[inv.status];
              return (
                <div key={inv.id} className="flex items-center gap-3 py-3">
                  <span className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
                    <i className="ri-file-text-line text-sm"></i>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-foreground-900 truncate">{inv.number} · {inv.customer_name || 'Client'}</div>
                    <div className="text-xs text-foreground-400 flex items-center gap-2 flex-wrap">
                      <span>{formatDate(inv.issue_date)}</span>
                      {inv.due_date && <span>Échéance {formatDate(inv.due_date)}</span>}
                      <span className={`px-1.5 py-0.5 rounded-full ${meta.className}`}>{meta.label}</span>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-foreground-900 whitespace-nowrap">{formatMoney(inv.total, inv.currency || currency)}</span>
                  <button onClick={() => exportInvoicePdf(inv)} className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-primary-600 hover:bg-primary-50 transition-colors cursor-pointer" title="Exporter en PDF">
                    <i className="ri-file-pdf-2-line text-sm"></i>
                  </button>
                  <select
                    value={inv.status}
                    onChange={(e) => changeInvoiceStatus(inv, e.target.value as InvoiceStatus)}
                    className="px-2 py-1 rounded-lg text-xs bg-background-50 border border-background-200/70 text-foreground-700 cursor-pointer focus:outline-none"
                  >
                    {INVOICE_STATUSES.map((s) => <option key={s} value={s}>{INVOICE_STATUS_META[s].label}</option>)}
                  </select>
                  <button onClick={() => finance.deleteInvoice(inv.id)} className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer" title="Supprimer">
                    <i className="ri-delete-bin-line text-sm"></i>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </FinanceSection>

      <p className="text-[11px] text-foreground-400 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Zifek Finance n&apos;est pas un système de comptabilité ou de conformité fiscale certifié. Les champs de TVA et de taxes sont configurables et à adapter selon la
        réglementation marocaine applicable.
      </p>

      {modalOpen && (
        <FinanceModal title="Nouvelle facture" onClose={() => setModalOpen(false)} wide>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Client *"><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputClass} placeholder="Nom du client" /></Field>
            <Field label="Téléphone"><input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className={inputClass} placeholder="06..." /></Field>
            <Field label="Email"><input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className={inputClass} placeholder="client@email.com" /></Field>
            <Field label="Date d'émission"><input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={inputClass} /></Field>
            <Field label="Échéance"><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} /></Field>
          </div>

          <div className="mb-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-foreground-700">Lignes</span>
              <button onClick={() => setItems((p) => [...p, emptyItem()])} className="text-xs text-primary-600 hover:text-primary-700 font-medium cursor-pointer whitespace-nowrap"><i className="ri-add-line"></i> Ajouter une ligne</button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input value={it.description} onChange={(e) => updateItem(idx, { description: e.target.value })} className={`${inputClass} flex-1`} placeholder="Description" />
                  <input type="number" min="0" step="0.01" value={it.quantity} onChange={(e) => updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })} className={`${inputClass} w-16`} placeholder="Qté" />
                  <input type="number" min="0" step="0.01" value={it.unit_price} onChange={(e) => updateItem(idx, { unit_price: parseFloat(e.target.value) || 0 })} className={`${inputClass} w-24`} placeholder="P.U." />
                  <button onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 cursor-pointer" title="Retirer"><i className="ri-delete-bin-line text-sm"></i></button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Remise"><input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} className={inputClass} placeholder="0.00" /></Field>
            <Field label="TVA (%)"><input type="number" min="0" step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className={inputClass} placeholder="0" /></Field>
          </div>
          <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} className={inputClass} placeholder="Notes de la facture (optionnel)" /></Field>

          <div className="bg-background-100 rounded-lg p-3 text-sm space-y-1">
            <div className="flex justify-between text-foreground-600"><span>Sous-total</span><span>{formatMoney(preview.subtotal, currency)}</span></div>
            {preview.disc > 0 && <div className="flex justify-between text-foreground-600"><span>Remise</span><span>− {formatMoney(preview.disc, currency)}</span></div>}
            <div className="flex justify-between text-foreground-600"><span>TVA ({preview.rate} %)</span><span>{formatMoney(preview.tax, currency)}</span></div>
            <div className="flex justify-between font-bold text-foreground-950 border-t border-background-200/70 pt-1.5 mt-1.5"><span>Total</span><span>{formatMoney(preview.total, currency)}</span></div>
          </div>

          <button onClick={submit} disabled={busy} className="w-full mt-3 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap">
            {busy ? <i className="ri-loader-4-line animate-spin"></i> : 'Créer la facture'}
          </button>
        </FinanceModal>
      )}

      {settingsOpen && (
        <FinanceModal title="Paramètres de facturation" onClose={() => setSettingsOpen(false)}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Préfixe des factures (verrouillé)">
              <div className={`${inputClass} flex items-center gap-2 bg-background-100 text-foreground-700`} title="Numérotation gérée automatiquement">
                <i className="ri-lock-line text-foreground-400"></i>
                <span className="font-medium">{settings?.invoice_prefix || 'FAC'}</span>
              </div>
            </Field>
            <Field label="TVA par défaut (%)"><input type="number" min="0" step="0.01" value={defaultTax} onChange={(e) => setDefaultTax(e.target.value)} className={inputClass} /></Field>
          </div>
          <Field label="Devise">
            <div className={`${inputClass} flex items-center gap-2 text-foreground-700`} title="Devise unique de votre compte">
              <i className="ri-lock-line text-foreground-400"></i>
              <span className="font-medium">{merchantCurrency}</span>
            </div>
          </Field>
          <button onClick={saveSettings} disabled={busy} className="w-full mt-2 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap">
            {busy ? <i className="ri-loader-4-line animate-spin"></i> : 'Enregistrer'}
          </button>
        </FinanceModal>
      )}
    </div>
  );
}