import { useState } from 'react';
import ImagePicker from '@/components/feature/ImagePicker';
import {
  CUSTOM_BLOCK_LAYOUTS,
  CUSTOM_BLOCK_TEXTURES,
  emptyCustomBlock,
  type CustomBlockBackground,
  type CustomHomeBlock,
} from '@/lib/homeBlocks';
import { CustomHomeBlockView } from '@/components/feature/CustomHomeBlocks';

// ─────────────────────────────────────────────────────────────
// Gestion des blocs personnalisés de la page d'accueil.
// Chaque bloc : titre, description, bouton facultatif, image et
// arrière-plan (texture ou image). Les modifications sont appliquées
// à la validation, puis enregistrées avec la configuration d'accueil.
// ─────────────────────────────────────────────────────────────

interface Props {
  customBlocks: CustomHomeBlock[];
  saving: boolean;
  saved: boolean;
  onSave: (blocks: CustomHomeBlock[]) => Promise<void>;
}

type PickerTarget = 'image' | 'background' | null;

const BACKGROUND_OPTIONS: { value: CustomBlockBackground; label: string; icon: string }[] = [
  { value: 'none', label: 'Aucun', icon: 'ri-checkbox-blank-circle-line' },
  { value: 'texture', label: 'Texture', icon: 'ri-layout-grid-fill' },
  { value: 'image', label: 'Image', icon: 'ri-image-line' },
];

const inputClass =
  'w-full px-3 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-800 placeholder:text-foreground-300 focus:outline-none focus:border-primary-300';
const labelClass = 'block text-xs font-medium text-foreground-600 mb-1.5';

