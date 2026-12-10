// Gast-Seite (Ticket 65, Spezifikation „Oberfläche“ → Umschalter, Unterbrochen; „Verbindung“), ohne Electron: Sie hält
// den Stand jedes Rechners aus „Diese Rechner kann ich steuern“, auch im Hintergrund, und bietet der Oberfläche die
// Schnittstelle eines Rechners (Ticket 60): Schnappschuss und Ereignisse.
//
// - Jeder neue Stand eines Gastgebers ersetzt den bisherigen vollständig; die Oberfläche bekommt ihn als Ereignis
//   `snapshot`. Nach einem Abbruch bleibt der letzte Stand stehen, bis die neue Sitzung den aktuellen bringt.
// - Die Liste der Rechner für den Umschalter nennt Name und Zustand (aus der Ansicht der Fernsteuerung), ob der Stand
//   aktuell ist, und wie viele Tabs fertig sind oder warten.
// - Terminals (Ticket 66): Zeigt das Fenster einen Gastgeber und ist es sichtbar, meldet sie ihm den aktiven Tab
//   (`watch`), bei jedem Wechsel des Tabs und nach jedem neuen Aufbau der Sitzung wieder; sonst „keinen“. Bild und
//   Ausgabe gehen als Ereignisse `image` und `stream` an die Oberfläche, nur für den gemeldeten Tab und ohne Lücke: Fehlt
//   eine Nummer, meldet sie den Tab noch einmal und bekommt ein neues Bild.
// - Befehle nimmt sie noch keine an (Ticket 67).

import { NO_COUNTS, tabCounts, type RemoteComputersView } from '../../shared/remoteComputers';
import type { HostEntryView } from '../../shared/remoteMachines';
import { readScreenItems, readTerminalImage, type ScreenItem } from '../../shared/terminalImage';
import type { ComputerEvent, ComputerSnapshot } from '../../shared/types';
import { computerSnapshot, emptyComputerSnapshot, readGuestState, type GuestState } from './guestState';
import type { SessionListener } from './machines';
import { decodeJson, type SessionRole } from './session';

export interface GuestSideDeps {
  sessions: {
    subscribeSessions(listener: SessionListener): () => void;
    sendSession(peerId: string, role: SessionRole, message: Uint8Array | Record<string, unknown>): boolean;
  };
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
  /** Der Tab, den sie ihm zuletzt als angezeigt gemeldet hat (Ticket 66); `null` keinen. */
  watching: string | null;
  /** Nummer der letzten Ausgabe, die die Oberfläche für diesen Tab hat; `null`, solange kein Bild kam. */
  seq: number | null;
}

export class GuestSide {
  private readonly records = new Map<string, HostRecord>();
  private readonly listeners = new Set<GuestSideListener>();
  private readonly stops: (() => void)[] = [];
  private lastList = '';
  /** Welchen Rechner das Fenster zeigt und ob es sichtbar ist (Ticket 66). */
  private shown: { computerId: string | null; visible: boolean } = { computerId: null, visible: false };
  /** Die Bremse der Oberfläche ist gelöst (`pauseVisibility`): Ihre Meldungen zur Sichtbarkeit gelten so lange nicht. */
  private visibilityPaused = false;

  constructor(private readonly deps: GuestSideDeps) {}

