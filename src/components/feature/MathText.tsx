import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import FigureCanvas from '@/components/feature/FigureCanvas';
import { normalizeFigure, type QuizFigure } from '@/lib/quizModel';

// ─────────────────────────────────────────────────────────────
// Rendu des réponses de l'IA : formules LaTeX, titres, listes,
// blocs de code et schémas dessinés programmatiquement.
// ─────────────────────────────────────────────────────────────

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTex(tex: string, display: boolean): string {
  const cleaned = tex.trim();
  if (!cleaned) return '';
  try {
    return katex.renderToString(cleaned, {
      displayMode: display,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'html',
    });
  } catch {
    return `<span class="text-foreground-700">${escapeHtml(cleaned)}</span>`;
  }
}

/** Uniformise les délimiteurs LaTeX utilisés par les modèles. */
function normalizeDelimiters(input: string): string {
  return input
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, group: string) => `$$${group}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, group: string) => `$${group}$`);
}

interface MathPart {
  math: boolean;
  text: string;
}

function splitMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  const pattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) parts.push({ math: false, text: text.slice(lastIndex, match.index) });
    const token = match[0];
    const isBlock = token.startsWith('$$');
    const value = isBlock ? token.slice(2, -2) : token.slice(1, -1);
    parts.push({ math: true, text: value });
    lastIndex = match.index + token.length;
    match = pattern.exec(text);
  }
  if (lastIndex < text.length) parts.push({ math: false, text: text.slice(lastIndex) });
  return parts;
}

function styledText(raw: string): string {
  let html = escapeHtml(raw);
  html = html.replace(
    /`([^`]+)`/g,
    '<code class="rounded bg-background-200/70 px-1 py-0.5 text-[0.9em] text-foreground-900">$1</code>',
  );
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-foreground-950">$1</strong>');
  return html;
}

function inlineHtml(raw: string): string {
  return splitMath(raw)
    .map((part) => (part.math ? renderTex(part.text, false) : styledText(part.text)))
    .join('');
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbers'; items: string[] }
  | { type: 'math'; tex: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'figure'; figure: QuizFigure };

const MATH_MARKER = '@@ZIFEK_MATH@@';

function parseBlocks(content: string): Block[] {
  const prepared = normalizeDelimiters(content || '')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_match, tex: string) => `\n${MATH_MARKER}${encodeURIComponent(tex.trim())}\n`)
    .replace(/\n{3,}/g, '\n\n');

  const lines = prepared.split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
      paragraph = [];
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    if (trimmed.startsWith(MATH_MARKER)) {
      flushParagraph();
      try {
        blocks.push({ type: 'math', tex: decodeURIComponent(trimmed.slice(MATH_MARKER.length)) });
      } catch {
        blocks.push({ type: 'paragraph', text: trimmed.slice(MATH_MARKER.length) });
      }
      continue;
    }

    if (trimmed.startsWith('```')) {
      flushParagraph();
      const language = trimmed.slice(3).trim().toLowerCase();
      const buffer: string[] = [];
      let cursor = index + 1;
      while (cursor < lines.length && !lines[cursor].trim().startsWith('```')) {
        buffer.push(lines[cursor]);
        cursor += 1;
      }
      index = cursor;
      const body = buffer.join('\n').trim();
      if (language === 'figure' || language === 'schema') {
        try {
          const figure = normalizeFigure(JSON.parse(body));
          if (figure) blocks.push({ type: 'figure', figure });
          else if (body) blocks.push({ type: 'code', text: body });
        } catch {
          if (body) blocks.push({ type: 'paragraph', text: body });
        }
      } else if (body) {
        blocks.push({ type: 'code', text: body });
      }
      continue;
    }

    const markdownImage = trimmed.match(/^!\[(.*?)\]\((https?:\/\/[^\s)]+)\)$/);
    if (markdownImage) {
      flushParagraph();
      blocks.push({ type: 'image', src: markdownImage[2], alt: markdownImage[1] || 'Illustration' });
      continue;
    }

    const bareImage = trimmed.match(/^(https?:\/\/[^\s)]+\.(?:png|jpe?g|webp|gif)(?:\?[^\s)]*)?)$/i);
    if (bareImage) {
      flushParagraph();
      blocks.push({ type: 'image', src: bareImage[1], alt: 'Illustration' });
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      continue;
    }

    if (/^[-•*]\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      let cursor = index;
      while (cursor < lines.length && /^[-•*]\s+/.test(lines[cursor].trim())) {
        items.push(lines[cursor].trim().replace(/^[-•*]\s+/, ''));
        cursor += 1;
      }
      index = cursor - 1;
      blocks.push({ type: 'bullets', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      let cursor = index;
      while (cursor < lines.length && /^\d+\.\s+/.test(lines[cursor].trim())) {
        items.push(lines[cursor].trim().replace(/^\d+\.\s+/, ''));
        cursor += 1;
      }
      index = cursor - 1;
      blocks.push({ type: 'numbers', items });
      continue;
    }

    paragraph.push(trimmed);
  }

  flushParagraph();
  return blocks;
}

export default function MathText({
  content,
  className = '',
}: {
  content: string;
  className?: string;
}) {
  const blocks = useMemo(() => parseBlocks(content || ''), [content]);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          const size = block.level <= 2 ? 'text-base' : 'text-sm';
          return (
            <h4
              key={index}
              className={`${size} font-bold font-heading text-foreground-950 pt-1`}
              dangerouslySetInnerHTML={{ __html: inlineHtml(block.text) }}
            />
          );
        }
        if (block.type === 'bullets') {
          return (
            <ul key={index} className="space-y-1">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className="flex gap-2 text-sm leading-relaxed text-foreground-800">
                  <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-accent-500"></span>
                  <span className="min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: inlineHtml(item) }} />
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'numbers') {
          return (
            <ol key={index} className="space-y-1">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className="flex gap-2 text-sm leading-relaxed text-foreground-800">
                  <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-secondary-100 text-[10px] font-bold text-secondary-900">
                    {itemIndex + 1}
                  </span>
                  <span className="min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: inlineHtml(item) }} />
                </li>
              ))}
            </ol>
          );
        }
        if (block.type === 'math') {
          return (
            <div
              key={index}
              dir="ltr"
              className="my-2 overflow-x-auto rounded-lg border border-background-200/60 bg-background-200/40 px-3 py-2 text-foreground-950"
              dangerouslySetInnerHTML={{ __html: renderTex(block.tex, true) }}
            />
          );
        }
        if (block.type === 'code') {
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-lg border border-background-200/60 bg-background-100/70 px-3 py-2 text-[12px] text-foreground-800"
            >
              <code>{block.text}</code>
            </pre>
          );
        }
        if (block.type === 'image') {
          return (
            <img
              key={index}
              src={block.src}
              alt={block.alt}
              className="max-h-64 w-auto rounded-lg border border-background-200/60"
            />
          );
        }
        if (block.type === 'figure') {
          return <FigureCanvas key={index} figure={block.figure} className="my-2" />;
        }
        return (
          <p
            key={index}
            className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground-800"
            dangerouslySetInnerHTML={{ __html: inlineHtml(block.text) }}
          />
        );
      })}
    </div>
  );
}

export { renderTex, inlineHtml };