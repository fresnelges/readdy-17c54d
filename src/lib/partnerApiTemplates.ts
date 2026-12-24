// ─────────────────────────────────────────────────────────────
// ZIFEK — Modèles de « page API » à installer chez le partenaire
//
// Le but : que le site partenaire n'ait JAMAIS à comprendre notre
// architecture. Il choisit son langage, copie UN fichier, remplace
// ses identifiants, et c'est branché.
//
// Chaque modèle sait faire les deux sens :
//   1. LECTURE  : Zifek lit ses produits / services / annonces
//   2. ÉCRITURE : il reçoit commandes, statuts, visites, mots-clés
// ─────────────────────────────────────────────────────────────

export type ApiTemplateKey = 'html' | 'react' | 'php' | 'laravel' | 'prompt';

export interface PartnerApiContext {
  apiBase: string;
  apiKey: string;
  siteName: string;
  siteUrl: string;
  draft: boolean;
}

export interface ApiTemplate {
  key: ApiTemplateKey;
  label: string;
  icon: string;
  hint: string;
  summary: string;
  filename: string;
  steps: string[];
  /** Adresse à déclarer dans Zifek. Vide = le site pousse lui-même son catalogue. */
  address: string;
  code: string;
}

const draftFlag = (draft: boolean) => (draft ? 'true' : 'false');

