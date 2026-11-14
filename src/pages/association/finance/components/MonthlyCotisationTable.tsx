import { Link } from 'react-router-dom';
import type { AssocMemberRow } from '@/lib/assocMembers';

export interface DraftEntry {
  amount: string;
  paid: boolean;
}

interface MonthlyCotisationTableProps {
  period: string;
  periodLabelValue: string;
  members: AssocMemberRow[];
  filteredMembers: AssocMemberRow[];
  draft: Record<string, DraftEntry>;
  onEntryChange: (name: string, patch: Partial<DraftEntry>) => void;
  onSave: () => void;
  saving: boolean;
  loading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  currency: string;
  onDownloadReceipt: (member: AssocMemberRow, amount: number) => void;
  onEmailReceipt: (member: AssocMemberRow, amount: number) => void;
  emailing: string;
}

// Tableau du mois : montant par membre, encaissement, reçu PDF et e-mail.
export default function MonthlyCotisationTable({
  period,
  periodLabelValue,
  members,
  filteredMembers,
  draft,
  onEntryChange,
  onSave,
  saving,
  loading,
  search,
  onSearchChange,
  currency,
  onDownloadReceipt,
  onEmailReceipt,
  emailing,
}: MonthlyCotisationTableProps) {
  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden mb-5">
      <div className="px-4 py-3 border-b border-background-200/70 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
          <i className="ri-group-line text-primary-500"></i>
          Cotisation de {periodLabelValue}
        </h2>
        <div className="flex items-center gap-2">
          <div className="relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Rechercher…"
              className="w-44 pl-9 pr-3 py-1.5 box-border rounded-full text-xs bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
            Enregistrer
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : members.length === 0 ? (
        <div className="py-12 px-6 text-center">
          <i className="ri-user-add-line text-2xl text-foreground-300"></i>
          <p className="mt-2 text-sm text-foreground-600">Aucun membre dans le répertoire.</p>
          <Link
            to="/association/membres"
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold no-underline hover:bg-primary-600 whitespace-nowrap"
          >
            <i className="ri-add-line"></i>Ajouter des membres
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]" data-period={period}>
            <thead>
              <tr className="bg-background-100/70 text-left">
                {['Membre', 'Rôle', 'Cotisation du mois', 'Reçue', 'Reçu PDF', 'État'].map((label) => (
                  <th key={label} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500 whitespace-nowrap">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-background-200/70">
              {filteredMembers.map((member) => {
                const entry = draft[member.full_name] || { amount: '', paid: false };
                const amount = Number(entry.amount || 0);
                const isEmailing = emailing === member.full_name;
                return (
                  <tr key={member.id} className="hover:bg-background-100/50 transition-colors">
                    <td className="px-4 py-2.5">
                      <p className="text-sm font-semibold text-foreground-900 truncate max-w-[220px]">{member.full_name}</p>
                      <p className="text-[11px] text-foreground-500 truncate max-w-[220px]">{member.email || '—'}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-foreground-600">{member.role || '—'}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={entry.amount}
                          onChange={(e) => onEntryChange(member.full_name, { amount: e.target.value })}
                          placeholder="0"
                          className="w-28 h-9 px-2.5 box-border rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
                        />
                        <span className="text-[11px] text-foreground-400">{currency}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onEntryChange(member.full_name, { paid: !entry.paid })}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          entry.paid
                            ? 'bg-accent-500 text-background-50'
                            : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                        }`}
                      >
                        <i className={entry.paid ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'}></i>
                        {entry.paid ? 'Reçue' : 'Non reçue'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onDownloadReceipt(member, amount)}
                          disabled={amount <= 0}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                          title="Télécharger le reçu PDF"
                        >
                          <i className="ri-file-pdf-2-line"></i>PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => onEmailReceipt(member, amount)}
                          disabled={amount <= 0 || !member.email || !!emailing}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold hover:bg-secondary-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                          title={member.email ? 'Envoyer le reçu par e-mail' : 'Aucune adresse e-mail'}
                        >
                          <i className={isEmailing ? 'ri-loader-4-line animate-spin' : 'ri-mail-send-line'}></i>
                          {isEmailing ? 'Envoi…' : 'E-mail'}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {amount <= 0 ? (
                        <span className="text-[11px] text-foreground-400">Montant à définir</span>
                      ) : entry.paid ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold">
                          À jour
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold">
                          En attente
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}