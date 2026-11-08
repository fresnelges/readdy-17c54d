// Banc de diagnostic TEMPORAIRE — DESACTIVE.
// Ne lit plus aucune donnee, n appelle plus aucune API, n expose aucun jeton.
Deno.serve(() => {
  return new Response(
    JSON.stringify({
      ok: false,
      status: 410,
      error: 'diagnostic_retired',
      message: 'Cette fonction de diagnostic a ete retiree. Utilisez l API publique zifek-core-api ou la passerelle core-ai-gateway.',
    }),
    {
      status: 410,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    },
  );
});
