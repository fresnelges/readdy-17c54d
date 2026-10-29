import { localId } from '@/lib/appStorage';

export interface NoteVersion {
  at: string;
  content: string;
}

export interface Note {
  id: string;
  notebookId: string;
  title: string;
  content: string;
  favorite: boolean;
  important: boolean;
  toReview: boolean;
  updatedAt: string;
  versions: NoteVersion[];
}

export interface Notebook {
  id: string;
  name: string;
  year: string;
  semester: string;
  subject: string;
}

export interface NotesState {
  notebooks: Notebook[];
  notes: Note[];
}

export function createNote(notebookId: string, title = 'Nouvelle note'): Note {
  const now = new Date().toISOString();
  return {
    id: localId('note'),
    notebookId,
    title,
    content: '',
    favorite: false,
    important: false,
    toReview: false,
    updatedAt: now,
    versions: [],
  };
}

export function createNotebook(name: string, year: string, semester: string, subject: string): Notebook {
  return { id: localId('nb'), name, year, semester, subject };
}

export const NOTES_SEED: NotesState = {
  notebooks: [
    { id: 'nb_math', name: 'Mathématiques — Analyse', year: '2026–2027', semester: 'Semestre 1', subject: 'Mathématiques' },
    { id: 'nb_phy', name: 'Physique — Mécanique', year: '2026–2027', semester: 'Semestre 1', subject: 'Physique' },
    { id: 'nb_info', name: 'Informatique — Algorithmique', year: '2026–2027', semester: 'Semestre 1', subject: 'Informatique' },
    { id: 'nb_stat', name: 'Statistiques appliquées', year: '2026–2027', semester: 'Semestre 2', subject: 'Statistiques' },
  ],
  notes: [
    {
      id: 'note_deriv',
      notebookId: 'nb_math',
      title: 'Dérivées et interprétation géométrique',
      content:
        "La dérivée d'une fonction f en un point a mesure la pente de la tangente à la courbe en ce point.\n\nDéfinition : f'(a) = lim (h→0) [f(a+h) − f(a)] / h.\n\nRègles utiles :\n- (u+v)' = u' + v'\n- (uv)' = u'v + uv'\n- (u/v)' = (u'v − uv') / v²\n\nApplication : une dérivée positive signifie que la fonction est croissante sur l'intervalle considéré. Une dérivée nulle indique un extremum local ou un point d'inflexion horizontal.",
      favorite: true,
      important: true,
      toReview: true,
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
      versions: [],
    },
    {
      id: 'note_newton',
      notebookId: 'nb_phy',
      title: 'Lois de Newton — synthèse',
      content:
        "Première loi : un corps isolé conserve son état de repos ou de mouvement rectiligne uniforme.\n\nDeuxième loi : la somme des forces appliquées est égale à la masse fois l'accélération (ΣF = m·a).\n\nTroisième loi : toute action entraîne une réaction opposée de même intensité.\n\nMéthode de résolution : choisir le système, faire le bilan des forces, projeter sur les axes, puis résoudre les équations.",
      favorite: false,
      important: true,
      toReview: false,
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
      versions: [],
    },
    {
      id: 'note_complex',
      notebookId: 'nb_info',
      title: 'Complexité algorithmique',
      content:
        "La complexité mesure la croissance du temps d'exécution en fonction de la taille des données.\n\nO(1) : temps constant, indépendant de la taille.\nO(log n) : recherche dichotomique.\nO(n) : parcours simple d'un tableau.\nO(n log n) : tri fusion, tri rapide en moyenne.\nO(n²) : tri par insertion, boucles imbriquées.\n\nRègle pratique : privilégier un algorithme de complexité inférieure dès que la taille des données dépasse quelques milliers d'éléments.",
      favorite: false,
      important: false,
      toReview: true,
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 50).toISOString(),
      versions: [],
    },
  ],
};

export function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
}

/** Résumé extractif local : fonctionne sans réseau. */
export function summarizeNotes(notes: Note[], maxPoints = 7): string[] {
  const sentences = notes.flatMap((note) => splitSentences(note.content));
  const scored = new Map<string, number>();
  const stop = new Set([
    'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'en', 'à', 'au', 'aux', 'pour', 'par',
    'est', 'sont', 'que', 'qui', 'dans', 'sur', 'avec', 'plus', 'ce', 'cette', 'il', 'elle', 'on',
  ]);
  sentences.forEach((sentence) => {
    const words = sentence.toLowerCase().match(/[a-zà-ÿ]{4,}/g) || [];
    let score = 0;
    words.forEach((w) => {
      if (!stop.has(w)) score += 1;
    });
    scored.set(sentence, score / Math.max(6, words.length) + (scored.get(sentence) || 0));
  });
  return Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxPoints)
    .map(([sentence]) => sentence);
}