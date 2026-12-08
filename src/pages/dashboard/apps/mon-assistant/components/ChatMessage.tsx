import { Link } from 'react-router-dom';
import SpeakButton from '@/components/feature/SpeakButton';
import AiRichContent from '@/components/feature/AiRichContent';
import InvoicePdfButton from './InvoicePdfButton';
import type { AssistantDocument } from '@/pages/dashboard/apps/mon-assistant/types';
import type { CatalogCreated } from '@/lib/assistantChat';

interface ChatMessageProps {
  role: 'user' | 'assistant';
  content: string;
  /** Langue de lecture (synthèse vocale). */
  lang?: string;
  /** Voix préférée du commerce (réglage Paramètres → Assistant). */
  voice?: string;
  /** Facture ou devis créé par l'assistant (bouton PDF direct). */
  invoice?: AssistantDocument;
  /** Fiche créée par l'assistant (produit, service ou annonce). */
  catalog?: CatalogCreated;
}

const CATALOG_META: Record<string, { label: string; icon: string }> = {
  product: { label: 'Voir le produit', icon: 'ri-shopping-bag-3-line' },
  service: { label: 'Voir le service', icon: 'ri-service-line' },
  annonce: { label: 'Voir l’annonce', icon: 'ri-megaphone-line' },
};

export default function ChatMessage({ role, content, lang = 'fr', voice, invoice, catalog }: ChatMessageProps) {
  const isUser = role === 'user';
  const catalogMeta = catalog ? (CATALOG_META[catalog.kind] || CATALOG_META.product) : null;

  return (
    <div className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
          isUser ? 'bg-accent-100 text-accent-700' : 'bg-primary-100 text-primary-700'
        }`}
      >
        <i className={`ri-${isUser ? 'user' : 'robot-2'}-line text-sm`}></i>
      </div>
      <div
        className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed min-w-0 max-w-[85%] sm:max-w-[75%] [overflow-wrap:anywhere] ${
          isUser
            ? 'bg-accent-500 text-background-50 rounded-tr-md'
            : 'bg-background-100 text-foreground-800 rounded-tl-md'
        }`}
      >
        {isUser ? (
          <div className="whitespace-pre-wrap">{content}</div>
        ) : (
          <AiRichContent content={content} />
        )}
        {!isUser && invoice && (
          <div className="mt-2.5">
            <InvoicePdfButton
              invoiceId={invoice.id}
              number={invoice.number}
              docType={invoice.docType}
            />
          </div>
        )}
        {!isUser && catalog && catalogMeta && (
          <Link
            to={catalog.link}
            className="mt-2.5 flex items-center gap-2 px-3 py-2 rounded-lg bg-background-50 border border-background-200/70 text-xs font-semibold text-primary-700 hover:border-primary-300 hover:bg-primary-50 transition-colors cursor-pointer no-underline"
          >
            <span className="w-7 h-7 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
              <i className={`${catalogMeta.icon} text-sm`}></i>
            </span>
            <span className="min-w-0 flex-1 truncate">{catalogMeta.label}</span>
            <i className="ri-arrow-right-line flex-shrink-0"></i>
          </Link>
        )}
        {!isUser && (
          <div className="mt-2 pt-2 border-t border-background-200/60 flex items-center justify-end">
            <SpeakButton text={content} lang={lang} voice={voice} label="Écouter" />
          </div>
        )}
      </div>
    </div>
  );
}