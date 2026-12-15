import { useEffect, useMemo, useState } from 'react';
import { FONT_SIZE, type Computer, type ComputerSnapshot } from '../../shared/types';
import { ownApi } from '../ownComputer';
import { runningShellId } from '../terminal/clipboardKeys';
import { ControlBar } from './ControlBar';
import { pasteTooLargeText, type ControlBarContent } from './controlText';
import { COPY_ADDRESS_LABEL, onHostLinkText } from './remoteMouse';
import { RemoteTerminal } from './RemoteTerminal';
import { BACK_LABEL, type RemoteShown } from './switcher';

interface RemoteAreaProps {
  /**
   * Der angezeigte Rechner; seine Ereignisse bringen Bild und Ausgabe des angezeigten Tabs (Ticket 66). Ohne ihn steht nur
   * der Platzhalter da (Markup ohne Fenster).
   */
  computer?: Computer;
  /** Name des angezeigten Rechners. */
  name: string;
  /** Sein letzter Stand; `null`, solange keiner da ist. */
  view: ComputerSnapshot | null;
  /** Aktuell, unterbrochen oder beendet (`remoteShown`). */
  shown: RemoteShown;
  /** Schriftgrösse des eigenen Rechners; die Ansicht verkleinert sie nur, wenn sie sonst nicht passt. */
  fontSize?: number;
  /** „Zu diesem Rechner zurück“: wieder den eigenen Rechner zeigen. */
  onBack(): void;
  /** Dieser Rechner steuert den angezeigten (Ticket 67): Tasten, Maus und Grösse gehen an ihn. */
  controlling?: boolean;
  /** Steuert ein anderer, der Balken „Zuhause steuert“ mit „Steuerung übernehmen“ (Ticket 67). */
  bar?: ControlBarContent | null;
  onTake?(): void;
}

/** Zu welchem Tab das zuletzt gekommene Bild gehört und ob es eines gibt. */
interface ImageOf {
  tabId: string;
  has: boolean;
}

/**
 * Die Terminal-Fläche eines entfernten Rechners (Tickets 65 und 66): die Ansicht seines aktiven Tabs, live aus Bild und
 * Ausgabe. Bis das Bild da ist, steht der Name des Tabs da; ein pausierter Claude-Tab zeigt „pausiert“, ein Tab, dessen
 * Shell noch nicht lief, eine leere Fläche. Ist die Verbindung unterbrochen, bleibt das letzte Bild blass stehen, darüber
 * „Verbindung unterbrochen, wird neu aufgebaut“; nach dem Verbinden kommt ein neues. Ist der Rechner nicht mehr
 * freigegeben oder gekoppelt, steht das da, mit „Zu diesem Rechner zurück“. Die Fläche des eigenen Rechners liegt
 * verdeckt daneben.
 */
