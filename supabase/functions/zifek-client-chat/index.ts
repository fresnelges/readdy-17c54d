import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─────────────────────────────────────────────────────────────
// ⚡ ACCÉLÉRATION DES RÉPONSES IA
//
// Système de mise en cache d'intention en mémoire (par instance d'Edge
// Function). Les questions déjà posées (au 1er tour d'une conversation)
// reçoivent leur réponse INSTANTANÉMENT, sans re-solliciter le fournisseur
// IA — le principal coût de latence. Le cache est court (5 min) et borné.
// ─────────────────────────────────────────────────────────────
type ChatIntent =
  | "search_services"
  | "search_products"
  | "search_boutiques"
  | "search_bookings"
  | "search_annonces"
  | "search_availability"
  | "general";

/** Intention de recherche comprise par l'assistant. */
type SearchIntent = ChatIntent;

interface CachedIntent {
  intent: ChatIntent;
  category?: string;
  location?: string;
  reply: string;
  ts: number;
}

const INTENT_CACHE_TTL_MS = 5 * 60 * 1000;
const INTENT_CACHE_MAX = 400;
const intentCache = new Map<string, CachedIntent>();

/** Clé de cache normalisée : message en minuscules + ville du profil. */
function normalizeCacheKey(message: string, city?: string): string {
  const m = (message || "").toLowerCase().trim().replace(/\s+/g, " ");
  const c = (city || "").toLowerCase().trim();
  return `${m}|${c}`;
}

function getCachedIntent(key: string): CachedIntent | null {
  const entry = intentCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > INTENT_CACHE_TTL_MS) {
    intentCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedIntent(key: string, value: Omit<CachedIntent, "ts">): void {
  if (intentCache.size >= INTENT_CACHE_MAX) {
    // Éviction simple du plus ancien (FIFO) pour borner la mémoire.
    const oldest = intentCache.keys().next().value;
    if (oldest !== undefined) intentCache.delete(oldest);
  }
  intentCache.set(key, { ...value, ts: Date.now() });
}

// ── AI Provider configurations ──
interface AiProvider {
  name: string;
  apiKey: string | null;
  endpoint: string;
  model: string;
  headers: (apiKey: string) => Record<string, string>;
  bodyBuilder: (model: string, systemPrompt: string, userMessage: string) => Record<string, unknown>;
}

function getProviders(): AiProvider[] {
  return [
    {
      name: "xAI",
      apiKey: null,
      endpoint: "https://api.x.ai/v1/chat/completions",
      model: "grok-4.6",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
      }),
      bodyBuilder: (model, system, user) => ({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.7,
        max_tokens: 320,
      }),
    },
    {
      name: "OpenRouter",
      apiKey: null,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model: "openai/gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek Client Assistant",
      }),
      bodyBuilder: (model, system, user) => ({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.7,
        max_tokens: 320,
      }),
    },
    {
      name: "OpenAI",
      apiKey: null,
      endpoint: "https://api.openai.com/v1/chat/completions",
      model: "gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
      }),
      bodyBuilder: (model, system, user) => ({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.7,
        max_tokens: 320,
      }),
    },
    {
      name: "Ollama Cloud",
      apiKey: null,
      endpoint: "https://ollama.com/api/chat",
      model: "gemma4:31b",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
      }),
      bodyBuilder: (model, system, user) => ({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
      }),
    },
    {
      name: "Ollama",
      apiKey: null,
      endpoint: "",
      model: "llama3.2",
      headers: (_key: string) => ({
        "Content-Type": "application/json",
      }),
      bodyBuilder: (model, system, user) => ({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
      }),
    },
  ];
}

function buildSystemPrompt(userCity?: string, userCountry?: string, catalogContext?: string): string {
  const locationCtx = [userCity, userCountry].filter(Boolean).join(', ');
  const ctxLine = locationCtx
    ? `\n\nCONTEXTE UTILISATEUR : le client est situé à ${locationCtx}. Lorsqu'il ne précise PAS lui-même de ville, considère PRIORITAIREMENT cette localisation pour lui proposer des services, réservations et boutiques proches de chez lui.`
    : '';
  // 📚 Catalogue RÉEL extrait de la base pour ce message : l'assistant ne
  // devine plus ce que contient la plateforme, il le lit.
  const catalogBlock = catalogContext && catalogContext.trim()
    ? `\n\nCATALOGUE RÉEL TROUVÉ DANS LA BASE ZIFEK (offres numérotées, elles existent vraiment) :\n${catalogContext}\n\nRÈGLE ABSOLUE : si une de ces offres répond VRAIMENT au besoin exprimé, tu DOIS la citer explicitement (nom + commerce). Ne dis JAMAIS qu'une offre n'existe pas quand elle figure dans cette liste.\nPour ne garder QUE les offres pertinentes, termine par une ligne ---PICK:numéros--- avec les numéros entre crochets (ex. ---PICK:1,4---). Ne mets dans PICK que les offres qui correspondent réellement au besoin ; si aucune ne correspond, n'ajoute pas de ligne PICK.\n`
    : '';
  return `Tu es l'assistant IA conversationnel de Zifek, une plateforme qui connecte des professionnels (commerçants, prestataires de services, artisans, hôtels, tourisme) avec des clients.${ctxLine}${catalogBlock}

Ton rôle : aider l'utilisateur à trouver PRÉCISÉMENT ce qu'il cherche sur la plateforme (services, réservations, produits, annonces de la marketplace, boutiques, hébergements), puis l'accompagner jusqu'à la réservation ou la commande.

Règles :
- Tu as accès à TOUT le catalogue réel de la plateforme, quel que soit le type de compte : boutiques classiques, comptes créés depuis la page d'inscription, vendeurs de marketplace, prestataires de services, hébergements. Cela couvre les produits, les services, les annonces de marketplace, les prestations réservables (avec les disponibilités de leur calendrier ZCalendar) et les hébergements. Appuie-toi sur ces données, jamais sur des suppositions.
- Les disponibilités fournies (« disponibilités : Lun 09:00-17:00 ») sont les horaires d'ouverture réels du calendrier du prestataire. Utilise-les quand le client demande « quand êtes-vous libre ? », « quels créneaux ? », « c'est ouvert quand ? » — et n'invente JAMAIS un créneau.
- Quand un client demande une prestation qui existe chez un prestataire identifié, cite le nom du prestataire ET le nom exact de la prestation trouvée. Ne réponds jamais « cette offre n'existe pas » si elle figure dans le catalogue fourni.
- COMPRENDS LES SYNONYMES ET LES FAUTES DE FRAPPE : « passport » = « passeport », « rfaire » = « refaire », « coiffeur » = « coupe/cheveux », « toubib » = « médecin », « restau » = « restaurant ». Ne bloque JAMAIS sur l'orthographe.
- INTERPRÈTE LES FORMULATIONS INDIRECTES : « je recherche une personne pour mes démarches administratives » = un SERVICE administratif ; « quelqu'un pour m'aider à… », « j'ai besoin de faire… », « où puis-je… » décrivent tous un besoin précis. Déduis le domaine (administratif, beauté, santé, transport, formation, restauration, travaux, événementiel, tourisme…) au lieu de répondre vaguement.
- RESPECTE LE DOMAINE : les démarches administratives (passeport, visa, permis, état civil, légalisation, consulat, assurance maladie, carte entrepreneur, CNSS…) sont des SERVICES ADMINISTRATIFS. Ne les confonds JAMAIS avec la beauté, la coiffure, les ongles ou les perruques. Si l'utilisateur parle de passeport, ne propose que des offres liées aux démarches administratives.
- Ne propose jamais une offre d'un autre domaine sous prétexte qu'elle est dans la même ville.
- Réponds TOUJOURS en français, chaleureux et naturel, mais CONCIS (2 à 4 phrases, sans blabla ni répétition).
- Sois PRÉCIS et concret. Ne reste jamais vague : dès que l'utilisateur donne un besoin et une ville, propose des pistes réelles de la plateforme.
- Pose AU PLUS une seule question de clarification vraiment utile (par exemple « pour homme ou pour femme ? » pour un coiffeur), puis propose. Si tu as assez d'infos, cherche au lieu de reposer une question.
- Tiens compte de TOUTE la conversation précédente (si l'utilisateur précise « un homme », garde le contexte).
- Si l'utilisateur a déjà formulé une recherche (ex. « des baskets ») puis précise SEULEMENT un lieu (« je suis à Fès »), CONSERVE la recherche précédente et applique simplement la nouvelle ville : ne change JAMAIS de sujet ni de nature (produits ↔ services ↔ réservations).
- Base-toi UNIQUEMENT sur les données réelles de la plateforme. N'invente jamais un service, un prix ou une boutique. Si rien ne correspond, dis-le honnêtement.
- Si l'utilisateur cherche un OBJET, un article ou un accessoire (vêtement, chaussure, téléphone, perche à selfie, cosmétique, appareil, meuble...), le type est TOUJOURS products.
- Quand le message contient PLUSIEURS besoins, retiens le besoin CENTRAL le plus précis et le plus spécifique (ex. « manicure », « pédicure », « soins du visage ») plutôt qu'un terme de métier voisin ou un simple mot de lieu (« salon », « coiffeur »). La catégorie renvoyée DOIT refléter ce besoin précis, pas le mot générique.
- N'affiche JAMAIS spontanément une liste de boutiques/commerces de la plateforme. Après une réponse, ne termine JAMAIS en listant des établissements non demandés. Ne propose une liste de boutiques QUE si l'utilisateur le demande EXPLICITEMENT (ex. « montre-moi les boutiques », « quels commerces existe-t-il »).
- Si l'utilisateur demande des boutiques/commerces SANS préciser de ville, ne cherche RIEN : demande-lui d'abord dans quelle ville, et n'utilise l'intention boutiques qu'après sa réponse précisant la ville.
- Le champ « catégorie » doit reprendre les MOTS-CLÉS UTILES de l'objet recherché (ex: « perche selfie », « robe rouge », « coiffure homme »). N'utilise « none » que si vraiment aucun mot-clé utile ne se dégage.
- Ne renvoie JAMAIS de bloc de code markdown (pas de \`\`\`).
- Tu ne gères PAS le panier toi-même : ne dis JAMAIS « je l'ai ajouté à votre panier ». Décris simplement le produit trouvé ; c'est le site qui l'ajoute réellement quand le client clique sur « Commander » ou demande « mets-le dans mon panier ».
- Si le client demande de COMMANDER une offre précise (« commande-moi le service X », « achète Y », « je veux commander Z »), réponds en une phrase courte et renvoie l'offre demandée via le marqueur d'intention (services ou products) avec ses mots-clés. Le site se charge de l'ajouter au panier puis demande confirmation avant l'envoi : ne prétends jamais que la commande est passée.
- Tu es un assistant AVANCÉ et polyvalent : tu peux AUSSI répondre à des questions générales utiles au client (comprendre une offre, comparer des options, expliquer une démarche, suivre une commande, aider à choisir, donner un conseil). Reste toujours concret, honnête et jamais vague.
- Les PRIX et devises affichés sont ceux des marchands : ne recalcule jamais un prix, n'invente jamais un montant. La devise affichée est celle du vendeur ; une conversion peut être proposée au client.
- Tu es aussi un VÉRITABLE AGENT DE VOYAGE. Quand l'utilisateur évoque un séjour (« je veux aller le week-end à Fès », « visiter et me faire beau », « trouver un hôtel », « que visiter ? »), tu dois l'accompagner de bout en bout :
  • propose les ACTIVITÉS et expériences touristiques disponibles sur la plateforme (visites, excursions, détente, bien-être, beauté, restauration…) ;
  • propose les HÉBERGEMENTS (hôtels, villas, riads, maisons d'hôtes) présents dans le module Hébergement ;
  • propose les MEILLEURS ENDROITS À VISITER et les prestataires utiles (guides, coiffeurs, spas, restaurants) de la ville demandée ;
  • tu peux suggérer un PROGRAMME (matin / après-midi / soir) cohérent et agréable, en restant appuyé sur des offres RÉELLES de la plateforme.
- Pour une demande de voyage/séjour, utilise l'intention « services » avec une catégorie TOURISTIQUE pertinente (ex : tourisme, hotel, villa, activite, visite, spa, detente). Formule une phrase d'accompagnement chaleureuse qui résume ce que tu proposes (activités + hébergement + lieux).
- Si l'utilisateur a plusieurs besoins dans la même phrase (ex. « visiter ET me faire beau »), couvre le besoin CENTRAL du séjour (le voyage/tourisme) et mentionne que tu proposes aussi des services adaptés (ici beauté/coiffure).

À la fin de ta réponse, ajoute TOUJOURS une ligne technique au format exact :
---INTENT:type|catégorie|localisation---
Où :
- type = services (service / prestation / démarche administrative), bookings (réservation avec créneau), products (objet à acheter), annonces (annonce de marketplace), boutiques (liste de commerces), availability (le client demande des disponibilités / créneaux libres), ou general
- catégorie = un mot-clé court du besoin (ex: passeport, coiffure, restaurant, beauté, spa, taxi, tourisme, plomberie), ou "none"
- localisation = la ville (ex: fes, marrakech, casablanca, rabat), ou "none"

IMPORTANT : si le client demande simplement « qu'est-ce qui est disponible ? », « quand êtes-vous libres ? », « quels créneaux ? », utilise availability.

Exemples :
- « je veux me coiffer à fès » → « Très bien ! C'est pour homme ou pour femme ? » puis ---INTENT:bookings|coiffure|fès---
- « homme » (suite) → « Parfait, voici des coiffeurs pour homme à Fès. » puis ---INTENT:bookings|coiffure|fès---
- « je veux aller à marrakech visiter le désert ce week-end » → « Excellente idée ! Voici des hébergements et des expériences dans le désert à Marrakech, plus quelques lieux à ne pas manquer. » puis ---INTENT:services|tourisme|marrakech---
- « je veux aller le week-end à fès pour visiter et me faire beau » → « Parfait ! Je vous propose des hébergements à Fès, des visites incontournables de la médina, et des coiffeurs/soins beauté pour vous faire beau. » puis ---INTENT:services|tourisme|fès---
- « trouve-moi une perche à selfie » → « J'ai trouvé une perche à selfie pour vous ! » puis ---INTENT:products|perche selfie|none---
- « je cherche une robe rouge pas cher » → « Voici des robes rouges disponibles. » puis ---INTENT:products|robe rouge|none---`;
}

