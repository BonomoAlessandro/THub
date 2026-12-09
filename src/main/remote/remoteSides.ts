// Gastgeber- und Gast-Seite an Workspace-Kern und Fernsteuerung angeschlossen (Ticket 65), wie main.ts und das
// Test-Gerüst mit mehreren Rechnern (test/support/remoteNetwork.ts) sie brauchen. Ohne Electron.

import type { Clock } from '../workspace/ports';
import type { Workspace } from '../workspace/workspace';
import { GuestSide } from './guestSide';
import { HostSide } from './hostSide';
import type { RemoteControl } from './remoteControl';

export interface RemoteSides {
  host: HostSide;
  guest: GuestSide;
  /** Beim Beenden: Abos lösen, Zeitgeber anhalten. */
  stop(): void;
}

/** Startet beide Seiten: Die Gastgeber-Seite liest den Kern, die Gast-Seite die Rechner, die dieser steuern kann. */
export function startRemoteSides(workspace: Pick<Workspace, 'snapshot' | 'subscribe'>, control: RemoteControl, clock: Clock): RemoteSides {
  const machines = control.machines();
  const host = new HostSide({ workspace, sessions: machines, clock });
  const guest = new GuestSide({
    sessions: machines,
    hosts: () => control.fullView().machines?.hosts ?? [],
    subscribeHosts: (listener) => control.subscribe(() => listener()),
  });
  host.start();
  guest.start();
  return {
    host,
    guest,
    stop() {
      host.stop();
      guest.stop();
    },
  };
}
