import { useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import { listSiteTypeOptions, updateSite, type SiteTypeOption } from '@/lib/referencement';

const INPUT = 'w-full h-11 px-4 box-border rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300';
const LABEL = 'block text-sm font-medium text-foreground-700 mb-1.5';

export default function ProfileTab() {
  const { site, reload } = useReferencementSite();
  const [types, setTypes] = useState<SiteTypeOption[]>([]);
  const [form, setForm] = useState({
    owner_name: '',
    site_name: '',
    site_url: '',
    typecompte_id: '',
    phone: '',
    description: '',
    keywords: '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    listSiteTypeOptions().then(setTypes).catch(() => setTypes([]));
  }, []);

  useEffect(() => {
    if (!site) return;
    setForm({
      owner_name: site.owner_name || '',
      site_name: site.site_name || '',
      site_url: site.site_url || '',
      typecompte_id: site.typecompte_id != null ? String(site.typecompte_id) : '',
      phone: site.phone || '',
      description: site.description || '',
      keywords: site.keywords || '',
    });
  }, [site]);

  if (!site) return null;

  const update = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setMessage('');
    setError('');
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const selected = types.find((t) => String(t.id) === form.typecompte_id);
      await updateSite(site.id, {
        owner_name: form.owner_name.trim(),
        site_name: form.site_name.trim(),
        site_url: form.site_url.trim(),
        typecompte_id: selected ? selected.id : null,
        type_label: selected ? selected.nom : '',
        phone: form.phone.trim(),
        description: form.description.trim(),
        keywords: form.keywords.trim(),
      });
      await reload();
      setMessage('Informations enregistrées.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="owner_name" className={LABEL}>Nom du propriétaire</label>
          <input
            id="owner_name"
            value={form.owner_name}
            onChange={(e) => update('owner_name', e.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="site_name" className={LABEL}>Nom du site</label>
          <input
            id="site_name"
            value={form.site_name}
            onChange={(e) => update('site_name', e.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="site_url" className={LABEL}>Adresse internet du site</label>
          <input
            id="site_url"
            value={form.site_url}
            onChange={(e) => update('site_url', e.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="typecompte_id" className={LABEL}>Type de site</label>
          <select
            id="typecompte_id"
            value={form.typecompte_id}
            onChange={(e) => update('typecompte_id', e.target.value)}
            className={`${INPUT} cursor-pointer`}
          >
            <option value="">Non précisé</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>{type.nom}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="phone" className={LABEL}>Téléphone (WhatsApp)</label>
          <input
            id="phone"
            value={form.phone}
            onChange={(e) => update('phone', e.target.value)}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="keywords" className={LABEL}>Mots-clés principaux</label>
          <input
            id="keywords"
            value={form.keywords}
            onChange={(e) => update('keywords', e.target.value)}
            placeholder="robots, cosmétiques, livraison"
            className={INPUT}
          />
        </div>
      </div>

      <div>
        <label htmlFor="description" className={LABEL}>Description de votre activité</label>
        <textarea
          id="description"
          value={form.description}
          onChange={(e) => update('description', e.target.value)}
          rows={4}
          maxLength={800}
          placeholder="Ce que vous vendez, vos villes desservies, vos spécificités…"
          className="w-full box-border px-4 py-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 resize-none"
        />
        <p className="text-[11px] text-foreground-400 mt-1">{form.description.length}/800 caractères</p>
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-md p-3">
          <i className="ri-error-warning-line mr-1"></i>{error}
        </p>
      )}
      {message && (
        <p className="text-sm text-primary-800 bg-primary-100/60 border border-primary-200 rounded-md p-3">
          <i className="ri-checkbox-circle-line mr-1"></i>{message}
        </p>
      )}

      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="h-10 px-5 rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {saving ? 'Enregistrement...' : 'Enregistrer'}
      </button>
    </div>
  );
}