// Banc de test RETIRÉ. Cette fonction ne fait plus rien.
Deno.serve(() =>
  new Response(
    JSON.stringify({ ok: false, error: { code: "diagnostic_retired", message: "Ce banc de test temporaire a été retiré." } }),
    { status: 410, headers: { "Content-Type": "application/json; charset=utf-8" } },
  )
);
