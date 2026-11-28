import { useState } from 'react';
import { publicQuizUrl } from '@/lib/publicQuiz';
import type { Quiz } from '@/lib/quizModel';

interface Props {
  quiz: Quiz;
  username: string;
  creatorName?: string;
  onClose: () => void;
}

// ─────────────────────────────────────────────────────────────
// Partage d'un quiz auprès des amis / d'un public large.
// Le lien public s'ouvre sans compte : le visiteur saisit son nom
// puis répond directement dans le navigateur.
// ─────────────────────────────────────────────────────────────

export default function QuizShareModal({ quiz, username, creatorName, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  const link = publicQuizUrl(username, quiz.id);
  const message = `${creatorName ? `${creatorName} vous` : 'On vous'} défie sur « ${quiz.title} » — ${quiz.questions.length} questions, chrono de ${Math.round(quiz.durationSeconds / 60)} min. Répondez sans compte : ${link}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-foreground-950/45" onClick={onClose}></div>
      <div className="relative w-full max-w-md bg-background-50 border border-background-200/70 rounded-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-background-200/60">
          <div className="min-w-0">
            <h3 className="text-sm font-bold font-heading text-foreground-950">Partager ce quiz</h3>
            <p className="text-[11px] text-foreground-500 mt-0.5 truncate">{quiz.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer flex-shrink-0"
            aria-label="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
              Lien public
            </label>
            <div className="flex items-stretch gap-2 min-w-0">
              <input
                readOnly
                value={link}
                onFocus={(event) => event.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-background-200/70 bg-background-100 text-[11px] text-foreground-800 box-border focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void copy()}
                className="px-3 py-2 rounded-lg bg-foreground-950 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800"
              >
                <i className={copied ? 'ri-check-line mr-1' : 'ri-file-copy-line mr-1'}></i>
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            <p className="text-[10px] text-foreground-400 mt-1.5 leading-relaxed">
              Les visiteurs n’ont pas besoin de compte : ils saisissent leur nom, répondent, et vous recevez leurs
              réponses ici. Un membre connecté retrouve le quiz directement dans son espace.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-accent-100 text-accent-900 text-xs font-semibold whitespace-nowrap no-underline hover:bg-accent-200/70"
            >
              <i className="ri-whatsapp-line"></i>WhatsApp
            </a>
            <a
              href={`mailto:?subject=${encodeURIComponent(`Quiz : ${quiz.title}`)}&body=${encodeURIComponent(message)}`}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold whitespace-nowrap no-underline hover:bg-secondary-200/70"
            >
              <i className="ri-mail-line"></i>E-mail
            </a>
          </div>

          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap no-underline hover:bg-background-200/70"
          >
            <i className="ri-external-link-line"></i>
            Prévisualiser la page publique
          </a>
        </div>
      </div>
    </div>
  );
}