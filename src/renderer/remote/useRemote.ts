import { useEffect, useState } from 'react';
import type { RemoteView } from '../../shared/remote';

/**
 * Adresse und Zustand der Fernsteuerung (Ticket 62), wie der Hauptprozess sie meldet; `null`, solange nichts bekannt
 * ist und immer, wenn es die Fernsteuerung nicht gibt. Gehört zum eigenen Rechner wie die Einstellungen.
 */
export function useRemote(): RemoteView | null {
  const [view, setView] = useState<RemoteView | null>(null);
  useEffect(() => {
    const api = window.thub;
    let live = true;
    // Eine Meldung, die vor der Antwort auf die erste Abfrage kommt, ist neuer als diese.
    let reported = false;
    const off = api.onRemoteChange((next) => {
      reported = true;
      setView(next);
    });
    void api.loadRemote().then((first) => {
      if (live && !reported) setView(first);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return view;
}
