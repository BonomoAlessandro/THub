import { useEffect, useState } from 'react';
import type { RelaySetupView } from '../../shared/relaySetup';
import { ownApi } from '../ownComputer';

/**
 * Wo das Einrichten bei Cloudflare steht (Ticket 63), wie der Hauptprozess es meldet; `null`, solange nichts bekannt
 * ist und immer, wenn es die Fernsteuerung nicht gibt. Der Ablauf lebt im Hauptprozess und läuft weiter, wenn die
 * Einstellungen zugehen.
 */
export function useRelaySetup(): RelaySetupView | null {
  const [view, setView] = useState<RelaySetupView | null>(null);
  useEffect(() => {
    let live = true;
    // Eine Meldung, die vor der Antwort auf die erste Abfrage kommt, ist neuer als diese.
    let reported = false;
    const off = ownApi.onRelaySetupChange((next) => {
      reported = true;
      setView(next);
    });
    void ownApi.loadRelaySetup().then((first) => {
      if (live && !reported) setView(first);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  return view;
}
