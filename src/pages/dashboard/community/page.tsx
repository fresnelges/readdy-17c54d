import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { avatarOr } from '@/lib/defaultImages';
import {
  createChannel,
  createCommunity,
  decideMember,
  deleteChannel,
  deleteCommunity,
  getMyCommunity,
  listChannels,
  listMembers,
  removeMember,
  updateCommunity,
  type Community,
  type CommunityChannel,
  type CommunityMember,
  type CommunityVisibility,
  type CommunityAccess,
  type CommunityChannelKind,
} from '@/lib/community';

// ─────────────────────────────────────────────────────────────
// Communauté — espace du commerce.
// Après avoir activé l'application dans l'AppStore, le commerce crée son
// serveur, ouvre ses salons, valide les demandes d'adhésion et modère.
// ─────────────────────────────────────────────────────────────

const CHANNEL_META: Record<string, { label: string; icon: string }> = {
  text: { label: 'Texte', icon: 'ri-hashtag' },
  announcement: { label: 'Annonce', icon: 'ri-megaphone-line' },
  voice: { label: 'Vocal & visio', icon: 'ri-mic-line' },
};

const VISIBILITY_META: Record<string, { label: string; icon: string; className: string }> = {
  public: { label: 'Publique', icon: 'ri-global-line', className: 'bg-accent-100 text-accent-800' },
  private: { label: 'Privée', icon: 'ri-lock-line', className: 'bg-secondary-100 text-secondary-900' },
};

