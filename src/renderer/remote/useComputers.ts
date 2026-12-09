import { useEffect, useState } from 'react';
import type { RemoteComputersView } from '../../shared/remoteComputers';
import { ownApi } from '../ownComputer';

/**
 * Die Rechner, die dieser steuern kann, mit Zustand und Zählung (Ticket 65), wie der Hauptprozess sie meldet; `null`,
 * solange nichts bekannt ist und immer, wenn es die Fernsteuerung nicht gibt. Gehört zum eigenen Rechner.
 */
export function useComputers(): RemoteComputersView | null {
  const [view, setView] = useState<RemoteComputersView | null>(null);
  useEffect(() => {
    let live = true;
    // Eine Meldung, die vor der Antwort auf die erste Abfrage kommt, ist neuer als diese.
    let reported = false;
    const off = ownApi.onComputersChange((next) => {
      reported = true;
      setView(next);
    });
    void ownApi.loadComputers().then((first) => {
      if (live && !reported) setView(first);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return view;
}
