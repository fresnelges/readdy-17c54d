import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { requestAffiliation } from '@/lib/affiliation';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Bouton « S'affilier à ce commerce » — page publique.
// Envoie une demande d'affiliation au commerce. Une fois validée, le compte
// apparaît dans la liste des membres/clients du commerce.
// ─────────────────────────────────────────────────────────────

interface AffiliationButtonProps {
  commerceId: number;
  commerceName: string;
  className?: string;
}

type Status = 'loading' | 'none' | 'pending' | 'approved' | 'own';

export default function AffiliationButton({ commerceId, commerceName, className }: AffiliationButtonProps) {
  const { user } = useAuth();
  const [status, setStatus] = useState<Status>('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    if (!commerceId) {
      setStatus('none');
      return () => { alive = false; };
    }
    if (user && Number(user.id) === Number(commerceId)) {
      setStatus('own');
      return () => { alive = false; };
    }
    if (!user) {
      setStatus('none');
      return () => { alive = false; };
    }
    setStatus('loading');
    supabase
      .from('merchant_affiliations')
      .select('status')
      .eq('requester_id', user.id)
      .eq('commerce_id', commerceId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        const value = (data as { status?: string } | null)?.status;
        setStatus(value === 'approved' ? 'approved' : value === 'pending' ? 'pending' : 'none');
      })
      .catch(() => { if (alive) setStatus('none'); });
    return () => { alive = false; };
  }, [commerceId, user]);

  const ask = async () => {
    if (!user) return;
    setBusy(true);
    setMessage('');
    try {
      await requestAffiliation(
        {
          id: Number(user.id),
          name: user.name,
          email: user.email,
          user_name: user.user_name,
          image: user.image,
          typecompte: user.typecompte,
        },
        { id: commerceId, nomcommerce: commerceName },
        '',
      );
      setStatus('pending');
      setMessage('Demande envoyée. Le commerce doit la valider.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "La demande n'a pas pu être envoyée.");
    } finally {
      setBusy(false);
    }
  };

  if (status === 'own' || status === 'loading') return null;

  const base = className
    || 'flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors';

  if (!user) {
    return (
      <Link
        to={`/login-client?redirect=${encodeURIComponent(typeof window !== 'undefined' ? window.location.pathname : '/')}`}
        className={`${base} bg-background-100 text-foreground-700 hover:bg-background-200/70 no-underline`}
      >
        <i className="ri-links-line"></i>
        S&apos;affilier à ce commerce
      </Link>
    );
  }

  if (status === 'approved') {
    return (
      <span className={`${base} bg-accent-100 text-accent-900`}>
        <i className="ri-checkbox-circle-line"></i>
        Vous êtes affilié
      </span>
    );
  }

  if (status === 'pending') {
    return (
      <span className={`${base} bg-secondary-100 text-secondary-900`}>
        <i className="ri-time-line"></i>
        Demande envoyée
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={ask}
        disabled={busy}
        className={`${base} bg-primary-500 text-background-50 hover:bg-primary-600 disabled:opacity-60 cursor-pointer`}
      >
        {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-links-line"></i>}
        S&apos;affilier à ce commerce
      </button>
      {message && <p className="text-[11px] text-foreground-500 max-w-[220px] leading-snug">{message}</p>}
    </div>
  );
}