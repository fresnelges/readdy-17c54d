import { formatClock, type Quiz } from '@/lib/quizModel';

// ─────────────────────────────────────────────────────────────
// Export d'un quiz en PDF, pour réviser sans écran.
// On construit une feuille imprimable (énoncé + corrigé à la fin) puis on
// ouvre la boîte d'impression du navigateur, où « Enregistrer au format PDF »
// est disponible. Aucune bibliothèque externe n'est nécessaire.
// ─────────────────────────────────────────────────────────────

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Retire les délimiteurs LaTeX pour que la formule reste lisible sur papier. */
function cleanMath(value: string): string {
  return String(value ?? '')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\\[/g, '')
    .replace(/\\\]/g, '')
    .replace(/\\\(/g, '')
    .replace(/\\\)/g, '')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\le/g, '≤')
    .replace(/\\ge/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\sum/g, 'Σ')
    .replace(/\\int/g, '∫')
    .replace(/\\infty/g, '∞')
    .replace(/\\pi/g, 'π')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\^\{([^{}]+)\}/g, '^$1')
    .replace(/_\{([^{}]+)\}/g, '_$1')
    .replace(/\\\\/g, ' ')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/\*\*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function answerText(value: string): string {
  return cleanMath(value);
}

export function buildQuizPrintHtml(quiz: Quiz): string {
  const date = new Date().toLocaleDateString('fr-FR');
  const questions = quiz.questions;

  const questionsHtml = questions
    .map((question, index) => {
      const options = question.type === 'numeric'
        ? '<p class="answer-line">Réponse : ______________________</p>'
        : `<ol class="options" type="A">${question.options
          .map((option) => `<li>${escapeHtml(cleanMath(option))}</li>`)
          .join('')}</ol>`;
      return `
        <section class="question">
          <p class="prompt"><span class="num">${index + 1}.</span> ${escapeHtml(cleanMath(question.prompt))}</p>
          ${options}
        </section>`;
    })
    .join('');

  const correctionsHtml = questions
    .map((question, index) => {
      const good = question.type === 'numeric'
        ? answerText(question.correctValue || '—')
        : answerText(question.options[question.correctIndex] || '—');
      return `
        <section class="correction">
          <p class="prompt"><span class="num">${index + 1}.</span> ${escapeHtml(good)}</p>
          ${question.explanation ? `<p class="explain">${escapeHtml(cleanMath(question.explanation))}</p>` : ''}
        </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(quiz.title)} — Quiz</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 34px 40px 46px; font-family: Georgia, 'Times New Roman', serif; color: #1b1b1b; line-height: 1.55; }
  header { border-bottom: 2px solid #1b1b1b; padding-bottom: 12px; margin-bottom: 22px; }
  .eyebrow { font-family: Arial, sans-serif; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: #666; margin: 0 0 4px; }
  h1 { font-size: 23px; margin: 0 0 6px; }
  .meta { font-family: Arial, sans-serif; font-size: 11px; color: #555; margin: 0; }
  h2 { font-family: Arial, sans-serif; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; margin: 26px 0 10px; padding-bottom: 4px; border-bottom: 1px solid #ccc; }
  .question { margin-bottom: 15px; page-break-inside: avoid; }
  .prompt { margin: 0 0 5px; font-size: 13.5px; }
  .num { font-weight: 700; }
  .options { margin: 4px 0 0; padding-left: 26px; font-size: 13px; }
  .options li { margin-bottom: 2px; }
  .answer-line { margin: 4px 0 0; font-size: 13px; }
  .correction { margin-bottom: 9px; page-break-inside: avoid; }
  .correction .prompt { color: #14613f; font-size: 13px; }
  .explain { margin: 2px 0 0 20px; font-size: 11.5px; color: #555; font-style: italic; }
  footer { margin-top: 28px; border-top: 1px solid #ccc; padding-top: 8px; font-family: Arial, sans-serif; font-size: 9.5px; color: #888; }
  @page { margin: 12mm; }
</style>
</head>
<body>
  <header>
    <p class="eyebrow">${escapeHtml(quiz.subject)} · ${escapeHtml(quiz.difficulty)}</p>
    <h1>${escapeHtml(quiz.title)}</h1>
    <p class="meta">${questions.length} questions · durée conseillée ${formatClock(quiz.durationSeconds)} · ${escapeHtml(quiz.sourceLabel)} · ${date}</p>
  </header>

  <h2>Énoncé</h2>
  ${questionsHtml}

  <h2>Corrigé</h2>
  ${correctionsHtml}

  <footer>Généré depuis Zifek Study AI — révisez sans écran, corrigez-vous à la fin.</footer>
</body>
</html>`;
}

/** Ouvre la feuille d'impression (le navigateur propose « Enregistrer en PDF »). */
export function exportQuizToPdf(quiz: Quiz): boolean {
  const html = buildQuizPrintHtml(quiz);
  const win = window.open('', '_blank');
  if (!win) {
    // Popup bloquée : on télécharge la feuille imprimable.
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${quiz.title.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'quiz'}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return false;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 450);
  return true;
}