import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  addSubscription,
  closeSubscription,
  createPlan,
  deletePlan,
  getSettings,
  listPlans,
  listSubscriptions,
  saveSettings,
  type GkPlan,
  type GkSettings,
  type GkSubscription,
} from '@/lib/gkSimulator';
import GkHeader from './components/GkHeader';

function gkBasePath(pathname: string): string {
  return pathname.startsWith('/association') ? '/association/gksimulator' : '/dashboard/gksimulator';
}

const inputClass =
  'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

export default function GkAdminPage() {
  const { user } = useAuth();
  const location = useLocation();
  const base = gkBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);

  const [settings, setSettings] = useState<GkSettings | null>(null);
  const [plans, setPlans] = useState<GkPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<GkSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [planForm, setPlanForm] = useState({ name: 'Accès 30 jours', price: '80', duration_days: '30', daily_analysis_limit: '20', ai_enabled: false });
  const [subForm, setSubForm] = useState({ userId: '', label: '', planId: '', days: '30' });

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const [settingsRow, planList, subList] = await Promise.all([
        getSettings(ownerId),
        listPlans(ownerId),
        listSubscriptions(ownerId),
      ]);
      setSettings(settingsRow);
      setPlans(planList);
      setSubscriptions(subList);
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = (patch: Partial<GkSettings>) => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const persist = async () => {
    if (!settings) return;
    setSaving(true);
    setError('');
    try {
      await saveSettings(ownerId, {
        space_name: settings.space_name,
        mode: settings.mode,
        ai_enabled: settings.ai_enabled,
        free_access: settings.free_access,
        currency: settings.currency,
        daily_limit: Number(settings.daily_limit) || 20,
        aviator_enabled: settings.aviator_enabled,
        crash_enabled: settings.crash_enabled,
        aviator_rtp: Math.min(1, Math.max(0.5, Number(settings.aviator_rtp) || 0.97)),
        crash_rtp: Math.min(1, Math.max(0.5, Number(settings.crash_rtp) || 0.99)),
      });
      flash('Configuration enregistrée.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const submitPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createPlan(ownerId, {
        name: planForm.name.trim(),
        price: Number(planForm.price.replace(',', '.')) || 0,
        duration_days: Number(planForm.duration_days) || 30,
        daily_analysis_limit: Number(planForm.daily_analysis_limit) || 20,
        ai_enabled: planForm.ai_enabled,
      });
      setPlanForm({ name: '', price: '', duration_days: '30', daily_analysis_limit: '20', ai_enabled: false });
      flash('Offre créée.');
      setPlans(await listPlans(ownerId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "La création de l'offre a échoué.");
    }
  };

  const removePlan = async (id: number) => {
    try {
      await deletePlan(id);
      setPlans((prev) => prev.filter((p) => p.id !== id));
    } catch {
      setError('Suppression impossible.');
    }
  };

  const submitSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subForm.userId.trim()) {
      setError("Indiquez l'identifiant Zifek de l'utilisateur.");
      return;
    }
    setError('');
    try {
      const plan = plans.find((p) => String(p.id) === subForm.planId);
      await addSubscription(ownerId, {
        userId: Number(subForm.userId),
        planId: plan ? plan.id : null,
        label: subForm.label,
        days: Number(subForm.days) || 30,
      });
      setSubForm({ userId: '', label: '', planId: '', days: '30' });
      setSubscriptions(await listSubscriptions(ownerId));
      flash('Abonnement activé.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'activation a échoué.");
    }
  };

  const endSubscription = async (id: number) => {
    try {
      await closeSubscription(id);
      setSubscriptions((prev) => prev.map((s) => (s.id === id ? { ...s, status: 'expired' } : s)));
    } catch {
      setError('La mise à jour a échoué.');
    }
  };

  const activeCount = subscriptions.filter((s) => s.status === 'active').length;
  const revenue = subscriptions
    .filter((s) => s.status === 'active')
    .reduce((acc, sub) => acc + (plans.find((p) => p.id === Number(sub.plan_id))?.price || 0), 0);

  const card = 'bg-background-50 border border-background-200/70 rounded-lg overflow-hidden';

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <GkHeader
        base={base}
        active="admin"
        spaceName={settings?.space_name || ''}
        mode={settings?.mode || 'math'}
        aiEnabled={!!settings?.ai_enabled}
      />

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-100 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} type="button" className="cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {loading || !settings ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Abonnés actifs', value: activeCount, icon: 'ri-user-star-line' },
              { label: 'Offres', value: plans.length, icon: 'ri-price-tag-3-line' },
              { label: 'Revenus théoriques', value: `${revenue.toFixed(0)} ${settings.currency}`, icon: 'ri-money-dollar-circle-line' },
              { label: 'Analyses / jour', value: settings.daily_limit, icon: 'ri-speed-up-line' },
            ].map((item) => (
              <div key={item.label} className="bg-background-50 border border-background-200/70 rounded-lg p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] text-foreground-500">{item.label}</p>
                  <i className={`${item.icon} text-[11px] text-primary-500`}></i>
                </div>
                <p className="text-base font-bold font-heading text-foreground-950 mt-1">{item.value}</p>
              </div>
            ))}
          </div>

          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-settings-3-line text-primary-600"></i>Configuration de l’espace
              </h2>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Nom de l’espace</label>
                <input value={settings.space_name || ''} onChange={(e) => mutate({ space_name: e.target.value })} placeholder="GK Simulator — Ma boutique" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Devise</label>
                <input value={settings.currency} onChange={(e) => mutate({ currency: e.target.value })} className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Mode d’analyse</label>
                <select
                  value={settings.mode}
                  onChange={(e) => mutate({ mode: e.target.value, ai_enabled: e.target.value === 'ai' ? settings.ai_enabled : false })}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="math">Moteur mathématique uniquement</option>
                  <option value="ai">Moteur mathématique + IA</option>
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Analyses par jour</label>
                <input type="number" min={1} value={settings.daily_limit} onChange={(e) => mutate({ daily_limit: Number(e.target.value) })} className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">RTP Aviator</label>
                <input type="number" step="0.01" min={0.5} max={1} value={settings.aviator_rtp} onChange={(e) => mutate({ aviator_rtp: Number(e.target.value) })} className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">RTP Crash</label>
                <input type="number" step="0.01" min={0.5} max={1} value={settings.crash_rtp} onChange={(e) => mutate({ crash_rtp: Number(e.target.value) })} className={inputClass} />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4">
                {[
                  { key: 'free_access' as const, label: 'Accès gratuit pour tous', value: settings.free_access },
                  { key: 'ai_enabled' as const, label: 'Activer l’interprétation IA', value: settings.ai_enabled },
                  { key: 'aviator_enabled' as const, label: 'Aviator activé', value: settings.aviator_enabled },
                  { key: 'crash_enabled' as const, label: 'Crash activé', value: settings.crash_enabled },
                ].map((toggle) => (
                  <label key={toggle.key} className="inline-flex items-center gap-2 text-[11px] text-foreground-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!toggle.value}
                      onChange={(e) => mutate({ [toggle.key]: e.target.checked } as Partial<GkSettings>)}
                      className="w-3.5 h-3.5 accent-[oklch(var(--primary-500))] cursor-pointer"
                    />
                    {toggle.label}
                  </label>
                ))}
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => void persist()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-bold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                  Enregistrer la configuration
                </button>
              </div>
              <p className="sm:col-span-2 text-[10px] text-foreground-400">
                Le moteur mathématique fonctionne seul. L’IA, si elle est activée, ne fait qu’interpréter des résultats déjà calculés : elle n’invente aucune donnée et ne prédit aucun tour.
              </p>
            </div>
          </div>

          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-price-tag-3-line text-primary-600"></i>Offres d’abonnement
              </h2>
            </div>
            <form onSubmit={submitPlan} className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <div className="col-span-2 min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Nom</label>
                <input value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} required placeholder="Accès 7 jours" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Prix</label>
                <input value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} placeholder="30" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Jours</label>
                <input value={planForm.duration_days} onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })} className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Analyses/j</label>
                <input value={planForm.daily_analysis_limit} onChange={(e) => setPlanForm({ ...planForm, daily_analysis_limit: e.target.value })} className={inputClass} />
              </div>
              <label className="col-span-2 sm:col-span-4 inline-flex items-center gap-2 text-[11px] text-foreground-700 cursor-pointer">
                <input type="checkbox" checked={planForm.ai_enabled} onChange={(e) => setPlanForm({ ...planForm, ai_enabled: e.target.checked })} className="w-3.5 h-3.5 cursor-pointer" />
                Inclure l’interprétation IA dans cette offre
              </label>
              <button type="submit" className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-secondary-500 text-background-50 text-[11px] font-bold hover:bg-secondary-600 cursor-pointer whitespace-nowrap">
                <i className="ri-add-line"></i>Créer
              </button>
            </form>
            {plans.length === 0 ? (
              <p className="px-4 pb-4 text-[11px] text-foreground-500">Aucune offre créée.</p>
            ) : (
              <ul className="divide-y divide-background-200/70 border-t border-background-200/70">
                {plans.map((plan) => (
                  <li key={plan.id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-foreground-900 truncate">{plan.name}</p>
                      <p className="text-[10px] text-foreground-500">
                        {plan.price.toFixed(0)} {settings.currency} · {plan.duration_days} jour(s) · {plan.daily_analysis_limit} analyses/j
                        {plan.ai_enabled ? ' · IA' : ''}
                      </p>
                    </div>
                    <button type="button" onClick={() => void removePlan(plan.id)} className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer" title="Supprimer">
                      <i className="ri-delete-bin-line text-xs"></i>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-user-star-line text-primary-600"></i>Abonnements utilisateurs
              </h2>
            </div>
            <form onSubmit={submitSubscription} className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">ID utilisateur Zifek</label>
                <input value={subForm.userId} onChange={(e) => setSubForm({ ...subForm, userId: e.target.value })} placeholder="12345" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Nom affiché</label>
                <input value={subForm.label} onChange={(e) => setSubForm({ ...subForm, label: e.target.value })} placeholder="Client VIP" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Offre</label>
                <select value={subForm.planId} onChange={(e) => setSubForm({ ...subForm, planId: e.target.value, days: String(plans.find((p) => String(p.id) === e.target.value)?.duration_days || 30) })} className={`${inputClass} cursor-pointer`}>
                  <option value="">Sans offre</option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={String(plan.id)}>{plan.name}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Durée (jours)</label>
                <input value={subForm.days} onChange={(e) => setSubForm({ ...subForm, days: e.target.value })} className={inputClass} />
              </div>
              <button type="submit" className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-bold hover:bg-primary-600 cursor-pointer whitespace-nowrap">
                <i className="ri-check-line"></i>Activer
              </button>
            </form>
            {subscriptions.length === 0 ? (
              <p className="px-4 pb-4 text-[11px] text-foreground-500">Aucun abonnement enregistré.</p>
            ) : (
              <ul className="divide-y divide-background-200/70 border-t border-background-200/70 max-h-72 overflow-y-auto">
                {subscriptions.map((sub) => (
                  <li key={sub.id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-foreground-900 truncate">
                        {sub.user_label || `Utilisateur #${sub.user_id}`}
                      </p>
                      <p className="text-[10px] text-foreground-500">
                        {plans.find((p) => p.id === Number(sub.plan_id))?.name || 'Sans offre'} · fin {sub.ends_at ? new Date(sub.ends_at).toLocaleDateString('fr-FR') : '—'}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${sub.status === 'active' ? 'bg-accent-100 text-accent-900' : 'bg-background-200/70 text-foreground-600'}`}>
                      {sub.status === 'active' ? 'Actif' : 'Expiré'}
                    </span>
                    {sub.status === 'active' && (
                      <button type="button" onClick={() => void endSubscription(sub.id)} className="text-[10px] font-semibold text-foreground-500 hover:text-red-600 cursor-pointer whitespace-nowrap">
                        Clôturer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="px-4 py-3 text-[10px] text-foreground-400 border-t border-background-200/70">
              Les paiements en ligne (Mobile Money, carte) se règlent via les moyens de paiement du commerce. Un abonnement n’est activé qu’après encaissement confirmé.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}