// Gast-Seite (Ticket 65, Spezifikation „Oberfläche“ → Umschalter, Unterbrochen; „Verbindung“), ohne Electron: Sie hält
// den Stand jedes Rechners aus „Diese Rechner kann ich steuern“, auch im Hintergrund, und bietet der Oberfläche die
// Schnittstelle eines Rechners (Ticket 60): Schnappschuss und Ereignisse.
//
// - Jeder neue Stand eines Gastgebers ersetzt den bisherigen vollständig; die Oberfläche bekommt ihn als Ereignis
//   `snapshot`. Nach einem Abbruch bleibt der letzte Stand stehen, bis die neue Sitzung den aktuellen bringt.
// - Die Liste der Rechner für den Umschalter nennt Name und Zustand (aus der Ansicht der Fernsteuerung), ob der Stand
//   aktuell ist, und wie viele Tabs fertig sind oder warten.
// - Befehle nimmt sie noch keine an (Ticket 67), und sie schickt dem Gastgeber nichts.

import { NO_COUNTS, tabCounts, type RemoteComputersView } from '../../shared/remoteComputers';
import type { HostEntryView } from '../../shared/remoteMachines';
import type { ComputerEvent, ComputerSnapshot } from '../../shared/types';
import { computerSnapshot, emptyComputerSnapshot, readGuestState, type GuestState } from './guestState';
import type { SessionListener } from './machines';
import { decodeJson } from './session';

export interface GuestSideDeps {
  sessions: { subscribeSessions(listener: SessionListener): () => void };
  /** Die Rechner aus „Diese Rechner kann ich steuern“ mit ihrem Zustand. */
  hosts(): readonly HostEntryView[];
  /** Meldet, wenn sich die Ansicht der Fernsteuerung (und damit vielleicht die Liste) geändert hat. */
  subscribeHosts(listener: () => void): () => void;
}

/** Was die Oberfläche von der Gast-Seite bekommt. */
export interface GuestSideListener {
  /** Die Liste der Rechner hat sich geändert. */
  computers?(view: RemoteComputersView): void;
  /** Ein Ereignis eines entfernten Rechners. */
  event?(computerId: string, event: ComputerEvent): void;
}

/** Was die Gast-Seite über einen Gastgeber weiss. */
interface HostRecord {
  /** Sein letzter Stand; `null`, solange keiner kam. */
  state: GuestState | null;
  /** Der Stand als Text, um gleiche zu erkennen. */
  key: string;
  /** Die Sitzung steht. */
  open: boolean;
  /** Seit die Sitzung steht, kam ein Stand: Er ist aktuell. */
  fresh: boolean;
}

export class GuestSide {
  private readonly records = new Map<string, HostRecord>();
  private readonly listeners = new Set<GuestSideListener>();
  private readonly stops: (() => void)[] = [];
  private lastList = '';

  constructor(private readonly deps: GuestSideDeps) {}

  start(): void {
    this.stops.push(
      this.deps.sessions.subscribeSessions({
        opened: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.record(peer);
          record.open = true;
          record.fresh = false;
          this.listChanged();
        },
        closed: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.records.get(peer);
          if (!record) return;
          record.open = false;
          record.fresh = false;
          this.listChanged();
        },
        message: (peer, role, message) => {
          if (role === 'guest') this.message(peer, message);
        },
      }),
    );
    this.stops.push(this.deps.subscribeHosts(() => this.hostsChanged()));
    this.hostsChanged();
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.listeners.clear();
  }

  subscribe(listener: GuestSideListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Die Liste für den Umschalter. */
  computers(): RemoteComputersView {
    return {
      computers: this.deps.hosts().map((host) => {
        const record = this.records.get(host.id);
        const live = host.state.kind === 'reachable' && record?.open === true && record.fresh && record.state !== null;
        return {
          id: host.id,
          name: host.name,
          state: host.state,
          live,
          counts: live && record?.state ? tabCounts(record.state.tabs) : NO_COUNTS,
        };
      }),
    };
  }

  /** Der letzte Stand eines Rechners für die Oberfläche; ohne Stand einer ohne Tabs. */
  snapshot(computerId: string): ComputerSnapshot {
    const state = this.records.get(computerId)?.state;
    return state ? computerSnapshot(state) : emptyComputerSnapshot();
  }

  private record(peer: string): HostRecord {
    let record = this.records.get(peer);
    if (!record) {
      record = { state: null, key: '', open: false, fresh: false };
      this.records.set(peer, record);
    }
    return record;
  }

  /** Eine Nachricht des Gastgebers; nur ein brauchbarer Stand zählt. */
  private message(peer: string, bytes: Uint8Array): void {
    if (!this.deps.hosts().some((h) => h.id === peer)) return;
    const msg = decodeJson(bytes);
    if (msg?.type !== 'state') return;
    const state = readGuestState(msg.state);
    if (!state) return;
    const record = this.record(peer);
    record.fresh = record.open;
    const key = JSON.stringify(state);
    if (key !== record.key) {
      record.state = state;
      record.key = key;
      const event: ComputerEvent = { type: 'snapshot', snapshot: computerSnapshot(state) };
      for (const listener of this.listeners) listener.event?.(peer, event);
    }
    // Aktuell geworden oder neue Zählung: Die Liste meldet sich nur, wenn sich an ihr etwas ändert.
    this.listChanged();
  }

  /** Ein Rechner ist nicht mehr in der Liste: Sein Stand verschwindet. */
  private hostsChanged(): void {
    const ids = new Set(this.deps.hosts().map((h) => h.id));
    for (const id of [...this.records.keys()]) if (!ids.has(id)) this.records.delete(id);
    this.listChanged();
  }

  /** Meldet die Liste, wenn sie sich geändert hat. */
  private listChanged(): void {
    const view = this.computers();
    const key = JSON.stringify(view);
    if (key === this.lastList) return;
    this.lastList = key;
    for (const listener of this.listeners) listener.computers?.(view);
  }
}
