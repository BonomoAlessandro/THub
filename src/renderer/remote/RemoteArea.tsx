import type { ComputerSnapshot } from '../../shared/types';
import { BACK_LABEL, type RemoteShown } from './switcher';

interface RemoteAreaProps {
  /** Name des angezeigten Rechners. */
  name: string;
  /** Sein letzter Stand; `null`, solange keiner da ist. */
  view: ComputerSnapshot | null;
  /** Aktuell, unterbrochen oder beendet (`remoteShown`). */
  shown: RemoteShown;
  /** „Zu diesem Rechner zurück“: wieder den eigenen Rechner zeigen. */
  onBack(): void;
}

/**
 * Die Terminal-Fläche eines entfernten Rechners (Ticket 65). Den Inhalt seiner Terminals bringt Ticket 66; bis dahin
 * steht hier ein Platzhalter mit dem Namen des angezeigten Tabs. Ist die Verbindung unterbrochen, bleibt der letzte Stand
 * blass stehen, darüber „Verbindung unterbrochen, wird neu aufgebaut“; ist der Rechner nicht mehr freigegeben oder
 * gekoppelt, steht das da, mit „Zu diesem Rechner zurück“. Die Fläche des eigenen Rechners liegt verdeckt daneben.
 */
export function RemoteArea({ name, view, shown, onBack }: RemoteAreaProps) {
  const active = view?.tabs.find((t) => t.id === view.activeTabId);
  const className = ['terminal-area', 'remote-area', shown.kind !== 'live' && 'stale'].filter(Boolean).join(' ');
  return (
    <main className={className} data-state={shown.kind}>
      <div className="terminal-card">
        <div className="remote-center">
          <div className="remote-placeholder">
            {view && view.tabs.length === 0 ? (
              <p>Auf {name} ist kein Terminal offen.</p>
            ) : (
              <>
                {active && <p className="remote-placeholder-tab">{active.name}</p>}
                <p>Den Inhalt der Terminals von {name} zeigt THub hier noch nicht.</p>
              </>
            )}
          </div>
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
      </div>
    </main>
  );
}
