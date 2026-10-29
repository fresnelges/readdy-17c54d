import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { readShareLink, touchShareLink, verifySharePassword, type SharedItem } from '@/lib/shareLinks';

const BRAND_LOGO = 'https://storage.helloreaddy.io/project_files/59392c9e-e303-496e-bac1-59ba5941cf65/07452721-5131-4b23-922e-acc73d68a0a9_compressed_zifek.webp';

/**
 * Page publique d'une note ou d'un jeu de cartes partagé.
 * Accessible sans compte, avec mot de passe facultatif.
 */
export default function SharedNotePage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [item, setItem] = useState<SharedItem | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState(false);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const touched = useRef(false);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    (async () => {
      const found = await readShareLink(token);
      setItem(found);
      if (!found || !found.passwordHash) setUnlocked(true);
      setLoading(false);
    })();
  }, [token]);

  useEffect(() => {
    if (!unlocked || !item || !token || touched.current) return;
    touched.current = true;
    void touchShareLink(token, item);
  }, [unlocked, item, token]);

  const submit = () => {
    if (!item) return;
    if (verifySharePassword(item, password)) {
      setUnlocked(true);
      setWrong(false);
    } else {
      setWrong(true);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50">
        <i className="ri-loader-4-line animate-spin text-3xl text-primary-500"></i>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50 p-4">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-background-100 flex items-center justify-center">
            <i className="ri-link-unlink-m text-2xl text-foreground-400"></i>
          </div>
          <h1 className="text-lg font-semibold text-foreground-900 mb-2">Partage introuvable</h1>
          <p className="text-sm text-foreground-500">Ce lien est invalide ou a été supprimé par son auteur.</p>
          <Link to="/" className="inline-block mt-5 px-5 py-2.5 rounded-full bg-foreground-950 text-background-50 text-sm font-medium no-underline">
            Découvrir Zifek
          </Link>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50 p-4">
        <div className="w-full max-w-sm bg-background-50 border border-background-200/70 rounded-2xl p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-accent-100 flex items-center justify-center">
            <i className="ri-lock-line text-2xl text-accent-700"></i>
          </div>
          <h1 className="text-base font-semibold text-foreground-900 mb-1">{item.title}</h1>
          <p className="text-xs text-foreground-500 mb-5">Ce contenu est protégé par un mot de passe.</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder="Mot de passe"
            className="w-full px-4 py-2.5 text-sm border border-background-200/70 rounded-xl bg-background-50 text-foreground-900 focus:outline-none focus:border-accent-300 mb-3"
          />
          {wrong && <p className="text-xs text-red-500 mb-3">Mot de passe incorrect.</p>}
          <button
            onClick={submit}
            className="w-full h-11 bg-accent-500 text-background-50 rounded-full text-sm font-semibold cursor-pointer hover:bg-accent-600 whitespace-nowrap"
          >
            Accéder au contenu
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-50">
      <header className="flex items-center gap-2.5 px-4 md:px-6 py-4 border-b border-background-200/70">
        <span className="w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center flex-shrink-0">
          <img src={BRAND_LOGO} alt="ZIFEK" title="ZIFEK" className="w-full h-full object-cover" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground-950 truncate">{item.title}</p>
          <p className="text-[11px] text-foreground-500">
            {item.kind === 'note' ? 'Note partagée' : 'Jeu de cartes partagé'}
            {item.subtitle ? ` · ${item.subtitle}` : ''}
          </p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
          <i className="ri-shield-check-line"></i>
          Lecture seule
        </span>
      </header>

      <main className="max-w-3xl mx-auto p-4 md:p-8">
        {item.kind === 'note' ? (
          <article className="bg-background-50 border border-background-200/60 rounded-xl p-5 md:p-8">
            <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 mb-6">{item.title}</h1>
            <div className="text-sm md:text-[15px] leading-relaxed text-foreground-700 whitespace-pre-line">
              {item.text && item.text.trim() ? item.text : 'Cette note ne contient pas encore de texte.'}
            </div>
          </article>
        ) : (
          <div>
            <p className="text-xs text-foreground-500 mb-4">{item.cards?.length || 0} carte(s) — touchez une carte pour révéler la réponse.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(item.cards || []).map((card, index) => (
                <button
                  key={index}
                  onClick={() => setFlipped((prev) => ({ ...prev, [index]: !prev[index] }))}
                  className="text-left bg-background-50 border border-background-200/60 rounded-xl p-4 min-h-[132px] cursor-pointer hover:border-foreground-300/60 transition-colors"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-2">Question {index + 1}</p>
                  <p className="text-sm font-semibold text-foreground-900 mb-2">{card.question}</p>
                  <p className={`text-xs leading-relaxed ${flipped[index] ? 'text-accent-800' : 'text-foreground-400'}`}>
                    {flipped[index] ? card.answer : 'Touchez pour voir la réponse'}
                  </p>
                  {flipped[index] && card.explanation && (
                    <p className="text-[11px] text-foreground-500 mt-2 border-t border-background-200/60 pt-2">{card.explanation}</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 rounded-xl bg-background-100/70">
          <p className="text-[11px] text-foreground-500 text-center sm:text-left">
            Partagé depuis Zifek Notes — vos cours, vos révisions, partout.
          </p>
          <Link to="/" className="px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold no-underline whitespace-nowrap">
            Découvrir Zifek
          </Link>
        </div>
      </main>
    </div>
  );
}