export default function CustomBlocksManager({ customBlocks, saving, saved, onSave }: Props) {
  const [draft, setDraft] = useState<CustomHomeBlock | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const startCreate = () => {
    setDraft(emptyCustomBlock(customBlocks.length));
    setIsNew(true);
    setDeleteId(null);
    setShowPreview(false);
  };

  const startEdit = (block: CustomHomeBlock) => {
    setDraft({ ...block });
    setIsNew(false);
    setDeleteId(null);
    setShowPreview(false);
  };

  const patch = (values: Partial<CustomHomeBlock>) => {
    setDraft((prev) => (prev ? { ...prev, ...values } : prev));
  };

  const commit = async () => {
    if (!draft) return;
    const clean: CustomHomeBlock = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      buttonLabel: draft.buttonLabel.trim(),
      buttonUrl: draft.buttonUrl.trim(),
      image: draft.image.trim(),
      backgroundImage: draft.backgroundImage.trim(),
    };
    if (!clean.title && !clean.description && !clean.image) return;
    const next = isNew
      ? [...customBlocks, clean]
      : customBlocks.map((b) => (b.id === clean.id ? clean : b));
    await onSave(next);
    setDraft(null);
    setIsNew(false);
  };

  const confirmDelete = async (id: string) => {
    const next = customBlocks.filter((b) => b.id !== id);
    await onSave(next);
    setDeleteId(null);
    if (draft?.id === id) setDraft(null);
  };

  const toggleEnabled = async (block: CustomHomeBlock) => {
    await onSave(customBlocks.map((b) => (b.id === block.id ? { ...b, enabled: !b.enabled } : b)));
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5 mb-6">
      <div className="flex items-start justify-between gap-3 mb-1">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-900 flex items-center gap-1.5">
            <i className="ri-layout-masonry-line text-primary-500"></i>
            Blocs personnalisés
          </h3>
          <p className="text-xs text-foreground-500 mt-1">
            Créez vos propres sections : titre, description, bouton, image et arrière-plan (texture ou image).
            Elles s'affichent sur votre page d'accueil, même avec un thème importé.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap flex-shrink-0"
        >
          <i className="ri-add-line"></i>
          Ajouter un bloc
        </button>
      </div>

      {/* Liste des blocs existants */}
      {customBlocks.length === 0 ? (
        <div className="mt-4 flex items-center gap-2 px-4 py-6 rounded-lg bg-background-100/60 text-sm text-foreground-500">
          <i className="ri-information-line text-foreground-400"></i>
          Aucun bloc personnalisé pour le moment.
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {customBlocks.map((block) => (
            <div
              key={block.id}
              className="flex items-center gap-3 p-3 rounded-lg border border-background-200/70 bg-background-50"
            >
              <div className="w-10 h-10 rounded-lg overflow-hidden bg-background-100 flex-shrink-0 flex items-center justify-center">
                {block.image ? (
                  <img src={block.image} alt={block.title || 'Bloc'} className="w-full h-full object-cover object-top" />
                ) : (
                  <i className="ri-layout-masonry-line text-foreground-400"></i>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground-900 truncate">
                  {block.title.trim() || 'Bloc personnalisé'}
                </p>
                <p className="text-xs text-foreground-400 truncate">
                  {block.description.trim() || 'Sans description'} · {block.enabled ? 'Visible' : 'Masqué'}
                </p>
              </div>

              {deleteId === block.id ? (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="text-xs text-foreground-500 hidden sm:inline">Supprimer ?</span>
                  <button
                    type="button"
                    onClick={() => confirmDelete(block.id)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-red-500 text-white hover:bg-red-600 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Oui
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(null)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Non
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleEnabled(block)}
                    title={block.enabled ? 'Masquer' : 'Afficher'}
                    className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                      block.enabled
                        ? 'text-primary-600 bg-primary-50 hover:bg-primary-100'
                        : 'text-foreground-400 bg-background-100 hover:bg-background-200/70'
                    }`}
                  >
                    <i className={block.enabled ? 'ri-eye-line' : 'ri-eye-off-line'}></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(block)}
                    title="Modifier"
                    className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 bg-background-100 hover:bg-background-200/70 transition-colors cursor-pointer"
                  >
                    <i className="ri-edit-line"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(block.id)}
                    title="Supprimer"
                    className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 bg-background-100 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <i className="ri-delete-bin-line"></i>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {saved && (
        <span className="mt-3 inline-flex items-center gap-1 text-sm text-accent-600">
          <i className="ri-checkbox-circle-line"></i>
          Enregistré !
        </span>
      )}

      {/* Éditeur */}
      {draft && (
        <div className="fixed inset-0 z-[60] flex items-start md:items-center justify-center p-4 overflow-y-auto">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDraft(null)}></div>
          <div className="relative w-full max-w-2xl bg-background-50 rounded-xl border border-background-200/70 my-6">
            <div className="flex items-center justify-between px-5 py-4 border-b border-background-200/70">
              <h4 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
                <i className="ri-layout-masonry-line text-primary-500"></i>
                {isNew ? 'Nouveau bloc personnalisé' : 'Modifier le bloc'}
              </h4>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 text-foreground-500 transition-colors cursor-pointer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4">
              <div>
                <label className={labelClass}>Titre</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => patch({ title: e.target.value.slice(0, 90) })}
                  placeholder="Ex : Notre savoir-faire"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Description</label>
                <textarea
                  value={draft.description}
                  onChange={(e) => patch({ description: e.target.value.slice(0, 600) })}
                  rows={4}
                  placeholder="Présentez cette section en quelques phrases…"
                  className={`${inputClass} resize-none`}
                ></textarea>
                <p className="text-xs text-foreground-400 mt-1">{draft.description.length}/600 caractères</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Libellé du bouton (facultatif)</label>
                  <input
                    type="text"
                    value={draft.buttonLabel}
                    onChange={(e) => patch({ buttonLabel: e.target.value.slice(0, 40) })}
                    placeholder="Ex : En savoir plus"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Lien du bouton</label>
                  <input
                    type="text"
                    value={draft.buttonUrl}
                    onChange={(e) => patch({ buttonUrl: e.target.value })}
                    placeholder="/contact ou https://…"
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Image */}
              <div>
                <label className={labelClass}>Image du bloc</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={draft.image}
                    onChange={(e) => patch({ image: e.target.value })}
                    placeholder="https://…"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setPicker('image')}
                    className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium bg-background-100 text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <i className="ri-image-line"></i>
                    Bibliothèque
                  </button>
                </div>
              </div>

              {/* Disposition */}
              <div>
                <label className={labelClass}>Disposition</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CUSTOM_BLOCK_LAYOUTS.map((opt) => {
                    const active = draft.layout === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patch({ layout: opt.value })}
                        className={`flex flex-col items-center gap-1.5 px-2 py-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-primary-400 bg-primary-50 text-primary-700'
                            : 'border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100'
                        }`}
                      >
                        <i className={`${opt.icon} text-base`}></i>
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Arrière-plan */}
              <div>
                <label className={labelClass}>Arrière-plan du bloc</label>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {BACKGROUND_OPTIONS.map((opt) => {
                    const active = draft.backgroundType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patch({ backgroundType: opt.value })}
                        className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-primary-400 bg-primary-50 text-primary-700'
                            : 'border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100'
                        }`}
                      >
                        <i className={opt.icon}></i>
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {draft.backgroundType === 'texture' && (
                  <div className="flex flex-wrap gap-2">
                    {CUSTOM_BLOCK_TEXTURES.map((tex) => {
                      const active = draft.backgroundTexture === tex.value;
                      return (
                        <button
                          key={tex.value}
                          type="button"
                          onClick={() => patch({ backgroundTexture: tex.value })}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'border-accent-300 bg-accent-50 text-accent-700'
                              : 'border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100'
                          }`}
                        >
                          {tex.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {draft.backgroundType === 'image' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draft.backgroundImage}
                      onChange={(e) => patch({ backgroundImage: e.target.value })}
                      placeholder="URL de l'image de fond"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setPicker('background')}
                      className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium bg-background-100 text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <i className="ri-image-line"></i>
                      Bibliothèque
                    </button>
                  </div>
                )}
              </div>

              {/* Aperçu */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:text-primary-700 cursor-pointer"
                >
                  <i className={showPreview ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
                  {showPreview ? 'Masquer l’aperçu' : 'Aperçu du bloc'}
                </button>
                {showPreview && (
                  <div className="mt-3 rounded-xl border border-background-200/70 overflow-hidden">
                    <CustomHomeBlockView block={draft} />
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-background-200/70">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => patch({ enabled: e.target.checked })}
                  className="w-4 h-4 accent-primary-500 cursor-pointer"
                />
                Afficher sur la page d'accueil
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="px-4 py-2 rounded-full text-sm font-medium bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={commit}
                  disabled={saving || (!draft.title.trim() && !draft.description.trim() && !draft.image.trim())}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-full text-sm font-semibold bg-primary-500 text-background-50 hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
                  {isNew ? 'Créer le bloc' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ImagePicker
        isOpen={picker !== null}
        onClose={() => setPicker(null)}
        selectedUrl={picker === 'background' ? draft?.backgroundImage || null : draft?.image || null}
        onSelect={(url) => {
          if (picker === 'background') patch({ backgroundImage: url, backgroundType: 'image' });
          else patch({ image: url });
        }}
      />
    </div>
  );
}