  start(): void {
    this.stops.push(
      this.deps.sessions.subscribeSessions({
        opened: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.record(peer);
          record.open = true;
          record.fresh = false;
          // Eine neue Sitzung kennt den gemeldeten Tab nicht: neu melden, sobald der Stand da ist.
          record.watching = null;
          record.seq = null;
          this.updateWatch(peer);
          this.listChanged();
        },
        closed: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.records.get(peer);
          if (!record) return;
          record.open = false;
          record.fresh = false;
          record.watching = null;
          record.seq = null;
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

  /**
   * Welchen Rechner das Fenster zeigt (`null`: den eigenen) und ob es sichtbar ist (Ticket 66). Nur der gezeigte
   * Rechner bekommt bei sichtbarem Fenster seinen aktiven Tab gemeldet; alle anderen „keinen“.
   */
  setShown(computerId: string | null, visible: boolean): void {
    // Solange die Bremse gelöst ist, meldet sich auch ein minimiertes Fenster als sichtbar; dann gilt die bisherige
    // Sichtbarkeit, und danach meldet die Oberfläche neu.
    const shownVisible = this.visibilityPaused ? this.shown.visible : visible === true;
    this.shown = { computerId: typeof computerId === 'string' ? computerId : null, visible: shownVisible };
    for (const peer of this.records.keys()) this.updateWatch(peer);
  }

  /**
   * Der Hauptprozess löst die Bremse der Oberfläche (Ticket 66, Stand für den Spiegel) bzw. setzt sie wieder. Solange sie
   * gelöst ist, übergeht die Gast-Seite gemeldete Wechsel der Sichtbarkeit; sonst holte sie für ein minimiertes Fenster
   * Bild und Ausgabe.
   */
  pauseVisibility(paused: boolean): void {
    this.visibilityPaused = paused;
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
      record = { state: null, key: '', open: false, fresh: false, watching: null, seq: null };
      this.records.set(peer, record);
    }
    return record;
  }

  /** Eine Nachricht des Gastgebers: ein Stand, ein Bild oder Ausgabe; nur Brauchbares zählt. */
  private message(peer: string, bytes: Uint8Array): void {
    if (!this.deps.hosts().some((h) => h.id === peer)) return;
    const msg = decodeJson(bytes);
    if (msg?.type === 'image') this.image(peer, msg);
    else if (msg?.type === 'stream') this.stream(peer, msg);
    else if (msg?.type === 'state') this.state(peer, msg.state);
  }

  private state(peer: string, value: unknown): void {
    const state = readGuestState(value);
    if (!state) return;
    const record = this.record(peer);
    record.fresh = record.open;
    const key = JSON.stringify(state);
    if (key !== record.key) {
      record.state = state;
      record.key = key;
      this.emit(peer, { type: 'snapshot', snapshot: computerSnapshot(state) });
    }
    // Der aktive Tab kann sich geändert haben.
    this.updateWatch(peer);
    // Aktuell geworden oder neue Zählung: Die Liste meldet sich nur, wenn sich an ihr etwas ändert.
    this.listChanged();
  }

  /** Ein Bild des gemeldeten Tabs; eines zu einem anderen Tab ist überholt. */
  private image(peer: string, msg: Record<string, unknown>): void {
    const record = this.records.get(peer);
    if (!record || record.watching === null || msg.tabId !== record.watching) return;
    const image = msg.image === null ? null : readTerminalImage(msg.image);
    if (msg.image !== null && !image) return;
    record.seq = image ? image.seq : null;
    this.emit(peer, { type: 'image', tabId: record.watching, image });
  }

  /** Ausgabe nach dem Bild: nur, was danach kommt, und ohne Lücke; sonst ein neues Bild. */
  private stream(peer: string, msg: Record<string, unknown>): void {
    const record = this.records.get(peer);
    if (!record || record.watching === null || msg.tabId !== record.watching || record.seq === null) return;
    const items = readScreenItems(msg.items);
    if (!items) return;
    const fresh: ScreenItem[] = items.filter((item) => item.seq > (record.seq ?? 0));
    if (fresh.length === 0) return;
    if (fresh[0].seq !== record.seq + 1) {
      // Es fehlt etwas: ein neues Bild statt einer falschen Ansicht.
      record.seq = null;
      this.sendWatch(peer, record, record.watching);
      return;
    }
    record.seq = fresh[fresh.length - 1].seq;
    this.emit(peer, { type: 'stream', tabId: record.watching, items: fresh });
  }

  /** Meldet dem Gastgeber den Tab, den das Fenster von ihm sichtbar zeigt, wenn er sich geändert hat. */
  private updateWatch(peer: string): void {
    const record = this.records.get(peer);
    if (!record?.open || !record.fresh) return;
    const shows = this.shown.computerId === peer && this.shown.visible;
    const tabId = shows ? (record.state?.activeTabId ?? null) : null;
    if (tabId === record.watching) return;
    this.sendWatch(peer, record, tabId);
  }

  private sendWatch(peer: string, record: HostRecord, tabId: string | null): void {
    record.watching = tabId;
    record.seq = null;
    this.deps.sessions.sendSession(peer, 'guest', { type: 'watch', tabId });
  }

  /** Ein Rechner ist nicht mehr in der Liste: Sein Stand verschwindet. */
  private hostsChanged(): void {
    const ids = new Set(this.deps.hosts().map((h) => h.id));
    for (const id of [...this.records.keys()]) if (!ids.has(id)) this.records.delete(id);
    this.listChanged();
  }

  private emit(peer: string, event: ComputerEvent): void {
    for (const listener of this.listeners) listener.event?.(peer, event);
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
