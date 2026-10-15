import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { getBrowserId } from '@/lib/pushDevices';
import { buildSessionKey } from '@/lib/zcall';
import { fetchSfuConfig, type SfuConfig } from '@/lib/zcallSfu';
import { useZCallWebRTC } from './zcall/useZCallWebRTC';
import { useZCallSfu } from './zcall/useZCallSfu';
import VideoTile from './zcall/components/VideoTile';
import CallControls from './zcall/components/CallControls';
import NotepadPanel from './zcall/components/NotepadPanel';
import SharedFilesPanel from './zcall/components/SharedFilesPanel';

// ─── Logo de marque ZIFEK ───────────────────────────────────────────────
const BRAND_LOGO = 'https://storage.helloreaddy.io/project_files/59392c9e-e303-496e-bac1-59ba5941cf65/07452721-5131-4b23-922e-acc73d68a0a9_compressed_zifek.webp';

interface MeetingInfo {
  id: number;
  title: string;
  room_id: string;
  slug: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  status: string;
  kind: string | null;
  created_at: string;
}

/** Durée maximale d'une réunion avant fermeture automatique (6 heures). */
const AUTO_CLOSE_MS = 6 * 60 * 60 * 1000;

export default function ZCallRoomPage() {
  const { slug, roomId } = useParams<{ slug?: string; roomId?: string }>();
  const navigate = useNavigate();
  const identifier = slug || roomId;
  const { user } = useAuth();

  const [meeting, setMeeting] = useState<MeetingInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [joinedName, setJoinedName] = useState('Participant');
  const [displayName, setDisplayName] = useState('');
  const [panel, setPanel] = useState<'none' | 'notes' | 'files'>('none');

  // Nom pré-rempli depuis la session de l'utilisateur connecté.
  useEffect(() => {
    if (user?.name) setDisplayName(user.name);
    else if (user?.user_name) setDisplayName(user.user_name);
  }, [user]);

  // ─── Chargement de la réunion ──────────────────────────────────────────
  useEffect(() => {
    if (!identifier) {
      setError('Aucun identifiant de réunion fourni.');
      setLoading(false);
      return;
    }
    const fetchMeeting = async () => {
      const { data, error: fetchErr } = await supabase
        .from('zcall_meetings')
        .select('id, title, room_id, slug, scheduled_at, duration_minutes, status, kind, created_at')
        .or(`slug.eq.${identifier},room_id.eq.${identifier}`)
        .maybeSingle();

      if (fetchErr || !data) {
        setError("Cette réunion n'existe pas ou le lien est invalide.");
      } else if (data.status === 'cancelled') {
        setError('Cette réunion a été annulée.');
      } else if (data.status === 'ended') {
        setError('Cette réunion est terminée.');
      } else if (data.status === 'active' && Date.now() - new Date(data.created_at).getTime() > AUTO_CLOSE_MS) {
        await supabase.from('zcall_meetings').update({ status: 'ended' }).eq('id', data.id);
        setError('Cette réunion est terminée.');
      } else {
        setMeeting(data as MeetingInfo);
      }
      setLoading(false);
    };
    fetchMeeting();
  }, [identifier]);

  const sessionKey = useMemo(() => buildSessionKey(user?.id ?? null, getBrowserId()), [user?.id]);

  // ─── Choix du transport média ────────────────────────────────────────────
  // Serveur média (SFU) si activé dans les Paramètres de la plateforme, sinon
  // WebRTC « maillage » direct dont la signalisation passe par le Backend.
  const [sfuConfig, setSfuConfig] = useState<SfuConfig>({ enabled: false, provider: 'livekit', url: '' });
  const [transport, setTransport] = useState<'mesh' | 'sfu'>('mesh');
  const fellBackRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    fetchSfuConfig().then((cfg) => { if (mounted) setSfuConfig(cfg); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    setTransport(sfuConfig.enabled && sfuConfig.url ? 'sfu' : 'mesh');
  }, [sfuConfig]);

  const callActive = joined && !!meeting && !!meeting.room_id;
  const mesh = useZCallWebRTC(meeting?.room_id || '', joinedName, callActive && transport === 'mesh');
  const sfu = useZCallSfu(meeting?.room_id || '', joinedName, callActive && transport === 'sfu', sfuConfig.url);

  // Repli automatique sur la connexion directe si le serveur média échoue.
  useEffect(() => {
    if (transport === 'sfu' && sfu.status === 'error' && !fellBackRef.current) {
      fellBackRef.current = true;
      setTransport('mesh');
    }
  }, [transport, sfu.status]);

  const call = transport === 'sfu' ? sfu : mesh;

  const participantsCount = call.remotes.length + 1;

  const handleJoin = () => {
    setJoinedName(displayName.trim() || 'Participant');
    setJoined(true);
  };

  const leave = () => navigate('/');

  // ─── Chargement ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-background-100 flex items-center justify-center">
            <i className="ri-loader-4-line text-2xl text-foreground-400 animate-spin"></i>
          </div>
          <p className="text-sm text-foreground-500">Chargement...</p>
        </div>
      </div>
    );
  }

  // ─── Erreur ──────────────────────────────────────────────────────────────
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50 p-4">
        <div className="max-w-md w-full text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-background-100 flex items-center justify-center">
            <i className="ri-video-off-line text-2xl text-foreground-400"></i>
          </div>
          <h1 className="text-lg font-semibold text-foreground-900 mb-2">Réunion indisponible</h1>
          <p className="text-sm text-foreground-500 mb-6">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-2.5 bg-background-100 text-foreground-700 rounded-full text-sm font-medium cursor-pointer hover:bg-background-200/70 transition-colors whitespace-nowrap"
          >
            <i className="ri-arrow-left-line mr-1.5"></i>
            Retour à l'accueil
          </button>
        </div>
      </div>
    );
  }

  // ─── Écran d'accueil de la réunion ──────────────────────────────────────
  if (!joined && meeting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-50 p-4">
        <div className="max-w-md w-full">
          <div className="bg-background-50 border border-background-200/70 rounded-2xl p-8 text-center">
            <div className="w-20 h-20 mx-auto mb-4 rounded-2xl overflow-hidden border border-background-200/70 bg-background-100">
              <img src={BRAND_LOGO} alt="ZIFEK" title="ZIFEK" className="w-full h-full object-cover" />
            </div>
            <p className="text-sm font-heading font-bold text-accent-600 mb-0.5">ZCall</p>
            <p className="text-xs font-medium text-foreground-500 uppercase tracking-widest mb-3">
              {meeting.kind === 'live' ? 'Diffusion en direct' : 'Visioconférence'}
            </p>
            <h1 className="text-lg font-semibold text-foreground-900 mb-1">{meeting.title}</h1>
            {meeting.scheduled_at ? (
              <p className="text-xs text-foreground-500 mb-6">
                <i className="ri-calendar-event-line mr-1"></i>
                {new Date(meeting.scheduled_at).toLocaleDateString('fr-FR', {
                  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
                })}
                {' · '}{meeting.duration_minutes} min
              </p>
            ) : (
              <p className="text-xs text-foreground-500 mb-6">Réunion instantanée · {meeting.duration_minutes} min</p>
            )}

            <div className="text-left mb-6">
              <label className="block text-xs font-medium text-foreground-600 mb-1.5">Votre nom</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: Marie Dupont"
                maxLength={40}
                className="w-full px-4 py-2.5 text-sm border border-background-200/70 rounded-xl bg-background-50 text-foreground-800 focus:outline-none focus:border-accent-300 transition-colors"
              />
              {user && (
                <p className="text-[11px] text-accent-600 mt-1.5 flex items-center gap-1">
                  <i className="ri-account-circle-line"></i>
                  Connecté — votre bloc-notes sera enregistré dans votre compte.
                </p>
              )}
            </div>

            <button
              onClick={handleJoin}
              className="w-full py-3 bg-accent-500 text-background-50 rounded-full text-sm font-semibold cursor-pointer hover:bg-accent-600 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <i className="ri-vidicon-line"></i>
              Rejoindre la réunion
            </button>
            <p className="text-[10px] text-foreground-400 mt-3">
              En rejoignant, vous acceptez que votre caméra et votre microphone soient activés.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Salle de visioconférence (WebRTC maison) ───────────────────────────
  return (
    <div className="fixed inset-0 z-50 bg-foreground-950 flex flex-col">
      {/* Barre supérieure */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={leave}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 text-white cursor-pointer hover:bg-white/20 transition-colors flex-shrink-0"
            title="Quitter"
          >
            <i className="ri-arrow-left-line"></i>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-md overflow-hidden flex items-center justify-center shrink-0">
              <img src={BRAND_LOGO} alt="ZIFEK" title="ZIFEK" className="w-full h-full object-cover" />
            </span>
            <span className="text-white text-sm font-semibold font-heading">ZCall</span>
            <span
              className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium ${transport === 'sfu' ? 'bg-primary-500/30 text-primary-100' : 'bg-white/10 text-white/70'}`}
              title={transport === 'sfu' ? 'Diffusion via le serveur média' : 'Connexion directe (peer-to-peer)'}
            >
              {transport === 'sfu' ? 'SFU' : 'Direct'}
            </span>
            <span className="w-1 h-1 rounded-full bg-white/30"></span>
            <span className="text-white/80 text-xs font-medium truncate max-w-[200px]">{meeting?.title}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className="text-white/60 text-[11px] flex items-center gap-1">
            <i className="ri-group-line"></i>{participantsCount}
          </span>
          <span className="hidden sm:inline text-white/50 text-[11px] tabular-nums">
            <i className="ri-time-line mr-1"></i>{meeting?.duration_minutes} min
          </span>
          {call.status === 'connecting' && (
            <span className="text-amber-400 text-[11px] flex items-center gap-1">
              <i className="ri-loader-4-line animate-spin"></i>Connexion…
            </span>
          )}
        </div>
      </div>

      {/* Corps */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            <VideoTile
              stream={call.localStream}
              name={joinedName}
              muted
              isLocal
              micOff={!call.micOn}
              videoOff={!call.camOn && !call.screenSharing}
              screen={call.screenSharing}
            />
            {call.remotes.map((p) => (
              <VideoTile key={p.id} stream={p.stream} name={p.name} videoOff={!p.stream} />
            ))}
          </div>
          {call.error && (
            <div className="mt-4 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
              <i className="ri-error-warning-line"></i>{call.error}
            </div>
          )}
        </div>

        {panel !== 'none' && (
          <aside className="w-full lg:w-80 flex-shrink-0 bg-foreground-950 border-t lg:border-t-0 lg:border-l border-white/10 max-h-[45vh] lg:max-h-none flex flex-col">
            {panel === 'notes' ? (
              <NotepadPanel
                roomId={meeting?.room_id || ''}
                sessionKey={sessionKey}
                userId={user?.id ?? null}
                userName={joinedName}
              />
            ) : (
              <SharedFilesPanel
                roomId={meeting?.room_id || ''}
                userId={user?.id ?? null}
                userName={joinedName}
              />
            )}
          </aside>
        )}
      </div>

      {/* Contrôles */}
      <div className="border-t border-white/10 flex-shrink-0">
        <CallControls
          micOn={call.micOn}
          camOn={call.camOn}
          screenSharing={call.screenSharing}
          panel={panel}
          onToggleMic={call.toggleMic}
          onToggleCam={call.toggleCam}
          onToggleScreen={() => { void (call.screenSharing ? call.stopScreenShare() : call.startScreenShare()); }}
          onTogglePanel={setPanel}
          onLeave={leave}
        />
      </div>
    </div>
  );
}