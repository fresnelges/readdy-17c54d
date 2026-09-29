import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';
import { parseFile, type ColumnMeta, type ParsedDataset, type Row } from '@/lib/biData';
import DataPreview from './components/DataPreview';
import AutoDashboard from './components/AutoDashboard';
import BiChat from './components/BiChat';
import { DashboardBuilder, BiModelPanel } from './components/DashboardBuilder';
import FiltersPanel from './components/FiltersPanel';
import { applyBiFilters, EMPTY_FILTERS, filterKey, type BiFilterState } from '@/lib/biFilters';

// ============================================================
// Zifek BI — Business Intelligence pour les commerçants.
// Import de fichiers (CSV, Excel, JSON), aperçu des données,
// tableaux de bord + graphiques automatiques, insights IA et
// chatbot IA sur les données. Sources et dashboards sont isolés
// par commerce (bi_datasets / bi_dashboards).
// ============================================================

interface DatasetMeta {
  id: number;
  name: string;
  filename: string | null;
  file_type: string | null;
  size_bytes: number | null;
  row_count: number | null;
  columns: ColumnMeta[];
  created_at: string;
}

type Tab = 'preview' | 'dashboard' | 'builder' | 'model' | 'filters' | 'chat';

interface PendingImport {
  name: string;
  filename: string;
  fileType: string;
  size: number;
  parsed: ParsedDataset;
}

const ACCEPT = '.csv,.xlsx,.xls,.json';

function fileTypeOf(name: string): string {
  return (name.split('.').pop() || '').toLowerCase();
}

