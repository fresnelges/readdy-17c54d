// ZIFEK CORE — banc de test retiré.
// La vérification a été exécutée le 2026-11-07 puis désactivée.
// Aucune lecture de base, aucun appel réseau, aucune variable d'environnement.

Deno.serve(() =>
  new Response(
    JSON.stringify({
      ok: false,
      error: 'selftest_retired',
      message: 'Banc de test Zifek Core désactivé. Utilisez Socle central → Écosystème IA.',
    }),
    { status: 410, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
  )
);
