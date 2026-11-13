import { useEffect, useState } from 'react';
import { fetchFullDocument, publishDocumentAsArticle } from '@/lib/documentBlog';

interface SendToBlogModalProps {
  documentId: number;
  documentName: string;
  authorId: number;
  commerceId: number | null;
  onClose: () => void;
  onPublished?: (message: string) => void;
}

/**
 * « Envoyer au blog » : transforme un document (texte, classeur,
 * présentation) en article de blog consultable et modifiable dans
 * /dashboard/blog et /superadmin/blog.
 */
export default function SendToBlogModal({
  documentId,
  documentName,
  authorId,
  commerceId,
  onClose,
  onPublished,
}: SendToBlogModalProps) {
  const [title, setTitle] = useState(documentName);
  const [excerpt, setExcerpt] = useState('');
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [docType, setDocType] = useState<string>('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchFullDocument(documentId)
      .then((doc) => {
        if (!alive || !doc) return;
        setDocType(doc.doc_type);
        setTitle((prev) => prev || doc.name);
        const html = String((doc.content as Record<string, unknown>)?.html || '');
        if (html) {
          const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          setExcerpt(plain.slice(0, 200));
        }
      })
      .catch(() => setError('Impossible de lire ce document.'))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [documentId]);

  const submit = async () => {
    if (busy) return;
    if (!title.trim()) {
      setError('Donnez un titre à l’article.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const doc = await fetchFullDocument(documentId);
      if (!doc) throw new Error('Document introuvable.');
      await publishDocumentAsArticle(doc, {
        authorId,
        commerceId,
        title: title.trim(),
        excerpt: excerpt.trim() || undefined,
        publish,
      });
      if (onPublished) onPublished(publish ? 'Article publié dans le blog.' : 'Article enregistré comme brouillon.');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "L'envoi au blog a échoué.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose}></div>
      <div className="relative w-full max-w-lg bg-background-50 rounded-xl border border-background-200/70 p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold font-heading text-foreground-950 flex items-center gap-2">
              <i className="ri-article-line text-primary-500"></i>
              Envoyer au blog
            </h3>
            <p className="text-xs text-foreground-500 mt-0.5 truncate">{documentName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 cursor-pointer flex-shrink-0"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-10">
            <i className="ri-loader-4-line animate-spin text-primary-500"></i>
          </div>
        ) : (
          <>
            {docType === 'pdf' && (
              <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-md bg-accent-50 border border-accent-200/60">
                <i className="ri-information-line text-accent-600 text-sm mt-0.5"></i>
                <p className="text-[11px] text-accent-900 leading-relaxed">
                  Un PDF ne peut pas être converti directement. Copiez son texte dans un document texte, puis
                  envoyez ce document au blog.
                </p>
              </div>
            )}

            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Titre de l’article</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              placeholder="Titre de l’article"
            />

            <label className="block text-xs font-semibold text-foreground-600 mb-1.5 mt-3">Résumé (facultatif)</label>
            <textarea
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value.slice(0, 300))}
              rows={3}
              className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
              placeholder="Deux phrases qui présentent l’article."
            />

            <label className="mt-4 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={publish}
                onChange={(e) => setPublish(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-primary-500 cursor-pointer"
              />
              <span className="text-xs text-foreground-700 leading-relaxed">
                Publier immédiatement.
                <span className="block text-foreground-400">
                  Sinon, l’article reste en brouillon et reste modifiable dans le blog.
                </span>
              </span>
            </label>

            {error && (
              <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200/60">
                <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
                <p className="text-xs text-red-700">{error}</p>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={busy || docType === 'pdf'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
                {publish ? 'Publier l’article' : 'Enregistrer le brouillon'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}