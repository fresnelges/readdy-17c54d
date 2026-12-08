import type { CatalogCreated } from '@/lib/assistantChat';

export interface HistoryEntry {
  id: number;
  question: string;
  answer: string;
  date: string;
}

/** Document (facture ou devis) créé par l'assistant dans ce message. */
export interface AssistantDocument {
  id: number;
  number: string;
  docType: 'invoice' | 'quote';
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  /** Renseigné quand l'assistant vient de créer une facture ou un devis. */
  invoice?: AssistantDocument;
  /** Renseigné quand l'assistant vient d'ajouter une fiche au catalogue. */
  catalog?: CatalogCreated;
  /** Plusieurs fiches créées d'un coup (plusieurs articles sur une photo). */
  catalogs?: CatalogCreated[];
  /** Note vocale envoyée : le texte part à l'IA, l'audio reste réécoutable. */
  audio?: { url: string; duration: number };
}