export default function ZifekBIPage() {
  const { user } = useAuth();
  const [sources, setSources] = useState<DatasetMeta[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [datasetName, setDatasetName] = useState('');
  const [tab, setTab] = useState<Tab>('preview');
  const [loadingSources, setLoadingSources] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [filterState, setFilterState] = useState<BiFilterState>(EMPTY_FILTERS);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const commerceId = useMemo(() => getCommerceId(user), [user]);

  const filteredRows = useMemo(
    () => applyBiFilters(dataset?.rows || [], filterState),
    [dataset, filterState],
  );

  const handleCrossFilter = (column: string, value: string) => {
    setFilterState((prev) => {
      const id = filterKey(column, value);
      if (prev.filters.some((f) => f.id === id)) return prev;
      return { ...prev, filters: [...prev.filters, { id, column, value }] };
    });
  };

  const loadSources = useCallback(async () => {
    if (!user) return;
    setLoadingSources(true);
    setError('');
    try {
      const { data, error: err } = await supabase
        .from('bi_datasets')
        .select('id, name, filename, file_type, size_bytes, row_count, columns, created_at')
        .eq('idcommerce', commerceId)
        .order('created_at', { ascending: false });
      if (err) throw err;
      setSources((data as DatasetMeta[]) || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des sources');
    } finally {
      setLoadingSources(false);
    }
  }, [user, commerceId]);

  useEffect(() => { loadSources(); }, [loadSources]);

  const selectSource = async (id: number) => {
    setSelectedId(id);
    setFilterState(EMPTY_FILTERS);
    setLoadingData(true);
    setDataset(null);
    setError('');
    try {
      const { data, error: err } = await supabase
        .from('bi_datasets')
        .select('name, columns, rows')
        .eq('id', id)
        .maybeSingle();
      if (err) throw err;
      if (data) {
        setDataset({ columns: (data.columns as ColumnMeta[]) || [], rows: (data.rows as Row[]) || [] });
        setDatasetName(data.name as string);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des données');
    } finally {
      setLoadingData(false);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    try {
      const file = files[0];
      const parsed = await parseFile(file);
      setPending({
        name: file.name.replace(/\.[^.]+$/, ''),
        filename: file.name,
        fileType: fileTypeOf(file.name),
        size: file.size,
        parsed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fichier illisible');
    }
  };

  const savePending = async () => {
    if (!pending || !user) return;
    setImporting(true);
    setError('');
    try {
      const { data, error: err } = await supabase
        .from('bi_datasets')
        .insert({
          idcommerce: commerceId,
          name: pending.name.trim() || pending.filename,
          filename: pending.filename,
          file_type: pending.fileType,
          size_bytes: pending.size,
          row_count: pending.parsed.rows.length,
          columns: pending.parsed.columns,
          rows: pending.parsed.rows,
        })
        .select('id')
        .single();
      if (err) throw err;
      const newId = data?.id as number;
      setPending(null);
      await loadSources();
      if (newId) void selectSource(newId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’enregistrement de la source');
    } finally {
      setImporting(false);
    }
  };

  const deleteSource = async (id: number) => {
    try {
      await supabase.from('bi_datasets').delete().eq('id', id);
      setSources((prev) => prev.filter((s) => s.id !== id));
      if (selectedId === id) { setSelectedId(null); setDataset(null); }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de suppression');
    }
  };

  const fmtSize = (bytes: number | null) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  };

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
            <i className="ri-bar-chart-box-line mr-2 text-primary-500"></i>Zifek BI
          </h2>
          <p className="text-sm text-foreground-500 mt-1">Business Intelligence : importez vos données, analysez-les avec l’IA</p>
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 px-5 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
        >
          <i className="ri-upload-cloud-2-line"></i>Importer des données
        </button>
        <input ref={fileInputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 text-red-600 text-sm flex items-center gap-2">
          <i className="ri-error-warning-line"></i>{error}
          <button onClick={() => setError('')} className="ml-auto cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {/* Zone glisser-déposer */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); void handleFiles(e.dataTransfer.files); }}
        className={`mb-6 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${dragOver ? 'border-primary-400 bg-primary-50/50' : 'border-background-300/60 bg-background-50'}`}
      >
        <i className="ri-drag-drop-line text-2xl text-foreground-400"></i>
        <p className="text-sm text-foreground-600 mt-2">Glissez-déposez un fichier ici, ou cliquez sur « Importer des données »</p>
        <p className="text-xs text-foreground-400 mt-1">Formats acceptés : CSV, Excel (.xlsx/.xls), JSON</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">
        {/* Liste des sources */}
        <div className="bg-background-50 border border-background-200/70 rounded-xl overflow-hidden h-fit">
          <div className="px-4 py-3 border-b border-background-200/70 text-xs font-semibold text-foreground-500 uppercase tracking-wider">
            Mes sources ({sources.length})
          </div>
          {loadingSources ? (
            <div className="flex items-center justify-center py-10"><i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i></div>
          ) : sources.length === 0 ? (
            <p className="text-xs text-foreground-400 py-8 text-center px-4">Aucune source importée</p>
          ) : (
            <div className="divide-y divide-background-200/70 max-h-[520px] overflow-y-auto">
              {sources.map((s) => (
                <button
                  key={s.id}
                  onClick={() => void selectSource(s.id)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${selectedId === s.id ? 'bg-primary-50/60' : 'hover:bg-background-100'}`}
                >
                  <div className="flex items-center gap-2">
                    <i className={`${s.file_type === 'json' ? 'ri-braces-line' : s.file_type === 'csv' ? 'ri-file-text-line' : 'ri-file-excel-2-line'} text-foreground-500`}></i>
                    <span className="flex-1 min-w-0 text-sm text-foreground-800 truncate">{s.name}</span>
                    <span
                      onClick={(e) => { e.stopPropagation(); void deleteSource(s.id); }}
                      className="text-foreground-300 hover:text-red-500 cursor-pointer flex-shrink-0"
                    >
                      <i className="ri-delete-bin-line text-xs"></i>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-foreground-400">
                    <span>{(s.row_count || 0).toLocaleString('fr-FR')} lignes</span>
                    <span>·</span>
                    <span>{(s.columns?.length || 0)} colonnes</span>
                    <span className="ml-auto">{fmtSize(s.size_bytes)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Zone principale */}
        <div>
          {!selectedId ? (
            <div className="bg-background-50 border border-background-200/70 rounded-xl flex flex-col items-center justify-center py-20 text-center">
              <i className="ri-bar-chart-2-line text-4xl text-foreground-300 mb-3"></i>
              <p className="text-sm text-foreground-600 font-medium">Sélectionnez une source de données</p>
              <p className="text-xs text-foreground-400 mt-1">ou importez un fichier CSV / Excel / JSON pour commencer l’analyse</p>
            </div>
          ) : loadingData ? (
            <div className="bg-background-50 border border-background-200/70 rounded-xl flex items-center justify-center py-20"><i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i></div>
          ) : dataset ? (
            <>
              {/* Tabs */}
              <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-0.5 w-fit mb-5">
                {([
                  { key: 'preview', label: 'Aperçu', icon: 'ri-table-line' },
                  { key: 'dashboard', label: 'Tableau de bord', icon: 'ri-dashboard-3-line' },
                  { key: 'builder', label: 'Builder', icon: 'ri-layout-grid-line' },
                  { key: 'filters', label: 'Filtres & dates', icon: 'ri-filter-3-line' },
                  { key: 'model', label: 'Modèle', icon: 'ri-links-line' },
                  { key: 'chat', label: 'Chat IA', icon: 'ri-robot-2-line' },
                ] as const).map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${tab === t.key ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}
                  >
                    <i className={t.icon}></i>{t.label}
                  </button>
                ))}
              </div>

              {(filterState.filters.length > 0 || filterState.date) && tab !== 'filters' && (
                <div className="mb-4 px-4 py-2.5 rounded-lg bg-primary-50 border border-primary-200/60 text-xs text-primary-800 flex items-center gap-2 flex-wrap">
                  <i className="ri-filter-3-line"></i>
                  <span>{filteredRows.length.toLocaleString('fr-FR')} / {dataset.rows.length.toLocaleString('fr-FR')} lignes après filtres</span>
                  <button
                    onClick={() => setFilterState(EMPTY_FILTERS)}
                    className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-full bg-background-50 text-primary-700 font-medium hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <i className="ri-close-circle-line"></i>Effacer les filtres
                  </button>
                </div>
              )}

              {tab === 'preview' && <DataPreview columns={dataset.columns} rows={filteredRows} datasetName={datasetName} />}
              {tab === 'dashboard' && <AutoDashboard columns={dataset.columns} rows={filteredRows} datasetName={datasetName} onCrossFilter={handleCrossFilter} />}
              {tab === 'builder' && (
                <DashboardBuilder
                  columns={dataset.columns}
                  rows={filteredRows}
                  datasetId={selectedId}
                  datasetName={datasetName}
                  commerceId={commerceId}
                />
              )}
              {tab === 'filters' && (
                <FiltersPanel
                  columns={dataset.columns}
                  rows={dataset.rows}
                  state={filterState}
                  onChange={setFilterState}
                  filteredCount={filteredRows.length}
                  totalCount={dataset.rows.length}
                  datasetId={selectedId}
                  datasetName={datasetName}
                  commerceId={commerceId}
                />
              )}
              {tab === 'model' && (
                <BiModelPanel
                  sources={sources.map((s) => ({ id: s.id, name: s.name, columns: s.columns || [] }))}
                  columns={dataset.columns}
                  rows={dataset.rows}
                  onApplyField={(_name, newRows, newColumn) => {
                    setDataset((prev) => prev ? {
                      columns: [...prev.columns.filter((c) => c.name !== newColumn.name), newColumn],
                      rows: newRows,
                    } : prev);
                  }}
                />
              )}
              {tab === 'chat' && <BiChat columns={dataset.columns} rows={filteredRows} datasetName={datasetName} />}
            </>
          ) : null}
        </div>
      </div>

      {/* Modale confirmation d'import */}
      {pending && (
        <>
          <div className="fixed inset-0 bg-black/30 z-40" onClick={() => setPending(null)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-background-50 border border-background-200/70 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70">
                <span className="text-sm font-semibold text-foreground-900 flex items-center gap-2"><i className="ri-file-add-line text-primary-500"></i>Nouvelle source de données</span>
                <button onClick={() => setPending(null)} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"><i className="ri-close-line text-foreground-500"></i></button>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-1">Nom de la source</label>
                  <input
                    value={pending.name}
                    onChange={(e) => setPending({ ...pending, name: e.target.value })}
                    className="w-full px-3 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-background-100/50 rounded-lg p-3">
                    <p className="text-lg font-bold text-foreground-950">{pending.parsed.rows.length.toLocaleString('fr-FR')}</p>
                    <p className="text-[11px] text-foreground-500">lignes</p>
                  </div>
                  <div className="bg-background-100/50 rounded-lg p-3">
                    <p className="text-lg font-bold text-foreground-950">{pending.parsed.columns.length}</p>
                    <p className="text-[11px] text-foreground-500">colonnes</p>
                  </div>
                  <div className="bg-background-100/50 rounded-lg p-3">
                    <p className="text-lg font-bold text-foreground-950">{fmtSize(pending.size)}</p>
                    <p className="text-[11px] text-foreground-500">taille</p>
                  </div>
                </div>
                <p className="text-xs text-foreground-500 flex items-center gap-1.5"><i className="ri-information-line"></i>Le fichier sera analysé et stocké dans vos sources BI.</p>
                <div className="flex items-center gap-3">
                  <button onClick={savePending} disabled={importing} className="flex-1 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-medium hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-2">
                    {importing ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
                    Enregistrer la source
                  </button>
                  <button onClick={() => setPending(null)} className="px-5 py-2.5 rounded-full bg-background-100 text-sm font-medium hover:bg-background-200/70 transition-colors cursor-pointer">Annuler</button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}