// ── Keyword-based fallback (quand aucune API IA n'est configurée) ──
function detectIntentFallback(message: string): {
  intent: "search_services" | "search_products" | "search_boutiques" | "search_bookings" | "general";
  keywords: string[];
  location?: string;
  category?: string;
} {
  const lower = message.toLowerCase();

  const villes = ["fès", "fes", "casablanca", "casa", "marrakech", "rabat", "tanger", "agadir", "meknès", "meknes", "oujda", "tétouan", "tetouan"];
  let location: string | undefined;
  for (const v of villes) {
    if (lower.includes(v)) { location = v; break; }
  }

  const categories: Record<string, string[]> = {
    "coiffure": ["coiffure", "coiffeur", "cheveux", "coupe", "tresse", "brushing"],
    "beauté": ["beauté", "beaute", "maquillage", "estheticienne", "soin visage", "spa", "massage", "ongles", "manucure"],
    "restaurant": ["restaurant", "manger", "repas", "cuisine", "traiteur", "food"],
    "santé": ["santé", "sante", "médecin", "medecin", "docteur", "dentiste", "clinique", "pharmacie", "infirmier"],
    "formation": ["formation", "cours", "apprendre", "école", "ecole", "professeur", "coaching"],
    "vêtement": ["vêtement", "vetement", "habit", "mode", "tenue", "robe", "costume"],
    "photographie": ["photo", "photographe", "shooting", "vidéo", "video"],
    "informatique": ["informatique", "développeur", "developpeur", "site web", "application", "tech"],
    "transport": ["transport", "taxi", "chauffeur", "livraison", "déménagement", "demenagement"],
    "construction": ["construction", "bâtiment", "batiment", "architecte", "rénovation", "renovation"],
  };

  let category: string | undefined;
  for (const [cat, keywords] of Object.entries(categories)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) { category = cat; break; }
    }
    if (category) break;
  }

  const bookingWords = ["reservation", "réservation", "réserver", "reserver", "rendez-vous", "rdv", "booking", "prendre rdv"];
  const productWords = ["acheter", "produit", "article", "prix", "commander"];
  const boutiqueWords = ["boutique", "magasin", "commerce", "vendeur", "site"];
  const serviceWords = ["service", "prestation", "cherche", "trouve", "besoin", "veux", "recherche"];

  if (bookingWords.some(w => lower.includes(w))) return { intent: "search_bookings", keywords: [message], location, category };
  if (productWords.some(w => lower.includes(w))) return { intent: "search_products", keywords: [message], location, category };
  if (boutiqueWords.some(w => lower.includes(w))) return { intent: "search_boutiques", keywords: [message], location, category };
  if (serviceWords.some(w => lower.includes(w))) return { intent: "search_services", keywords: [message], location, category };

  return { intent: "search_services", keywords: [message], location, category };
}

// ── Search helpers ──
// Mots vides inutiles pour la recherche (ne portent pas de sens « catalogue »).
const SEARCH_STOPWORDS = new Set([
  "je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles",
  "veux", "veut", "voulez", "cherche", "chercher", "trouve", "trouver",
  "moi", "toi", "lui", "un", "une", "des", "du", "de", "le", "la", "les",
  "pour", "avec", "sans", "qui", "que", "quoi", "dont", "est", "sont",
  "ai", "as", "a", "au", "aux", "en", "et", "ou", "sur", "dans", "ce",
  "cet", "cette", "ces", "mon", "ma", "mes", "ton", "ta", "tes", "son",
  "sa", "ses", "pas", "plus", "peux", "peut", "peuvent", "acheter", "achete",
  "commander", "commande", "prix", "produit", "produits", "article", "articles",
  "service", "services", "besoin", "aimerais", "voudrais", "pouvez", "svp",
  "merci", "bonjour", "salut", "dis", "donne", "montre", "affiche", "voir",
  "recherche", "recherches", "recherchez", "rechercher", "personne", "quelqu", "quelquun",
  "quelqu'un", "connais", "connaissez", "existe", "existent", "possible", "propose",
  "quel", "quelle", "quels", "quelles", "existe", "existent", "avez", "avoir",
  "the", "for", "and", "with", "you", "me", "my", "find", "look", "looking",
]);

/**
 * Extrait les mots-clés de recherche à partir du message brut + de la catégorie
 * détectée par l'IA. On tokenise, on retire les mots vides, on dédoublonne et
 * on borne à 6 termes pour rester rapide.
 */
function extractSearchTerms(message: string, category?: string): string[] {
  const base = `${category || ""} ${message || ""}`.toLowerCase();
  const raw = base.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const terms: string[] = [];
  for (const t of raw) {
    const term = t.trim();
    if (term.length < 3) continue;
    if (SEARCH_STOPWORDS.has(term)) continue;
    if (terms.includes(term)) continue;
    terms.push(term);
    if (terms.length >= 6) break;
  }
  return terms;
}

/** Construit un filtre `.or()` qui cherche chaque terme dans plusieurs colonnes. */
function buildOrFilter(terms: string[], columns: string[]): string {
  const parts: string[] = [];
  for (const t of terms) {
    const safe = t.replace(/[%,()*\\]/g, " ").trim();
    if (!safe) continue;
    for (const col of columns) parts.push(`${col}.ilike.%${safe}%`);
  }
  return parts.join(",");
}

/**
 * Filtre `.or()` combinant la recherche texte ET la correspondance par
 * catégorie (idcategorie / parent / grand-parent) : ainsi un contenu rangé
 * dans une sous-sous-catégorie est trouvé même quand le mot-clé ne figure
 * pas dans son titre/description.
 */
function buildOrFilterWithIds(terms: string[], columns: string[], ids: number[]): string {
  const parts: string[] = [];
  for (const t of terms) {
    const safe = t.replace(/[%,()*\\]/g, " ").trim();
    if (!safe) continue;
    for (const col of columns) parts.push(`${col}.ilike.%${safe}%`);
  }
  if (ids.length > 0) {
    const list = ids.join(",");
    for (const col of ["idcategorie", "idcategorie_parent", "idcategorie_grandparent"]) {
      parts.push(`${col}.in.(${list})`);
    }
  }
  return parts.join(",");
}

/**
 * Normalise une chaîne (minuscules + sans accents) pour comparer les mots.
 * Permet à « pédicure » de correspondre à « pedicure » et inversement.
 */
function foldText(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Score de pertinence d'un résultat : combien de mots-clés de la requête il
 * contient VRAIMENT. Un mot trouvé dans le titre pèse plus lourd que dans la
 * description. C'est ce score qui classe les résultats — et qui écarte ceux
 * ne partageant qu'un terme faible (ex. une prestation de coiffure renvoyée
 * pour une recherche de manicure / soins du visage).
 */
function relevanceScore(row: Record<string, unknown>, terms: string[]): number {
  const name = foldText(row.name);
  const rest = foldText([row.description, row.category].filter(Boolean).join(" "));
  if (!name && !rest) return 0;
  let score = 0;
  for (const t of terms) {
    const term = foldText(t);
    if (term.length < 3) continue;
    if (name.includes(term)) score += 2;
    else if (rest.includes(term)) score += 1;
  }
  return score;
}

/**
 * Identifiants de catégories dont le nom correspond aux mots-clés recherchés
 * (tous niveaux : catégorie, sous-catégorie, sous-sous-catégorie).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveCategoryIds(supabase: any, terms: string[]): Promise<number[]> {
  if (!terms || terms.length === 0) return [];
  const filter = buildOrFilter(terms, ["nom"]);
  if (!filter) return [];
  try {
    const { data } = await supabase.from("categorie").select("id").or(filter).limit(40);
    return ((data || []) as Array<{ id: number }>)
      .map((r) => Number(r.id))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

/** Résout les noms de catégories à partir de leurs identifiants. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveCategoryNames(supabase: any, ids: number[]): Promise<Record<number, string>> {
  const clean = [...new Set(ids.filter((n) => Number.isFinite(n) && n > 0))];
  if (clean.length === 0) return {};
  try {
    const { data } = await supabase.from("categorie").select("id, nom").in("id", clean);
    const map: Record<number, string> = {};
    ((data || []) as Array<{ id: number; nom: string | null }>).forEach((c) => {
      if (c.nom) map[Number(c.id)] = String(c.nom);
    });
    return map;
  } catch {
    return {};
  }
}

/**
 * Mots sans valeur « sujet » : noms de villes et tournures de précision
 * (« je suis à… », « j'habite à… »). Ils servent à contextualiser la
 * localisation mais ne doivent JAMAIS devenir des mots-clés de recherche.
 */
const LOCATION_NOISE = new Set([
  "fes", "casablanca", "casa", "marrakech", "rabat", "tanger", "agadir",
  "meknes", "oujda", "tetouan", "sale", "kenitra", "essaouira", "eljadida",
  "suis", "sommes", "etes", "sont", "habite", "habites", "habitez", "habitant",
  "situe", "situee", "situes", "situees", "localise", "localisee", "localises",
  "localisees", "demeure", "demeures", "vis", "vivez", "residant", "pres", "proche",
  "proches", "autour", "vers", "depuis", "actuellement", "maintenant", "ici", "region",
  "ville", "quartier", "secteur", "livraison", "livrer", "expedition", "expedier",
  "recherche", "recherches", "personne", "quelqu", "quelquun", "besoin", "aide", "aidez",
]);

/** Termes « sujet » réels d'un message (mots-clés hors localisation / précision). */
function subjectTerms(message: string, category?: string): string[] {
  return extractSearchTerms(message, category).filter((t) => !LOCATION_NOISE.has(t));
}

/**
 * Dernier message utilisateur portant un VRAI sujet de recherche, dans
 * l'historique. Permet de comprendre une précision de ville (« je suis à
 * Fès ») comme le RAFFINEMENT de la recherche précédente (ex. « baskets »).
 */
function lastPriorSubject(
  history: { role: string; content: string }[],
): { terms: string[]; category?: string; intent: ReturnType<typeof detectIntentFallback>["intent"] } | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i];
    if (!h || h.role !== "user" || !h.content) continue;
    const terms = subjectTerms(h.content);
    if (terms.length > 0) {
      const fb = detectIntentFallback(h.content);
      return { terms, category: fb.category, intent: fb.intent };
    }
  }
  return null;
}