export default function CommunityManagePage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);

  const [community, setCommunity] = useState<Community | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'serveur' | 'salons' | 'membres' | 'demandes'>('serveur');

  // Création / édition
  const [form, setForm] = useState({
    name: '',
    description: '',
    visibility: 'public' as CommunityVisibility,
    accessType: 'free' as CommunityAccess,
    price: 0,
    currency: 'MAD',
    cover: '',
  });
  const [saving, setSaving] = useState(false);
  const [newChannel, setNewChannel] = useState('');
  const [newChannelKind, setNewChannelKind] = useState<CommunityChannelKind>('text');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const found = await getMyCommunity(ownerId);
      setCommunity(found);
      if (found) {
        const [ch, mem] = await Promise.all([listChannels(found.id), listMembers(found.id)]);
        setChannels(ch);
        setMembers(mem);
        setForm({
          name: found.name,
          description: found.description || '',
          visibility: (found.visibility as CommunityVisibility) || 'public',
          accessType: (found.access_type as CommunityAccess) || 'free',
          price: Number(found.price) || 0,
          currency: found.currency || 'MAD',
          cover: found.cover || '',
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger la communauté.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => { void load(); }, [load]);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 4500);
  };

  const create = async () => {
    if (!form.name.trim()) {
      setError('Donnez un nom à votre communauté.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await createCommunity(ownerId, {
        name: form.name,
        description: form.description,
        visibility: form.visibility,
        accessType: form.accessType,
        price: form.price,
        currency: form.currency,
        cover: form.cover,
      });
      // Le propriétaire est membre d'office.
      await import('@/lib/community').then(({ joinCommunity }) =>
        joinCommunity(created, { id: ownerId, name: user?.name, email: user?.email, image: user?.image }),
      );
      await load();
      flash('Communauté créée. Invitez vos membres !');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (!community) return;
    setSaving(true);
    setError('');
    try {
      await updateCommunity(community.id, {
        name: form.name,
        description: form.description,
        visibility: form.visibility,
        accessType: form.accessType,
        price: form.price,
        currency: form.currency,
        cover: form.cover,
      });
      await load();
      flash('Modifications enregistrées.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const addChannel = async () => {
    if (!community || !newChannel.trim()) return;
    try {
      await createChannel(community.id, newChannel, newChannelKind);
      setNewChannel('');
      setChannels(await listChannels(community.id));
      flash('Salon créé.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Salon impossible à créer.');
    }
  };

  const removeChannel = async (id: number) => {
    if (!community) return;
    try {
      await deleteChannel(id);
      setChannels(await listChannels(community.id));
    } catch {
      setError('Suppression du salon impossible.');
    }
  };

  const decide = async (id: number, status: 'approved' | 'rejected') => {
    if (!community) return;
    try {
      await decideMember(id, status);
      setMembers(await listMembers(community.id));
      flash(status === 'approved' ? 'Membre accepté.' : 'Demande refusée.');
    } catch {
      setError('Action impossible.');
    }
  };

  const kick = async (id: number) => {
    if (!community) return;
    try {
      await removeMember(id);
      setMembers(await listMembers(community.id));
    } catch {
      setError('Retrait impossible.');
    }
  };

  const destroy = async () => {
    if (!community) return;
    try {
      await deleteCommunity(community.id);
      setCommunity(null);
      setConfirmDelete(false);
      flash('Communauté supprimée.');
    } catch {
      setError('Suppression impossible.');
    }
  };

  const publicUrl = community?.slug ? `/community/${community.slug}` : '';

  const copyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${publicUrl}`);
      flash('Lien copié.');
    } catch {
      flash('Copie impossible depuis ce navigateur.');
    }
  };

  /** Lien direct vers un salon précis (…/community/mon-lien?channel=12). */
  const copyChannelLink = async (channel: CommunityChannel) => {
    if (!community?.slug) {
      flash('Le lien du salon sera disponible une fois la communauté enregistrée.');
      return;
    }
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/community/${community.slug}?channel=${channel.id}`,
      );
      flash(`Lien du salon #${channel.name} copié.`);
    } catch {
      flash('Copie impossible depuis ce navigateur.');
    }
  };

  const pending = members.filter((m) => m.status === 'pending');
  const approved = members.filter((m) => m.status === 'approved');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div className="min-w-0">
          <Link to="/dashboard/appstore" className="inline-flex items-center gap-1.5 text-xs text-foreground-500 hover:text-foreground-800 no-underline mb-1.5">
            <i className="ri-arrow-left-line"></i> AppStore
          </Link>
          <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-discuss-line text-primary-500"></i>
            Ma communauté
          </h1>
          <p className="text-sm text-foreground-500 mt-1">
            Un espace d’échange autour de votre univers : salons, membres, demandes d’adhésion.
          </p>
        </div>
        {community && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
            >
              <i className="ri-link"></i>Copier le lien
            </button>
            <Link
              to={publicUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 no-underline whitespace-nowrap"
            >
              <i className="ri-external-link-line"></i>Ouvrir la communauté
            </Link>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200/60">
          <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
          <p className="text-xs text-red-700 flex-1">{error}</p>
          <button onClick={() => setError('')} className="text-red-500 cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {!community ? (
        /* Création */
        <section className="bg-background-50 border border-background-200/70 rounded-xl p-5 max-w-2xl">
          <h2 className="text-base font-bold font-heading text-foreground-950 mb-1">Créer ma communauté</h2>
          <p className="text-xs text-foreground-500 mb-4">
            Choisissez un nom, une description, et décidez si elle est publique ou privée.
          </p>

          <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom *</label>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ex : Les passionnés de céramique"
            className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
          />

          <label className="block text-xs font-semibold text-foreground-600 mb-1.5 mt-3">Description</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 500) })}
            rows={3}
            placeholder="Le centre d’intérêt, les règles, ce que les membres y trouvent…"
            className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Visibilité</label>
              <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
                {(['public', 'private'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setForm({ ...form, visibility: value })}
                    className={`flex-1 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      form.visibility === value ? 'bg-background-50 text-foreground-950' : 'text-foreground-500'
                    }`}
                  >
                    {value === 'public' ? 'Publique' : 'Privée'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Accès</label>
              <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
                {(['free', 'paid'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setForm({ ...form, accessType: value })}
                    className={`flex-1 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      form.accessType === value ? 'bg-background-50 text-foreground-950' : 'text-foreground-500'
                    }`}
                  >
                    {value === 'free' ? 'Gratuit' : 'Payant'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {form.accessType === 'paid' && (
            <div className="grid grid-cols-2 gap-3 mt-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Prix</label>
                <input
                  type="number"
                  min={0}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Devise</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="w-full h-10 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  {['MAD', 'EUR', 'USD', 'XOF', 'CAD'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={create}
            disabled={saving}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-add-line"></i>}
            Créer ma communauté
          </button>
        </section>
      ) : (
        <>
          {/* Carte du serveur */}
          <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-14 h-14 rounded-xl overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
              {community.icon ? (
                <img src={community.icon} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-lg font-bold font-heading text-primary-600">
                  {community.name.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold font-heading text-foreground-950 truncate">{community.name}</h2>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${VISIBILITY_META[community.visibility]?.className || ''}`}>
                  <i className={VISIBILITY_META[community.visibility]?.icon}></i>
                  {VISIBILITY_META[community.visibility]?.label}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-background-100 text-foreground-600">
                  {community.access_type === 'paid' ? `${Number(community.price || 0).toLocaleString('fr-FR')} ${community.currency}` : 'Gratuit'}
                </span>
              </div>
              <p className="text-xs text-foreground-500 mt-1 line-clamp-2">{community.description || 'Aucune description.'}</p>
            </div>
            <div className="flex items-center gap-4 flex-shrink-0">
              <div className="text-center">
                <p className="text-lg font-bold font-heading text-foreground-950">{approved.length}</p>
                <p className="text-[10px] text-foreground-400 uppercase tracking-wide">Membres</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold font-heading text-accent-600">{channels.length}</p>
                <p className="text-[10px] text-foreground-400 uppercase tracking-wide">Salons</p>
              </div>
            </div>
          </section>

          {/* Onglets */}
          <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 w-fit mb-5">
            {[
              { key: 'serveur' as const, label: 'Serveur', icon: 'ri-settings-3-line' },
              { key: 'salons' as const, label: 'Salons', icon: 'ri-hashtag' },
              { key: 'membres' as const, label: 'Membres', icon: 'ri-group-line' },
              { key: 'demandes' as const, label: `Demandes${pending.length > 0 ? ` (${pending.length})` : ''}`, icon: 'ri-user-add-line' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  tab === item.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className={item.icon}></i>
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'serveur' && (
            <section className="bg-background-50 border border-background-200/70 rounded-xl p-5 max-w-2xl">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              />
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5 mt-3">Description</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 500) })}
                rows={4}
                className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Visibilité</label>
                  <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
                    {(['public', 'private'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setForm({ ...form, visibility: value })}
                        className={`flex-1 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          form.visibility === value ? 'bg-background-50 text-foreground-950' : 'text-foreground-500'
                        }`}
                      >
                        {value === 'public' ? 'Publique' : 'Privée'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Accès</label>
                  <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
                    {(['free', 'paid'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setForm({ ...form, accessType: value })}
                        className={`flex-1 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          form.accessType === value ? 'bg-background-50 text-foreground-950' : 'text-foreground-500'
                        }`}
                      >
                        {value === 'free' ? 'Gratuit' : 'Payant'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {form.accessType === 'paid' && (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Prix</label>
                    <input
                      type="number"
                      min={0}
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Devise</label>
                    <select
                      value={form.currency}
                      onChange={(e) => setForm({ ...form, currency: e.target.value })}
                      className="w-full h-10 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
                    >
                      {['MAD', 'EUR', 'USD', 'XOF', 'CAD'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="mt-5 flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                  Enregistrer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-red-600 text-sm font-semibold hover:bg-red-50 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-delete-bin-line"></i>
                  Supprimer la communauté
                </button>
              </div>
            </section>
          )}

          {tab === 'salons' && (
            <section className="bg-background-50 border border-background-200/70 rounded-xl p-5 max-w-2xl">
              <h3 className="text-sm font-bold font-heading text-foreground-950 mb-3">Salons de discussion</h3>
              <ul className="space-y-1.5 mb-4">
                {channels.map((ch) => (
                  <li key={ch.id} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-background-100/70">
                    <i className={`${CHANNEL_META[ch.kind]?.icon || 'ri-hashtag'} text-foreground-500`}></i>
                    <span className="text-sm text-foreground-800 flex-1 truncate">{ch.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-background-50 text-[10px] font-semibold text-foreground-500 whitespace-nowrap">
                      {CHANNEL_META[ch.kind]?.label || 'Texte'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyChannelLink(ch)}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-foreground-400 hover:text-primary-600 hover:bg-background-50 cursor-pointer"
                      title="Copier le lien de ce salon"
                    >
                      <i className="ri-link text-xs"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeChannel(ch.id)}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-foreground-400 hover:text-red-500 hover:bg-red-50 cursor-pointer"
                      title="Supprimer le salon"
                    >
                      <i className="ri-delete-bin-line text-xs"></i>
                    </button>
                  </li>
                ))}
                {channels.length === 0 && <li className="text-xs text-foreground-400 py-2">Aucun salon.</li>}
              </ul>
              <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 mb-3 w-fit">
                {(Object.keys(CHANNEL_META) as CommunityChannelKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setNewChannelKind(kind)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      newChannelKind === kind ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
                    }`}
                  >
                    <i className={CHANNEL_META[kind].icon}></i>
                    {CHANNEL_META[kind].label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={newChannel}
                  onChange={(e) => setNewChannel(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void addChannel(); }}
                  placeholder={newChannelKind === 'voice' ? 'salon-vocal' : 'nom-du-salon'}
                  className="flex-1 min-w-0 h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                />
                <button
                  type="button"
                  onClick={addChannel}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-add-line"></i>Ajouter
                </button>
              </div>
              <p className="mt-3 text-[11px] text-foreground-400 leading-relaxed">
                Les salons vocaux et visio ouvrent une salle ZCall : les membres parlent, activent leur caméra ou partagent leur écran.
              </p>
            </section>
          )}

          {tab === 'membres' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {approved.map((m) => (
                <article key={m.id} className="bg-background-50 border border-background-200/70 rounded-lg p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
                    <img src={avatarOr(m.user_image)} alt="" className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground-900 truncate">{m.user_name || 'Membre'}</p>
                    <p className="text-[10px] text-foreground-400 truncate">{m.role === 'owner' ? 'Propriétaire' : 'Membre'}</p>
                  </div>
                  {m.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => kick(m.id)}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-foreground-400 hover:text-red-500 hover:bg-red-50 cursor-pointer"
                      title="Retirer ce membre"
                    >
                      <i className="ri-user-unfollow-line text-xs"></i>
                    </button>
                  )}
                </article>
              ))}
              {approved.length === 0 && (
                <p className="text-xs text-foreground-400">Aucun membre pour le moment.</p>
              )}
            </div>
          )}

          {tab === 'demandes' && (
            <div className="space-y-2">
              {pending.map((m) => (
                <article key={m.id} className="bg-background-50 border border-background-200/70 rounded-lg p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
                    <img src={avatarOr(m.user_image)} alt="" className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground-900 truncate">{m.user_name || 'Utilisateur'}</p>
                    <p className="text-[10px] text-foreground-400 truncate">{m.user_email || '—'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => decide(m.id, 'approved')}
                    className="px-3 py-1.5 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold hover:bg-accent-600 cursor-pointer whitespace-nowrap"
                  >
                    Accepter
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(m.id, 'rejected')}
                    className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                  >
                    Refuser
                  </button>
                </article>
              ))}
              {pending.length === 0 && (
                <div className="py-10 text-center bg-background-50 border border-background-200/70 rounded-lg">
                  <i className="ri-user-add-line text-2xl text-foreground-300"></i>
                  <p className="text-xs text-foreground-400 mt-2">Aucune demande en attente.</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {confirmDelete && community && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setConfirmDelete(false)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-bold text-foreground-950 mb-1">Supprimer la communauté ?</h3>
            <p className="text-xs text-foreground-500 mb-4">
              « {community.name} », ses salons et ses messages seront définitivement supprimés.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setConfirmDelete(false)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer">Annuler</button>
              <button onClick={destroy} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer">Supprimer</button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-full bg-foreground-900 text-background-50 text-xs font-medium">
          <i className="ri-checkbox-circle-line mr-1.5"></i>{notice}
        </div>
      )}
    </div>
  );
}