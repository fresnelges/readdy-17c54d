// Banc de test temporaire désactivé après les tests.
// Aucune route utile : toutes les requêtes reçoivent 410.

Deno.serve(() => new Response("Gone", {
  status: 410,
  headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
}));
