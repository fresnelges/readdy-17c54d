import CodeBlock from '@/pages/referencement/api/components/CodeBlock';

const MOBILE_API_BASE = `${String(import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1/zifek-mobile-api`;

const ROUTES: { method: string; path: string; desc: string }[] = [
  {
    method: 'POST',
    path: '/promo/validate',
    desc: 'Vérifie un code saisi et renvoie la remise exacte, sans créer de commande.',
  },
  {
    method: 'POST',
    path: '/me/orders/quote',
    desc: 'Devis du panier : remise du code + points de fidélité, tous deux revérifiés côté serveur.',
  },
  {
    method: 'POST',
    path: '/me/orders',
    desc: 'Commande réelle : le code est appliqué, enregistré sur la commande et renvoyé au backend.',
  },
  {
    method: 'POST',
    path: '/cart/checkout',
    desc: 'Validation du panier complet : mêmes contrôles de code et de stock.',
  },
];

const EXAMPLE = `# 1. Le client saisit son code dans l'application
curl -X POST "${MOBILE_API_BASE}/promo/validate" \\
  -H "Authorization: Bearer zfm_..." \\
  -H "Content-Type: application/json" \\
  -d '{"code":"AHMED7","amount":250,"currency":"MAD"}'

# Réponse (extrait)
# { "success": true,
#   "data": { "valid": true, "code": "AHMED7", "kind": "referral",
#             "percent": 10, "discount": 25, "amount_after": 225 } }

# 2. La commande part avec le code
curl -X POST "${MOBILE_API_BASE}/me/orders" \\
  -H "Authorization: Bearer zfm_..." \\
  -H "Content-Type: application/json" \\
  -d '{"items":[{"product_id":123,"quantity":2}],
       "code_parrainage":"AHMED7","loyalty_points":0}'`;

export default function PromoRoutesSection() {
  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-coupon-3-line text-secondary-900 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Codes de parrainage et de réduction</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Le même code fonctionne sur le site et dans l’application mobile. Le client le saisit au moment
            de commander ; l’application l’envoie au backend, qui vérifie le code et applique la remise.
            Aucun code n’est décidé par le téléphone.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {ROUTES.map((route) => (
          <div
            key={route.path}
            className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-background-200/70 px-3 py-2.5 min-w-0"
          >
            <span
              className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap w-fit ${
                route.method === 'POST'
                  ? 'bg-primary-100 text-primary-800'
                  : 'bg-secondary-100 text-secondary-900'
              }`}
            >
              {route.method}
            </span>
            <code className="font-mono text-[11px] text-foreground-900 truncate">{route.path}</code>
            <span className="text-[11px] text-foreground-600 sm:ml-auto sm:text-right">{route.desc}</span>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <CodeBlock
          title="Exemple : valider un code puis commander"
          description="Champs acceptés pour envoyer le code : code, promo_code, code_parrainage, code_reduction, discount_code, referral_code."
          badge="application mobile"
          code={EXAMPLE}
          filename="zifek-promo-example.sh"
          maxHeight="max-h-80"
        />
      </div>

      <p className="mt-3 text-[11px] text-foreground-600 rounded-lg bg-background-100 px-3 py-2">
        <i className="ri-information-line mr-1"></i>
        Les codes viennent de votre registre de parrainage. La remise est plafonnée à 50 % du panier et
        le pourcentage réellement appliqué est celui enregistré pour le code.
      </p>
    </section>
  );
}