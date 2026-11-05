import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { avatarOr } from '@/lib/defaultImages';
import { buildSubdomainHost } from '@/lib/domain';

export default function CreatorProfilePage() {
  const { user, updateUser, logout } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [bio, setBio] = useState('');
  const [image, setImage] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setPhone(user.telephone || '');
    setCity(user['Ville'] || '');
    setCountry(user['Pays'] || '');
    setBio(user.description || '');
    setImage(user.image || '');
  }, [user]);

  const save = async () => {
    if (!user) return;
    if (!name.trim()) {
      setError('Ton nom ne peut pas être vide.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const patch = {
        name: name.trim(),
        telephone: phone.trim(),
        Ville: city.trim(),
        Pays: country.trim(),
        description: bio.trim(),
        image: image.trim(),
      };
      const { error: err } = await supabase.from('users').update(patch).eq('id', user.id);
      if (err) throw err;
      updateUser({
        name: patch.name,
        telephone: patch.telephone,
        Ville: patch.Ville,
        Pays: patch.Pays,
        description: patch.description,
        image: patch.image,
      });
      setFeedback('Profil mis à jour.');
      window.setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "La mise à jour a échoué.");
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  const completion = [name, phone, city, country, bio, image].filter((v) => String(v || '').trim().length > 0).length;
  const completionPct = Math.round((completion / 6) * 100);

  return (
    <div className="max-w-3xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950 mb-1">Mon profil</h1>
      <p className="text-sm text-foreground-500 mb-6">Ces informations sont visibles par les marques qui consultent ta candidature.</p>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 border border-accent-200/70 text-xs text-accent-800 flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>{error}
        </div>
      )}

      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 mb-4 flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="w-16 h-16 rounded-full overflow-hidden bg-secondary-100 flex items-center justify-center flex-shrink-0">
          <img src={avatarOr(image)} alt={name || 'Créateur'} className="w-full h-full object-cover" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-foreground-950 truncate">{name || 'Créateur'}</p>
          <p className="text-xs text-foreground-500 truncate">{user.email}</p>
          <p className="text-[11px] text-foreground-400 mt-1">@{user.user_name} · {buildSubdomainHost(user.user_name)}</p>
          <div className="mt-2">
            <div className="flex items-center justify-between text-[11px] text-foreground-500 mb-1">
              <span>Profil complété</span><span>{completionPct} %</span>
            </div>
            <div className="h-1.5 rounded-full bg-background-100 overflow-hidden">
              <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${completionPct}%` }}></div>
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold whitespace-nowrap w-fit">
          <i className="ri-sparkling-2-line"></i>Créateur de contenu
        </span>
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom affiché</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Téléphone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+212 6 00 00 00 00"
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Photo de profil (URL)</label>
            <input
              type="url"
              value={image}
              onChange={(e) => setImage(e.target.value)}
              placeholder="https://…"
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ville</label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Pays</label>
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Présentation</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={4}
              maxLength={600}
              placeholder="Ton univers, tes plateformes, ta communauté…"
              className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
            />
            <p className="text-[11px] text-foreground-400 mt-1">{bio.length}/600</p>
          </div>
        </div>

        <button
          onClick={() => void save()}
          disabled={saving}
          className="mt-4 w-full sm:w-auto px-6 h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
          Enregistrer
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
        <Link to="/createur/liens" className="bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-primary-300/70 transition-colors cursor-pointer flex items-center gap-3">
          <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0"><i className="ri-links-line"></i></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-900">Mes liens & codes promo</p>
            <p className="text-[11px] text-foreground-500">Gains et commissions</p>
          </div>
          <i className="ri-arrow-right-line text-foreground-400 ml-auto"></i>
        </Link>
        <button
          onClick={logout}
          className="bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-red-300 transition-colors cursor-pointer flex items-center gap-3 text-left"
        >
          <span className="w-9 h-9 rounded-lg bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0"><i className="ri-logout-box-r-line"></i></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-900">Se déconnecter</p>
            <p className="text-[11px] text-foreground-500">Fermer la session</p>
          </div>
        </button>
      </div>
    </div>
  );
}