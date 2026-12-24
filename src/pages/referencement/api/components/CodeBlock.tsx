import { useState, type ReactNode } from 'react';

interface CodeBlockProps {
  title: string;
  description?: string;
  code: string;
  filename: string;
  badge?: string;
  headerExtra?: ReactNode;
  maxHeight?: string;
}

function download(filename: string, code: string) {
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function CodeBlock({
  title,
  description,
  code,
  filename,
  badge,
  headerExtra,
  maxHeight = 'max-h-96',
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-lg border border-background-200/70 overflow-hidden bg-background-50">
      <div className="px-4 py-3 border-b border-background-200/70 flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-xs font-semibold text-foreground-950">{title}</h4>
            {badge && (
              <span className="px-1.5 py-0.5 rounded bg-secondary-100 text-secondary-900 text-[10px] font-medium">
                {badge}
              </span>
            )}
          </div>
          {description && <p className="text-[11px] text-foreground-500 mt-0.5">{description}</p>}
          {headerExtra}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={copy}
            className="text-[11px] px-2.5 py-1.5 rounded-md border border-background-200/70 text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? 'Copié' : 'Copier'}
          </button>
          <button
            type="button"
            onClick={() => download(filename, code)}
            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded-md bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-download-2-line text-xs"></i>
            Télécharger
          </button>
        </div>
      </div>
      <pre
        className={`p-4 bg-background-950 text-background-50 text-[11px] leading-relaxed overflow-auto ${maxHeight}`}
      >
        <code className="whitespace-pre">{code}</code>
      </pre>
      <div className="px-4 py-2 bg-background-100 border-t border-background-200/70 flex items-center gap-1.5">
        <i className="ri-file-code-line text-foreground-400 text-xs"></i>
        <span className="text-[10px] font-mono text-foreground-500 truncate">{filename}</span>
      </div>
    </div>
  );
}