export function RemoteArea({
  computer,
  name,
  view,
  shown,
  fontSize = FONT_SIZE.default,
  onBack,
  controlling = false,
  bar = null,
  onTake,
}: RemoteAreaProps) {
  const active = view?.tabs.find((t) => t.id === view.activeTabId);
  const [image, setImage] = useState<ImageOf | null>(null);
  // Eine zu grosse Einfügung (Ticket 67): kurz eine Meldung über dem Terminal.
  const [refused, setRefused] = useState(0);
  useEffect(() => {
    if (refused === 0) return;
    const timer = setTimeout(() => setRefused(0), 4000);
    return () => clearTimeout(timer);
  }, [refused]);
  // Ein Link auf den Gastgeber selbst (Ticket 68): ein Hinweis mit „Adresse kopieren“ statt des Browsers.
  const [hostLink, setHostLink] = useState<string | null>(null);
  // Ein anderer Tab oder eine unterbrochene Verbindung nimmt ihn weg; er kommt danach nicht wieder (Nacharbeit nach dem
  // Review).
  useEffect(() => setHostLink(null), [active?.id, shown.kind]);
  const imageOfActive = active !== undefined && image?.tabId === active.id ? image : null;
  const showsTerminal = imageOfActive?.has === true;
  // Der Balken beim Zuschauen; ist die Verbindung unterbrochen, steht dort die Meldung, und er fehlt.
  const showsBar = bar !== null && shown.kind === 'live';
  const className = [
    'terminal-area',
    'remote-area',
    shown.kind !== 'live' && 'stale',
    showsTerminal && 'live-terminal',
    showsBar && 'watching',
  ]
    .filter(Boolean)
    .join(' ');
  // Die Shell, mit der der Tab beim Gastgeber läuft (für `Ctrl+V`, Ticket 68): seine, wenn es sie dort gibt.
  const shellId = active && view ? runningShellId(active, view.shells, view.defaultShellId) : undefined;
  const activeTab = useMemo(
    () => (active && shellId !== undefined ? { id: active.id, shellId, exited: active.process === 'exited' } : null),
    [active?.id, shellId, active?.process],
  );
  let placeholder: string | null = null;
  if (view && view.tabs.length === 0) placeholder = `Auf ${name} ist kein Terminal offen.`;
  else if (active?.paused && !showsTerminal) placeholder = `„${active.name}“ ist pausiert.`;
  // Noch kein Bild zum aktiven Tab: sein Name, bis es kommt. Ohne Bild (Shell lief noch nicht) bleibt die Fläche leer.
  else if (active && !imageOfActive) placeholder = active.name;
  return (
    <main className={className} data-state={shown.kind}>
      <div className="terminal-card">
        {showsBar && <ControlBar content={bar} onClick={() => onTake?.()} />}
        {computer && (
          <RemoteTerminal
            computer={computer}
            fontSize={fontSize}
            onImage={(tabId, has) => setImage({ tabId, has })}
            controlling={controlling && shown.kind === 'live'}
            active={activeTab}
            claude={active?.kind === 'claude'}
            onPasteRefused={() => setRefused((n) => n + 1)}
            onHostLink={setHostLink}
          />
        )}
        {hostLink !== null && shown.kind === 'live' && (
          <HostLinkNotice
            hostName={name}
            url={hostLink}
            onCopy={() => {
              void ownApi.writeClipboard(hostLink);
              setHostLink(null);
            }}
            onClose={() => setHostLink(null)}
          />
        )}
        {(placeholder !== null || shown.kind !== 'live' || refused > 0) && (
          <div className="remote-center">
            {refused > 0 && placeholder === null && shown.kind === 'live' && (
              <div className="remote-notice" role="status">
                <p>{pasteTooLargeText(name)}</p>
              </div>
            )}
            {placeholder !== null && (
              <div className="remote-placeholder">
                <p className={placeholder === active?.name ? 'remote-placeholder-tab' : undefined}>{placeholder}</p>
              </div>
            )}
            {shown.kind !== 'live' && (
              <div className="remote-notice" role="status">
                <p>{shown.text}</p>
                {shown.kind === 'ended' && (
                  <button type="button" className="btn primary" onClick={onBack}>
                    {BACK_LABEL}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

/**
 * Ein Link auf den Gastgeber selbst (Ticket 68, `localhost` und Ähnliches): Die Seite liefe dort und ist von hier aus
 * nicht erreichbar. Statt des Browsers steht das über dem Terminal, mit „Adresse kopieren“ und „Schliessen“.
 */
export function HostLinkNotice({
  hostName,
  url,
  onCopy,
  onClose,
}: {
  hostName: string;
  url: string;
  onCopy(): void;
  onClose(): void;
}) {
  return (
    <div className="remote-link-notice" role="status">
      <p>{onHostLinkText(hostName)}</p>
      <p className="remote-link-url">{url}</p>
      <div className="remote-link-actions">
        <button type="button" className="btn" onClick={onClose}>
          Schliessen
        </button>
        <button type="button" className="btn primary" onClick={onCopy}>
          {COPY_ADDRESS_LABEL}
        </button>
      </div>
    </div>
  );
}