function htmlTemplate(ctx: PartnerApiContext): string {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Catalogue pour Zifek — ${ctx.siteName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 28px; background: #ffffff; color: #1c1917; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    p.note { font-size: 13px; color: #57534e; margin: 0 0 20px; }
    .card { border: 1px solid #e7e5e4; border-radius: 10px; padding: 14px 16px; margin-bottom: 10px; }
    .card h2 { font-size: 14px; margin: 0 0 4px; }
    .card span { font-size: 12px; color: #78716c; }
  </style>
</head>
<body>
  <h1>Catalogue de ${ctx.siteName}</h1>
  <p class="note">Cette page est lue par l'assistant IA de Zifek. Elle renvoie du JSON quand on ajoute ?format=json</p>
  <div id="liste"></div>

<script>
// ── 1. REMPLACEZ CE TABLEAU PAR VOS ARTICLES ─────────────────────
// (un seul article suffit pour commencer et vérifier que ca marche)
var ARTICLES = [
  {
    id: 'A-001',
    type: 'product',                       // product | service | reservation
    titre: 'Robe en lin brodee',
    description: 'Coupe fluide, lin lave, finitions main.',
    prix: 249,
    devise: 'MAD',
    stock: 8,
    photo: 'https://votre-site.com/images/robe.jpg',
    galerie: ['https://votre-site.com/images/robe-2.jpg'],
    ville: 'Casablanca',
    pays: 'Maroc',
    categorie: 'Femme',
    lien: 'https://votre-site.com/produit/robe-lin',
    creneaux: []
  },
  {
    id: 'S-014',
    type: 'reservation',
    titre: 'Coupe + brushing',
    description: 'Salon, 45 minutes, sur rendez-vous.',
    prix: 180,
    devise: 'MAD',
    stock: null,
    photo: 'https://votre-site.com/images/salon.jpg',
    galerie: [],
    ville: 'Rabat',
    pays: 'Maroc',
    categorie: 'Beaute',
    lien: 'https://votre-site.com/service/coupe-brushing',
    creneaux: [
      { start: '2026-01-12T10:00:00', capacity: 3 },
      { start: '2026-01-12T14:00:00', capacity: 2 }
    ]
  }
];

// ── 2. CORRESPONDANCE : champ Zifek  <-  votre champ ─────────────
var MAPPING = {
  external_id: 'id',
  kind: 'type',
  title: 'titre',
  description: 'description',
  price: 'prix',
  currency: 'devise',
  stock: 'stock',
  image: 'photo',
  images: 'galerie',
  city: 'ville',
  country: 'pays',
  category: 'categorie',
  url: 'lien',
  availability: 'creneaux'
};

// ── 3. ZIFEK APPELLE LA PAGE AVEC ?format=json ───────────────────
var demandeJson = new URLSearchParams(location.search).get('format') === 'json';

if (demandeJson) {
  document.body.innerHTML = '';
  document.body.textContent = JSON.stringify({ ok: true, items: ARTICLES, mapping: MAPPING });
} else {
  var zone = document.getElementById('liste');
  ARTICLES.forEach(function (article) {
    var carte = document.createElement('div');
    carte.className = 'card';
    var titre = document.createElement('h2');
    titre.textContent = article.titre;
    var details = document.createElement('span');
    details.textContent = article.type + ' · ' + article.prix + ' ' + article.devise + ' · ' + article.ville;
    carte.appendChild(titre);
    carte.appendChild(details);
    zone.appendChild(carte);
  });
}
<\/script>
</body>
</html>`;
}

function reactTemplate(ctx: PartnerApiContext): string {
  return `// src/lib/zifekApi.js
// Branchement Zifek pour un site React / Next / Vite.
// Copiez ce fichier tel quel, changez seulement les 3 lignes de config.

const ZIFEK_API = '${ctx.apiBase}';
const ZIFEK_KEY = '${ctx.apiKey || 'VOTRE_CLE_API'}';
const DRAFT = ${draftFlag(ctx.draft)}; // true = import de test, jamais affiche dans le chat IA

// Correspondance : champ Zifek <- champ de VOS produits
export const ZIFEK_MAPPING = {
  external_id: 'id',
  kind: 'type',
  title: 'nom',
  description: 'description',
  price: 'prix',
  currency: 'devise',
  stock: 'stock',
  image: 'photo',
  images: 'photos',
  category: 'categorie',
  url: 'lien',
  city: 'ville',
  country: 'pays',
};

// 1. ENVOYER VOTRE CATALOGUE (lecture par l'IA Zifek)
// rows = vos lignes brutes, SANS renommer vos colonnes
export async function pushCatalog(rows, options) {
  const settings = options || {};
  const reponse = await fetch(ZIFEK_API + '/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: ZIFEK_KEY,
      resource: settings.resource || 'produits',
      mapping: ZIFEK_MAPPING,
      constants: { kind: settings.kind || 'product' },
      transforms: { price_divisor: 1 },
      defaults: { currency: 'MAD' },
      draft: settings.draft === undefined ? DRAFT : settings.draft,
      items: rows,
    }),
  });
  const resultat = await reponse.json();
  if (!resultat.ok) throw new Error(resultat.error || 'Import refuse par Zifek');
  return resultat;
}

// 2. RECEVOIR LES ACTIONS DE ZIFEK (commandes, statuts, visites)
export async function pullEvents(limit) {
  const url = ZIFEK_API + '/events?api_key=' + encodeURIComponent(ZIFEK_KEY) + '&ack=1&limit=' + (limit || 50);
  const reponse = await fetch(url);
  return reponse.json();
}

// 3. PREVENIR ZIFEK D'UN CHANGEMENT (stock, statut, annulation acceptee)
export async function pushEvent(eventType, payload) {
  const reponse = await fetch(ZIFEK_API + '/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: ZIFEK_KEY, event_type: eventType, payload: payload || {} }),
  });
  return reponse.json();
}

/* ── Exemple d'utilisation dans une page React ───────────────────

import { useEffect, useState } from 'react';
import { pushCatalog, pullEvents } from './lib/zifekApi';

export default function MesCommandesZifek() {
  const [commandes, setCommandes] = useState([]);

  useEffect(() => {
    const charger = async () => {
      const data = await pullEvents(20);
      if (data && data.ok) {
        setCommandes((data.events || []).filter((e) => e.event_type.indexOf('order') === 0));
      }
    };
    charger();
    const minuteur = setInterval(charger, 60000);
    return () => clearInterval(minuteur);
  }, []);

  return commandes.length === 0
    ? <p>Aucune commande Zifek pour le moment.</p>
    : commandes.map((c) => <pre key={c.id}>{JSON.stringify(c.payload)}</pre>);
}

└─ Depuis votre page produit, apres une modification :
   pushCatalog(unSeulProduit, { draft: false });

──────────────────────────────────────────────────────────────── */
`;
}

function phpTemplate(ctx: PartnerApiContext): string {
  return `<?php