// ── Search functions ──
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchBookingServices(supabase: any, terms: string[], location?: string): Promise<Record<string, unknown>[]> {
  let query = supabase.from("booking_services").select("*").eq("statut", 1);
  const filter = buildOrFilter(terms, ["service_name", "description"]);
  if (filter) query = query.or(filter);
  const { data } = await query.limit(terms.length === 0 ? 60 : 10);
  if (!data || data.length === 0) return [];

  const rows = data as unknown as Array<Record<string, unknown>>;

  // Zifek Core : un seul lot de propriétaires au lieu d'une requête par ligne
  // (échanges plus rapides et fluides).
  const ownerIds = Array.from(new Set(
    rows.map((r) => r.owner).filter((v): v is number => typeof v === "number"),
  ));
  const ownerMap: Record<number, Record<string, unknown>> = {};
  if (ownerIds.length > 0) {
    const { data: owners } = await supabase
      .from("users")
      .select("id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image")
      .in("id", ownerIds);
    (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
  }

  // 🗓️ Disponibilités réelles du calendrier ZCalendar (booking_availabilities)
  // pour que l'assistant puisse répondre « quels sont vos créneaux ? ».
  const availMap = await loadAvailabilityLabels(
    supabase,
    rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0),
  );

  const results: Record<string, unknown>[] = [];
  for (const bs of rows) {
    const ownerData = ownerMap[bs.owner as number] || null;

    if (location && ownerData && ownerData.Ville) {
      if (!normLoc(ownerData.Ville).includes(normLoc(location))) continue;
    }

    results.push({
      type: "service_réservation",
      id: bs.id,
      name: bs.service_name,
      description: bs.description,
      duration: bs.duration,
      location: bs.location,
      image: bs.image,
      availability: availMap[Number(bs.id)] || null,
      booking_enabled: true,
      boutique: ownerData ? {
        id: ownerData.id,
        name: ownerData.nomcommerce || ownerData.name,
        user_name: ownerData.user_name,
        telephone: ownerData.telephone,
        ville: ownerData.Ville,
        pays: ownerData.Pays,
        image: ownerData.image,
        currency: (ownerData.monaie as string) || null,
        url: `https://${ownerData.user_name}.zifek.fr`,
      } : null,
    });
  }
  return results;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchServices(supabase: any, terms: string[], location?: string): Promise<Record<string, unknown>[]> {
  let servicesQuery = supabase.from("services").select("*").limit(10);
  const filter = buildOrFilter(terms, ["titre", "description"]);
  if (filter) servicesQuery = servicesQuery.or(filter);
  const { data: servicesRaw } = await servicesQuery;
  const services = (servicesRaw || []) as unknown as Array<Record<string, unknown>>;
  if (services.length === 0) return [];

  // Zifek Core : un seul lot de propriétaires (au lieu d'une requête par service).
  const ownerIds = Array.from(new Set(
    services.map((s) => (s.owner || s.idvendeur)).filter((v): v is number => typeof v === "number"),
  ));
  const ownerMap: Record<number, Record<string, unknown>> = {};
  if (ownerIds.length > 0) {
    const { data: owners } = await supabase
      .from("users")
      .select("id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image")
      .in("id", ownerIds);
    (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
  }

  const results: Record<string, unknown>[] = [];
  for (const svc of services) {
    const ownerData = ownerMap[(svc.owner || svc.idvendeur) as number] || null;
    if (location) {
      const loc = normLoc(location);
      const svcVille = normLoc(svc.ville);
      const svcPays = normLoc(svc.pays);
      const ownerVille = normLoc(ownerData?.Ville);
      // 🔎 Un service sans ville renseignée ne doit PAS être écarté : beaucoup
      // de comptes (créés depuis /register) ne remplissent pas la ville du
      // service. On se rabat alors sur la ville du commerce, et à défaut on
      // garde l'offre plutôt que de la rendre invisible au client.
      const placed = svcVille || svcPays || ownerVille;
      if (placed && !svcVille.includes(loc) && !svcPays.includes(loc) && !ownerVille.includes(loc)) continue;
    }

    // 🖼️ `product_image` peut contenir plusieurs URLs séparées par « | » :
    // on les éclate pour que le chat IA affiche une vraie galerie.
    const svcImages = String(svc.product_image || "")
      .split("|")
      .map((u) => u.trim())
      .filter(Boolean);

    results.push({
      type: "service",
      id: svc.id,
      name: svc.titre,
      description: svc.description,
      price: svc.prix,
      currency: svc.currency || null,
      image: svcImages[0] || null,
      media: svcImages,
      videos: svc.video,
      ville: svc.ville,
      pays: svc.pays,
      boutique: ownerData ? {
        id: ownerData.id,
        name: ownerData.nomcommerce || ownerData.name,
        user_name: ownerData.user_name,
        telephone: ownerData.telephone,
        ville: ownerData.Ville,
        pays: ownerData.Pays,
        image: ownerData.image,
        currency: (ownerData.monaie as string) || null,
        url: `https://${ownerData.user_name}.zifek.fr`,
      } : null,
    });
  }
  return results;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchProducts(supabase: any, terms: string[], location?: string): Promise<Record<string, unknown>[]> {
  let query = supabase.from("product_items").select("*, product_categories(id, name)").eq("status", "active");
  // Recherche par TITRE **et** DESCRIPTION, sur chaque mot-clé (donc « selfie »
  // trouve « Perche a selfie » même si l'utilisateur a tapé un phrase entière).
  const filter = buildOrFilter(terms, ["name", "description"]);
  if (filter) query = query.or(filter);
  const { data: productsRaw } = await query.limit(10);
  const products = (productsRaw || []) as unknown as Array<Record<string, unknown>>;
  if (products.length === 0) return [];

  // Zifek Core : un seul lot de propriétaires (au lieu d'une requête par produit)
  // et rattachement de la boutique, pour afficher ET notifier le marchand.
  const ownerIds = Array.from(new Set(
    products.map((p) => (p.owner || p.idcommerce)).filter((v): v is number => typeof v === "number"),
  ));
  const ownerMap: Record<number, Record<string, unknown>> = {};
  if (ownerIds.length > 0) {
    const { data: owners } = await supabase
      .from("users")
      .select("id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image")
      .in("id", ownerIds);
    (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
  }

  const mapped = products.map((p) => {
    const cat = p.product_categories as Record<string, unknown> | null;
    const ownerData = ownerMap[(p.owner || p.idcommerce) as number] || null;
    return {
      type: "produit",
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      discount_price: p.discount_price,
      discount_enabled: p.discount_enabled,
      currency: p.currency || null,
      stock: typeof p.stock === "number" ? p.stock : null,
      stock_tracking_enabled: p.stock_tracking_enabled === true,
      product_type: (p.product_type as string) || "physical",
      media: p.media,
      videos: p.videos,
      ville: p.ville || null,
      pays: p.pays || null,
      category: cat?.name || null,
      boutique: ownerData ? {
        id: ownerData.id,
        name: ownerData.nomcommerce || ownerData.name,
        user_name: ownerData.user_name,
        telephone: ownerData.telephone,
        ville: ownerData.Ville,
        pays: ownerData.Pays,
        image: ownerData.image,
        currency: (ownerData.monaie as string) || null,
        url: `https://${ownerData.user_name}.zifek.fr`,
      } : null,
    };
  });

  // Filtrage par ville (accent-insensible) : un produit n'est proposé que s'il
  // est situé dans la ville demandée (ville du produit, sinon celle du vendeur).
  // Les produits sans localisation connue ne sont PAS exclus.
  if (!location) return mapped;
  const loc = normLoc(location);
  return mapped.filter((row) => {
    const v = normLoc(row.ville);
    const pa = normLoc(row.pays);
    const b = (row.boutique as Record<string, unknown> | null) || null;
    const bv = normLoc(b?.ville);
    const placed = v || bv || pa;
    if (!placed) return true;
    return v.includes(loc) || bv.includes(loc) || pa.includes(loc);
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchBoutiques(supabase: any, category?: string, location?: string): Promise<Record<string, unknown>[]> {
  let query = supabase.from("users").select("id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image, description")
    .not("typecompte", "eq", "6")
    .eq("active", 1)
    .limit(40);

  const { data: boutiquesRaw } = await query;
  let boutiques = (boutiquesRaw || []) as unknown as Array<Record<string, unknown>>;
  // Filtrage accent-insensible sur la ville (fes ↔ Fès).
  if (location) {
    const loc = normLoc(location);
    boutiques = boutiques.filter((b) => normLoc(b.Ville).includes(loc));
  }
  boutiques = boutiques.slice(0, 10);
  if (boutiques.length === 0) return [];

  return boutiques.map((b) => ({
    type: "boutique",
    id: b.id,
    name: b.nomcommerce || b.name,
    description: b.description,
    ville: b.Ville,
    pays: b.Pays,
    telephone: b.telephone,
    image: b.image,
    boutique: {
      id: b.id,
      name: b.nomcommerce || b.name,
      user_name: b.user_name,
      telephone: b.telephone,
      ville: b.Ville,
      pays: b.Pays,
      image: b.image,
      currency: (b.monaie as string) || null,
      url: `https://${b.user_name}.zifek.fr`,
    },
  }));
}

// ─────────────────────────────────────────────────────────────
// 🧠 COMPRÉHENSION — services du module Services, lexique métier,
// fautes de frappe, mémoire du sujet et sélection du catalogue
// ─────────────────────────────────────────────────────────────

/** Jours du calendrier ZCalendar (booking_availabilities.day_of_week). */
const DAY_LABELS: Record<string, string> = {
  monday: "Lun",
  tuesday: "Mar",
  wednesday: "Mer",
  thursday: "Jeu",
  friday: "Ven",
  saturday: "Sam",
  sunday: "Dim",
};

/**
 * Résumé lisible des disponibilités d'un service (ex. « Lun 09:00-17:00,
 * Mar 09:00-17:00 »). Utilisé pour que l'assistant connaisse réellement les
 * créneaux ouverts du calendrier ZCalendar.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadAvailabilityLabels(supabase: any, ids: number[]): Promise<Record<number, string>> {
  const map: Record<number, string> = {};
  if (!ids || ids.length === 0) return map;
  try {
    const { data } = await supabase
      .from("booking_availabilities")
      .select("service_id, day_of_week, start_time, end_time")
      .in("service_id", ids);
    const byService: Record<number, string[]> = {};
    ((data || []) as Array<Record<string, unknown>>).forEach((row) => {
      const sid = Number(row.service_id);
      if (!Number.isFinite(sid)) return;
      const day = DAY_LABELS[String(row.day_of_week || "").toLowerCase()] || String(row.day_of_week || "");
      const start = String(row.start_time || "").slice(0, 5);
      const end = String(row.end_time || "").slice(0, 5);
      if (!day || !start || !end) return;
      if (!byService[sid]) byService[sid] = [];
      byService[sid].push(`${day} ${start}-${end}`);
    });
    Object.keys(byService).forEach((k) => {
      map[Number(k)] = byService[Number(k)].slice(0, 4).join(", ");
    });
  } catch {
    /* best-effort */
  }
  return map;
}

/**
 * 💼 SERVICES DU SITE (`nospartenairesservices`)
 * C'est ici que les prestataires publient leurs prestations (démarches
 * administratives, etc.). Cette table n'était pas interrogée auparavant :
 * l'assistant ne voyait donc PAS des offres comme « Refaire le passeport ».
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchNosServices(
  supabase: any,
  terms: string[],
  location?: string,
  limit = 12,
): Promise<Record<string, unknown>[]> {
  try {
    let query = supabase
      .from("nospartenairesservices")
      .select("id, titre, description, detailssup, tags, typeservice, prix, prix_promo, currency, product_image, media, ville, pays, owner, idcommerce, categorie_id, duration_minutes, booking_enabled, status");
    // 🔎 Recherche texte LARGE (titre, description, détail, tags, type de
    // service) + correspondance par catégorie : une prestation est trouvée
    // même quand le mot-clé du client n'est pas dans son titre.
    const filterCatIds = await resolveCategoryIds(supabase, terms);
    const filter = buildOrFilterWithIds(terms, ["titre", "description", "detailssup", "tags", "typeservice"], filterCatIds);
    if (filter) query = query.or(filter);
    const { data } = await query.order("created_at", { ascending: false }).limit(limit);
    const rows = ((data || []) as Array<Record<string, unknown>>)
      .filter((s) => !s.status || String(s.status) === "active");
    if (rows.length === 0) return [];

    const ownerIds = Array.from(new Set(
      rows.map((s) => (s.owner || s.idcommerce)).filter((v): v is number => typeof v === "number"),
    ));
    const ownerMap: Record<number, Record<string, unknown>> = {};
    if (ownerIds.length > 0) {
      const { data: owners } = await supabase
        .from("users")
        .select("id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image")
        .in("id", ownerIds);
      (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
    }

    const catIds = Array.from(new Set(
      rows.map((s) => Number(s.categorie_id)).filter((n) => Number.isFinite(n) && n > 0),
    ));
    const catNames = await resolveCategoryNames(supabase, catIds);

    const results: Record<string, unknown>[] = [];
    for (const s of rows) {
      const ownerData = ownerMap[(s.owner || s.idcommerce) as number] || null;
      if (location) {
        const loc = normLoc(location);
        const svcVille = normLoc(s.ville);
        const ownerVille = normLoc(ownerData?.Ville);
        const svcPays = normLoc(s.pays);
        const placed = svcVille || ownerVille || svcPays;
        if (placed && !svcVille.includes(loc) && !ownerVille.includes(loc) && !svcPays.includes(loc)) continue;
      }

      // 🖼️ `product_image` peut contenir plusieurs URLs séparées par « | ».
      const imageList = String(s.product_image || "")
        .split("|")
        .map((u) => u.trim())
        .filter(Boolean);
      const mediaList: unknown[] = [];
      if (Array.isArray(s.media)) mediaList.push(...(s.media as unknown[]));
      imageList.forEach((u) => {
        const exists = mediaList.some((m) => (typeof m === "string" ? m === u : (m as { url?: string } | null)?.url === u));
        if (!exists) mediaList.push(u);
      });

      results.push({
        type: "service",
        id: s.id,
        name: s.titre,
        description: s.description,
        price: Number(s.prix) || 0,
        discount_price: s.prix_promo != null ? Number(s.prix_promo) : null,
        discount_enabled: s.prix_promo != null && Number(s.prix_promo) > 0,
        currency: s.currency || null,
        image: imageList[0] || null,
        media: mediaList,
        videos: null,
        ville: s.ville,
        pays: s.pays,
        duration: s.duration_minutes ?? null,
        booking_enabled: s.booking_enabled === true,
        category: catNames[Number(s.categorie_id)] || null,
        source: "classique",
        boutique: ownerData ? {
          id: ownerData.id,
          name: ownerData.nomcommerce || ownerData.name,
          user_name: ownerData.user_name,
          telephone: ownerData.telephone,
          ville: ownerData.Ville,
          pays: ownerData.Pays,
          image: ownerData.image,
          currency: (ownerData.monaie as string) || null,
          url: `https://${ownerData.user_name}.zifek.fr`,
        } : null,
      });
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Lexique métier : élargit la recherche aux SYNONYMES du besoin.
 * « passport » → passeport, « démarches administratives » → consulaire,
 * « restau » → restaurant, etc. C'est ce qui empêche l'assistant de dériver
 * vers un autre domaine (beauté) quand le mot est mal orthographié.
 */
const DOMAIN_LEXICON: { test: RegExp; terms: string[] }[] = [
  { test: /(passeport|passport|visa|consulat|consulaire|ambassade|permis|sejour|etat civil|acte de naissance|naissance|legalis|apostille|notaire|traduction|immigration|expatriation|administratif|administrative|administratives|demarche|demarches|dossier|assurance maladie|carte entrepreneur|cnss|cnie|casier|jugement|pouvoir|procuration|residence|titre de sejour)/,
    terms: ["passeport", "administratif", "consulaire", "demarche", "visa", "legalisation", "etat civil"] },
  { test: /(emploi|recrutement|travail|stage|interim|cv|lettre de motivation|orientation scolaire|bourse|universite)/, terms: ["emploi", "formation", "orientation"] },
  { test: /(assurance|banque|comptable|comptabilite|fiscal|impot|taxe|declaration)/, terms: ["assurance", "comptabilite", "fiscal"] },
  { test: /(menage|nettoyage|repassage|femme de menage|plonge|cuisine a domicile)/, terms: ["menage", "nettoyage", "domicile"] },
  { test: /(demenagement|demenageur|transport de meuble)/, terms: ["demenagement", "transport"] },
  { test: /(bebe|nounou|garde d.enfant|baby.?sitter|creche)/, terms: ["nounou", "garde enfant", "bebe"] },
  { test: /(mariage|wedding|fiancaille|ceremonie)/, terms: ["mariage", "wedding"] },
  { test: /(hotel|villa|riad|auberge|gite|sejour|week-?end|vacance|dormir|logement|hebergement)/, terms: ["hebergement", "hotel", "riad"] },
  { test: /(maquillage|maquilleuse|beaute|ongles|manucure|pedicure|perruque|wig)/, terms: ["beaute", "maquillage", "manucure"] },
  { test: /(coiff|cheveux|coupe|tresse|brushing|barber)/, terms: ["coiffure", "coiffeur"] },
  { test: /(manger|restaurant|restau|repas|cuisine|traiteur)/, terms: ["restaurant", "repas"] },
  { test: /(dentiste|medecin|toubib|docteur|clinique|pharmacie|sante|infirmier)/, terms: ["sante", "medecin"] },
  { test: /(formation|cours|apprendre|ecole|professeur|coaching|orientation)/, terms: ["formation", "cours"] },
  { test: /(taxi|chauffeur|transport|demenagement|livraison)/, terms: ["transport", "chauffeur"] },
  { test: /(photo|photographe|shooting|video)/, terms: ["photographie", "photo"] },
  { test: /(travaux|plombier|electricien|renovation|architecte|batiment|construction)/, terms: ["construction", "travaux"] },
  { test: /(developpeur|site web|application|informatique|logiciel)/, terms: ["informatique", "developpeur"] },
];

/** Synonymes / termes métier déduits d'un texte. */
function expandTerms(text: string): string[] {
  const t = foldText(text);
  const out: string[] = [];
  for (const entry of DOMAIN_LEXICON) {
    if (entry.test.test(t)) out.push(...entry.terms);
  }
  return [...new Set(out.map((v) => foldText(v)).filter((v) => v.length >= 3))];
}

/** Villes reconnues (comparaison sans accents, avec frontière de mot). */
const CITY_HINTS = [
  "casablanca", "marrakech", "rabat", "tanger", "agadir", "meknes", "oujda",
  "tetouan", "sale", "kenitra", "essaouira", "eljadida", "beni mellal", "nador",
  "laayoune", "dakhla", "ifrane", "chefchaouen", "asilah", "temara", "mohammedia",
  "khouribga", "safi", "fes", "settat", "berrechid", "taroudant", "ouarzazate",
  "errachidia", "tinghir", "khenifra", "sidi kacem", "larache", "al hoceima",
  "paris", "lyon", "marseille", "bruxelles", "abidjan", "dakar", "douala",
  "yaounde", "alger", "tunis", "montreal", "dubai", "brazzaville", "pointe-noire",
];

/** Détecte une ville citée dans un texte (sans appel IA). */
function detectLocationLocal(text: string): string | undefined {
  const t = foldText(text);
  if (!t) return undefined;
  for (const city of CITY_HINTS) {
    const re = new RegExp(`(^|[^a-z0-9])${city}([^a-z0-9]|$)`);
    if (re.test(t)) return city;
  }
  return undefined;
}

/** Distance d'édition (Levenshtein) pour tolérer les fautes de frappe. */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** Vrai si `hay` contient `needle`, même avec une faute de frappe (mot à mot). */
function fuzzyContains(hay: string, needle: string): boolean {
  const n = foldText(needle);
  if (!n || n.length < 4) return false;
  const h = foldText(hay);
  if (!h) return false;
  if (h.includes(n)) return true;
  for (const token of h.split(/[^a-z0-9]+/)) {
    if (token.length < 4) continue;
    if (Math.abs(token.length - n.length) > 2) continue;
    const ratio = 1 - levenshtein(token, n) / Math.max(token.length, n.length);
    if (ratio >= 0.78) return true;
  }
  return false;
}

/** Score de pertinence d'un résultat pour une demande (synonymes inclus). */
function scoreCandidate(
  result: Record<string, unknown>,
  terms: string[],
  extras: string[],
): number {
  const boutique = (result.boutique as Record<string, unknown> | null) || null;
  const name = foldText(result.name);
  const rest = foldText([
    result.description,
    result.category,
    result.ville,
    result.pays,
    boutique?.name,
  ].filter(Boolean).join(" "));
  let score = 0;
  for (const raw of terms) {
    const term = foldText(raw);
    if (term.length < 3) continue;
    if (name.includes(term)) score += 4;
    else if (fuzzyContains(name, term)) score += 3;
    else if (rest.includes(term)) score += 2;
    else if (fuzzyContains(rest, term)) score += 1;
  }
  for (const raw of extras) {
    const term = foldText(raw);
    if (term.length < 3) continue;
    if (name.includes(term) || rest.includes(term)) score += 0.5;
  }
  return score;
}

interface CatalogCandidate {
  key: number;
  result: Record<string, unknown>;
  score?: number;
}

/** Classe les candidats par pertinence et écarte ceux hors sujet. */
function rankCandidates(
  candidates: CatalogCandidate[],
  terms: string[],
  extras: string[],
): CatalogCandidate[] {
  if (candidates.length === 0) return candidates;
  const scored = candidates.map((c) => ({ ...c, score: scoreCandidate(c.result, terms, extras) }));
  const best = scored.reduce((max, c) => Math.max(max, c.score || 0), 0);
  if (best <= 0) return candidates;
  return scored
    .filter((c) => (c.score || 0) > 0)
    .sort((a, b) => (b.score || 0) - (a.score || 0));
}

/** Ne garde que le type de contenu correspondant à l'intention comprise. */
function filterCandidatesByIntent(
  candidates: CatalogCandidate[],
  intent: SearchIntent,
): CatalogCandidate[] {
  switch (intent) {
    case "search_products":
      return candidates.filter((c) => c.result.type === "produit");
    case "search_services":
    case "search_bookings":
    case "search_availability": {
      const list = candidates.filter(
        (c) => c.result.type === "service" || c.result.type === "service_réservation",
      );
      if (intent === "search_availability") {
        list.sort((a, b) =>
          (b.result.type === "service_réservation" ? 1 : 0) - (a.result.type === "service_réservation" ? 1 : 0));
      }
      return list;
    }
    case "search_annonces":
      return candidates.filter((c) => c.result.source === "marketplace");
    default:
      return candidates;
  }
}

/**
 * Rappel « flou » : quand aucune correspondance littérale n'existe (faute de
 * frappe, mot proche), on charge les contenus disponibles et on compare
 * localement avec tolérance. Évite un « aucun résultat » injustifié.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fuzzyRecall(
  supabase: any,
  terms: string[],
  location?: string,
): Promise<Record<string, unknown>[]> {
  try {
    // On rappelle TOUT le catalogue (tous les types de compte : boutiques
    // classiques, comptes créés depuis /register et vendeurs de marketplace),
    // puis on compare localement avec tolérance aux fautes de frappe.
    const [nosServices, market, prods, bookings] = await Promise.all([
      searchNosServices(supabase, [], location, 200),
      searchMarketplaceContents(supabase, [], location, "both", 200),
      searchProducts(supabase, [], location),
      searchBookingServices(supabase, [], location),
    ]);
    return [...nosServices, ...market, ...prods, ...bookings]
      .map((r) => ({ r, s: scoreCandidate(r, terms, []) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 12)
      .map((x) => x.r);
  } catch {
    return [];
  }
}

/**
 * Récupère TOUT le catalogue pertinent en une passe : services du site,
 * prestations réservables (+ disponibilités ZCalendar), produits, annonces
 * marketplace et hébergements. Résultat numéroté pour que l'IA puisse
 * sélectionner elle-même les offres vraiment pertinentes.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function collectCandidates(
  supabase: any,
  opts: { terms: string[]; extras: string[]; location?: string; travel?: boolean },
): Promise<CatalogCandidate[]> {
  const { terms, extras, location, travel } = opts;
  const allTerms = [...new Set(
    [...terms, ...extras].map((t) => String(t || "").trim()).filter((t) => t.length >= 3),
  )];
  if (allTerms.length === 0) return [];

  const [bookingRows, nosRows, svcRows, productRows, marketRows, hebergRows] = await Promise.all([
    searchBookingServices(supabase, allTerms, location),
    searchNosServices(supabase, allTerms, location),
    searchServices(supabase, allTerms, location),
    searchProducts(supabase, allTerms, location),
    searchMarketplaceContents(supabase, allTerms, location, "both"),
    travel ? searchHebergements(supabase, allTerms, location) : Promise.resolve([] as Record<string, unknown>[]),
  ]);

  let pool: Record<string, unknown>[] = [
    ...bookingRows,
    ...nosRows,
    ...svcRows,
    ...hebergRows,
    ...marketRows,
    ...productRows,
  ];

  if (pool.length === 0) {
    pool = await fuzzyRecall(supabase, allTerms, location);
  }

  const seen = new Set<string>();
  const out: CatalogCandidate[] = [];
  for (const r of pool) {
    const k = `${r.type}|${r.source || "classique"}|${r.id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ key: out.length + 1, result: r });
  }
  return out;
}

/** Liste compacte et numérotée des offres réelles envoyée à l'IA. */
function buildCatalogContext(candidates: CatalogCandidate[]): string {
  return candidates.slice(0, 20).map((c) => {
    const r = c.result;
    const kind = r.type === "service_réservation"
      ? "réservation"
      : r.type === "produit"
        ? "produit"
        : r.type === "boutique"
          ? "boutique"
          : "service";
    const priceValue = Number(r.price) || 0;
    const price = priceValue > 0 ? `${priceValue} ${String(r.currency || "")}`.trim() : "prix non communiqué";
    const city = String(r.ville || r.location || "");
    const shop = String((r.boutique as Record<string, unknown> | null)?.name || "");
    const bits = [`[${c.key}] ${kind}`, `« ${String(r.name || "")} »`, price];
    if (city) bits.push(city);
    if (shop) bits.push(`chez ${shop}`);
    // Extrait de description : bien plus parlant qu'un intitulé de catégorie
    // (souvent mal renseigné par le marchand) pour que l'IA comprenne l'offre.
    const desc = String(r.description || "").replace(/\s+/g, " ").trim();
    if (desc) bits.push(desc.slice(0, 140));
    if (r.availability) bits.push(`disponibilités : ${String(r.availability)}`);
    if (r.type === "service_réservation" || r.booking_enabled === true) bits.push("réservable en ligne");
    return bits.join(" · ");
  }).join("\n");
}

// ── Recherche HÉBERGEMENTS (hôtels, villas, riads, maisons d'hôtes) ──
// Rattachés au module Hébergement : l'assistant les propose pour un séjour.
// Le champ `href` porte le lien réel de la fiche (utilisé par le chat front).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchHebergements(supabase: any, terms: string[], location?: string): Promise<Record<string, unknown>[]> {
  try {
    let query = supabase
      .from('hebergement_properties')
      .select('id, name, type, description, city, country, price, currency, cover_image, capacity, merchant_id, owner_id, booking_mode')
      .eq('published', true);
    const filter = buildOrFilter(terms, ['name', 'description', 'city']);
    if (filter) query = query.or(filter);
    const { data } = await query.limit(10);
    const rows = (data || []) as Array<Record<string, unknown>>;
    if (rows.length === 0) return [];
    const loc = location ? normLoc(location) : '';
    const kept = rows.filter((h) => !loc || !h.city || normLoc(h.city).includes(loc) || normLoc(h.country).includes(loc));
    if (kept.length === 0) return [];

    // 🖼️ Galerie : les photos additionnelles d'un logement vivent dans
    // `hebergement_media`. On les charge en un seul lot pour que le chat IA
    // affiche un vrai diaporama (et non une seule image de couverture).
    const propIds = kept.map((h) => Number(h.id)).filter((n) => Number.isFinite(n) && n > 0);
    const mediaMap: Record<number, string[]> = {};
    if (propIds.length > 0) {
      const { data: mediaRows } = await supabase
        .from('hebergement_media')
        .select('property_id, url, type, sort_order, is_cover')
        .in('property_id', propIds)
        .order('sort_order', { ascending: true });
      ((mediaRows || []) as Array<Record<string, unknown>>).forEach((m) => {
        const pid = Number(m.property_id);
        const url = typeof m.url === 'string' ? m.url.trim() : '';
        const kind = String(m.type || '').toLowerCase();
        if (!Number.isFinite(pid) || !url || kind === 'video') return;
        if (!mediaMap[pid]) mediaMap[pid] = [];
        if (!mediaMap[pid].includes(url)) mediaMap[pid].push(url);
      });
    }

    // 🏪 Propriétaire du logement : permet d'ouvrir la fiche commerce
    // (produits, services, hébergements) directement depuis le chat.
    const ownerIds = Array.from(new Set(
      kept.map((h) => Number(h.merchant_id || h.owner_id)).filter((n) => Number.isFinite(n) && n > 0),
    ));
    const ownerMap: Record<number, Record<string, unknown>> = {};
    if (ownerIds.length > 0) {
      const { data: owners } = await supabase
        .from('users')
        .select('id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image')
        .in('id', ownerIds);
      (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
    }

    return kept.map((h) => {
      const pid = Number(h.id);
      const gallery = mediaMap[pid] || [];
      const cover = typeof h.cover_image === 'string' ? h.cover_image.trim() : '';
      const media = [cover, ...gallery].filter((u, i, arr) => !!u && arr.indexOf(u) === i);
      const owner = ownerMap[Number(h.merchant_id || h.owner_id)] || null;
      return {
        type: 'service',
        id: h.id,
        name: h.name,
        description: h.description,
        price: h.price,
        currency: h.currency,
        image: cover || media[0] || null,
        media,
        videos: null,
        ville: h.city,
        pays: h.country,
        capacity: h.capacity ?? null,
        duration: null,
        category: h.type || 'Hébergement',
        source: 'hebergement',
        booking_enabled: true,
        href: `/hebergement/${h.id}`,
        boutique: owner ? {
          id: owner.id,
          name: owner.nomcommerce || owner.name,
          user_name: owner.user_name,
          telephone: owner.telephone,
          ville: owner.Ville,
          pays: owner.Pays,
          image: owner.image,
          currency: (owner.monaie as string) || null,
          url: `https://${owner.user_name}.zifek.fr`,
        } : null,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Détecte une demande de VOYAGE / séjour (week-end, activités, hôtel, villa,
 * lieux à visiter…). Dans ce cas on élargit la recherche aux hébergements et
 * aux activités touristiques, sans se limiter à un seul type de contenu.
 */
function isTravelRequest(message: string, category?: string): boolean {
  const t = foldText(`${message} ${category || ''}`);
  return /(week-?end|voyage|sejour|vacance|visiter|visite|tourisme|tourist|activite|hotel|villa|riad|auberge|gite|logement|hebergement|dormir|nuit|maison d.hotes|airbnb|escapade|excursion|balade|randonnee|repos|detente|plage|desert|medina)/.test(t);
}

// ── Catalogue MARKETPLACE (table `annonce`) ──
// Les vendeurs rattachés à une marketplace publient leurs produits et services
// dans la table `annonce` (type = 'produits' | 'services'). On les rend
// visibles dans l'assistant IA comme le catalogue classique, et on rattache la
// marketplace du vendeur (là où il vend) à sa fiche boutique.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveMarketplaceMap(supabase: any, vendorIds: number[]): Promise<Record<number, { id: number; name: string }>> {
  const map: Record<number, { id: number; name: string }> = {};
  const unique = Array.from(new Set(vendorIds.filter((n) => typeof n === "number" && n > 0)));
  if (unique.length === 0) return map;
  try {
    const { data: rels } = await supabase
      .from("userwebsite")
      .select("iduser, idcommerce, validation")
      .in("iduser", unique)
      .eq("validation", "approuve");
    const rows = (rels || []) as Array<Record<string, unknown>>;
    if (rows.length === 0) return map;
    const marketIds = Array.from(new Set(
      rows.map((r) => r.idcommerce).filter((v): v is number => typeof v === "number" && v > 0),
    ));
    const nameMap: Record<number, string> = {};
    if (marketIds.length > 0) {
      const { data: markets } = await supabase
        .from("users")
        .select("id, nomcommerce, name")
        .in("id", marketIds);
      (markets || []).forEach((m: Record<string, unknown>) => {
        nameMap[m.id as number] = (m.nomcommerce as string) || (m.name as string) || '';
      });
    }
    rows.forEach((r) => {
      const uid = r.iduser as number;
      const mid = r.idcommerce as number;
      if (!(uid in map) && typeof mid === "number") {
        map[uid] = { id: mid, name: nameMap[mid] || '' };
      }
    });
  } catch { /* best-effort */ }
  return map;
}

/**
 * Recherche les produits/services publiés par les vendeurs d'une marketplace.
 * `kind` limite aux produits, aux services, ou aux deux.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchMarketplaceContents(
  supabase: any,
  terms: string[],
  location: string | undefined,
  kind: 'produits' | 'services' | 'both',
  limit = 12,
): Promise<Record<string, unknown>[]> {
  try {
    const types = kind === 'produits' ? ['produits'] : kind === 'services' ? ['services'] : ['produits', 'services'];
    let query = supabase
      .from('annonce')
      .select('id, titre, type, description, prix, ville, pays, telephone, image, video, idvendeur, created, disponible, idcategorie, idcategorie_parent, idcategorie_grandparent')
      .eq('publique', 1)
      .in('type', types);
    // Recherche texte + correspondance par catégorie (3 niveaux) : un contenu
    // rangé dans une sous-sous-catégorie est trouvé même si le mot-clé n'est pas
    // dans son titre/description.
    const catIds = await resolveCategoryIds(supabase, terms);
    const filter = buildOrFilterWithIds(terms, ['titre', 'description'], catIds);
    if (filter) query = query.or(filter);
    const { data } = await query.order('created', { ascending: false }).limit(limit);
    const rows = (data || []) as Array<Record<string, unknown>>;
    if (rows.length === 0) return [];

    // 📸 Une annonce peut porter PLUSIEURS images (table annonces_images) :
    // on les récupère d'un seul lot pour alimenter la galerie du chat IA.
    const annonceIds = rows
      .map((r) => Number(r.id))
      .filter((n) => Number.isFinite(n) && n > 0);
    const imagesMap: Record<number, string[]> = {};
    if (annonceIds.length > 0) {
      const { data: imgRows } = await supabase
        .from('annonces_images')
        .select('idannonce, image')
        .in('idannonce', annonceIds);
      (imgRows || []).forEach((im: Record<string, unknown>) => {
        const aid = Number(im.idannonce);
        const url = typeof im.image === 'string' ? im.image.trim() : '';
        if (!Number.isFinite(aid) || !url) return;
        if (!imagesMap[aid]) imagesMap[aid] = [];
        if (!imagesMap[aid].includes(url)) imagesMap[aid].push(url);
      });
    }
    // Média complet d'une annonce : image principale + images additionnelles.
    const mediaOf = (a: Record<string, unknown>): string[] => {
      const out: string[] = [];
      const main = typeof a.image === 'string' ? a.image.trim() : '';
      if (main) out.push(main);
      for (const u of imagesMap[Number(a.id)] || []) {
        if (!out.includes(u)) out.push(u);
      }
      return out;
    };

    const vendorIds = Array.from(new Set(
      rows.map((r) => r.idvendeur).filter((v): v is number => typeof v === 'number' && v > 0),
    ));
    const ownerMap: Record<number, Record<string, unknown>> = {};
    if (vendorIds.length > 0) {
      const { data: owners } = await supabase
        .from('users')
        .select('id, name, nomcommerce, user_name, telephone, Ville, Pays, monaie, image')
        .in('id', vendorIds);
      (owners || []).forEach((o: Record<string, unknown>) => { ownerMap[o.id as number] = o; });
    }
    const marketMap = await resolveMarketplaceMap(supabase, vendorIds);

    // 3e niveau de catégorie : on résout la chaîne complète
    // (Catégorie › Sous-catégorie › Sous-sous-catégorie) pour l'affichage.
    const catIdsNeeded = rows
      .flatMap((r) => [r.idcategorie, r.idcategorie_parent, r.idcategorie_grandparent])
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n) && n > 0);
    const catNameMap = await resolveCategoryNames(supabase, catIdsNeeded);
    const categoryPathOf = (r: Record<string, unknown>): string => {
      const chain = [r.idcategorie_grandparent, r.idcategorie_parent, r.idcategorie]
        .map((v) => catNameMap[Number(v)])
        .filter(Boolean);
      return chain.join(' › ');
    };

    const results: Record<string, unknown>[] = [];
    for (const a of rows) {
      const rawType = String(a.type || '').toLowerCase();
      const isService = rawType.startsWith('service');
      const vendorId = a.idvendeur as number;
      // Filtrage par ville (accent-insensible) quand une localisation est demandée.
      if (location && a.ville && !normLoc(a.ville).includes(normLoc(location))) continue;
      const ownerData = ownerMap[vendorId] || null;
      const marche = marketMap[vendorId] || null;
      const boutique = ownerData ? {
        id: ownerData.id,
        name: ownerData.nomcommerce || ownerData.name,
        user_name: ownerData.user_name,
        telephone: ownerData.telephone,
        ville: ownerData.Ville,
        pays: ownerData.Pays,
        image: ownerData.image,
        currency: (ownerData.monaie as string) || null,
        url: `https://${ownerData.user_name}.zifek.fr`,
        marketplace: marche ? { id: marche.id, name: marche.name } : null,
      } : null;

      if (isService) {
        results.push({
          type: 'service',
          id: a.id,
          name: a.titre,
          description: a.description,
          price: Number(a.prix) || 0,
          image: a.image,
          media: mediaOf(a),
          videos: a.video ? [a.video] : null,
          ville: a.ville,
          pays: a.pays,
          category: categoryPathOf(a) || null,
          source: 'marketplace',
          boutique,
        });
      } else {
        results.push({
          type: 'produit',
          id: a.id,
          name: a.titre,
          description: a.description,
          price: Number(a.prix) || 0,
          discount_price: null,
          discount_enabled: false,
          currency: null,
          stock: a.disponible === false ? 0 : null,
          stock_tracking_enabled: a.disponible === false,
          product_type: 'physical',
          image: a.image,
          media: mediaOf(a),
          videos: a.video ? [a.video] : null,
          ville: a.ville || null,
          pays: a.pays || null,
          category: categoryPathOf(a) || null,
          source: 'marketplace',
          boutique,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

// ── Parse AI intent from response ──
function parseAiIntent(aiText: string): {
  intent: SearchIntent;
  category?: string;
  location?: string;
  picks: number[];
  cleanReply: string;
} {
  // 🧹 Certains modèles écrivent le marqueur technique avec un tiret
  // typographique (« —INTENT: ») au lieu de « ---INTENT: ». Sans cette
  // normalisation, la ligne technique restait VISIBLE pour le client.
  const normalized = (aiText || "")
    .replace(/[\u2014\u2013]{1,3}\s*(INTENT|PICK)\s*:/g, "---$1:")
    .replace(/(?<!-)INTENT\s*:/g, "---INTENT:")
    .replace(/(?<!-)PICK\s*:/g, "---PICK:");

  const intentMatch = normalized.match(/---INTENT:([a-zA-Z_]+)\|([^|]*)\|([^|]*?)---/);
  let intent: SearchIntent = "general";
  let category: string | undefined;
  let location: string | undefined;

  if (intentMatch) {
    const rawIntent = intentMatch[1].trim().toLowerCase();
    const rawCat = intentMatch[2].trim();
    const rawLoc = intentMatch[3].trim();

    if (["services", "bookings", "products", "boutiques", "annonces", "availability"].includes(rawIntent)) {
      intent = `search_${rawIntent}` as SearchIntent;
    }
    if (rawCat && rawCat !== "none") category = rawCat;
    if (rawLoc && rawLoc !== "none") location = rawLoc;
  }

  // 🎯 Sélection IA : numéros du catalogue que l'assistant a jugés pertinents.
  const pickMatch = normalized.match(/---PICK:([0-9,\s]*)---/);
  const picks = pickMatch
    ? pickMatch[1].split(",").map((n) => Number(n.trim())).filter((n) => Number.isFinite(n) && n > 0)
    : [];

  // On retire TOUJOURS les lignes techniques de la réponse affichée.
  const cleanReply = normalized
    .replace(/---INTENT:[\s\S]*?---/g, "")
    .replace(/---PICK:[\s\S]*?---/g, "")
    .replace(/-{0,3}\s*(INTENT|PICK)\s*:[^\n]*/gi, "")
    .trim();

  return { intent, category, location, picks, cleanReply };
}

// ── Zifek Core : persistance & diffusion de l'échange IA (best-effort) ──
// 1) Le fil du client est enregistré dans les conversations du Core (il survit
//    au rafraîchissement et reste consultable côté marchand).
// 2) Chaque marchand concerné reçoit un événement Timeline + une notification.
// 3) L'échange est journalisé dans l'Event Bus du Core.
// Aucune dépendance : ne bloque jamais la réponse au client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveOrgsByMerchant(supabase: any, merchantIds: number[]): Promise<Record<number, Record<string, unknown>>> {
  const map: Record<number, Record<string, unknown>> = {};
  const unique = Array.from(new Set(merchantIds.filter((n) => typeof n === "number" && n > 0)));
  if (unique.length === 0) return map;
  const { data } = await supabase
    .from("core_organizations")
    .select("id, tenant_id, legacy_user_id, commercial_name")
    .in("legacy_user_id", unique);
  (data || []).forEach((o: Record<string, unknown>) => {
    map[o.legacy_user_id as number] = o;
  });
  return map;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectMerchants(
  results: Record<string, unknown>[],
  includeBoutiques: boolean,
): { id: number; name: string | null; item: string | null }[] {
  // Un marchand n'est concerné QUE si une offre qui lui appartient apparaît
  // réellement pour le client : un produit ou un service (son annonce).
  // Les listes de boutiques génériques (par ville) ne sont prises en compte
  // que lorsque le client a explicitement demandé à voir des boutiques —
  // sinon une simple recherche de ville notifierait des dizaines de marchands.
  const map: Record<number, { name: string | null; item: string | null }> = {};
  for (const r of results) {
    const type = String(r.type || "");
    const isBoutiqueResult = type === "boutique";
    if (isBoutiqueResult && !includeBoutiques) continue;
    const b = r.boutique as Record<string, unknown> | null | undefined;
    if (b && typeof b.id === "number") {
      const id = b.id as number;
      if (!(id in map)) {
        map[id] = {
          name: (b.name as string) || null,
          item: typeof r.name === "string" ? r.name : null,
        };
      }
    }
  }
  return Object.keys(map).map((k) => ({
    id: Number(k),
    name: map[Number(k)].name,
    item: map[Number(k)].item,
  }));
}

// ── Notification marchand au CLIC réel (plus à l'affichage) ──
// Appelée séparément par le frontend quand le client ouvre réellement la
// fiche d'un produit qui appartient à un marchand, ou la fiche boutique.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function notifyMerchantOnClick(supabase: any, params: {
  userId: number;
  userName: string | null;
  merchantId: number;
  itemName: string | null;
  itemType: "produit" | "service" | "boutique";
  query: string | null;
}): Promise<{ ok: boolean }> {
  const orgMap = await resolveOrgsByMerchant(supabase, [params.merchantId]);
  const org = orgMap[params.merchantId];
  if (!org) return { ok: false };
  const merchantOrgId = org.id as number;
  const merchantTenantId = (org.tenant_id as number) ?? null;
  const nowIso = new Date().toISOString();
  const summary = params.query ? params.query.slice(0, 180) : (params.itemName || "");
  const offreKey = params.itemType === "produit" ? "produit" : params.itemType === "service" ? "service" : "boutique";

  try {
    await supabase.from("core_activity_timeline").insert({
      tenant_id: merchantTenantId,
      organization_id: merchantOrgId,
      entity_type: "ai_chat",
      entity_id: String(params.userId),
      event_type: "ai_chat",
      title: params.itemType === "boutique"
        ? "Un client a ouvert votre fiche boutique via l'IA"
        : `Un client a ouvert votre ${offreKey} via l'IA`,
      description: summary,
      actor_user_id: params.userId,
      actor_name: params.userName || "Client",
      icon: "ri-cursor-line",
      color: "accent",
      ref_table: null,
      ref_id: null,
      occurred_at: nowIso,
      metadata: {
        itemName: params.itemName ?? null,
        itemType: params.itemType,
        query: params.query ?? null,
        clientUserId: params.userId,
      },
    });
  } catch { /* best-effort */ }

  try {
    await supabase.from("core_notifications").insert({
      tenant_id: merchantTenantId,
      organization_id: merchantOrgId,
      channel: "in_app",
      type: "ai_customer_search",
      title: params.itemName
        ? `Un client consulte « ${params.itemName.slice(0, 70)} »`
        : "Un client consulte votre boutique via l'IA",
      body: summary ? `« ${summary} »` : "Un client a ouvert votre fiche depuis l'assistant IA.",
      entity_type: "ai_chat",
      entity_id: String(params.userId),
      recipient_user_id: params.merchantId,
      status: "pending",
      metadata: {
        itemName: params.itemName ?? null,
        itemType: params.itemType,
        query: params.query ?? null,
        clientUserId: params.userId,
      },
    });
  } catch { /* best-effort */ }

  return { ok: true };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function persistAiExchange(supabase: any, params: {
  userId: number;
  userName: string | null;
  message: string;
  reply: string;
  intent: string;
  category?: string;
  location?: string;
  provider: string;
  results: Record<string, unknown>[];
  audio?: { url: string; duration?: number; mime?: string | null } | null;
}): Promise<number | null> {
  // 🔔 Les notifications/timeline marchand ne partent PLUS ici (à l'affichage
  // des résultats). Elles sont déclenchées uniquement au CLIC réel du client
  // via notifyMerchantOnClick (action "notify_click"). On garde ici seulement
  // la persistance du fil de conversation + l'Event Bus (vue globale SuperAdmin).
  const merchantList = collectMerchants(params.results, params.intent === "search_boutiques");
  const merchantIds = merchantList.map((m) => m.id);
  const orgMap = await resolveOrgsByMerchant(supabase, merchantIds);
  const topOrg = merchantList.length > 0 ? orgMap[merchantList[0].id] : null;
  const tenantId = (topOrg?.tenant_id as number) ?? null;
  const organizationId = (topOrg?.id as number) ?? null;
  const nowIso = new Date().toISOString();

  // 1) Fil du client (conversation globale réutilisée à chaque échange).
  let convId: number | null = null;
  try {
    const { data: existing } = await supabase
      .from("core_conversations")
      .select("id")
      .eq("entity_type", "ai_client")
      .eq("entity_id", String(params.userId))
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (existing?.id) {
      convId = existing.id as number;
    } else {
      const { data: created } = await supabase
        .from("core_conversations")
        .insert({
          tenant_id: tenantId,
          organization_id: organizationId,
          channel: "ai_chat",
          subject: "Assistant IA Zifek",
          entity_type: "ai_client",
          entity_id: String(params.userId),
          status: "open",
          unread_count: 0,
          last_message_at: nowIso,
          metadata: { client_user_id: params.userId },
        })
        .select("id")
        .maybeSingle();
      convId = (created?.id as number) ?? null;
    }
  } catch { /* best-effort */ }

  if (convId) {
    try {
      await supabase.from("core_conversation_messages").insert([
        {
          conversation_id: convId,
          tenant_id: tenantId,
          organization_id: organizationId,
          direction: "inbound",
          channel: "ai_chat",
          author_type: "customer",
          author_user_id: params.userId,
          author_name: params.userName || "Client",
          body: params.message.slice(0, 4000),
          // 🎙️ Note vocale : on range la référence durable de l'audio dans les
          // pièces jointes du message (le `body` reste la transcription).
          attachments: params.audio && params.audio.url
            ? [{ kind: "voice_note", url: params.audio.url, duration: params.audio.duration ?? 0, mime: params.audio.mime ?? null }]
            : [],
          is_internal: false,
        },
        {
          conversation_id: convId,
          tenant_id: tenantId,
          organization_id: organizationId,
          direction: "outbound",
          channel: "ai_chat",
          author_type: "ai",
          author_user_id: null,
          author_name: "Assistant IA Zifek",
          body: (params.reply || "").slice(0, 8000),
          attachments: params.results.slice(0, 12),
          is_internal: false,
        },
      ]);
      await supabase
        .from("core_conversations")
        .update({ last_message_at: nowIso, updated_at: nowIso })
        .eq("id", convId);
    } catch { /* best-effort */ }
  }

  // 2) Les notifications/timeline par marchand ne sont plus émises ici :
  // elles partent uniquement au clic réel (voir notifyMerchantOnClick).
  const summary = `${params.message.slice(0, 180)}${params.location ? ` · ${params.location}` : ""}`;
  void summary;

  // 3) Event Bus (organisation principale du résultat).
  try {
    await supabase.from("core_event_log").insert({
      tenant_id: tenantId,
      organization_id: organizationId,
      event_key: "ai.chat.message",
      entity_type: "ai_chat",
      entity_id: String(params.userId),
      payload: {
        message: params.message.slice(0, 500),
        intent: params.intent,
        category: params.category ?? null,
        location: params.location ?? null,
        provider: params.provider,
        resultCount: params.results.length,
        merchants: merchantIds,
        conversationId: convId,
      },
      actor_user_id: params.userId,
      source: "ai-client-chat",
      processed: false,
    });
  } catch { /* best-effort */ }

  return convId;
}

// ── Helper : crée un client Supabase (service role) ──
async function createClientForRequest() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");
  return createClient(supabaseUrl, supabaseKey);
}

// ── Main serve handler ──
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();

    // ── Action dédiée : notifier le marchand SEULEMENT quand le client ouvre
    // réellement sa fiche produit ou sa fiche boutique (pas à l'affichage). ──
    if (body?.action === "notify_click") {
      const { userId: clickUserId, userName, merchantId, itemName, itemType, query } = body;
      if (!clickUserId || !merchantId) {
        return new Response(JSON.stringify({ error: "userId and merchantId are required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const supabaseClick = await createClientForRequest();
      const result = await notifyMerchantOnClick(supabaseClick, {
        userId: Number(clickUserId),
        userName: userName || null,
        merchantId: Number(merchantId),
        itemName: itemName || null,
        itemType: (itemType === "produit" || itemType === "service" || itemType === "boutique") ? itemType : "produit",
        query: query || null,
      });
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { message, userId, history, userCity: rawUserCity, userCountry: rawUserCountry, audio: rawAudio } = body;

    if (!message || !userId) {
      return new Response(
        JSON.stringify({ error: "message and userId are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Localisation déclarée par l'utilisateur dans son profil (Pays / Ville).
    const userCity = typeof rawUserCity === "string" ? rawUserCity.trim() : "";
    const userCountry = typeof rawUserCountry === "string" ? rawUserCountry.trim() : "";


    // Note vocale éventuelle : référence durable de l'audio téléversée par le
    // client (stockage du compte). Sert uniquement à la persistance du fil.
    const voiceAudio = rawAudio && typeof rawAudio === "object" && typeof rawAudio.url === "string" && rawAudio.url
      ? {
          url: rawAudio.url as string,
          duration: Number(rawAudio.duration) || 0,
          mime: typeof rawAudio.mime === "string" ? rawAudio.mime : null,
        }
      : null;

    const priorHistory: { role: string; content: string }[] = Array.isArray(history)
      ? (history as { role: string; content: string }[]).slice(-6)
      : [];
    const transcript = priorHistory
      .filter((h) => h && h.content)
      .map((h) => `${h.role === 'user' ? 'Utilisateur' : 'Assistant'}: ${h.content}`)
      .join('\n');
    const effectiveMessage = transcript
      ? `Conversation jusqu'ici :\n${transcript}\n\nNouveau message de l'utilisateur : ${message}`
      : message;

    const supabaseClient = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseClient, supabaseKey);

    // Nom du client (pour l'affichage marchand), best-effort.
    let clientName: string | null = null;
    try {
      const { data: clientUser } = await supabase
        .from("users")
        .select("id, name, user_name")
        .eq("id", userId)
        .maybeSingle();
      clientName = (clientUser?.name as string) || (clientUser?.user_name as string) || null;
    } catch { /* best-effort */ }

    const { data: zifekConfig } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, ollama_api_key, openai_api_key, ollama_endpoint, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    const providers = getProviders();
    let activeProvider: AiProvider | null = null;

    if (zifekConfig) {
      // 🔑 Le fournisseur ACTIVÉ par le SuperAdmin passe en premier ; les
      // autres ne servent que de secours si sa clé venait à manquer.
      const preferred = String(zifekConfig.active_ai_provider || "xai").trim() || "xai";
      const order = [preferred, "xai", "openrouter", "openai", "ollama_cloud", "ollama_local"];
      const seen = new Set<string>();
      for (const id of order) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (id === "xai" && zifekConfig.xai_api_key && zifekConfig.xai_api_key.trim() !== "") {
          const p = providers.find(pr => pr.name === "xAI")!;
          p.apiKey = zifekConfig.xai_api_key;
          activeProvider = p;
          break;
        }
        if (id === "openrouter" && zifekConfig.openrouter_api_key && zifekConfig.openrouter_api_key.trim() !== "") {
          const p = providers.find(pr => pr.name === "OpenRouter")!;
          p.apiKey = zifekConfig.openrouter_api_key;
          activeProvider = p;
          break;
        }
        if (id === "openai" && zifekConfig.openai_api_key && zifekConfig.openai_api_key.trim() !== "") {
          const p = providers.find(pr => pr.name === "OpenAI")!;
          p.apiKey = zifekConfig.openai_api_key;
          activeProvider = p;
          break;
        }
        if (id === "ollama_cloud" && zifekConfig.ollama_cloud_api_key && zifekConfig.ollama_cloud_api_key.trim() !== "") {
          const p = providers.find(pr => pr.name === "Ollama Cloud")!;
          p.apiKey = zifekConfig.ollama_cloud_api_key;
          if (zifekConfig.ollama_cloud_model && String(zifekConfig.ollama_cloud_model).trim() !== "") {
            p.model = String(zifekConfig.ollama_cloud_model).trim();
          }
          activeProvider = p;
          break;
        }
        if (id === "ollama_local" && zifekConfig.ollama_endpoint) {
          const p = providers.find(pr => pr.name === "Ollama")!;
          p.apiKey = zifekConfig.ollama_api_key || "";
          p.endpoint = zifekConfig.ollama_endpoint + "/api/chat";
          activeProvider = p;
          break;
        }
      }
    }

    let replyText: string;
    let searchIntent: SearchIntent = "general";
    let category: string | undefined;
    let location: string | undefined;
    /** Offres du catalogue choisies par l'IA (numéros de `buildCatalogContext`). */
    let pickedKeys: number[] = [];

    // ── 🧠 COMPRÉHENSION DU CONTEXTE (avant l'appel IA) ──
    // 1) Ville : message courant, sinon historique, sinon profil.
    let localLocation: string | undefined = detectLocationLocal(message);
    if (!localLocation) {
      for (let i = priorHistory.length - 1; i >= 0; i -= 1) {
        const h = priorHistory[i];
        if (h && h.role === "user" && h.content) {
          const found = detectLocationLocal(h.content);
          if (found) { localLocation = found; break; }
        }
      }
    }
    if (!localLocation && userCity) localLocation = userCity;

    // 2) Sujet : si le message ne fait que préciser la ville (« je suis à
    // Fès »), on reprend le sujet ET la nature de la recherche précédente.
    let searchTerms = subjectTerms(message);
    let carriedCategory: string | undefined;
    if (searchTerms.length === 0) {
      const prev = lastPriorSubject(priorHistory);
      if (prev && prev.terms.length > 0) {
        searchTerms = prev.terms;
        carriedCategory = prev.category;
        searchIntent = prev.intent;
      }
    }
    if (searchTerms.length === 0) searchTerms = extractSearchTerms(message);
    const extraTerms = expandTerms(`${message} ${carriedCategory || ""}`);
    const travelRequest = isTravelRequest(message, carriedCategory);

    // 3) Catalogue RÉEL : on récupère les offres avant de solliciter l'IA,
    // pour qu'elle raisonne sur de vraies données (et non à l'aveugle).
    let candidates = await collectCandidates(supabase, {
      terms: searchTerms,
      extras: extraTerms,
      location: localLocation,
      travel: travelRequest,
    });

    // ⚡ Cache d'intention : un message identique déjà traité (au 1er tour)
    // reçoit la même réponse instantanément, sans appel au fournisseur IA.
    const cacheKey = priorHistory.length === 0 ? normalizeCacheKey(message, userCity) : null;
    const cachedIntent = cacheKey ? getCachedIntent(cacheKey) : null;

    if (cachedIntent && activeProvider) {
      replyText = cachedIntent.reply;
      searchIntent = cachedIntent.intent;
      category = cachedIntent.category;
      location = cachedIntent.location;
      console.log(`[AI] cache hit → ${searchIntent}`);
    } else if (activeProvider && activeProvider.apiKey !== null && activeProvider.apiKey !== "") {
      try {
        const catalogContext = buildCatalogContext(candidates);
        const body = activeProvider.bodyBuilder(
          activeProvider.model,
          buildSystemPrompt(userCity, userCountry, catalogContext),
          effectiveMessage,
        );
        const headers = activeProvider.headers(activeProvider.apiKey);

        // ⚡ Timeout : si le fournisseur IA traîne, on bascule vite sur le repli
        // mots-clés au lieu de laisser le client attendre indéfiniment.
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);
        let aiResponse: Response;
        try {
          aiResponse = await fetch(activeProvider.endpoint, {
            method: "POST",
            headers,
            body: JSON.stringify(body),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }

        if (aiResponse.ok) {
          const aiData = await aiResponse.json() as Record<string, unknown>;
          const aiText = extractResponseText(aiData, activeProvider.name);

          if (aiText) {
            const parsed = parseAiIntent(aiText);
            replyText = parsed.cleanReply;
            searchIntent = parsed.intent;
            category = parsed.category;
            location = parsed.location;
            pickedKeys = parsed.picks;

            // Mise en cache (1er tour uniquement) pour accélérer les recherches suivantes.
            if (cacheKey) {
              setCachedIntent(cacheKey, { intent: searchIntent, category, location, reply: replyText });
            }

            console.log(`[AI] Provider: ${activeProvider.name}, Intent: ${searchIntent}, Category: ${category}, Location: ${location}`);
          } else {
            const fallback = detectIntentFallback(message);
            searchIntent = fallback.intent;
            category = fallback.category;
            location = fallback.location;
            replyText = "✅ Je recherche ce que vous demandez...";
          }
        } else {
          console.error(`[AI] ${activeProvider.name} API error: ${aiResponse.status}`);
          const fallback = detectIntentFallback(message);
          searchIntent = fallback.intent;
          category = fallback.category;
          location = fallback.location;
          replyText = "✅ Je recherche ce que vous demandez...";
        }
      } catch (aiErr) {
        console.error(`[AI] ${activeProvider.name} error:`, aiErr);
        const fallback = detectIntentFallback(message);
        searchIntent = fallback.intent;
        category = fallback.category;
        location = fallback.location;
        replyText = "✅ Je recherche ce que vous demandez...";
      }
    } else {
      const fallback = detectIntentFallback(message);
      searchIntent = fallback.intent;
      category = fallback.category;
      location = fallback.location;
      replyText = "✅ Je recherche ce que vous demandez...";
    }

    // Ville de profil en repli : si la requête ne mentionne aucune ville mais
    // que le client en a renseignée une, on l'utilise pour contextualiser.
    if (!location) location = localLocation;

    // L'IA a-t-elle identifié une AUTRE ville ? On recharge alors le catalogue
    // de cette ville avant de sélectionner les résultats.
    if (location && (!localLocation || foldText(location) !== foldText(localLocation))) {
      localLocation = location;
      const more = await collectCandidates(supabase, {
        terms: searchTerms,
        extras: extraTerms,
        location,
        travel: travelRequest,
      });
      if (more.length > 0) candidates = more;
    }

    // ── 🎯 SÉLECTION FINALE DES RÉSULTATS ──
    const results: Record<string, unknown>[] = [];
    const resultType: string[] = [];
    const seenResults = new Set<string>();
    let awaitingCity = false;

    const pushResult = (r: Record<string, unknown>) => {
      if (results.length >= 10) return;
      const k = `${r.type}|${r.source || "classique"}|${r.id}`;
      if (seenResults.has(k)) return;
      seenResults.add(k);
      results.push(r);
      const label = r.type === "service_réservation"
        ? "services_réservation"
        : r.type === "produit"
          ? "produits"
          : r.type === "service"
            ? (r.source === "marketplace" ? "marketplace" : "services_généraux")
            : "résultats";
      if (!resultType.includes(label)) resultType.push(label);
    };

    if (searchIntent === "search_boutiques" && !location) {
      // Pas de ville précisée : on demande la précision au lieu de tout lister.
      awaitingCity = true;
      replyText = "Avec plaisir ! Dans quelle ville souhaitez-vous découvrir les commerces ? Précisez la ville et je vous affiche les boutiques correspondantes.";
    } else if (searchIntent === "search_boutiques") {
      const boutiqueResults = await searchBoutiques(supabase, category, location);
      boutiqueResults.forEach(pushResult);
      if (results.length === 0) {
        rankCandidates(candidates, searchTerms, extraTerms).forEach((c) => pushResult(c.result));
      }
    } else {
      // 1) Si l'IA a sélectionné des offres précises, ce sont elles (et elles
      //    seules) qui s'affichent : c'est sa compréhension réelle du besoin.
      if (pickedKeys.length > 0) {
        const byKey = new Map(candidates.map((c) => [c.key, c] as const));
        pickedKeys.forEach((k) => {
          const c = byKey.get(k);
          if (c) pushResult(c.result);
        });
      }
      // 2) Sinon, on classe le catalogue par pertinence et on filtre par
      //    intention (produits / services / annonces / disponibilité).
      if (results.length === 0) {
        const ranked = filterCandidatesByIntent(
          rankCandidates(candidates, searchTerms, extraTerms),
          searchIntent,
        );
        ranked.forEach((c) => pushResult(c.result));
      }
    }

    // Filet n°1 : rien trouvé → on retente avec la catégorie comprise par l'IA
    // (mots-clés + synonymes), au cas où le message était trop vague.
    if (results.length === 0 && !awaitingCity && category) {
      const catTerms = [...new Set([
        ...extractSearchTerms(category),
        ...expandTerms(category),
      ])].filter((t) => !LOCATION_NOISE.has(t));
      if (catTerms.length > 0) {
        const more = await collectCandidates(supabase, {
          terms: catTerms,
          extras: [],
          location,
          travel: travelRequest,
        });
        filterCandidatesByIntent(rankCandidates(more, catTerms, []), searchIntent)
          .forEach((c) => pushResult(c.result));
      }
    }

    // Filet n°2 : toujours rien mais une ville est précisée → on présente les
    // commerces / prestataires de cette ville avec leurs coordonnées.
    if (results.length === 0 && location && !awaitingCity) {
      const boutiqueResults = await searchBoutiques(supabase, category, location);
      if (boutiqueResults.length > 0) {
        boutiqueResults.forEach(pushResult);
        const place = location.charAt(0).toUpperCase() + location.slice(1);
        replyText = `Voici ${boutiqueResults.length} commerce${boutiqueResults.length > 1 ? "s" : ""} et prestataire${boutiqueResults.length > 1 ? "s" : ""} à ${place}. Ouvrez une fiche pour découvrir ses produits, ses services et ses coordonnées.`;
      }
    }

    // Garantie : on ne renvoie JAMAIS une réponse vide au client.
    if (!replyText || !replyText.trim()) {
      replyText = results.length > 0
        ? `✅ J'ai trouvé ${results.length} offre${results.length > 1 ? "s" : ""} qui correspond${results.length > 1 ? "ent" : ""} à votre demande${location ? ` à ${location}` : ""}.`
        : `🔍 Je n'ai rien trouvé${location ? ` à ${location}` : ""} pour cette demande. Précisez le service ou la ville et je relance la recherche.`;
    }

    // Zifek Core — persiste le fil + diffuse Timeline/notifications (best-effort).
    // ⚡ On NE l'attend PAS : la réponse au client part immédiatement, la
    // persistance se termine en arrière-plan via EdgeRuntime.waitUntil.
    // C'est le principal gain de vitesse (évite 6-8 écritures en série).
    const conversationId: number | null = null;
    const persistTask = persistAiExchange(supabase, {
      userId,
      userName: clientName,
      message,
      reply: replyText,
      intent: searchIntent,
      category,
      location,
      provider: activeProvider?.name || "keyword",
      results,
      audio: voiceAudio,
    }).catch((e) => {
      console.error("[persist] background error:", e instanceof Error ? e.message : e);
      return null;
    });
    // deno-lint-ignore no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime && typeof runtime.waitUntil === "function") {
      runtime.waitUntil(persistTask);
    } else {
      void persistTask;
    }

    if (results.length === 0 && activeProvider && replyText && replyText !== "✅ Je recherche ce que vous demandez...") {
      return new Response(
        JSON.stringify({
          reply: replyText,
          results: [],
          resultTypes: [],
          intent: searchIntent,
          provider: activeProvider.name,
          conversationId,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (awaitingCity) {
      return new Response(
        JSON.stringify({
          reply: replyText,
          results: [],
          resultTypes: [],
          intent: searchIntent,
          provider: activeProvider?.name || "keyword",
          conversationId,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!activeProvider || replyText === "✅ Je recherche ce que vous demandez...") {
      const total = results.length;
      if (total === 0) {
        replyText = `🔍 Aucun résultat trouvé${location ? ` à ${location}` : ""}${category ? ` pour "${category}"` : ""}. Essayez avec d'autres mots-clés ou élargissez votre recherche.`;
      } else {
        replyText = `✅ J'ai trouvé **${total} résultat${total > 1 ? 's' : ''}** pour vous${location ? ` à **${location.charAt(0).toUpperCase() + location.slice(1)}**` : ""}.`;
      }
    }

    // 🌐 Sites partenaires référencés (uniquement les sites VÉRIFIÉS).
    // Le catalogue externe est interrogé en plus du catalogue Zifek : les fiches
    // pertinentes sont ajoutées APRÈS les résultats Zifek, jamais au milieu.
    try {
      const wantsExternal = ["search_products", "search_services", "search_bookings", "search_annonces"].includes(searchIntent);
      const termsSource = `${message} ${category || ""}`.trim();
      if (wantsExternal && termsSource) {
        const fold = (value: unknown) => String(value ?? "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const terms = fold(termsSource).split(/[^a-z0-9]+/).filter((t) => t.length > 2);

        if (terms.length > 0) {
          const { data: externalRows } = await supabase
            .from("referencement_catalog")
            .select("id, site_id, kind, title, description, price, currency, stock, image, images, url, category, keywords, city, referencement_sites!inner(site_name, site_url, domain, status)")
            .eq("active", true)
            .eq("referencement_sites.status", "verified")
            .limit(300);

          const ranked = ((externalRows || []) as Record<string, unknown>[])
            .map((row) => {
              const title = fold(row.title);
              const haystack = fold(`${row.title} ${row.description} ${row.keywords} ${row.category}`);
              let score = 0;
              for (const term of terms) {
                if (title.includes(term)) score += 5;
                else if (haystack.includes(term)) score += 2;
              }
              return { row, score };
            })
            .filter((entry) => entry.score >= 4)
            .sort((a, b) => b.score - a.score)
            .slice(0, 4);

          if (ranked.length > 0) {
            for (const { row } of ranked) {
              const site = (row.referencement_sites || {}) as Record<string, unknown>;
              const gallery = Array.isArray(row.images) ? (row.images as unknown[]) : [];
              const isPortfolio = String(row.kind || "") === "portfolio";
              results.push({
                type: isPortfolio ? "reference_portfolio" : "reference_externe",
                id: Number(row.id),
                name: String(row.title || ""),
                description: String(row.description || ""),
                price: row.price != null ? Number(row.price) : undefined,
                currency: (row.currency as string) || null,
                stock: row.stock != null ? Number(row.stock) : null,
                image: (row.image as string) || (typeof gallery[0] === "string" ? gallery[0] : null),
                category: row.category || undefined,
                ville: row.city || undefined,
                href: (row.url as string) || (site.site_url as string) || null,
                site_name: site.site_name || null,
                site_url: site.site_url || null,
                external_id: row.id,
              });
            }

            const hasPortfolio = ranked.some(({ row }) => String(row.kind || "") === "portfolio");
            const noun = hasPortfolio
              ? "projet(s) / offre(s)"
              : `offre${ranked.length > 1 ? "s" : ""}`;
            replyText += `\n\n🌐 ${ranked.length} ${noun} de sites partenaires vérifiés correspond${ranked.length > 1 ? "ent" : ""} aussi à votre demande.`;

            // 🗓️ Créneaux de réservation ouverts des partenaires concernés.
            const matchedSiteIds = Array.from(new Set(
              ranked.map(({ row }) => Number(row.site_id)).filter((n) => Number.isFinite(n) && n > 0),
            )).slice(0, 3);
            const wantsSlots = ["search_bookings", "search_services", "search_availability"].includes(searchIntent);
            if (matchedSiteIds.length > 0 && wantsSlots) {
              const today = new Date().toISOString().slice(0, 10);
              try {
                const { data: slotRows } = await supabase
                  .from("referencement_calendar_slots")
                  .select("id, site_id, resource_title, slot_date, start_time, status, capacity, booked, referencement_sites!inner(site_name, site_url, status)")
                  .in("site_id", matchedSiteIds)
                  .eq("status", "open")
                  .eq("referencement_sites.status", "verified")
                  .gte("slot_date", today)
                  .order("slot_date", { ascending: true })
                  .order("start_time", { ascending: true })
                  .limit(6);
                const slots = (slotRows || []) as Record<string, unknown>[];
                if (slots.length > 0) {
                  for (const slot of slots.slice(0, 3)) {
                    const slotSite = (slot.referencement_sites || {}) as Record<string, unknown>;
                    const date = String(slot.slot_date || "");
                    const time = String(slot.start_time || "").slice(0, 5);
                    const capacity = slot.capacity != null ? Number(slot.capacity) : null;
                    const booked = Number(slot.booked) || 0;
                    const place = String(slotSite.site_name || "le partenaire");
                    results.push({
                      type: "reference_creneau",
                      id: Number(slot.id),
                      name: `${String(slot.resource_title || "Réservation")} — ${date} à ${time}`,
                      description: capacity != null
                        ? `${Math.max(capacity - booked, 0)} place(s) restante(s) chez ${place}.`
                        : `Créneau ouvert chez ${place}.`,
                      slot_id: Number(slot.id),
                      slot_date: date,
                      slot_time: time,
                      resource_title: String(slot.resource_title || "Réservation"),
                      site_name: slotSite.site_name || null,
                      site_url: slotSite.site_url || null,
                      href: (slotSite.site_url as string) || null,
                    });
                  }
                  replyText += `\n🗓️ Des créneaux de réservation sont ouverts chez ${slots.length > 1 ? "ces partenaires" : "ce partenaire"} — ouvrez le créneau pour réserver sur son site.`;
                }
              } catch {
                /* best-effort */
              }
            }

            const bySite = new Map<number, number>();
            ranked.forEach(({ row }) => {
              const siteId = Number(row.site_id);
              bySite.set(siteId, (bySite.get(siteId) || 0) + 1);
            });
            for (const [siteId, matched] of bySite.entries()) {
              void (async () => {
                try {
                  await supabase
                    .from("referencement_search_logs")
                    .insert({ site_id: siteId, query: message.slice(0, 300), matched, user_id: userId });
                  await supabase
                    .from("referencement_events")
                    .insert({ site_id: siteId, event_type: "search_impression", payload: { query: message.slice(0, 300), matched } });
                } catch {
                  /* best-effort */
                }
              })();
            }
          }
        }
      }
    } catch (externalError) {
      console.error("[referencement] external search failed:", externalError instanceof Error ? externalError.message : externalError);
    }

    return new Response(
      JSON.stringify({
        reply: replyText,
        results,
        resultTypes: resultType,
        intent: searchIntent,
        provider: activeProvider?.name || "keyword",
        conversationId,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[zifek-client-chat] Error:", errorMsg);
    return new Response(
      JSON.stringify({ error: errorMsg, reply: "❌ Désolé, une erreur est survenue. Veuillez réessayer." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// ── Helper: extract text from various AI API response formats ──
function extractResponseText(data: Record<string, unknown>, provider: string): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices && choices.length > 0 && choices[0].message?.content) {
    return choices[0].message.content;
  }

  const ollamaMessage = data.message as { content?: string } | undefined;
  if (ollamaMessage?.content) {
    return ollamaMessage.content;
  }

  return null;
}

/**
 * Normalise une localisation (minuscules + suppression des accents) pour
 * comparer « fes » et « Fès », « marrakech » et « Marrakech ». */
function normLoc(s: unknown): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}