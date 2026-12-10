import { useState } from 'react';
import { FONT_SIZE, type Computer, type ComputerSnapshot } from '../../shared/types';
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
export function RemoteArea({ computer, name, view, shown, fontSize = FONT_SIZE.default, onBack }: RemoteAreaProps) {
  const active = view?.tabs.find((t) => t.id === view.activeTabId);
  const [image, setImage] = useState<ImageOf | null>(null);
  const imageOfActive = active !== undefined && image?.tabId === active.id ? image : null;
  const showsTerminal = imageOfActive?.has === true;
  const className = ['terminal-area', 'remote-area', shown.kind !== 'live' && 'stale', showsTerminal && 'live-terminal']
    .filter(Boolean)
    .join(' ');
  let placeholder: string | null = null;
  if (view && view.tabs.length === 0) placeholder = `Auf ${name} ist kein Terminal offen.`;
  else if (active?.paused && !showsTerminal) placeholder = `„${active.name}“ ist pausiert.`;
  // Noch kein Bild zum aktiven Tab: sein Name, bis es kommt. Ohne Bild (Shell lief noch nicht) bleibt die Fläche leer.
  else if (active && !imageOfActive) placeholder = active.name;
  return (
    <main className={className} data-state={shown.kind}>
      <div className="terminal-card">
        {computer && (
          <RemoteTerminal computer={computer} fontSize={fontSize} onImage={(tabId, has) => setImage({ tabId, has })} />
        )}
        {(placeholder !== null || shown.kind !== 'live') && (
          <div className="remote-center">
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
