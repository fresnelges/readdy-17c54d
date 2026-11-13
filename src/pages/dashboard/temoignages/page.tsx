import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { submitTestimonial } from '@/hooks/useTestimonials';
import { avatarOr } from '@/lib/defaultImages';

// ─────────────────────────────────────────────────────────────
// Témoignages — espace marchand.
// Le commerçant écrit son témoignage ici. Il est enregistré « en attente »
// puis validé (ou masqué) par le Super Admin dans Dashboard → Témoignages.
// Seuls les témoignages APPROUVÉS apparaissent sur la page d'accueil Zifek.
// ─────────────────────────────────────────────────────────────

interface MyTestimonial {
  id: number;
  message: string | null;
  rating: number | null;
  status: string | null;
  created_at: string | null;
}

const STATUS_META: Record<string, { label: string; className: string; icon: string }> = {
  approved: { label: 'Publié sur l’accueil', className: 'bg-accent-100 text-accent-800', icon: 'ri-checkbox-circle-line' },
  hidden: { label: 'Masqué par l’équipe', className: 'bg-red-50 text-red-600', icon: 'ri-eye-off-line' },
  pending: { label: 'En attente de validation', className: 'bg-secondary-100 text-secondary-900', icon: 'ri-time-line' },
};

export default function MerchantTestimonialsPage() {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [business, setBusiness] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState(5);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [rows, setRows] = useState<MyTestimonial[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setBusiness(user.nomcommerce || '');
  }, [user]);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error: err } = await supabase
        .from('merchant_testimonials')
        .select('id, message, rating, status, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (err) throw err;
      setRows((data || []) as MyTestimonial[]);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!user || sending) return;
    setError('');
    if (!name.trim() || !message.trim()) {
      setError('Indiquez votre nom et votre témoignage.');
      return;
    }
    setSending(true);
    const ok = await submitTestimonial({
      userId: user.id,
      name,
      role,
      businessName: business,
      message,
      rating,
      avatar: user.image || '',
    });
    setSending(false);
    if (ok) {
      setMessage('');
      setRating(5);
      setNotice('Merci ! Votre témoignage a été envoyé. Il sera publié après validation par l’équipe Zifek.');
      window.setTimeout(() => setNotice(''), 6000);
      await load();
    } else {
      setError("Le témoignage n'a pas pu être envoyé. Réessayez.");
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
          <i className="ri-chat-quote-line text-primary-500"></i>
          Mon témoignage
        </h1>
        <p className="text-sm text-foreground-500 mt-1 max-w-2xl">
          Partagez votre expérience Zifek. Les témoignages validés par l’équipe sont affichés sur la page
          d’accueil publique de la plateforme.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
        {/* Formulaire */}
        <section className="bg-background-50 border border-background-200/70 rounded-xl p-5">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
              <img src={avatarOr(user?.image)} alt="" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground-950 truncate">{user?.name || 'Votre compte'}</p>
              <p className="text-xs text-foreground-500 truncate">{user?.nomcommerce || user?.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Votre nom *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                placeholder="Nom affiché"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Fonction</label>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                placeholder="Gérant, fondatrice…"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Commerce</label>
            <input
              value={business}
              onChange={(e) => setBusiness(e.target.value)}
              className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              placeholder="Nom de votre commerce"
            />
          </div>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Votre témoignage *</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, 500))}
              rows={6}
              className="w-full px-3 py-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm leading-relaxed text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
              placeholder="Ce que Zifek vous a apporté : visibilité, gestion, ventes…"
            />
            <p className="text-[11px] text-foreground-400 mt-1">{message.length}/500 caractères</p>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground-600">Note</span>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`${star} étoile${star > 1 ? 's' : ''}`}
                className="cursor-pointer"
              >
                <i className={`${star <= rating ? 'ri-star-fill text-accent-500' : 'ri-star-line text-foreground-300'} text-lg`}></i>
              </button>
            ))}
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200/60">
              <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          {notice && (
            <div className="mt-4 flex items-start gap-2 px-3 py-2 rounded-md bg-accent-50 border border-accent-200/60">
              <i className="ri-checkbox-circle-line text-accent-600 text-sm mt-0.5"></i>
              <p className="text-xs text-accent-900">{notice}</p>
            </div>
          )}

          <button
            type="button"
            onClick={send}
            disabled={sending}
            className="mt-5 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {sending ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
            Envoyer mon témoignage
          </button>

          <p className="mt-3 text-[11px] text-foreground-400 leading-relaxed flex items-start gap-1.5">
            <i className="ri-information-line mt-0.5"></i>
            Votre témoignage n’est pas publié automatiquement : l’équipe Zifek le vérifie avant de l’afficher
            sur la page d’accueil.
          </p>
        </section>

        {/* Mes témoignages */}
        <aside className="bg-background-50 border border-background-200/70 rounded-xl p-4 h-fit">
          <h2 className="text-sm font-bold font-heading text-foreground-950 mb-3 flex items-center gap-2">
            <i className="ri-history-line text-primary-500"></i>
            Mes envois
          </h2>
          {loading ? (
            <div className="flex justify-center py-8"><i className="ri-loader-4-line animate-spin text-primary-500"></i></div>
          ) : rows.length === 0 ? (
            <p className="text-xs text-foreground-400 leading-relaxed py-4">
              Vous n’avez pas encore envoyé de témoignage.
            </p>
          ) : (
            <ul className="space-y-3">
              {rows.map((row) => {
                const meta = STATUS_META[row.status || 'pending'] || STATUS_META.pending;
                return (
                  <li key={row.id} className="border border-background-200/60 rounded-lg p-3">
                    <div className="flex items-center gap-1 mb-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <i key={star} className={`text-[11px] ${star <= (row.rating || 5) ? 'ri-star-fill text-accent-500' : 'ri-star-line text-foreground-300'}`}></i>
                      ))}
                    </div>
                    <p className="text-xs text-foreground-600 leading-relaxed line-clamp-3">{row.message}</p>
                    <span className={`mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.className}`}>
                      <i className={meta.icon}></i>{meta.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}