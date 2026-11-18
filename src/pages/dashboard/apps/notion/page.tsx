import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

interface NotionConnection {
  id: number;
  user_id: number;
  workspace_name: string | null;
  token_prefix: string | null;
  database_id: string | null;
  status: string;
  last_check_at: string | null;
  updated_at: string | null;
}

/**
 * API Notion — le commerce connecte son espace Notion à son compte Zifek.
 * Le jeton est envoyé au serveur puis stocké hors du navigateur : il n'est
 * jamais réaffiché ni renvoyé au client.
 */
export default function NotionAppPage() {
  const { user } = useAuth();
  const [connection, setConnection] = useState<NotionConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'test' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [databaseId, setDatabaseId] = useState('');
  const [showToken, setShowToken] = useState(false);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error: fnError } = await supabase.functions.invoke('notion-connect', { body });
    if (fnError) throw new Error(fnError.message || 'Appel impossible');
    if (data && typeof data === 'object' && 'error' in data) {
      throw new Error(String((data as { error: unknown }).error));
    }
    return data as Record<string, unknown>;
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await call({ action: 'status' });
      const conn = (data.connection as NotionConnection | null) || null;
      setConnection(conn);
      setDatabaseId(conn?.database_id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la connexion Notion.');
    } finally {
      setLoading(false);
    }
  }, [user, call]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!token.trim() && !connection) {
      setError('Collez d’abord votre jeton d’intégration Notion.');
      return;
    }
    setBusy('save');
    setError(null);
    try {
      await call({ action: 'save', token: token.trim(), databaseId: databaseId.trim() });
      setToken('');
      setNotice(connection ? 'Connexion Notion mise à jour.' : 'Notion est maintenant connecté à votre compte.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(null);
      window.setTimeout(() => setNotice(null), 5000);
    }
  };

  const test = async () => {
    setBusy('test');
    setError(null);
    try {
      const data = await call({ action: 'test' });
      if (data.ok === true) {
        const bot = (data.bot as { name?: string } | undefined) || {};
        setNotice(`Connexion Notion opérationnelle (${bot.name || 'intégration'}).`);
      } else {
        setError(String(data.error || 'Notion a refusé le jeton.'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test impossible.');
    } finally {
      setBusy(null);
      window.setTimeout(() => setNotice(null), 6000);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Déconnecter Notion de votre compte ? Il faudra un nouveau jeton pour reconnecter.')) return;
    setBusy('disconnect');
    setError(null);
    try {
      await call({ action: 'disconnect' });
      setConnection(null);
      setToken('');
      setDatabaseId('');
      setNotice('Notion a été déconnecté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Déconnexion impossible.');
    } finally {
      setBusy(null);
      window.setTimeout(() => setNotice(null), 5000);
    }
  };

  const connected = !!connection;

  return (
    <div className="p-4 md:p-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-sticky-note-2-line text-secondary-600"></i>
            API Notion
          </h2>
          <p className="text-sm text-foreground-500 mt-1 max-w-2xl">
            Reliez votre espace Notion à votre compte Zifek. Vos pages et bases restent chez Notion : Zifek utilise
            uniquement l’autorisation que vous accordez à votre intégration.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
            connected ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-600'
          }`}
        >
          <i className={connected ? 'ri-checkbox-circle-fill' : 'ri-link-unlink'}></i>
          {connected ? 'Connecté' : 'Non connecté'}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs mb-4">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="cursor-pointer" title="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent-100 border border-accent-200 text-accent-900 text-xs mb-4">
          <i className="ri-checkbox-circle-line"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-background-200/70 bg-background-50 p-4 md:p-5">
            <h3 className="text-sm font-bold font-heading text-foreground-950 mb-4">Votre connexion</h3>

            {connected && (
              <div className="rounded-lg bg-background-100/70 border border-background-200/60 p-3 mb-4">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-foreground-400 mb-1">Espace connecté</p>
                <p className="text-sm font-semibold text-foreground-900">
                  {connection?.workspace_name || 'Notion'}
                  {connection?.token_prefix ? <span className="text-[11px] text-foreground-500"> · jeton {connection.token_prefix}…</span> : null}
                </p>
                <p className="text-[11px] text-foreground-500 mt-1">
                  Base de données : {connection?.database_id || 'non renseignée'}
                </p>
                <p className="text-[11px] text-foreground-400 mt-1">
                  Dernière vérification :{' '}
                  {connection?.last_check_at
                    ? new Date(connection.last_check_at).toLocaleString('fr-FR')
                    : '—'}
                </p>
              </div>
            )}

            <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
              Jeton d’intégration Notion
            </label>
            <div className="relative mb-1">
              <input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={connected ? 'Laisser vide pour conserver le jeton actuel' : 'secret_… ou ntn_…'}
                autoComplete="off"
                className="w-full pl-3 pr-10 py-2.5 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded text-foreground-400 hover:bg-background-100 cursor-pointer"
                title={showToken ? 'Masquer' : 'Afficher'}
              >
                <i className={showToken ? 'ri-eye-off-line text-sm' : 'ri-eye-line text-sm'}></i>
              </button>
            </div>
            <p className="text-[10px] text-foreground-400 mb-3 leading-relaxed">
              Le jeton est envoyé au serveur sécurisé et n’est plus jamais affiché. Il n’est jamais partagé avec un
              autre commerce.
            </p>

            <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
              Identifiant de base de données (facultatif)
            </label>
            <input
              value={databaseId}
              onChange={(e) => setDatabaseId(e.target.value)}
              placeholder="ex. 8a4f1c2d9e0b4c7f8d3e"
              className="w-full px-3 py-2.5 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 mb-4"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => void save()}
                disabled={busy !== null}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
              >
                {busy === 'save' ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                Enregistrer
              </button>
              <button
                onClick={() => void test()}
                disabled={busy !== null || (!connected && !token.trim())}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-50"
              >
                {busy === 'test' ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-pulse-line"></i>}
                Tester la connexion
              </button>
              {connected && (
                <button
                  onClick={() => void disconnect()}
                  disabled={busy !== null}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-red-600 whitespace-nowrap cursor-pointer hover:bg-red-50 disabled:opacity-50"
                >
                  {busy === 'disconnect' ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-link-unlink"></i>}
                  Déconnecter
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-background-200/70 bg-background-50 p-4">
            <h3 className="text-sm font-bold font-heading text-foreground-950 mb-3">Comment obtenir le jeton</h3>
            <ol className="space-y-2.5">
              {[
                'Ouvrez notion.so/profile/integrations et créez une nouvelle intégration interne.',
                'Copiez le « Internal Integration Secret » (commence par secret_ ou ntn_).',
                'Dans Notion, ouvrez la page ou la base à partager, puis Partage → Inviter → votre intégration.',
                'Collez le jeton ici, enregistrez, puis testez la connexion.',
              ].map((step, index) => (
                <li key={step} className="flex items-start gap-2 text-[11px] text-foreground-600 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <a
              href="https://www.notion.so/profile/integrations"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold no-underline hover:bg-background-200/70"
            >
              <i className="ri-external-link-line"></i>
              Ouvrir mes intégrations Notion
            </a>
          </div>
        </div>
      )}
    </div>
  );
}