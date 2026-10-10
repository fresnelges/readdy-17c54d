import { useState, useRef } from 'react';
import { uploadMediaFile } from '@/hooks/useUpload';
import { resolveMediaUrl } from '@/lib/mediaUrl';
import { updateVendorShopProfile } from '@/lib/marketplaceCatalog';
import { useAuth, type ZifekUser } from '@/hooks/useAuth';
import VendorBannersTab from './VendorBannersTab';
import type { AnnonceItem } from './VendorProductForm';

// ─────────────────────────────────────────────────────────────
// Paramètres de la boutique vendeur.
// Permet de changer le logo affiché sur la boutique publique,
// de modifier les informations de contact et de gérer les
// bannières mises en avant sur la page boutique.
// ─────────────────────────────────────────────────────────────

interface VendorSettingsProps {
  user: ZifekUser;
  marketplaceId?: number;
  annonces: AnnonceItem[];
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object') {
    const obj = err as { message?: string; details?: string };
    return obj.message || obj.details || '';
  }
  return '';
}

export default function VendorSettings({ user, marketplaceId, annonces }: VendorSettingsProps) {
  const { updateUser } = useAuth();

  // ── Logo ──
  const logoRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState(user.image || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // ── Informations boutique ──
  const [nomcommerce, setNomcommerce] = useState(user.nomcommerce || user.name || '');
  const [description, setDescription] = useState(user.description || '');
  const [telephone, setTelephone] = useState(user.telephone || '');
  const [savingInfo, setSavingInfo] = useState(false);

  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const flashSaved = () => {
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2200);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError('');
    try {
      const url = await uploadMediaFile(file, 'logos');
      await updateVendorShopProfile(user.id, { image: url });
      setLogo(url);
      updateUser({ image: url });
      flashSaved();
    } catch (err) {
      setError(errorMessage(err) || "Échec de l'upload du logo");
    } finally {
      setUploadingLogo(false);
      if (logoRef.current) logoRef.current.value = '';
    }
  };

  const removeLogo = async () => {
    setError('');
    try {
      await updateVendorShopProfile(user.id, { image: '' });
      setLogo('');
      updateUser({ image: '' });
      flashSaved();
    } catch (err) {
      setError(errorMessage(err) || 'Impossible de retirer le logo.');
    }
  };

  const saveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomcommerce.trim()) {
      setError('Le nom de la boutique est obligatoire.');
      return;
    }
    setSavingInfo(true);
    setError('');
    try {
      await updateVendorShopProfile(user.id, {
        nomcommerce: nomcommerce.trim(),
        description: description.trim(),
        telephone: telephone.trim(),
      });
      updateUser({
        nomcommerce: nomcommerce.trim(),
        description: description.trim(),
        telephone: telephone.trim(),
      });
      flashSaved();
    } catch (err) {
      setError(errorMessage(err) || "Erreur lors de l'enregistrement.");
    } finally {
      setSavingInfo(false);
    }
  };

  const logoPreview = resolveMediaUrl(logo);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold font-heading text-foreground-950 flex items-center gap-2 mb-1">
          <i className="ri-settings-3-line text-primary-500"></i>
          Paramètres de la boutique
        </h2>
        <p className="text-sm text-foreground-500">
          Personnalisez votre logo, vos informations et vos bannières visibles sur la marketplace.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-100 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          {error}
        </div>
      )}

      {saved && (
        <div className="px-4 py-3 rounded-lg bg-accent-100/70 border border-accent-200 text-xs text-accent-900 flex items-center gap-2">
          <i className="ri-check-line"></i>
          Modifications enregistrées.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Logo */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <h3 className="text-sm font-semibold text-foreground-900 mb-4 flex items-center gap-2">
            <i className="ri-image-2-line text-primary-500"></i>
            Logo de la boutique
          </h3>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-background-100 border border-background-200/70 overflow-hidden flex items-center justify-center flex-shrink-0">
              {logoPreview ? (
                <img src={logoPreview} alt="Logo boutique" className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-bold text-foreground-400 font-heading">
                  {(nomcommerce || 'V').charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex-1">
              <input ref={logoRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => logoRef.current?.click()}
                  disabled={uploadingLogo}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-background-200/70 bg-background-50 text-xs font-medium text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <i className={uploadingLogo ? 'ri-loader-4-line animate-spin' : 'ri-upload-cloud-line'}></i>
                  {uploadingLogo ? 'Upload...' : logoPreview ? 'Changer le logo' : 'Choisir un logo'}
                </button>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={removeLogo}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-background-100 text-xs font-medium text-foreground-500 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <i className="ri-delete-bin-line"></i>
                    Retirer
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-foreground-400">
                Format carré recommandé (max 6 Mo). Ce logo apparaît en tête de votre boutique.
              </p>
            </div>
          </div>
        </div>

        {/* Informations */}
        <form onSubmit={saveInfo} className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <h3 className="text-sm font-semibold text-foreground-900 mb-4 flex items-center gap-2">
            <i className="ri-store-2-line text-primary-500"></i>
            Informations de la boutique
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom de la boutique</label>
              <input
                type="text"
                value={nomcommerce}
                onChange={(e) => setNomcommerce(e.target.value)}
                maxLength={90}
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Téléphone</label>
              <input
                type="text"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                maxLength={30}
                placeholder="Ex : +212 6 12 34 56 78"
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={300}
                placeholder="Présentez votre activité en quelques mots..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingInfo}
              className="w-full py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap flex items-center justify-center gap-2"
            >
              {savingInfo ? (
                <><i className="ri-loader-4-line animate-spin"></i>Enregistrement...</>
              ) : (
                <><i className="ri-save-line"></i>Enregistrer les informations</>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Bannières */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <h3 className="text-sm font-semibold text-foreground-900 mb-4 flex items-center gap-2">
          <i className="ri-image-2-line text-primary-500"></i>
          Bannières de la boutique
        </h3>
        <VendorBannersTab marketplaceId={marketplaceId} vendorId={user.id} annonces={annonces} />
      </div>
    </div>
  );
}