// zifek-api.php — placez ce fichier a la racine de votre site.
// Adresse a donner a Zifek : ${ctx.siteUrl}/zifek-api.php
// Fonctionne sur tout hebergement classique (OVH, Hostinger, cPanel...).

// ── 1. CONFIGURATION ────────────────────────────────────────────
$ZIFEK_API = '${ctx.apiBase}';
$ZIFEK_KEY = '${ctx.apiKey || 'VOTRE_CLE_API'}';
$DRAFT     = ${draftFlag(ctx.draft)}; // true = import de test (non publie)

// Votre base (les tables Zifek sont celles du script SQL fourni)
$DB_HOST = 'localhost';
$DB_NAME = 'votre_base';
$DB_USER = 'votre_utilisateur';
$DB_PASS = 'votre_mot_de_passe';

// VOS produits : nom de votre table et correspondance des colonnes
$PRODUCT_TABLE = 'produits';
$MAPPING = array(
  'external_id' => 'id',
  'kind'        => 'type',
  'title'       => 'nom',
  'description' => 'description',
  'price'       => 'prix',
  'currency'    => 'devise',
  'stock'       => 'stock',
  'image'       => 'photo',
  'images'      => 'photos',
  'city'        => 'ville',
  'country'     => 'pays',
  'category'    => 'categorie',
  'url'         => 'slug',
);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

try {
    $pdo = new PDO(
        'mysql:host=' . $DB_HOST . ';dbname=' . $DB_NAME . ';charset=utf8mb4',
        $DB_USER,
        $DB_PASS,
        array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION)
    );
} catch (Exception $e) {
    echo json_encode(array('ok' => false, 'error' => 'Base de donnees inaccessible.'));
    exit;
}

$action = isset($_GET['action']) ? $_GET['action'] : 'catalogue';

// ── 2. LECTURE DE VOTRE CATALOGUE ───────────────────────────────
// Zifek appelle : ${ctx.siteUrl}/zifek-api.php?action=catalogue
if ($action === 'catalogue') {
    $lignes = $pdo->query('SELECT * FROM ' . $PRODUCT_TABLE . ' LIMIT 5000')->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array('ok' => true, 'items' => $lignes, 'mapping' => $MAPPING));
    exit;
}

