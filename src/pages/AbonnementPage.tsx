import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

interface PlanRow {
  id: number;
  nom: string;
  prix: number;
}

interface Plan {
  key: string;
  name: string;
  monthly: number;
  features: string[];
}

interface PaymentProvider {
  provider: string;
  label: string;
  enabled: boolean;
}

const FALLBACK_PLANS: Plan[] = [
  { key: 'starter', name: 'Starter', monthly: 99, features: ['1 site boutique', 'Produits illimités', 'Paiement en ligne', 'Support par email'] },
  { key: 'pro', name: 'Pro', monthly: 249, features: ['3 sites boutique', 'Marketplace', 'Apps avancées', 'Support prioritaire'] },
  { key: 'business', name: 'Business', monthly: 499, features: ['Sites illimités', 'Nom de domaine personnalisé', 'API & intégrations', 'Accompagnement dédié'] },
];

const PROVIDER_ICONS: Record<string, string> = {
  stripe: 'ri-bank-card-line',
  paypal: 'ri-paypal-line',
  cmi: 'ri-bank-line',
  wave: 'ri-water-flash-line',
  flutterwave: 'ri-flashlight-line',
  feexpay: 'ri-smartphone-line',
};

export default function AbonnementPage() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);
  const [providers, setProviders] = useState<PaymentProvider[]>([]);
  const [loading, setLoading] = useState(true);

  const [planKey, setPlanKey] = useState('pro');
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [method, setMethod] = useState<string>('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.title = 'Abonnement Zifek';
  }, []);

  useEffect(() => {
    (async () => {
      try {
        // Plans (table package) avec repli sur les valeurs par défaut
        const { data: planRows } = await supabase.from('package').select('id, nom, prix').order('prix');
        if (planRows && planRows.length > 0) {
          setPlans((planRows as PlanRow[]).map((p) => ({
            key: String(p.id),
            name: p.nom,
            monthly: Number(p.prix) || 0,
            features: FALLBACK_PLANS[0].features,
          })));
        }

        // Moyens de paiement activés par le superadmin
        const { data: prov } = await supabase
          .from('payment_providers')
          .select('provider, label, enabled')
          .eq('enabled', true)
          .order('sort_order');
        setProviders((prov || []) as PaymentProvider[]);
      } catch { /* garde les valeurs par défaut */ }
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (user) {
      setEmail(user.email || '');
      setName(user.name || '');
    }
  }, [user]);

  const selectedPlan = plans.find((p) => p.key === planKey) || plans[0];
  const price = period === 'monthly' ? selectedPlan.monthly : selectedPlan.monthly * 10; // 2 mois offerts

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!method) {
      setError('Merci de choisir un moyen de paiement.');
      return;
    }
    if (!email.trim()) {
      setError('Merci d’indiquer votre email.');
      return;
    }

    setSubmitting(true);
    try {
      const today = new Date();
      const nextBilling = new Date(today);
      if (period === 'monthly') nextBilling.setMonth(nextBilling.getMonth() + 1);
      else nextBilling.setFullYear(nextBilling.getFullYear() + 1);

      const fmt = (d: Date) => d.toISOString().split('T')[0];

      const { error: insertError } = await supabase.from('package_subscriptions').insert({
        user_id: user?.id ?? 0,
        plan: selectedPlan.name,
        period,
        prix: price,
        monaie: 'MAD',
        start_date: fmt(today),
        next_billing_date: fmt(nextBilling),
        status: 'pending',
        payment_method: method,
        note: `Demande d'abonnement — ${name || '—'} (${email})`,
      });

      if (insertError) throw insertError;
      setDone(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-accent-100 flex items-center justify-center mx-auto mb-4">
            <i className="ri-check-line text-3xl text-accent-600"></i>
          </div>
          <h1 className="text-2xl font-bold font-heading text-foreground-950 mb-2">Demande enregistrée !</h1>
          <p className="text-sm text-foreground-500 mb-6">
            Votre demande d&apos;abonnement <strong>{selectedPlan.name}</strong> ({period === 'monthly' ? 'mensuel' : 'annuel'}) via{' '}
            <strong>{providers.find((p) => p.provider === method)?.label || method}</strong> a bien été reçue.
            Nous vous contacterons pour finaliser le paiement.
          </p>
          <Link
            to="/"
            className="px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
          >
            Retour à l&apos;accueil
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative py-14 md:py-20 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/50 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-3xl mx-auto text-center">
          <h1 className="text-3xl md:text-4xl font-bold font-heading text-foreground-950 mb-3">
            Abonnement Zifek
          </h1>
          <p className="text-sm md:text-base text-foreground-500">
            Choisissez votre formule et réglez en ligne avec le moyen de paiement de votre choix.
          </p>
        </div>
      </section>

      <section className="pb-16">
        <div className="w-full px-4 md:px-6 max-w-5xl mx-auto">
          {/* Période */}
          <div className="flex justify-center mb-6">
            <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-1">
              <button
                type="button"
                onClick={() => setPeriod('monthly')}
                className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  period === 'monthly' ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500'
                }`}
              >
                Mensuel
              </button>
              <button
                type="button"
                onClick={() => setPeriod('yearly')}
                className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  period === 'yearly' ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500'
                }`}
              >
                Annuel <span className="text-accent-600 text-xs">(-2 mois)</span>
              </button>
            </div>
          </div>

          {/* Plans */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            {plans.map((plan) => (
              <button
                key={plan.key}
                type="button"
                onClick={() => setPlanKey(plan.key)}
                className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                  planKey === plan.key ? 'border-primary-300 bg-primary-50/50 ring-1 ring-primary-200' : 'border-background-200/70 bg-background-50 hover:border-background-300/60'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-foreground-900">{plan.name}</span>
                  {planKey === plan.key && <i className="ri-checkbox-circle-fill text-primary-500"></i>}
                </div>
                <div className="text-2xl font-bold text-foreground-950 mb-3">
                  {plan.monthly.toLocaleString()} <span className="text-sm font-medium text-foreground-500">MAD/mois</span>
                </div>
                <ul className="space-y-1.5">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-xs text-foreground-600">
                      <i className="ri-check-line text-accent-500 mt-0.5"></i>
                      {f}
                    </li>
                  ))}
                </ul>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-6 space-y-5">
            {/* Coordonnées */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="abo-name" className="block text-sm font-medium text-foreground-700 mb-1.5">Nom</label>
                <input
                  id="abo-name"
                  name="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Votre nom"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label htmlFor="abo-email" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  id="abo-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="votre@email.com"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  required
                />
              </div>
            </div>

            {/* Moyens de paiement */}
            <div>
              <p className="text-sm font-medium text-foreground-700 mb-2">Moyen de paiement</p>
              {loading ? (
                <div className="flex items-center gap-2 text-sm text-foreground-400">
                  <i className="ri-loader-4-line animate-spin"></i> Chargement des moyens de paiement...
                </div>
              ) : providers.length === 0 ? (
                <div className="px-4 py-3 bg-background-100 rounded-lg text-sm text-foreground-500 flex items-center gap-2">
                  <i className="ri-information-line"></i>
                  Aucun moyen de paiement n&apos;est disponible pour le moment. Revenez bientôt.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {providers.map((p) => (
                    <button
                      key={p.provider}
                      type="button"
                      onClick={() => setMethod(p.provider)}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                        method === p.provider
                          ? 'border-primary-300 bg-primary-50/60 text-primary-700'
                          : 'border-background-200/70 bg-background-50 text-foreground-700 hover:border-background-300/60'
                      }`}
                    >
                      <i className={`${PROVIDER_ICONS[p.provider] || 'ri-bank-card-line'} text-base`}></i>
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Récapitulatif */}
            <div className="flex items-center justify-between px-4 py-3 bg-background-100/70 rounded-lg">
              <span className="text-sm text-foreground-600">
                {selectedPlan.name} · {period === 'monthly' ? 'mensuel' : 'annuel'}
              </span>
              <span className="text-lg font-bold text-primary-600">{price.toLocaleString()} MAD</span>
            </div>

            {error && (
              <div className="px-4 py-3 bg-red-50 text-red-600 rounded-lg text-sm flex items-center gap-2">
                <i className="ri-error-warning-line"></i>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || providers.length === 0}
              className="w-full py-3 bg-primary-500 text-background-50 rounded-full text-sm font-bold hover:bg-primary-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {submitting ? (
                <><i className="ri-loader-4-line animate-spin"></i>Envoi...</>
              ) : (
                <><i className="ri-secure-payment-line"></i>Valider mon abonnement</>
              )}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}