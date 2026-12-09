// Gastgeber-Seite (Ticket 65, Spezifikation „Was der Gast bekommt und darf“ und „Übertragung und Limit“ → Zustand), ohne
// Electron: Sie abonniert den Workspace-Kern und schickt jedem verbundenen Gast den erlaubten Zustand (guestState.ts).
//
// - Ein Gast bekommt den ganzen Stand, sobald seine Sitzung steht, danach bei jeder Änderung wieder den ganzen. So
//   ersetzt nach einem Abbruch der neue Stand den alten vollständig, auch wenn inzwischen Tabs geschlossen wurden.
// - Änderungen gehen gebündelt, höchstens alle 250 ms, und nur, wenn sich für den Gast etwas ändert: Ein Ereignis des
//   Kerns, das den Stand betreffen kann, plant einen Versand; was bis dahin dazukommt, geht mit.
// - Als gesendet gilt ein Stand erst, wenn die Sitzung ihn angenommen hat; sonst versucht es die Gastgeber-Seite nach
//   250 ms wieder, auch wenn sich beim Gastgeber nichts mehr ändert.
// - Nur ansehen: Ein Gast kann in diesem Ticket nichts bedienen. Seine Nachrichten bleiben ohne Wirkung; Ticket 67 meldet
//   ihn am Kern an und gibt eine Aufzählung der erlaubten Befehle weiter.

import type { WorkspaceEvent } from '../../shared/types';
import type { CancelTimer, Clock } from '../workspace/ports';
import type { Workspace } from '../workspace/workspace';
import { guestState } from './guestState';
import type { SessionListener } from './machines';
import type { SessionRole } from './session';

/** Höchstens so oft geht ein geänderter Stand an die Gäste. */
export const STATE_INTERVAL_MS = 250;

/** Was die Gastgeber-Seite von den Sitzungen braucht (machines.ts). */
export interface SessionHub {
  subscribeSessions(listener: SessionListener): () => void;
  sendSession(peerId: string, role: SessionRole, message: Uint8Array | Record<string, unknown>): boolean;
}

export interface HostSideDeps {
  workspace: Pick<Workspace, 'snapshot' | 'subscribe'>;
  sessions: SessionHub;
  clock: Clock;
}

export class HostSide {
  /** Die verbundenen Gäste und was jeder zuletzt bekommen hat (die Nachricht als Text; `null` noch nichts). */
  private readonly guests = new Map<string, string | null>();
  private timer: CancelTimer | null = null;
  private lastSent = Number.NEGATIVE_INFINITY;
  private readonly stops: (() => void)[] = [];

  constructor(private readonly deps: HostSideDeps) {}

  start(): void {
    this.stops.push(
      this.deps.sessions.subscribeSessions({
        opened: (peer, role) => {
          if (role === 'host') this.opened(peer);
        },
        closed: (peer, role) => {
          if (role === 'host') this.guests.delete(peer);
        },
        // Nachrichten eines Gasts: In diesem Ticket nimmt die Gastgeber-Seite keine an, auch keine Befehle zu Tabs.
      }),
    );
    this.stops.push(
      this.deps.workspace.subscribe((event) => {
        if (affectsGuests(event)) this.changed();
      }),
    );
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.timer?.();
    this.timer = null;
    this.guests.clear();
  }

  /** Eine Sitzung steht: Der Gast bekommt sofort den ganzen Stand. */
  private opened(peer: string): void {
    const message = this.message();
    if (this.send(peer, message)) this.guests.set(peer, message);
    else {
      this.guests.set(peer, null);
      this.retry();
    }
  }

  /** Der Stand kann sich geändert haben: Versand planen, frühestens 250 ms nach dem letzten. */
  private changed(): void {
    if (this.timer || this.guests.size === 0) return;
    const delay = Math.max(0, this.lastSent + STATE_INTERVAL_MS - this.deps.clock.now());
    this.timer = this.deps.clock.schedule(delay, () => this.flush());
  }

  private flush(): void {
    this.timer = null;
    if (this.guests.size === 0) return;
    const message = this.message();
    let sent = false;
    let failed = false;
    for (const [peer, last] of this.guests) {
      if (last === message) continue;
      if (this.send(peer, message)) {
        this.guests.set(peer, message);
        sent = true;
      } else failed = true;
    }
    if (sent) this.lastSent = this.deps.clock.now();
    if (failed) this.retry();
  }

  /** Ein Stand liess sich nicht senden: in 250 ms noch einmal, bis die Sitzung ihn annimmt oder endet. */
  private retry(): void {
    if (this.timer) return;
    this.timer = this.deps.clock.schedule(STATE_INTERVAL_MS, () => this.flush());
  }

  /** Der Stand als Nachricht, wie ein Gast ihn bekommt. */
  private message(): string {
    return JSON.stringify({ type: 'state', state: guestState(this.deps.workspace.snapshot()) });
  }

  /** Ob die Sitzung die Nachricht angenommen hat. */
  private send(peer: string, message: string): boolean {
    return this.deps.sessions.sendSession(peer, 'host', new TextEncoder().encode(message));
  }
}

/**
 * Ob ein Ereignis des Kerns den Stand eines Gasts ändern kann. Jede Art steht hier ausdrücklich, damit eine neue
 * entschieden werden muss.
 */
function affectsGuests(event: WorkspaceEvent): boolean {
  switch (event.type) {
    case 'tabs':
    case 'usage':
    case 'control':
    case 'accountLogins':
    // Standard-Shell und Namen der Konten stehen in den Einstellungen.
    case 'settings':
      return true;
    case 'groupCreated':
    case 'toasts':
    case 'tasks':
    case 'showTask':
    case 'taskCaptured':
    case 'output':
    case 'exit':
    case 'notice':
    case 'restoreHistory':
    case 'requestHistory':
    case 'askClose':
      return false;
  }
}
