import { supabase } from '@/lib/supabase';
import { slugify, type BlogArticle } from '@/lib/blog';
import type { DocDocument, ExcelContent, PowerPointContent, WordContent } from '@/lib/documents';

// ─────────────────────────────────────────────────────────────
// « Envoyer au blog » — un document devient un article de blog.
//
// Le contenu est converti en HTML (texte, feuille de calcul, présentation)
// puis écrit dans `blog_articles`. L'article est ensuite consultable et
// modifiable depuis /superadmin/blog et /dashboard/blog.
// ─────────────────────────────────────────────────────────────

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Retire les balises pour les usages texte (résumé, slug). */
export function htmlToPlain(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function excelToHtml(content: ExcelContent | undefined): string {
  if (!content) return '';
  const sheets = content.sheets && content.sheets.length > 0
    ? content.sheets
    : [{ id: 'main', name: 'Feuille 1', cells: content.cells || {}, rows: content.rows || 0, cols: content.cols || 0 }];

  return sheets
    .map((sheet) => {
      const rows: string[] = [];
      const maxRow = Math.min(sheet.rows || 0, 60);
      const maxCol = Math.min(sheet.cols || 0, 12);
      for (let r = 1; r <= maxRow; r += 1) {
        const cells: string[] = [];
        let hasValue = false;
        for (let c = 1; c <= maxCol; c += 1) {
          const raw = sheet.cells[`${r}:${c}`] ?? sheet.cells[`${c}:${r}`] ?? '';
          const text = String(raw || '').trim();
          if (text) hasValue = true;
          cells.push(`<td>${escapeHtml(text)}</td>`);
        }
        if (hasValue) rows.push(`<tr>${cells.join('')}</tr>`);
      }
      if (rows.length === 0) return '';
      const heading = sheets.length > 1 ? `<h3>${escapeHtml(sheet.name)}</h3>` : '';
      return `${heading}<table><tbody>${rows.join('')}</tbody></table>`;
    })
    .filter(Boolean)
    .join('');
}

function slidesToHtml(content: PowerPointContent | undefined): string {
  if (!content || !Array.isArray(content.slides)) return '';
  return content.slides
    .map((slide) => {
      const title = String(slide.title || '').trim();
      const body = String(slide.body || '').trim();
      const elements = (slide.elements || [])
        .filter((el) => el.type === 'text' && el.html)
        .map((el) => `<p>${el.html}</p>`)
        .join('');
      return [
        title ? `<h2>${escapeHtml(title)}</h2>` : '',
        body ? `<p>${escapeHtml(body)}</p>` : '',
        elements,
      ].join('');
    })
    .join('');
}

/** Convertit le contenu d'un document en HTML d'article. */
export function documentToArticleHtml(doc: DocDocument): string {
  const content = (doc.content || {}) as Record<string, unknown>;
  if (doc.doc_type === 'word') {
    const html = String((content as WordContent).html || '').trim();
    if (html) return html;
    return '';
  }
  if (doc.doc_type === 'excel') return excelToHtml(content as ExcelContent);
  if (doc.doc_type === 'powerpoint') return slidesToHtml(content as PowerPointContent);
  return '';
}

export interface PublishDocumentOptions {
  /** Identifiant d'auteur numérique (obligatoire en base). */
  authorId: number;
  /** Commerce propriétaire de l'article (null pour la plateforme). */
  commerceId?: number | null;
  title?: string;
  excerpt?: string;
  coverImage?: string;
  /** Publier immédiatement (sinon brouillon). */
  publish?: boolean;
}

export interface PublishDocumentResult {
  article: BlogArticle;
}

/**
 * Crée un article de blog à partir d'un document.
 * Lève une erreur explicite pour les formats non convertibles (PDF scanné…).
 */
export async function publishDocumentAsArticle(
  doc: DocDocument,
  options: PublishDocumentOptions,
): Promise<PublishDocumentResult> {
  const html = documentToArticleHtml(doc);
  if (!html.trim()) {
    throw new Error(
      doc.doc_type === 'pdf'
        ? 'Un PDF ne peut pas être converti directement. Ouvrez-le, copiez son texte dans un document texte puis réessayez.'
        : 'Ce document est vide : écrivez son contenu avant de l’envoyer au blog.',
    );
  }

  const title = (options.title || doc.name || 'Article').trim();
  const plain = htmlToPlain(html);
  const excerpt = (options.excerpt || plain).slice(0, 220);
  const baseSlug = slugify(title) || `article-${Date.now()}`;
  const publish = options.publish !== false;

  const payload: Record<string, unknown> = {
    title,
    slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}`,
    excerpt,
    content: html,
    cover_image: options.coverImage || null,
    tags: null,
    status: publish ? 'published' : 'draft',
    published_at: publish ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
    author_id: options.authorId,
    idcommerce: options.commerceId ?? null,
  };

  const { data, error } = await supabase
    .from('blog_articles')
    .insert(payload)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message || "L'article n'a pas pu être créé.");

  return { article: (data || payload) as BlogArticle };
}

/** Récupère le document complet (la liste ne charge pas `content`). */
export async function fetchFullDocument(docId: number): Promise<DocDocument | null> {
  const { data, error } = await supabase.from('documents').select('*').eq('id', docId).maybeSingle();
  if (error) throw error;
  return (data as DocDocument) || null;
}