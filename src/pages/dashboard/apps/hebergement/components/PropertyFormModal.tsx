import { useRef, useState } from 'react';
import {
  PROPERTY_TYPES, BOOKING_MODES, formatMoney, DEFAULT_AMENITIES,
  type HebergementProperty, type PropertyType, type BookingMode,
} from '@/lib/hebergement';
import { uploadMediaFile, MEDIA_LIMITS } from '@/hooks/useUpload';

interface Props {
  initial: HebergementProperty | null;
  initialMedia?: { url: string; type: string; caption?: string | null }[];
  initialAmenities?: string[];
  currency: string;
  onClose: () => void;
  onSubmit: (
    data: Partial<HebergementProperty>,
    media: { url: string; type: string }[],
    amenities: string[],
  ) => Promise<void>;
}

export default function PropertyFormModal({ initial, initialMedia, initialAmenities, currency, onClose, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name || '');
  const [type, setType] = useState<PropertyType>((initial?.type as PropertyType) || 'apartment');
  const [description, setDescription] = useState(initial?.description || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [city, setCity] = useState(initial?.city || '');
  const [region, setRegion] = useState(initial?.region || '');
  const [country, setCountry] = useState(initial?.country || '');
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? 2));
  const [bedCount, setBedCount] = useState(String(initial?.bed_count ?? 1));
  const [bathroomCount, setBathroomCount] = useState(String(initial?.bathroom_count ?? 1));
  const [price, setPrice] = useState(String(initial?.price ?? 0));
  const [bookingMode, setBookingMode] = useState<BookingMode>((initial?.booking_mode as BookingMode) || 'ENTIRE_PROPERTY');
  const [coverImage, setCoverImage] = useState(initial?.cover_image || '');
  const [published, setPublished] = useState(initial?.published ?? false);
  const [mediaList, setMediaList] = useState<{ url: string; type: string }[]>(
    (initialMedia || []).map((m) => ({ url: m.url, type: m.type || 'image' })),
  );
  const [amenities, setAmenities] = useState<string[]>(initialAmenities || []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const onPickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    setUploading(true);
    try {
      const added: { url: string; type: string }[] = [];
      for (const file of Array.from(files)) {
        const type = file.type.startsWith('video/') ? 'video' : 'image';
        const url = await uploadMediaFile(file, 'hebergement');
        added.push({ url, type });
      }
      setMediaList((prev) => [...prev, ...added]);
      // La première image sert de couverture si aucune n'est définie.
      if (!coverImage && added.length > 0 && added[0].type === 'image') setCoverImage(added[0].url);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Erreur lors de l\u2019envoi du fichier.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeMedia = (index: number) => {
    setMediaList((prev) => prev.filter((_, i) => i !== index));
  };

  const makeCover = (url: string) => setCoverImage(url);

  const toggleAmenity = (name: string) => {
    setAmenities((prev) => (prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]));
  };

  const submit = async () => {
    setError('');
    if (!name.trim()) {
      setError('Le nom du bien est obligatoire.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        type,
        description: description.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        region: region.trim() || null,
        country: country.trim() || null,
        capacity: Math.max(1, parseInt(capacity, 10) || 1),
        bed_count: Math.max(1, parseInt(bedCount, 10) || 1),
        bathroom_count: Math.max(1, parseInt(bathroomCount, 10) || 1),
        price: parseFloat(price) || 0,
        booking_mode: bookingMode,
        cover_image: coverImage.trim() || mediaList[0]?.url || null,
        published,
        status: published ? 'active' : 'draft',
      }, mediaList, amenities);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l\u2019enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose}></div>
      <div className="relative w-full sm:max-w-2xl bg-background-50 sm:rounded-2xl rounded-t-2xl border border-background-200/70 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 flex-shrink-0">
          <h3 className="text-sm font-bold text-foreground-950">
            {initial ? 'Modifier le bien' : 'Nouveau bien d\u2019hébergement'}
          </h3>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer">
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="px-3 py-2.5 rounded-md bg-red-50 border border-red-100 flex items-start gap-2">
              <i className="ri-error-warning-line text-red-500 text-sm flex-shrink-0 mt-0.5"></i>
              <span className="text-xs text-red-700">{error}</span>
            </div>
          )}

          {/* Type */}
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-2">Type d&apos;hébergement</label>
            <div className="flex flex-wrap gap-2">
              {PROPERTY_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    type === t.value
                      ? 'bg-primary-500 text-background-50 border-primary-500'
                      : 'bg-background-50 text-foreground-600 border-background-200/70 hover:bg-background-100'
                  }`}
                >
                  <i className={t.icon}></i>{t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom du bien *</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Villa Dar Atlas"
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
            <textarea
              value={description} onChange={(e) => setDescription(e.target.value)}
              rows={3} maxLength={2000}
              placeholder="Décrivez le bien, son ambiance, ses atouts…"
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
            />
          </div>

          {/* Localisation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Adresse</label>
              <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="N° et rue"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ville</label>
              <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Marrakech"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Région</label>
              <input type="text" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Marrakech-Safi"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Pays</label>
              <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Maroc"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Image de couverture (URL)</label>
              <input type="text" value={coverImage} onChange={(e) => setCoverImage(e.target.value)} placeholder="https://…"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
          </div>

          {/* Caractéristiques */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Capacité</label>
              <input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Lits</label>
              <input type="number" min={1} value={bedCount} onChange={(e) => setBedCount(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Salles de bain</label>
              <input type="number" min={1} value={bathroomCount} onChange={(e) => setBathroomCount(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Prix / nuit ({currency})</label>
              <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300" />
            </div>
          </div>
          {price && (
            <p className="text-xs text-foreground-500 -mt-2">Soit {formatMoney(parseFloat(price) || 0, currency)} la nuit.</p>
          )}

          {/* Galerie photos / vidéos */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold text-foreground-600">Galerie (photos &amp; vidéos)</label>
              <span className="text-[11px] text-foreground-400">Images ≤ {MEDIA_LIMITS.image.label} · Vidéos ≤ {MEDIA_LIMITS.video.label}</span>
            </div>
            {uploadError && <p className="text-xs text-red-600 mb-2">{uploadError}</p>}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {mediaList.map((m, i) => (
                <div key={`${m.url}-${i}`} className="relative aspect-square rounded-lg overflow-hidden border border-background-200/70 bg-background-100 group">
                  {m.type === 'video' ? (
                    <div className="w-full h-full flex items-center justify-center text-foreground-400"><i className="ri-video-line text-2xl"></i></div>
                  ) : (
                    <img src={m.url} alt="" className="w-full h-full object-cover" />
                  )}
                  {coverImage === m.url && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full bg-primary-500 text-background-50 text-[9px] font-semibold">Couverture</span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between p-1 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                    {m.type === 'image' && coverImage !== m.url ? (
                      <button type="button" onClick={() => makeCover(m.url)} title="Définir en couverture"
                        className="w-6 h-6 rounded-full bg-white/90 flex items-center justify-center cursor-pointer">
                        <i className="ri-star-line text-[11px] text-foreground-700"></i>
                      </button>
                    ) : <span />}
                    <button type="button" onClick={() => removeMedia(i)} title="Retirer"
                      className="w-6 h-6 rounded-full bg-white/90 flex items-center justify-center cursor-pointer">
                      <i className="ri-delete-bin-line text-[11px] text-red-600"></i>
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="aspect-square rounded-lg border-2 border-dashed border-background-300/70 flex flex-col items-center justify-center gap-1 text-foreground-400 hover:border-primary-400 hover:text-primary-500 transition-colors cursor-pointer disabled:opacity-50"
              >
                {uploading ? <i className="ri-loader-4-line animate-spin text-xl"></i> : <i className="ri-add-line text-xl"></i>}
                <span className="text-[10px]">{uploading ? 'Envoi…' : 'Ajouter'}</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={`${MEDIA_LIMITS.image.accept},${MEDIA_LIMITS.video.accept}`}
              multiple
              className="hidden"
              onChange={(e) => onPickFiles(e.target.files)}
            />
          </div>

          {/* Équipements */}
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-2">Équipements &amp; services</label>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_AMENITIES.map((a) => {
                const active = amenities.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAmenity(a)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                      active ? 'bg-secondary-500 text-background-50 border-secondary-500' : 'bg-background-50 text-foreground-600 border-background-200/70 hover:bg-background-100'
                    }`}
                  >
                    {active && <i className="ri-check-line mr-1"></i>}{a}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode de réservation */}
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-2">Comment se réserve ce bien ?</label>
            <div className="space-y-2">
              {BOOKING_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setBookingMode(m.value)}
                  className={`w-full flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    bookingMode === m.value
                      ? 'border-primary-400 bg-primary-50/60'
                      : 'border-background-200/70 bg-background-50 hover:bg-background-100'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    bookingMode === m.value ? 'border-primary-500' : 'border-background-300'
                  }`}>
                    {bookingMode === m.value && <span className="w-2.5 h-2.5 rounded-full bg-primary-500"></span>}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground-900">{m.label}</span>
                    <span className="block text-xs text-foreground-500 mt-0.5">{m.description}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Publication */}
          <button
            type="button"
            onClick={() => setPublished((v) => !v)}
            className="w-full flex items-center justify-between p-3.5 rounded-lg border border-background-200/70 bg-background-50 cursor-pointer"
          >
            <span className="flex items-center gap-2 text-sm text-foreground-800">
              <i className={published ? 'ri-global-line text-accent-600' : 'ri-eye-off-line text-foreground-400'}></i>
              Publier sur mon site Zifek
            </span>
            <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${published ? 'bg-accent-500' : 'bg-background-200'}`}>
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${published ? 'translate-x-6' : 'translate-x-1'}`} />
            </span>
          </button>
        </div>

        <div className="flex items-center justify-end gap-3 px-5 h-16 border-t border-background-200/70 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2.5 rounded-full text-sm font-medium text-foreground-600 hover:text-foreground-800 transition-colors cursor-pointer whitespace-nowrap">
            Annuler
          </button>
          <button
            onClick={submit} disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold bg-primary-500 text-background-50 whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? <><i className="ri-loader-4-line animate-spin"></i>Enregistrement…</> : <><i className="ri-check-line"></i>{initial ? 'Enregistrer' : 'Créer le bien'}</>}
          </button>
        </div>
      </div>
    </div>
  );
}