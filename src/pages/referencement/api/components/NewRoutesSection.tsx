import CodeBlock from '@/pages/referencement/api/components/CodeBlock';

const MOBILE_API_BASE = `${String(import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1/zifek-mobile-api`;

type RouteItem = {
  method: 'GET' | 'POST';
  path: string;
  desc: string;
  group: string;
};

const ROUTES: RouteItem[] = [
  {
    method: 'POST',
    path: '/me/loyalty/transfer',
    group: 'Points',
    desc: 'Transfère des points à un autre utilisateur, uniquement dans le commerce où ils ont été gagnés (les points d’un restaurant restent chez ce restaurant).',
  },
  {
    method: 'GET',
    path: '/me/my-code',
    group: 'Code personnel',
    desc: 'Écran « Mon code » : code personnel, remise associée, statut (actif / inactif / expiré), nombre d’utilisations et remise totale accordée.',
  },
  {
    method: 'POST',
    path: '/me/orders/{id}/deliver',
    group: 'Commande',
    desc: 'Le commerçant confirme la livraison : c’est à ce moment que les points gagnés sont crédités au client (une seule fois par commande).',
  },
  {
    method: 'POST',
    path: '/promo/validate',
    group: 'Codes',
    desc: 'Répond « ce code a expiré » ou « ce code n’est plus actif » selon le cas. Seuls les codes de réduction bloquent la commande.',
  },
];

const EXAMPLE = `# 1. Mon code personnel (écran « Mon code »)
curl "${MOBILE_API_BASE}/me/my-code" \\
  -H "Authorization: Bearer zfm_..."

# 2. Transférer 50 points chez un commerce
curl -X POST "${MOBILE_API_BASE}/me/loyalty/transfer" \\
  -H "Authorization: Bearer zfm_..." \\
  -H "Content-Type: application/json" \\
  -d '{"commerce_id":42,"points":50,
       "receiver":"client@exemple.com","note":"Cadeau"}'

# 3. Le commerçant confirme la livraison → points crédités
curl -X POST "${MOBILE_API_BASE}/me/orders/1015/deliver" \\
  -H "Authorization: Bearer zfm_..."`;

export default function NewRoutesSection() {
  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-accent-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-route-line text-accent-900 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Points, transferts et codes : les routes</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Le transfert de points, l’écran « Mon code » et le crédit des points à la livraison
            passent par la même passerelle que vos commandes. Le téléphone ne décide ni du solde ni de la remise.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {ROUTES.map((route) => (
          <div
            key={`${route.method}-${route.path}`}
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
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-600 whitespace-nowrap w-fit">
              {route.group}
            </span>
            <span className="text-[11px] text-foreground-600 sm:ml-auto sm:text-right">{route.desc}</span>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <CodeBlock
          title="Exemple : mon code, transfert et livraison"
          description="Chaque appel est authentifié par le jeton du compte. Un transfert exige un commerce et un destinataire réels."
          badge="application mobile"
          code={EXAMPLE}
          filename="zifek-loyalty.sh"
          maxHeight="max-h-80"
        />
      </div>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <p className="text-[11px] text-foreground-600 rounded-lg bg-background-100 px-3 py-2">
          <i className="ri-user-shared-line mr-1"></i>
          Un code de <strong>parrainage</strong> inactif ou expiré n’empêche jamais l’enregistrement
          d’une commande. Un code de <strong>réduction</strong> expiré ou inactif l’empêche, avec le
          message « ce code a expiré » ou « ce code n’est plus actif ».
        </p>
        <p className="text-[11px] text-foreground-600 rounded-lg bg-background-100 px-3 py-2">
          <i className="ri-time-line mr-1"></i>
          Les points gagnés sur une commande ne sont crédités qu’après confirmation de la
          <strong> livraison</strong> par le commerçant. Le crédit est unique par commande.
        </p>
      </div>
    </section>
  );
}