import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Module générique de gestion de données (liste + création +
// modification + suppression) utilisé par les espaces métier
// (Association, gouvernance, finances, archives…).
// Le filtrage se fait toujours sur la colonne propriétaire
// (owner_id / creator_id) : chaque compte ne voit que ses données.
// ─────────────────────────────────────────────────────────────

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'datetime'
  | 'select'
  | 'checkbox'
  | 'email'
  | 'tel'
  | 'url';

export interface ModuleField {
  key: string;
  label: string;
  type?: FieldType;
  options?: string[];
  required?: boolean;
  placeholder?: string;
  help?: string;
  full?: boolean;
  defaultValue?: string | number | boolean;
}

export type ColumnFormat = 'text' | 'date' | 'datetime' | 'money' | 'badge' | 'boolean' | 'percent' | 'link';

export interface ModuleColumn {
  key: string;
  label: string;
  format?: ColumnFormat;
  width?: string;
}

export interface DataRecordModuleProps {
  ownerId: number;
  ownerField?: string;
  table: string;
  title: string;
  description?: string;
  icon?: string;
  fields: ModuleField[];
  columns: ModuleColumn[];
  currency?: string;
  orderBy?: string;
  emptyHint?: string;
  badgeMap?: Record<string, { label: string; className: string }>;
  searchKeys?: string[];
  onChanged?: () => void;
}

type Row = Record<string, unknown>;
type FormValues = Record<string, string | boolean>;

function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function toInputDate(value: unknown, withTime: boolean): string {
  if (!value) return '';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (!withTime) return date;
  return `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatMoney(value: unknown, currency: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency}`;
}

function formatDate(value: unknown, withTime: boolean): string {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '—';
  return withTime ? d.toLocaleString('fr-FR') : d.toLocaleDateString('fr-FR');
}

function emptyValues(fields: ModuleField[]): FormValues {
  const values: FormValues = {};
  fields.forEach((f) => {
    if (f.type === 'checkbox') values[f.key] = Boolean(f.defaultValue);
    else values[f.key] = f.defaultValue !== undefined ? String(f.defaultValue) : '';
  });
  return values;
}

export default function DataRecordModule({
  ownerId,
  ownerField = 'owner_id',
  table,
  title,
  description,
  icon = 'ri-list-check-2',
  fields,
  columns,
  currency = 'MAD',
  orderBy = 'created_at',
  emptyHint = 'Aucun élément pour le moment.',
  badgeMap,
  searchKeys = [],
  onChanged,
}: DataRecordModuleProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ id: number | null; values: FormValues } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<Row | null>(null);

  const load = useCallback(async () => {
    if (!ownerId) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: err } = await supabase
        .from(table)
        .select('*')
        .eq(ownerField, ownerId)
        .order(orderBy, { ascending: false })
        .limit(400);
      if (err) throw err;
      setRows((data || []) as Row[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les données.');
    } finally {
      setLoading(false);
    }
  }, [ownerId, ownerField, table, orderBy]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    const keys = searchKeys.length > 0 ? searchKeys : columns.map((c) => c.key);
    return rows.filter((row) => keys.some((k) => text(row[k]).toLowerCase().includes(q)));
  }, [rows, search, searchKeys, columns]);

  const openCreate = () => {
    setFormError('');
    setForm({ id: null, values: emptyValues(fields) });
  };

  const openEdit = (row: Row) => {
    const values: FormValues = {};
    fields.forEach((f) => {
      if (f.type === 'checkbox') values[f.key] = Boolean(row[f.key]);
      else if (f.type === 'date') values[f.key] = toInputDate(row[f.key], false);
      else if (f.type === 'datetime') values[f.key] = toInputDate(row[f.key], true);
      else values[f.key] = text(row[f.key]);
    });
    setFormError('');
    setForm({ id: Number(row.id), values });
  };

  const save = async () => {
    if (!form || !ownerId) return;
    const payload: Row = {};
    for (const f of fields) {
      const value = form.values[f.key];
      if (f.required && (value === '' || value === undefined)) {
        setFormError(`Le champ « ${f.label} » est obligatoire.`);
        return;
      }
      if (f.type === 'checkbox') payload[f.key] = Boolean(value);
      else if (f.type === 'number') payload[f.key] = value === '' ? null : Number(value);
      else payload[f.key] = value === '' ? null : value;
    }
    setSaving(true);
    setFormError('');
    try {
      if (form.id) {
        const { error: err } = await supabase.from(table).update(payload).eq('id', form.id);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from(table).insert({ ...payload, [ownerField]: ownerId });
        if (err) throw err;
      }
      setForm(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      const { error: err } = await supabase.from(table).delete().eq('id', deleting.id);
      if (err) throw err;
      setRows((prev) => prev.filter((r) => r.id !== deleting.id));
      setDeleting(null);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleting(null);
    }
  };

  const renderCell = (row: Row, col: ModuleColumn) => {
    const value = row[col.key];
    switch (col.format) {
      case 'money':
        return formatMoney(value, currency);
      case 'date':
        return formatDate(value, false);
      case 'datetime':
        return formatDate(value, true);
      case 'percent':
        return `${Number(value) || 0} %`;
      case 'boolean':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
              value ? 'bg-accent-100 text-accent-900' : 'bg-background-200/70 text-foreground-600'
            }`}
          >
            <i className={value ? 'ri-check-line' : 'ri-close-line'}></i>
            {value ? 'Oui' : 'Non'}
          </span>
        );
      case 'badge': {
        const meta = badgeMap?.[text(value)];
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${meta?.className || 'bg-background-200/70 text-foreground-700'}`}>
            {meta?.label || text(value) || '—'}
          </span>
        );
      }
      case 'link':
        return value ? (
          <a
            href={text(value)}
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="text-primary-700 underline underline-offset-2 hover:text-primary-800 break-all"
          >
            Ouvrir
          </a>
        ) : (
          '—'
        );
      default:
        return text(value) || '—';
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-background-200/70">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
            <i className={icon}></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              {title}
              <span className="px-1.5 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[10px] font-semibold">
                {loading ? '…' : rows.length}
              </span>
            </h3>
            {description && <p className="text-xs text-foreground-500 mt-0.5">{description}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {rows.length > 0 && (
            <div className="relative">
              <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher…"
                className="w-40 sm:w-52 pl-8 pr-2 h-9 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
          )}
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>Ajouter
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 px-6 text-center">
          <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
            <i className={`${icon} text-xl`}></i>
          </span>
          <p className="text-sm text-foreground-600">{rows.length === 0 ? emptyHint : 'Aucun résultat pour cette recherche.'}</p>
          {rows.length === 0 && (
            <button
              onClick={openCreate}
              className="mt-3 px-4 py-2 rounded-full bg-background-100 border border-background-200/70 text-xs font-semibold text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer"
            >
              Créer le premier élément
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="bg-background-100/70 text-left">
                {columns.map((col) => (
                  <th key={col.key} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500 whitespace-nowrap" style={col.width ? { width: col.width } : undefined}>
                    {col.label}
                  </th>
                ))}
                <th className="px-4 py-2.5 w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-background-200/70">
              {filtered.map((row) => (
                <tr key={String(row.id)} className="hover:bg-background-100/50 transition-colors">
                  {columns.map((col, i) => (
                    <td key={col.key} className={`px-4 py-2.5 align-top ${i === 0 ? 'font-semibold text-foreground-900' : 'text-foreground-700'}`}>
                      {renderCell(row, col)}
                    </td>
                  ))}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1 justify-end">
                      <button
                        onClick={() => openEdit(row)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors cursor-pointer"
                        title="Modifier"
                      >
                        <i className="ri-edit-line text-sm"></i>
                      </button>
                      <button
                        onClick={() => setDeleting(row)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                        title="Supprimer"
                      >
                        <i className="ri-delete-bin-line text-sm"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <div className="relative w-full sm:max-w-lg bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h4 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className={`${icon} text-primary-500`}></i>
                {form.id ? `Modifier — ${title}` : `Ajouter — ${title}`}
              </h4>
              <button
                onClick={() => (saving ? undefined : setForm(null))}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"
              >
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {fields.map((f) => (
                <div key={f.key} className={f.full || f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">
                    {f.label}
                    {f.required && <span className="text-red-400"> *</span>}
                  </label>
                  {f.type === 'textarea' ? (
                    <textarea
                      value={String(form.values[f.key] ?? '')}
                      onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })}
                      rows={3}
                      maxLength={2000}
                      placeholder={f.placeholder}
                      className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
                    />
                  ) : f.type === 'select' ? (
                    <select
                      value={String(form.values[f.key] ?? '')}
                      onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })}
                      className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer"
                    >
                      <option value="">—</option>
                      {(f.options || []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : f.type === 'checkbox' ? (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, values: { ...form.values, [f.key]: !form.values[f.key] } })}
                      className={`w-full h-10 px-3 rounded-lg border text-sm flex items-center justify-between cursor-pointer ${
                        form.values[f.key]
                          ? 'bg-accent-50 border-accent-300 text-accent-900'
                          : 'bg-background-50 border-background-200/70 text-foreground-600'
                      }`}
                    >
                      <span>{form.values[f.key] ? 'Oui' : 'Non'}</span>
                      <i className={form.values[f.key] ? 'ri-toggle-fill' : 'ri-toggle-line'}></i>
                    </button>
                  ) : (
                    <input
                      type={f.type === 'date' || f.type === 'datetime' ? (f.type === 'date' ? 'date' : 'datetime-local') : f.type || 'text'}
                      value={String(form.values[f.key] ?? '')}
                      onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })}
                      placeholder={f.placeholder}
                      className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                    />
                  )}
                  {f.help && <p className="text-[11px] text-foreground-400 mt-1">{f.help}</p>}
                </div>
              ))}

              {formError && (
                <p className="sm:col-span-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{formError}</p>
              )}
            </div>

            <div className="px-5 pb-5 pt-1 sticky bottom-0 bg-background-50">
              <button
                onClick={() => void save()}
                disabled={saving}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {form.id ? 'Enregistrer' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleting(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </span>
              <div>
                <h4 className="text-sm font-semibold text-foreground-950">Supprimer cet élément ?</h4>
                <p className="text-xs text-foreground-500 mt-0.5">Cette action est définitive.</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="px-4 py-2 rounded-full text-sm font-medium text-foreground-600 hover:bg-background-100 cursor-pointer whitespace-nowrap">
                Annuler
              </button>
              <button onClick={() => void confirmDelete()} className="px-5 py-2 rounded-full text-sm font-semibold bg-red-500 text-white hover:bg-red-600 cursor-pointer whitespace-nowrap">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}