// Gastgeber- und Gast-Seite an Workspace-Kern und Fernsteuerung angeschlossen (Ticket 65), wie main.ts und das
// Test-Gerüst mit mehreren Rechnern (test/support/remoteNetwork.ts) sie brauchen. Ohne Electron.

import type { MirrorHub } from '../mirror/mirrors';
import type { Clock } from '../workspace/ports';
import type { Workspace } from '../workspace/workspace';
import { GuestSide } from './guestSide';
import { HostSide, type HostWorkspace } from './hostSide';
import type { RemoteControl } from './remoteControl';

export interface RemoteSides {
  host: HostSide;
  guest: GuestSide;
  /** Beim Beenden: Abos lösen, Zeitgeber anhalten. */
  stop(): void;
}

/**
 * Startet beide Seiten: Die Gastgeber-Seite liest den Kern und die Spiegel und meldet verbundene Gäste als Seiten an
 * (Ticket 67), die Gast-Seite die Rechner, die dieser steuern kann. Dazu folgt der Kern der Freigabe (Ticket 66): Mit ihr
 * bekommen die Shells ihre Spiegel, ohne sie nicht.
 * @param clock Zeitgeber der Seiten
 * @param elapsed monotone Uhr für Dauern (Laufzeiten, Quittungen, Abstände); im Betrieb `performance.now()`, damit eine
 *   korrigierte Wanduhr keine Eingabe alt macht und keine Sitzung unterbricht. Ohne Angabe `clock.now()`.
 */
export function startRemoteSides(
  workspace: HostWorkspace & Pick<Workspace, 'mirrorTerminals'>,
  control: RemoteControl,
  clock: Clock,
  mirrors?: Pick<MirrorHub, 'watch'>,
  elapsed?: () => number,
): RemoteSides {
  const machines = control.machines();
  const guestEntry = (peer: string) => control.fullView().machines?.guests.find((g) => g.id === peer);
  const host = new HostSide({
    workspace,
    sessions: machines,
    clock,
    mirrors,
    // Steuern darf ein Gast nur mit eingeschalteter Freigabe und solange er gekoppelt ist (Ticket 67).
    allowed: (peer) => control.fullView().machines?.sharing === true && guestEntry(peer) !== undefined,
    guestName: (peer) => guestEntry(peer)?.name ?? peer.slice(0, 8),
    subscribeGuests: (listener) => control.subscribe(() => listener()),
    elapsed,
  });
  const guest = new GuestSide({
    sessions: machines,
    hosts: () => control.fullView().machines?.hosts ?? [],
    subscribeHosts: (listener) => control.subscribe(() => listener()),
    clock,
    elapsed,
    selfId: () => control.identityId(),
  });
  host.start();
  guest.start();
  // Ticket 69: Jeder Gastgeber erfährt, ob hier „Hinweise im Fenster“ an ist.
  guest.setNotifications(workspace.snapshot().settings.notifications);
  const stopNotifications = workspace.subscribe((event) => {
    if (event.type === 'settings') guest.setNotifications(event.settings.notifications);
  });
  const followSharing = (): void => workspace.mirrorTerminals(control.fullView().machines?.sharing === true);
  const stopSharing = control.subscribe(followSharing);
  followSharing();
  return {
    host,
    guest,
    stop() {
      stopSharing();
      stopNotifications();
      host.stop();
      guest.stop();
    },
  };
}
