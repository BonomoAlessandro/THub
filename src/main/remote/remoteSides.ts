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
 * bekommen die Shells ihre Spiegel, ohne sie nicht. Seit Ticket 70 hält sie den Rechner auch wach, wenn ihre Einstellung
 * das will (`sharingKeepAwake`).
 * @param clock Zeitgeber der Seiten
 * @param elapsed monotone Uhr für Dauern (Laufzeiten, Quittungen, Abstände); im Betrieb `performance.now()`, damit eine
 *   korrigierte Wanduhr keine Eingabe alt macht und keine Sitzung unterbricht. Ohne Angabe `clock.now()`.
 */
export function startRemoteSides(
  workspace: HostWorkspace & Pick<Workspace, 'mirrorTerminals' | 'sharingKeepAwake'>,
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
  const followSharing = (): void => {
    const view = control.fullView().machines;
    workspace.mirrorTerminals(view?.sharing === true);
    // Ticket 70: Wachhalten durch die Freigabe, mit ihrer Einstellung (Vorgabe an).
    workspace.sharingKeepAwake({ sharing: view?.sharing === true, keepAwake: view?.keepAwake !== false });
  };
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
