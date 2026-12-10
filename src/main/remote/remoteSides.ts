// Gastgeber- und Gast-Seite an Workspace-Kern und Fernsteuerung angeschlossen (Ticket 65), wie main.ts und das
// Test-Gerüst mit mehreren Rechnern (test/support/remoteNetwork.ts) sie brauchen. Ohne Electron.

import type { MirrorHub } from '../mirror/mirrors';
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

/**
 * Startet beide Seiten: Die Gastgeber-Seite liest den Kern und die Spiegel, die Gast-Seite die Rechner, die dieser
 * steuern kann. Dazu folgt der Kern der Freigabe (Ticket 66): Mit ihr bekommen die Shells ihre Spiegel, ohne sie nicht.
 */
export function startRemoteSides(
  workspace: Pick<Workspace, 'snapshot' | 'subscribe' | 'mirrorTerminals'>,
  control: RemoteControl,
  clock: Clock,
  mirrors?: Pick<MirrorHub, 'watch'>,
): RemoteSides {
  const machines = control.machines();
  const host = new HostSide({ workspace, sessions: machines, clock, mirrors });
  const guest = new GuestSide({
    sessions: machines,
    hosts: () => control.fullView().machines?.hosts ?? [],
    subscribeHosts: (listener) => control.subscribe(() => listener()),
  });
  host.start();
  guest.start();
  const followSharing = (): void => workspace.mirrorTerminals(control.fullView().machines?.sharing === true);
  const stopSharing = control.subscribe(followSharing);
  followSharing();
  return {
    host,
    guest,
    stop() {
      stopSharing();
      host.stop();
      guest.stop();
    },
  };
}
