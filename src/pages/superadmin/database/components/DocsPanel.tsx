import { useMemo, useState } from 'react';
import { downloadText } from '@/lib/dbAdmin';
import {
  buildZifekPlatformDoc,
  ZIFEK_PLATFORM_DOC_FILENAME,
} from '@/lib/zifekPlatformDoc';
import { EDGE_FUNCTIONS } from '@/lib/edgeFunctions';

// ─────────────────────────────────────────────────────────────
// Documentation complète de la plateforme, téléchargeable en Markdown.
// Destinée à être remise à un agent de code (Claude Code, Codex…) avec les
// exports SQL et le ZIP des Edge Functions pour reproduire Zifek.
// ─────────────────────────────────────────────────────────────

export default function DocsPanel() {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState('');

  const doc = useMemo(() => buildZifekPlatformDoc(), []);
  const sizeKb = Math.max(1, Math.round(new Blob([doc]).size / 1024));
  const lines = useMemo(() => doc.split('\n').length, [doc]);

  const download = () => {
    try {
      downloadText(ZIFEK_PLATFORM_DOC_FILENAME, doc, 'text/markdown');
      setStatus('Documentation téléchargée.');
    } catch {
      setStatus('Téléchargement impossible pour le moment.');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(doc);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatus('La copie automatique est indisponible.');
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
            <i className="ri-book-open-line text-lg"></i>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground-950">Documentation complète de la plateforme</h3>
            <p className="text-xs text-foreground-500 mt-0.5 max-w-xl leading-relaxed">
              Un fichier Markdown qui décrit toute la plateforme : architecture, modèle de données,
              fonctionnement du back-end, Edge Functions, IA, paiements, parrainage et sécurité.
              À remettre avec l&apos;export SQL et le ZIP des fonctions à un agent de code pour reconstruire Zifek.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
          <button
            onClick={download}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-download-2-line"></i>
            Télécharger la documentation (.md)
          </button>
          <button
            onClick={copy}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            <i className={copied ? 'ri-check-line text-accent-600' : 'ri-file-copy-line'}></i>
            {copied ? 'Copié' : 'Copier'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <div className="rounded-lg border border-background-200/60 px-3 py-2">
          <div className="text-sm font-bold font-heading text-foreground-950">{sizeKb} Ko</div>
          <div className="text-[10px] text-foreground-500">Taille du fichier</div>
        </div>
        <div className="rounded-lg border border-background-200/60 px-3 py-2">
          <div className="text-sm font-bold font-heading text-foreground-950">{lines}</div>
          <div className="text-[10px] text-foreground-500">Lignes</div>
        </div>
        <div className="rounded-lg border border-background-200/60 px-3 py-2">
          <div className="text-sm font-bold font-heading text-foreground-950">16</div>
          <div className="text-[10px] text-foreground-500">Sections</div>
        </div>
        <div className="rounded-lg border border-background-200/60 px-3 py-2">
          <div className="text-sm font-bold font-heading text-foreground-950">{EDGE_FUNCTIONS.length}</div>
          <div className="text-[10px] text-foreground-500">Fonctions décrites</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <button
          onClick={() => setPreviewOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold whitespace-nowrap hover:bg-secondary-200/70 transition-colors cursor-pointer"
        >
          <i className={previewOpen ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
          {previewOpen ? 'Masquer l’aperçu' : 'Aperçu du document'}
        </button>
        {status && (
          <span className="text-[11px] text-foreground-600 flex items-center gap-1">
            <i className="ri-information-line"></i>
            {status}
          </span>
        )}
      </div>

      {previewOpen && (
        <div className="mt-3 border border-background-200/70 rounded-lg bg-background-100/60 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-background-200/60">
            <code className="text-[11px] text-foreground-600 truncate">{ZIFEK_PLATFORM_DOC_FILENAME}</code>
            <span className="text-[10px] text-foreground-400 whitespace-nowrap">Aperçu — début du document</span>
          </div>
          <pre className="max-h-80 overflow-auto p-3 text-[11px] leading-relaxed text-foreground-700 whitespace-pre-wrap break-words">
            {doc.slice(0, 5000)}
            {doc.length > 5000 ? '\n\n… (téléchargez le fichier pour lire la suite)' : ''}
          </pre>
        </div>
      )}
    </div>
  );
}