// ── 3. RECEPTION DES ACTIONS ENVOYEES PAR ZIFEK ────────────────
// Zifek poste du JSON sur : ${ctx.siteUrl}/zifek-api.php?action=events
if ($action === 'events') {
    $brut = file_get_contents('php://input');
    $donnees = json_decode($brut, true);
    if (!is_array($donnees)) {
        echo json_encode(array('ok' => false, 'error' => 'JSON invalide.'));
        exit;
    }

    $type = isset($donnees['event_type']) ? $donnees['event_type'] : 'custom';
    $p    = isset($donnees['payload']) && is_array($donnees['payload']) ? $donnees['payload'] : array();

    if ($type === 'order_created') {
        $sql = 'INSERT INTO zifek_partner_orders
                (zifek_order_id, zifek_user_id, client_name, client_email, client_phone, items, total, currency, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE status = VALUES(status), updated_at = NOW()';
        $pdo->prepare($sql)->execute(array(
            isset($p['order_id']) ? $p['order_id'] : null,
            isset($p['user_id']) ? $p['user_id'] : null,
            isset($p['customer']['name']) ? $p['customer']['name'] : null,
            isset($p['customer']['email']) ? $p['customer']['email'] : null,
            isset($p['customer']['phone']) ? $p['customer']['phone'] : null,
            json_encode(isset($p['items']) ? $p['items'] : array()),
            isset($p['total']) ? $p['total'] : null,
            isset($p['currency']) ? $p['currency'] : 'MAD',
            'pending',
        ));
    } elseif ($type === 'order_status') {
        $sql = 'UPDATE zifek_partner_orders
                   SET status = ?, cancellation_requested = ?, updated_at = NOW()
                 WHERE zifek_order_id = ?';
        $pdo->prepare($sql)->execute(array(
            isset($p['status']) ? $p['status'] : 'updated',
            !empty($p['cancellation_requested']) ? 1 : 0,
            isset($p['order_id']) ? $p['order_id'] : null,
        ));
    } elseif ($type === 'reservation_created' || $type === 'reservation_status') {
        $sql = 'INSERT INTO zifek_partner_reservations
                (zifek_reservation_id, zifek_user_id, client_name, client_phone, service_name, slot_at, guests, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE status = VALUES(status)';
        $pdo->prepare($sql)->execute(array(
            isset($p['reservation_id']) ? $p['reservation_id'] : null,
            isset($p['user_id']) ? $p['user_id'] : null,
            isset($p['customer']['name']) ? $p['customer']['name'] : null,
            isset($p['customer']['phone']) ? $p['customer']['phone'] : null,
            isset($p['service_name']) ? $p['service_name'] : null,
            isset($p['slot_at']) ? $p['slot_at'] : null,
            isset($p['guests']) ? $p['guests'] : null,
            isset($p['status']) ? $p['status'] : 'pending',
        ));
    } elseif ($type === 'visit') {
        $sql = 'INSERT INTO zifek_partner_visits (zifek_user_id, source, keyword, page) VALUES (?, ?, ?, ?)';
        $pdo->prepare($sql)->execute(array(
            isset($p['user_id']) ? $p['user_id'] : null,
            isset($p['source']) ? $p['source'] : null,
            isset($p['keyword']) ? $p['keyword'] : null,
            isset($p['page']) ? $p['page'] : null,
        ));
    } elseif ($type === 'search_impression' || $type === 'click') {
        $sql = 'INSERT INTO zifek_partner_impressions (query, item_id, item_title, clicked) VALUES (?, ?, ?, ?)';
        $pdo->prepare($sql)->execute(array(
            isset($p['query']) ? $p['query'] : '',
            isset($p['item_id']) ? $p['item_id'] : null,
            isset($p['title']) ? $p['title'] : null,
            $type === 'click' ? 1 : 0,
        ));
    }

    // On garde TOUT, meme les types inconnus, pour ne rien perdre.
    $pdo->prepare('INSERT INTO zifek_partner_events (event_id, event_type, payload) VALUES (?, ?, ?)
                   ON DUPLICATE KEY UPDATE event_type = VALUES(event_type)')
        ->execute(array(
            isset($donnees['id']) ? $donnees['id'] : null,
            $type,
            json_encode($p),
        ));

    echo json_encode(array('ok' => true, 'received' => $type));
    exit;
}

// ── 4. RATTRAPAGE : Zifek a peut-etre envoye sans que vous soyez la ──
// A appeler par un cron toutes les 5 minutes : ?action=pull
if ($action === 'pull') {
    $url = $ZIFEK_API . '/events?api_key=' . urlencode($ZIFEK_KEY) . '&ack=1&limit=100';
    $reponse = file_get_contents($url);
    $lot = json_decode($reponse, true);
    $total = 0;
    if (is_array($lot) && !empty($lot['events'])) {
        foreach ($lot['events'] as $evenement) {
            $pdo->prepare('INSERT INTO zifek_partner_events (event_id, event_type, payload) VALUES (?, ?, ?)
                           ON DUPLICATE KEY UPDATE event_type = VALUES(event_type)')
                ->execute(array(
                    $evenement['id'],
                    $evenement['event_type'],
                    json_encode($evenement['payload']),
                ));
            $total = $total + 1;
        }
    }
    echo json_encode(array('ok' => true, 'stored' => $total));
    exit;
}

echo json_encode(array('ok' => false, 'error' => 'Action inconnue. Utilisez ?action=catalogue, ?action=events ou ?action=pull'));
`;
}

function laravelTemplate(ctx: PartnerApiContext): string {
  return `<?php
// ═══════════════════════════════════════════════════════════════
// LARAVEL — 2 fichiers, puis 1 ligne dans .env
// ═══════════════════════════════════════════════════════════════

// ── FICHIER 1 : routes/api.php (ajoutez ces 3 lignes) ──────────
use App\\Http\\Controllers\\ZifekController;

Route::get('/zifek/catalogue', [ZifekController::class, 'catalogue']);
Route::post('/zifek/events', [ZifekController::class, 'events']);
Route::get('/zifek/pull', [ZifekController::class, 'pull']);

/* ── FICHIER 2 : app/Http/Controllers/ZifekController.php ─────── */

namespace App\\Http\\Controllers;

use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Http;

class ZifekController extends Controller
{
    // ⚠️  Ces valeurs peuvent vivre dans .env :
    //   ZIFEK_API=${ctx.apiBase}
    //   ZIFEK_KEY=${ctx.apiKey || 'VOTRE_CLE_API'}
    private function api() { return config('services.zifek.api', '${ctx.apiBase}'); }
    private function key() { return config('services.zifek.key', '${ctx.apiKey || 'VOTRE_CLE_API'}'); }
    private function draft() { return ${draftFlag(ctx.draft)}; }

    // Correspondance : champ Zifek <- colonne de VOTRE table
    private function mapping()
    {
        return [
            'external_id' => 'id',
            'kind'        => 'type',
            'title'       => 'nom',
            'description' => 'description',
            'price'       => 'prix',
            'currency'    => 'devise',
            'stock'       => 'stock',
            'image'       => 'photo',
            'images'      => 'photos',
            'city'        => 'ville',
            'country'     => 'pays',
            'category'    => 'categorie',
            'url'         => 'slug',
        ];
    }

    // 1. Zifek lit votre catalogue : GET /api/zifek/catalogue
    public function catalogue()
    {
        $lignes = DB::table('produits')->limit(5000)->get();

        return response()->json([
            'ok'      => true,
            'items'   => $lignes,
            'mapping' => $this->mapping(),
        ]);
    }

    // 2. Zifek vous envoie commandes / statuts / visites
    public function events(Request $request)
    {
        $type    = $request->input('event_type', 'custom');
        $payload = $request->input('payload', []);

        if ($type === 'order_created') {
            DB::table('zifek_partner_orders')->updateOrInsert(
                ['zifek_order_id' => $payload['order_id'] ?? null],
                [
                    'zifek_user_id' => $payload['user_id'] ?? null,
                    'client_name'   => $payload['customer']['name'] ?? null,
                    'client_email'  => $payload['customer']['email'] ?? null,
                    'client_phone'  => $payload['customer']['phone'] ?? null,
                    'items'         => json_encode($payload['items'] ?? []),
                    'total'         => $payload['total'] ?? null,
                    'currency'      => $payload['currency'] ?? 'MAD',
                    'status'        => 'pending',
                    'updated_at'    => now(),
                ]
            );
        }

        if ($type === 'order_status') {
            DB::table('zifek_partner_orders')
                ->where('zifek_order_id', $payload['order_id'] ?? null)
                ->update([
                    'status'                 => $payload['status'] ?? 'updated',
                    'cancellation_requested' => !empty($payload['cancellation_requested']),
                    'updated_at'             => now(),
                ]);
        }

        if ($type === 'reservation_created' || $type === 'reservation_status') {
            DB::table('zifek_partner_reservations')->updateOrInsert(
                ['zifek_reservation_id' => $payload['reservation_id'] ?? null],
                [
                    'client_name'  => $payload['customer']['name'] ?? null,
                    'client_phone' => $payload['customer']['phone'] ?? null,
                    'service_name' => $payload['service_name'] ?? null,
                    'slot_at'      => $payload['slot_at'] ?? null,
                    'status'       => $payload['status'] ?? 'pending',
                ]
            );
        }

        if ($type === 'visit') {
            DB::table('zifek_partner_visits')->insert([
                'zifek_user_id' => $payload['user_id'] ?? null,
                'source'        => $payload['source'] ?? null,
                'keyword'       => $payload['keyword'] ?? null,
                'page'          => $payload['page'] ?? null,
            ]);
        }

        DB::table('zifek_partner_events')->updateOrInsert(
            ['event_id' => $request->input('id')],
            ['event_type' => $type, 'payload' => json_encode($payload)]
        );

        return response()->json(['ok' => true]);
    }

    // 3. Filet de securite : recuperer ce qui a ete emis hors ligne
    public function pull()
    {
        $reponse = Http::get($this->api() . '/events', [
            'api_key' => $this->key(),
            'ack'     => 1,
            'limit'   => 100,
        ]);

        $events = $reponse->json('events') ?? [];
        foreach ($events as $evenement) {
            DB::table('zifek_partner_events')->updateOrInsert(
                ['event_id' => $evenement['id']],
                ['event_type' => $evenement['event_type'], 'payload' => json_encode($evenement['payload'])]
            );
        }

        return response()->json(['ok' => true, 'stored' => count($events)]);
    }
}

/* ── ENFIN, pour envoyer votre catalogue a Zifek ────────────────
   php artisan make:command ZifekSync

   public function handle()
   {
       $lignes = \\DB::table('produits')->get();
       \\Http::post('${ctx.apiBase}/ingest', [
           'api_key'  => '${ctx.apiKey || 'VOTRE_CLE_API'}',
           'resource' => 'produits',
           'mapping'  => (new \\App\\Http\\Controllers\\ZifekController)->mapping ?? [],
           'draft'    => ${draftFlag(ctx.draft)},
           'items'    => $lignes,
       ]);
   }
   ─────────────────────────────────────────────────────────────── */
`;
}

function promptTemplate(ctx: PartnerApiContext): string {
  return `Tu vas ajouter a mon site une page API qui le relie a l'assistant IA de Zifek.

CONTEXTE
Mon site est : ${ctx.siteUrl}
Mon nom de site : ${ctx.siteName}
Zifek expose une API publique dont voici les informations exactes :

  Adresse de base : ${ctx.apiBase}
  Ma cle API      : ${ctx.apiKey || 'VOTRE_CLE_API (a recuperer dans Zifek > Parametres > Technique)'}

CE QUE JE VEUX
1. Une seule page (ou un controleur) appelee "zifek" qui :
   - en GET  sert mon catalogue au format JSON : { ok: true, items: [...], mapping: {...} }
     "items" = mes lignes telles quelles, SANS renommer mes colonnes.
     "mapping" = la correspondance entre les champs attendus par Zifek et mes colonnes.
   - en POST recoit les evenements de Zifek et les enregistre dans MA base.

CHAMPS ATTENDUS PAR ZIFEK (mapping a adapter a mes colonnes)
  external_id  identifiant de l'article (obligatoire)
  kind         "product" | "service" | "reservation"
  title        titre affiche dans le chat (obligatoire)
  description  texte libre
  price        nombre (sans symbole ni espace)
  currency     ex. "MAD"
  stock        entier (peut etre null)
  image        URL de l'image principale
  images       tableau d'URL
  category     categorie
  url          lien vers la fiche sur mon site
  city, country, region, address   facultatifs (ne jamais bloquer si absents)
  availability tableau de creneaux [{ start, end, capacity, label }]
  active       booleen : false = ne pas afficher

EVENEMENTS QUE ZIFEK M'ENVOIE (champ event_type + payload)
  order_created       une nouvelle commande  (order_id, customer{name,email,phone}, items, total, currency)
  order_status        changement de statut, y compris cancellation_requested par le client
  reservation_created une reservation (reservation_id, service_name, slot_at, guests)
  reservation_status  changement de statut de reservation
  visit               une visite venue du chat (source, keyword, page)
  click               un clic sur mon article dans le chat
  search_impression   mon article a ete affiche pour une recherche (query, title, position)
  keyword_search      le mot-cle saisi par l'utilisateur

CE QUE JE VEUX ENVOYER A ZIFEK
  - POST ${ctx.apiBase}/ingest  avec { api_key, resource, mapping, constants:{kind}, defaults:{currency,city,country}, items:[mes lignes] }
  - POST ${ctx.apiBase}/events  avec { api_key, event_type, payload } pour prevenir d'un changement
  - GET  ${ctx.apiBase}/events?api_key=...&ack=1 pour recuperer ce que Zifek m'a envoye

CONTRAINTES IMPORTANTES
- Ne renomme aucune de mes tables ni de mes colonnes existantes.
- Cree les tables de reception avec le script SQL que je te fournis (zifek_partner_orders, zifek_partner_reservations, zifek_partner_clients, zifek_partner_visits, zifek_partner_impressions, zifek_partner_search_keywords, zifek_partner_events).
- Mode brouillon : prevois une constante DRAFT = ${draftFlag(ctx.draft)}. Quand elle vaut true, l'envoi ajoute "draft": true et mes articles NE DOIVENT PAS apparaitre dans le chat IA. Je passerai la valeur a false pour publier.
- Le prix doit etre un nombre (ex. 249.00), jamais "249,00 MAD".
- Si city ou country manque, l'article doit quand meme etre envoye et visible.
- Protege la page par la cle API et limite la taille des lots a 5000 lignes.
- Ne casse aucune page existante : ajoute uniquement les nouvelles routes.
- Termine en me donnant la liste exacte des fichiers crees et l'adresse URL de ma page API, afin que je l'indique dans Zifek.`;
}

export function buildApiTemplates(ctx: PartnerApiContext): ApiTemplate[] {
  return [
    {
      key: 'html',
      label: 'HTML (sans code)',
      icon: 'ri-html5-line',
      hint: 'Le plus simple : une page qui contient vos articles',
      summary:
        'Une seule page à déposer sur votre site. Vous collez vos articles dans une liste, Zifek lit la page. Aucun serveur, aucune base à toucher.',
      filename: 'zifek-catalogue.html',
      steps: [
        'Téléchargez le fichier et déposez-le sur votre site (racine ou /zifek).',
        'Remplacez les 2 articles d’exemple par les vôtres.',
        'Vérifiez la correspondance des champs, puis donnez l’adresse dans Zifek.',
      ],
      address: `${ctx.siteUrl}/zifek-catalogue.html?format=json`,
      code: htmlTemplate(ctx),
    },
    {
      key: 'react',
      label: 'React / Vite',
      icon: 'ri-reactjs-line',
      hint: 'Site construit avec React, Next.js ou Vite',
      summary:
        'Un fichier à copier dans src/lib. Trois fonctions : envoyer le catalogue, recevoir les commandes, prévenir d’un changement.',
      filename: 'zifekApi.js',
      steps: [
        'Copiez le fichier dans src/lib/zifekApi.js.',
        'Remplacez vos noms de colonnes dans ZIFEK_MAPPING.',
        'Appelez pushCatalog(vosProduits) après un ajout ou une modification.',
      ],
      address: '',
      code: reactTemplate(ctx),
    },
    {
      key: 'php',
      label: 'PHP',
      icon: 'ri-code-line',
      hint: 'Site PHP classique, WordPress, cPanel',
      summary:
        'Un seul fichier PHP autonome : il lit votre table produits et enregistre les commandes reçues. Aucune librairie à installer.',
      filename: 'zifek-api.php',
      steps: [
        'Déposez zifek-api.php à la racine de votre site.',
        'Renseignez vos accès base et le nom de votre table produits.',
        'Testez dans le navigateur : …/zifek-api.php?action=catalogue',
      ],
      address: `${ctx.siteUrl}/zifek-api.php?action=catalogue`,
      code: phpTemplate(ctx),
    },
    {
      key: 'laravel',
      label: 'Laravel',
      icon: 'ri-server-line',
      hint: 'Projet Laravel avec routes/api.php',
      summary:
        'Un contrôleur et trois routes. Zifek lit votre catalogue et vous recevez les commandes dans vos tables de réception.',
      filename: 'ZifekController.php',
      steps: [
        'Ajoutez les 3 routes dans routes/api.php.',
        'Copiez le contrôleur dans app/Http/Controllers.',
        'Ajoutez la commande d’envoi du catalogue dans votre planificateur.',
      ],
      address: `${ctx.siteUrl}/api/zifek/catalogue`,
      code: laravelTemplate(ctx),
    },
    {
      key: 'prompt',
      label: 'Prompt pour une IA',
      icon: 'ri-sparkling-2-line',
      hint: 'Site construit par une autre IA (v0, Bolt, Cursor…)',
      summary:
        'Vous ne codez pas ? Copiez ce texte dans l’IA qui a construit votre site : elle ajoutera la page API pour vous.',
      filename: 'prompt-zifek.txt',
      steps: [
        'Copiez tout le texte ci-dessous.',
        'Collez-le dans la conversation avec votre IA de développement.',
        'Quand elle a terminé, donnez-nous l’adresse de la page créée.',
      ],
      address: '',
      code: promptTemplate(ctx),
    },
  ];
}