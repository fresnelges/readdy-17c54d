interface Props {
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
  panel: 'none' | 'notes' | 'files' | 'people';
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
  onTogglePanel: (p: 'none' | 'notes' | 'files' | 'people') => void;
  onLeave: () => void;
  /** Affiche le bouton « lever la main » (invité mis en sourdine par l'hôte). */
  showHand?: boolean;
  handRaised?: boolean;
  onToggleHand?: () => void;
}

/** Barre de contrôles de la salle ZCall : micro, caméra, écran, notes, fichiers, quitter. */
export default function CallControls({
  micOn, camOn, screenSharing, panel,
  onToggleMic, onToggleCam, onToggleScreen, onTogglePanel, onLeave,
  showHand, handRaised, onToggleHand,
}: Props) {
  const base = 'w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors text-lg';
  const on = 'bg-white/10 text-white hover:bg-white/20';
  const off = 'bg-red-500 text-white hover:bg-red-600';

  return (
    <div className="flex items-center justify-center gap-2 md:gap-3 flex-wrap px-3 py-3">
      <button
        type="button"
        onClick={onToggleMic}
        className={`${base} ${micOn ? on : off}`}
        title={micOn ? 'Couper le micro' : 'Activer le micro'}
      >
        <i className={micOn ? 'ri-mic-line' : 'ri-mic-off-line'}></i>
      </button>

      <button
        type="button"
        onClick={onToggleCam}
        className={`${base} ${camOn ? on : off}`}
        title={camOn ? 'Couper la caméra' : 'Activer la caméra'}
      >
        <i className={camOn ? 'ri-vidicon-line' : 'ri-camera-off-line'}></i>
      </button>

      <button
        type="button"
        onClick={onToggleScreen}
        className={`${base} ${screenSharing ? 'bg-accent-500 text-white hover:bg-accent-600' : on}`}
        title={screenSharing ? 'Arrêter le partage d\'écran' : 'Partager mon écran'}
      >
        <i className="ri-computer-line"></i>
      </button>

      <button
        type="button"
        onClick={() => onTogglePanel(panel === 'notes' ? 'none' : 'notes')}
        className={`${base} ${panel === 'notes' ? 'bg-accent-500 text-white hover:bg-accent-600' : on}`}
        title="Bloc-notes de la réunion"
      >
        <i className="ri-sticky-note-line"></i>
      </button>

      <button
        type="button"
        onClick={() => onTogglePanel(panel === 'files' ? 'none' : 'files')}
        className={`${base} ${panel === 'files' ? 'bg-accent-500 text-white hover:bg-accent-600' : on}`}
        title="Dossier partagé"
      >
        <i className="ri-folder-shared-line"></i>
      </button>

      <button
        type="button"
        onClick={() => onTogglePanel(panel === 'people' ? 'none' : 'people')}
        className={`${base} ${panel === 'people' ? 'bg-accent-500 text-white hover:bg-accent-600' : on}`}
        title="Participants et qualité réseau"
      >
        <i className="ri-group-line"></i>
      </button>

      {showHand && (
        <button
          type="button"
          onClick={onToggleHand}
          className={`${base} px-6 w-auto ${handRaised ? 'bg-amber-400 text-foreground-950 hover:bg-amber-300' : 'bg-white/10 text-white hover:bg-white/20'}`}
          title="Demander le droit de présenter"
        >
          <i className="ri-arrow-up-circle-line mr-1.5"></i>
          <span className="text-sm font-semibold">{handRaised ? 'Main levée' : 'Lever la main'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onLeave}
        className={`${base} bg-red-500 text-white hover:bg-red-600 px-6 w-auto`}
        title="Quitter la réunion"
      >
        <i className="ri-close-line mr-1.5"></i>
        <span className="text-sm font-semibold">Quitter</span>
      </button>
    </div>
  );
}