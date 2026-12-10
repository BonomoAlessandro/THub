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
// - Steuern (Ticket 67): Befehle der Oberfläche gehen über die Sitzung (`command`), Eingaben als Stücke, eine grosse in
//   Teilen zu höchstens 64 KB, von denen sie den nächsten erst schickt, wenn der vorige bestätigt ist. Ohne Sitzung gehen
//   sie nirgends hin und werden nie nachgeschickt. Dazu meldet sie, ob das Fenster im Vordergrund ist und diesen Rechner
//   zeigt (`window`), und fragt zuletzt benutzte Ordner und geschlossene Tabs ab.
// - Quittungen (freshness.ts): Jede Nachricht nennt ihre Sendezeit seit Beginn der Sitzung; Eingaben, Befehle und
//   Bildanforderungen haben eine Nummer, die der Gastgeber bestätigt. Ist etwas unbestätigt und kommt 5 Sekunden lang
//   keine Nachricht, gilt die Sitzung als unterbrochen: Was wartet, verfällt, und die Fernsteuerung baut eine neue auf.
// - Zwischenablage und Ordner (Ticket 68): Einfügen über die Zwischenablage des Gastgebers (`paste`, wie eine Eingabe,
//   höchstens 1 MB), neuer Text von dort in die eigene Zwischenablage (nur, solange dieser Rechner ihn steuert und im
//   Vordergrund zeigt) und Vorschläge für Ordner.
// - Hinweise (Ticket 69): Jeder Gastgeber schickt die Hinweise, die dieser Rechner bekommt (`toasts`); die Liste für den
//   Umschalter nennt sie mit Tab und Gruppe, solange sein Stand aktuell ist. Ohne Sitzung verschwinden sie, mit der neuen
//   kommen die, die noch stehen. Dazu meldet sie jedem, ob das Fenster sichtbar ist und ob hier „Hinweise im Fenster“ an
//   ist (`window`), und gibt die Kurzmeldung „Aufgabe erfasst“ eines Gastgebers, den dieser Rechner steuert, als
//   `guestTaskCaptured` an die Oberfläche.
// - Sparsam übertragen (Ticket 71):
//   - Eingaben gehen sofort; was innerhalb von 15 ms nach dem letzten Versand dazukommt, geht zusammen in einer
//     Nachricht. Das Bündel behält die einzelnen Stücke (der Kern des Gastgebers leitet aus einzelnen Tasten den
//     Claude-Status ab), in ihrer Reihenfolge und nur für einen Tab.
//   - Mausbewegungen ohne gedrückte Taste: nur die letzte, höchstens alle 250 ms, in der Sparstufe jede Sekunde, ohne
//     Nummer und ohne Quittung. Kommt vorher eine Eingabe in denselben Tab, geht die Bewegung davor im selben Bündel.
//     Klicks, Ziehen und Mausrad sind Eingaben wie Tasten.
//   - Was sonst geht (Befehle, Fenster, Abfragen), nimmt Wartendes im selben Paket mit, davor.
//   - Bestätigung der Ausgabe (`seen`, Rückstau): die Nummer, die sie zuletzt verarbeitet hat, spätestens nach 128 KB
//     oder 5 Sekunden, sonst mit dem nächsten Paket, das ohnehin geht.

import { MAX_FOLDER_SUGGESTIONS, type FolderSuggestions } from '../../shared/folderInput';
import { clipboardFits, isMouseMove, jsonTextBytes, MAX_INPUT_PIECES } from '../../shared/remoteInput';
import { NO_COUNTS, tabCounts, type RemoteComputersView } from '../../shared/remoteComputers';
import type { HostEntryView } from '../../shared/remoteMachines';
import { readScreenItems, readTerminalImage, type ScreenItem } from '../../shared/terminalImage';
import type {
  BusyReason,
  BusyTab,
  ClosedTabInfo,
  ComputerEvent,
  ComputerSnapshot,
  RecentDir,
  ToastSnapshot,
  WorkspaceCommand,
} from '../../shared/types';
import type { CancelTimer, Clock } from '../workspace/ports';
import { INPUT_PART_BYTES, inputFits, silenceDeadline, splitInput } from './freshness';
import { GUEST_COMMANDS } from './guestCommands';
import { computerSnapshot, emptyComputerSnapshot, readGuestState, type GuestState } from './guestState';
import { readGuestToasts, remoteToasts } from './guestToasts';
import type { SessionMessage } from './hostSide';
import type { SessionListener } from './machines';
import { decodeJson, type SessionRole } from './session';

/** So lange wartet eine Abfrage beim Gastgeber auf ihre Antwort; danach gilt sie als leer. */
export const QUERY_TIMEOUT_MS = 5000;
/** Ticket 71: Was innerhalb von so vielen ms nach dem letzten Versand von Eingaben dazukommt, geht zusammen. */
export const INPUT_BUNDLE_MS = 15;
/** Ticket 71: Mausbewegungen ohne Taste höchstens so oft, in der Sparstufe jede Sekunde. */
export const MOUSE_INTERVAL_MS = 250;
export const SPARING_MOUSE_INTERVAL_MS = 1000;
/** Ticket 71: Die verarbeitete Ausgabe bestätigt die Gast-Seite spätestens nach so vielen Zeichen bzw. ms. */
export const SEEN_CHARS = 128 * 1024;
export const SEEN_MS = 5000;
/** Höchstens so viele Einträge nimmt die Gast-Seite aus einer Antwort. */
const MAX_REPLY_ENTRIES = 100;
const MAX_TEXT = 8192;

export interface GuestSideDeps {
  sessions: {
    subscribeSessions(listener: SessionListener): () => void;
    /** Schickt eine oder (Ticket 71) mehrere Nachrichten in einem Paket. */
    sendSession(peerId: string, role: SessionRole, message: SessionMessage | readonly SessionMessage[]): boolean;
    /** Die Sitzung zu einem Gastgeber gilt als unterbrochen: Sie endet, und eine neue entsteht (Ticket 67). */
    restartHostSession?(peerId: string): void;
  };
  /** Die Rechner aus „Diese Rechner kann ich steuern“ mit ihrem Zustand. */
  hosts(): readonly HostEntryView[];
  /** Meldet, wenn sich die Ansicht der Fernsteuerung (und damit vielleicht die Liste) geändert hat. */
  subscribeHosts(listener: () => void): () => void;
  /** Die Uhr für Zeitgeber (Fristen, Abfragen); Dauern misst `elapsed` (Ticket 67). */
  clock: Clock;
  /**
   * Millisekunden einer monotonen Uhr für Sendezeiten und die Frist bis „unterbrochen“; im Betrieb `performance.now()`,
   * damit eine korrigierte Wanduhr nichts davon verschiebt. Ohne Angabe `clock.now()`.
   */
  elapsed?(): number;
  /** Die eigene Kennung beim Vermittler; daran erkennt sie, ob dieser Rechner einen Gastgeber steuert. */
  selfId?(): string | null;
  /** Die eigene Zwischenablage (Ticket 68): Dort landet neuer Text des gesteuerten Gastgebers; ohne sie nirgends. */
  clipboard?: { writeText(text: string): Promise<void> };
  /** Ticket 71: Ob die Sparstufe gilt; dann gehen Mausbewegungen ohne Taste höchstens jede Sekunde. */
  sparing?(): boolean;
  /**
   * Ticket 71: Bis wann das Tageslimit bei Cloudflare gilt (00:00 UTC, ms seit 1970), solange die eigene Verbindung
   * deshalb unterbrochen ist; sonst `null`. Der Umschalter und die Fläche eines entfernten Rechners nennen es.
   */
  dailyLimit?(): number | null;
}

/** Was die Oberfläche von der Gast-Seite bekommt. */
export interface GuestSideListener {
  /** Die Liste der Rechner hat sich geändert. */
  computers?(view: RemoteComputersView): void;
  /** Ein Ereignis eines entfernten Rechners. */
  event?(computerId: string, event: ComputerEvent): void;
}

/** Eine Nachricht an den Gastgeber, die gesendet werden soll. */
interface Outgoing {
  body: Record<string, unknown>;
  /** Sie bekommt eine Nummer, die der Gastgeber bestätigt: Eingaben, Befehle, Bildanforderungen. */
  numbered: boolean;
  /** Ein Teil einer grossen Eingabe, nicht der letzte: Das Nächste geht erst nach seiner Quittung. */
  gate: boolean;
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
  // ---------- Sitzung (Ticket 67), je Sitzung neu ----------
  /** Beginn der Sitzung nach der eigenen Uhr; Sendezeiten zählen ab hier. */
  startedAt: number;
  /** Die letzte vergebene Nummer. */
  lastN: number;
  /** Gesendet und noch nicht bestätigt, älteste zuerst: Nummer und Sendezeit. */
  unacked: { n: number; at: number }[];
  /** Wann zuletzt eine gültige Nachricht des Gastgebers kam. */
  lastReceived: number;
  silenceTimer: CancelTimer | null;
  /** Wartet auf die Quittung dieses Teils einer grossen Eingabe; `null` nicht. */
  gateN: number | null;
  /** Was hinter einem Teil einer grossen Eingabe wartet. */
  queue: Outgoing[];
  /** Zuletzt gemeldetes Fenster; `null`, seit die Sitzung steht noch keines. */
  window: string | null;
  /** Ticket 69: seine Hinweise, die dieser Rechner bekommt; ohne Sitzung keine. */
  toasts: ToastSnapshot[];
  // ---------- Ticket 71, je Sitzung neu ----------
  /** Eingaben, die auf den Versand warten: Tab und Stücke in ihrer Reihenfolge, Grösse als JSON. */
  bundle: { tabId: string; pieces: string[]; bytes: number } | null;
  bundleTimer: CancelTimer | null;
  /** Ein Versand der Eingaben am Ende des laufenden Ablaufs ist geplant. */
  bundleSoon: boolean;
  /** Wann zuletzt Eingaben gingen (Uhr für Dauern). */
  inputSentAt: number;
  /** Die letzte Mausbewegung ohne Taste, die noch nicht ging. */
  mouse: { tabId: string; data: string } | null;
  mouseTimer: CancelTimer | null;
  mouseSoon: boolean;
  mouseSentAt: number;
  /** Zuletzt verarbeitete Ausgabe des gezeigten Tabs und wie viele Zeichen seit der letzten Bestätigung. */
  seen: { tabId: string; seq: number } | null;
  seenChars: number;
  seenTimer: CancelTimer | null;
}

/** Eine Nachricht an den Gastgeber, als JSON-Objekt. */
type Body = Record<string, unknown>;

export class GuestSide {
  private readonly records = new Map<string, HostRecord>();
  private readonly listeners = new Set<GuestSideListener>();
  private readonly stops: (() => void)[] = [];
  private lastList = '';
  /** Welchen Rechner das Fenster zeigt, ob es sichtbar und im Vordergrund ist (Tickets 66 und 67). */
  private shown: { computerId: string | null; visible: boolean; foreground: boolean } = {
    computerId: null,
    visible: false,
    foreground: false,
  };
  /** Die Bremse der Oberfläche ist gelöst (`pauseVisibility`): Ihre Meldungen zur Sichtbarkeit gelten so lange nicht. */
  private visibilityPaused = false;
  /** Ticket 69: Bei diesem Rechner ist „Hinweise im Fenster“ an (`setNotifications`); bis zur ersten Meldung nicht. */
  private notifications = false;
  /** Abfragen, die auf ihre Antwort warten. */
  private readonly queries = new Map<number, { peer: string; done: (value: unknown) => void; timer: CancelTimer }>();
  private lastQuery = 0;
  private lastInputId = 0;
  /**
   * Dieser Rechner möchte den angezeigten Gastgeber übernehmen, aber die Sitzung war beim Umschalten noch nicht da
   * (Ticket 67): Sobald sie steht und der Stand da ist, geht `takeControl`, solange das Fenster ihn noch zeigt.
   */
  private pendingTake: string | null = null;

  constructor(private readonly deps: GuestSideDeps) {}

  /** Jetzt, nach der Uhr für Dauern. */
  private now(): number {
    return this.deps.elapsed?.() ?? this.deps.clock.now();
  }

  start(): void {
    this.stops.push(
      this.deps.sessions.subscribeSessions({
        opened: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.record(peer);
          this.resetSession(record);
          record.open = true;
          record.fresh = false;
          record.startedAt = this.now();
          record.lastReceived = record.startedAt;
          // Eine neue Sitzung kennt den gemeldeten Tab nicht: neu melden, sobald der Stand da ist.
          record.watching = null;
          record.seq = null;
          // Die Hinweise, die noch stehen, schickt der Gastgeber neu (Ticket 69).
          record.toasts = [];
          this.updateWindow(peer);
          this.updateWatch(peer);
          this.listChanged();
        },
        closed: (peer, role) => {
          if (role !== 'guest') return;
          const record = this.records.get(peer);
          if (!record) return;
          this.resetSession(record);
          this.endQueries(peer);
          record.open = false;
          record.fresh = false;
          record.watching = null;
          record.seq = null;
          // Hinweise eines Rechners, der nicht mehr verbunden ist, verschwinden (Ticket 69).
          record.toasts = [];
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
    for (const record of this.records.values()) this.resetSession(record);
    for (const peer of new Set([...this.queries.values()].map((q) => q.peer))) this.endQueries(peer);
    this.listeners.clear();
  }

  subscribe(listener: GuestSideListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Welchen Rechner das Fenster zeigt (`null`: den eigenen), ob es sichtbar ist (Ticket 66) und ob es im Vordergrund ist
   * (Ticket 67). Nur der gezeigte Rechner bekommt bei sichtbarem Fenster seinen aktiven Tab gemeldet; alle anderen
   * „keinen“. Jeder erfährt, ob das Fenster ihn zeigt und im Vordergrund ist.
   */
  setShown(computerId: string | null, visible: boolean, foreground = false): void {
    // Solange die Bremse gelöst ist, meldet sich auch ein minimiertes Fenster als sichtbar; dann gilt die bisherige
    // Sichtbarkeit, und danach meldet die Oberfläche neu.
    const shownVisible = this.visibilityPaused ? this.shown.visible : visible === true;
    this.shown = {
      computerId: typeof computerId === 'string' ? computerId : null,
      visible: shownVisible,
      foreground: foreground === true,
    };
    // Wer inzwischen einen anderen Rechner zeigt, will den bisherigen nicht mehr übernehmen.
    if (this.pendingTake !== null && this.pendingTake !== this.shown.computerId) this.pendingTake = null;
    for (const peer of this.records.keys()) {
      this.updateWindow(peer);
      this.updateWatch(peer);
    }
    if (this.pendingTake !== null) this.takeWhenReady(this.pendingTake);
  }

  /**
   * Der Hauptprozess löst die Bremse der Oberfläche (Ticket 66, Stand für den Spiegel) bzw. setzt sie wieder. Solange sie
   * gelöst ist, übergeht die Gast-Seite gemeldete Wechsel der Sichtbarkeit; sonst holte sie für ein minimiertes Fenster
   * Bild und Ausgabe.
   */
  pauseVisibility(paused: boolean): void {
    this.visibilityPaused = paused;
  }

  /**
   * Ob bei diesem Rechner „Hinweise im Fenster“ an ist (Ticket 69): Jeder Gastgeber erfährt es und schickt „wartet“,
   * „fertig“ und API-Fehler nur dann.
   */
  setNotifications(on: boolean): void {
    if (this.notifications === (on === true)) return;
    this.notifications = on === true;
    for (const peer of this.records.keys()) this.updateWindow(peer);
  }

  /** Die Liste für den Umschalter. */
  computers(): RemoteComputersView {
    const self = this.deps.selfId?.() ?? null;
    // Ticket 71: Tageslimit bei Cloudflare, solange die eigene Verbindung deshalb unterbrochen ist.
    const limit = this.deps.dailyLimit?.() ?? null;
    return {
      ...(limit !== null ? { limit: { resumeAt: limit } } : {}),
      computers: this.deps.hosts().map((host) => {
        const record = this.records.get(host.id);
        const live = host.state.kind === 'reachable' && record?.open === true && record.fresh && record.state !== null;
        const controller = record?.state?.controller;
        const controlling = self !== null && controller?.side === 'guest' && controller.guestId === self;
        // Ticket 70: Wachhalten nur aus einem aktuellen Stand; ohne ihn gibt es keinen Eintrag „Wach halten“.
        const awake = live ? record?.state?.awake : undefined;
        // Ticket 69: seine Hinweise, nur aus einem aktuellen Stand.
        const toasts = live && record ? remoteToasts(record.toasts, record.state) : [];
        return {
          id: host.id,
          name: host.name,
          state: host.state,
          live,
          counts: live && record?.state ? tabCounts(record.state.tabs) : NO_COUNTS,
          ...(controlling ? { controlling: true } : {}),
          ...(awake ? { awake } : {}),
          ...(toasts.length > 0 ? { toasts } : {}),
        };
      }),
    };
  }

  /** Der letzte Stand eines Rechners für die Oberfläche; ohne Stand einer ohne Tabs. */
  snapshot(computerId: string): ComputerSnapshot {
    const state = this.records.get(computerId)?.state;
    return state ? computerSnapshot(state) : emptyComputerSnapshot();
  }

  // ---------- Befehle und Abfragen (Ticket 67) ----------

  /**
   * Ein Befehl der Oberfläche an einen Gastgeber. Eingaben gehen als Stücke, eine grosse in Teilen; die übrigen Befehle
   * nur, wenn der Gastgeber sie von einem Gast annimmt (`GUEST_COMMANDS`). Ohne aktuelle Sitzung geht nichts, und nichts
   * wird später nachgeschickt.
   */
  command(computerId: string, command: WorkspaceCommand): void {
    const record = this.records.get(computerId);
    if (typeof command !== 'object' || command === null) return;
    if (command.type === 'takeControl' && !(record?.open && record.fresh)) {
      // Umgeschaltet, bevor die Sitzung stand: nachholen, sobald sie steht, nicht bei einem späteren Wiederverbinden.
      this.pendingTake = computerId;
      return;
    }
    if (command.type === 'takeControl' && this.pendingTake === computerId) this.pendingTake = null;
    if (!record?.open || !record.fresh) return;
    if (command.type === 'writeToTab') {
      const { tabId, data } = command;
      if (typeof tabId !== 'string' || typeof data !== 'string' || data === '') return;
      // Ticket 71: Mausbewegungen ohne Taste gedrosselt, Eingaben gebündelt; eine grosse Eingabe geht in Teilen.
      if (isMouseMove(data)) this.mouseMove(computerId, record, tabId, data);
      else if (splitInput(data).length > 1) this.sendInput(computerId, record, tabId, data);
      else this.bundleInput(computerId, record, tabId, data);
      return;
    }
    if (typeof command.type !== 'string' || !Object.hasOwn(GUEST_COMMANDS, command.type)) return;
    this.enqueue(computerId, record, { body: { type: 'cmd', command }, numbered: true, gate: false });
  }

  /**
   * Mehrere Stücke Eingabe in einer Nachricht; der Gastgeber gibt sie einzeln an den Kern. So bündelt ab Ticket 71 die
   * Übertragung, was innerhalb weniger Millisekunden getippt wird.
   */
  input(computerId: string, tabId: string, pieces: readonly string[]): void {
    const record = this.records.get(computerId);
    if (!record?.open || !record.fresh || pieces.length === 0 || pieces.length > MAX_INPUT_PIECES) return;
    if (pieces.some((piece) => typeof piece !== 'string' || piece === '' || splitInput(piece).length > 1)) return;
    this.enqueue(computerId, record, { body: { type: 'input', tabId, data: [...pieces] }, numbered: true, gate: false });
  }

  /** Die zuletzt benutzten Ordner eines Gastgebers; ohne Sitzung oder Antwort keine. */
  recentDirs(computerId: string): Promise<RecentDir[]> {
    return this.query(computerId, 'recentDirs').then((reply) => readRecentDirs(reply));
  }

  /** Die zuletzt geschlossenen Tabs eines Gastgebers; ohne Sitzung oder Antwort keine. */
  closedTabs(computerId: string): Promise<ClosedTabInfo[]> {
    return this.query(computerId, 'closedTabs').then((reply) => readClosedTabs(reply));
  }

  /**
   * Einfügen über die Zwischenablage des Gastgebers (Ticket 68): Er legt den Text dort ab und schickt `^V` in den Tab, für
   * PowerShell ohne Bracketed Paste. Wie eine Eingabe, über 64 KB in Teilen; leerer Text und Text über 1 MB gehen nicht
   * hinaus (die Oberfläche sagt es vorher), ohne aktuelle Sitzung nichts.
   */
  pasteViaClipboard(computerId: string, tabId: string, text: string): void {
    const record = this.records.get(computerId);
    if (!record?.open || !record.fresh || typeof tabId !== 'string' || typeof text !== 'string') return;
    if (!clipboardFits(text)) return;
    this.sendInput(computerId, record, tabId, text, 'paste');
  }

  /** Unterordner zu einem angefangenen Pfad auf dem Gastgeber (Ticket 68); ohne Sitzung oder Antwort `null`. */
  folders(computerId: string, path: string): Promise<FolderSuggestions | null> {
    if (typeof path !== 'string') return Promise.resolve(null);
    return this.query(computerId, 'folders', { path }).then((reply) => readFolders(reply));
  }

  private query(
    peer: string,
    type: 'recentDirs' | 'closedTabs' | 'folders',
    extra: Record<string, unknown> = {},
  ): Promise<unknown> {
    const record = this.records.get(peer);
    if (!record?.open) return Promise.resolve(null);
    const id = ++this.lastQuery;
    return new Promise((resolve) => {
      const timer = this.deps.clock.schedule(QUERY_TIMEOUT_MS, () => {
        this.queries.delete(id);
        resolve(null);
      });
      this.queries.set(id, { peer, done: resolve, timer });
      this.enqueue(peer, record, { body: { ...extra, type, id }, numbered: false, gate: false });
    });
  }

  /** Antworten, die nicht mehr kommen (die Sitzung ist weg), gelten als leer. */
  private endQueries(peer: string): void {
    for (const [id, query] of this.queries) {
      if (query.peer !== peer) continue;
      this.queries.delete(id);
      query.timer();
      query.done(null);
    }
  }

  /**
   * Eine Wunschübernahme nachholen: Die Sitzung steht, der Stand ist da, und das Fenster zeigt den Gastgeber noch.
   */
  private takeWhenReady(peer: string): void {
    const record = this.records.get(peer);
    if (this.pendingTake !== peer || !record?.open || !record.fresh || this.shown.computerId !== peer) return;
    this.pendingTake = null;
    this.enqueue(peer, record, { body: { type: 'cmd', command: { type: 'takeControl' } }, numbered: true, gate: false });
  }

  /**
   * Eine Eingabe: als ein Stück oder, über 64 KB, in Teilen, von denen jeder auf die Quittung des vorigen wartet. Was der
   * Gastgeber abwiese (mehr als `MAX_INPUT_PARTS` Teile oder `MAX_INPUT_CHARS` Zeichen), geht gar nicht erst; die
   * Oberfläche sagt es vorher.
   */
  private sendInput(
    peer: string,
    record: HostRecord,
    tabId: string,
    data: string,
    type: 'input' | 'paste' = 'input',
  ): void {
    if (!inputFits(data)) return;
    const parts = splitInput(data);
    if (parts.length <= 1) {
      this.enqueue(peer, record, { body: { type, tabId, data: [data] }, numbered: true, gate: false });
      return;
    }
    const id = ++this.lastInputId;
    parts.forEach((piece, index) => {
      const body = { type, tabId, data: [piece], part: { id, index, count: parts.length } };
      this.enqueue(peer, record, { body, numbered: true, gate: index < parts.length - 1 });
    });
  }

  /**
   * Sendet sofort oder, wenn ein Teil einer grossen Eingabe auf seine Quittung wartet, danach. Wartende Eingaben und eine
   * wartende Mausbewegung gehen davor im selben Paket (Ticket 71), damit die Reihenfolge stimmt.
   */
  private enqueue(peer: string, record: HostRecord, outgoing: Outgoing): void {
    this.send(peer, record, [...this.takePending(record), outgoing]);
  }

  /** Sendet diese Nachrichten in einem Paket, oder, solange ein Teil auf seine Quittung wartet, danach. */
  private send(peer: string, record: HostRecord, batch: Outgoing[]): void {
    if (batch.length === 0) return;
    if (record.gateN !== null || record.queue.length > 0) {
      record.queue.push(...batch);
      return;
    }
    this.transmit(peer, record, batch);
  }

  /** Sendet, was wartet, bis wieder ein Teil auf seine Quittung wartet; was bis dahin wartet, in einem Paket. */
  private flushQueue(peer: string, record: HostRecord): void {
    while (record.gateN === null && record.queue.length > 0) {
      const batch: Outgoing[] = [];
      while (record.queue.length > 0) {
        const outgoing = record.queue.shift()!;
        batch.push(outgoing);
        if (outgoing.gate) break;
      }
      this.transmit(peer, record, batch);
    }
  }

  /**
   * Nachrichten gehen jetzt los, in einem Paket: jede mit ihrer Sendezeit seit Beginn der Sitzung und, wenn bestätigt wird,
   * ihrer Nummer. Eine fällige Bestätigung der Ausgabe fährt mit (Ticket 71).
   */
  private transmit(peer: string, record: HostRecord, batch: Outgoing[]): void {
    const now = this.now();
    const t = Math.max(0, now - record.startedAt);
    const bodies: Body[] = [];
    let numbered = false;
    for (const outgoing of batch) {
      const body: Body = { ...outgoing.body, t };
      if (outgoing.numbered) {
        const n = ++record.lastN;
        body.n = n;
        record.unacked.push({ n, at: now });
        if (outgoing.gate) record.gateN = n;
        numbered = true;
      }
      bodies.push(body);
    }
    const seen = this.takeSeen(record);
    if (seen) bodies.push({ ...seen, t });
    if (bodies.length === 0) return;
    if (numbered) this.armSilence(peer, record);
    this.deps.sessions.sendSession(peer, 'guest', bodies);
  }

  // ---------- Eingaben bündeln, Mausbewegungen drosseln (Ticket 71) ----------

  /**
   * Eine Eingabe (ein Stück wie getippt): Sie geht sofort, wenn seit dem letzten Versand von Eingaben 15 ms vergangen sind,
   * sonst mit allem, was bis dahin dazukommt, nach Ablauf der 15 ms. Eine wartende Mausbewegung in denselben Tab geht davor
   * im selben Bündel; das Bündel gilt für einen Tab, bleibt unter 64 KB und hat höchstens `MAX_INPUT_PIECES` Stücke
   * (mehr nähme der Gastgeber nicht an).
   */
  private bundleInput(peer: string, record: HostRecord, tabId: string, data: string): void {
    const bytes = jsonTextBytes(data);
    const mouse = record.mouse;
    const mouseHere = mouse !== null && mouse.tabId === tabId;
    const added = { bytes: bytes + (mouseHere ? jsonTextBytes(mouse.data) : 0), pieces: mouseHere ? 2 : 1 };
    const pending = record.bundle;
    // Erst geht, was wartet, in seiner Reihenfolge (Bündel, dann Bewegung): ein Bündel in einen anderen Tab, eines, das
    // sonst zu gross würde, und eine Bewegung in einen anderen Tab. Sonst überholte sie die Tasten davor (Nacharbeit nach
    // dem Review).
    const flush =
      (pending !== null &&
        (pending.tabId !== tabId ||
          pending.bytes + added.bytes > INPUT_PART_BYTES ||
          pending.pieces.length + added.pieces > MAX_INPUT_PIECES)) ||
      (mouse !== null && !mouseHere);
    if (flush) this.send(peer, record, this.takePending(record));
    const bundle = (record.bundle ??= { tabId, pieces: [], bytes: 0 });
    if (record.mouse) {
      // Die Bewegung in diesen Tab kam vor dieser Eingabe: im selben Bündel davor.
      bundle.pieces.push(record.mouse.data);
      bundle.bytes += jsonTextBytes(record.mouse.data);
      this.dropMouse(record);
    }
    bundle.pieces.push(data);
    bundle.bytes += bytes;
    // Voll: sofort, nicht erst nach den 15 ms.
    if (bundle.pieces.length >= MAX_INPUT_PIECES) {
      this.send(peer, record, this.takePending(record));
      return;
    }
    if (record.bundleTimer || record.bundleSoon) return;
    const due = record.inputSentAt + INPUT_BUNDLE_MS;
    const now = this.now();
    if (now >= due) {
      // Am Ende des laufenden Ablaufs: Was im selben Ablauf dazukommt (etwa mehrere Zeichen auf einmal), geht mit.
      record.bundleSoon = true;
      queueMicrotask(() => {
        record.bundleSoon = false;
        if (record.open && record.bundle) this.send(peer, record, this.takePending(record));
      });
      return;
    }
    record.bundleTimer = this.deps.clock.schedule(due - now, () => {
      record.bundleTimer = null;
      if (record.open && record.bundle) this.send(peer, record, this.takePending(record));
    });
  }

  /**
   * Eine Mausbewegung ohne gedrückte Taste: Nur die letzte geht, höchstens alle 250 ms (in der Sparstufe jede Sekunde),
   * ohne Nummer; der Gastgeber bestätigt sie nicht, und sie zählt beim Bündeln der Ausgabe nicht als Eingabe.
   */
  private mouseMove(peer: string, record: HostRecord, tabId: string, data: string): void {
    record.mouse = { tabId, data };
    if (record.mouseTimer || record.mouseSoon) return;
    const interval = this.deps.sparing?.() ? SPARING_MOUSE_INTERVAL_MS : MOUSE_INTERVAL_MS;
    const due = record.mouseSentAt + interval;
    const now = this.now();
    const go = () => {
      if (record.open && record.mouse) this.send(peer, record, this.takePending(record));
    };
    if (now >= due) {
      record.mouseSoon = true;
      queueMicrotask(() => {
        record.mouseSoon = false;
        go();
      });
      return;
    }
    record.mouseTimer = this.deps.clock.schedule(due - now, () => {
      record.mouseTimer = null;
      go();
    });
  }

  /** Was an Eingaben und Mausbewegung wartet, als Nachrichten in ihrer Reihenfolge; danach wartet nichts mehr. */
  private takePending(record: HostRecord): Outgoing[] {
    const out: Outgoing[] = [];
    const bundle = record.bundle;
    if (bundle) {
      record.bundle = null;
      record.bundleTimer?.();
      record.bundleTimer = null;
      record.inputSentAt = this.now();
      out.push({ body: { type: 'input', tabId: bundle.tabId, data: bundle.pieces }, numbered: true, gate: false });
    }
    const mouse = this.takeMouse(record);
    if (mouse) out.push(mouse);
    return out;
  }

  /** Die wartende Mausbewegung als Nachricht ohne Nummer; `null` ohne. */
  private takeMouse(record: HostRecord): Outgoing | null {
    const mouse = record.mouse;
    if (!mouse) return null;
    this.dropMouse(record);
    return { body: { type: 'input', tabId: mouse.tabId, data: [mouse.data] }, numbered: false, gate: false };
  }

  /** Die wartende Mausbewegung geht (oder ist mit einer Eingabe unterwegs): ab jetzt zählt der Abstand neu. */
  private dropMouse(record: HostRecord): void {
    record.mouse = null;
    record.mouseTimer?.();
    record.mouseTimer = null;
    record.mouseSentAt = this.now();
  }

  // ---------- Bestätigung der Ausgabe (Ticket 71) ----------

  /**
   * Ausgabe des gezeigten Tabs ist verarbeitet (an die Oberfläche gegeben): Bestätigt wird spätestens nach 128 KB oder
   * 5 Sekunden, sonst mit dem nächsten Paket, das ohnehin geht.
   */
  private processed(peer: string, record: HostRecord, tabId: string, seq: number, chars: number): void {
    if (!record.open) return;
    record.seen = { tabId, seq };
    record.seenChars += Math.max(1, chars);
    if (record.seenChars >= SEEN_CHARS) {
      this.transmit(peer, record, []);
      return;
    }
    if (record.seenTimer) return;
    record.seenTimer = this.deps.clock.schedule(SEEN_MS, () => {
      record.seenTimer = null;
      if (record.open) this.transmit(peer, record, []);
    });
  }

  /** Die fällige Bestätigung der Ausgabe als Nachricht; `null`, wenn seit der letzten nichts verarbeitet wurde. */
  private takeSeen(record: HostRecord): Body | null {
    if (!record.seen || record.seenChars === 0) return null;
    record.seenChars = 0;
    record.seenTimer?.();
    record.seenTimer = null;
    return { type: 'seen', tabId: record.seen.tabId, seq: record.seen.seq };
  }

  /**
   * Ist etwas unbestätigt, prüft sie zur Frist, ob seither eine Nachricht kam; sonst gilt die Sitzung als unterbrochen.
   */
  private armSilence(peer: string, record: HostRecord): void {
    record.silenceTimer?.();
    record.silenceTimer = null;
    const deadline = silenceDeadline(record.lastReceived, record.unacked[0]?.at ?? null);
    if (deadline === null) return;
    record.silenceTimer = this.deps.clock.schedule(Math.max(0, deadline - this.now()), () => {
      record.silenceTimer = null;
      if (this.records.get(peer) !== record || !record.open) return;
      const due = silenceDeadline(record.lastReceived, record.unacked[0]?.at ?? null);
      if (due === null) return;
      if (this.now() < due) this.armSilence(peer, record);
      else this.interrupted(peer, record);
    });
  }

  /**
   * Die Sitzung gilt als unterbrochen: Was wartet und was unterwegs war, verfällt und wird nie nachgeschickt; die
   * Fernsteuerung baut eine neue Sitzung auf.
   */
  private interrupted(peer: string, record: HostRecord): void {
    this.resetSession(record);
    this.endQueries(peer);
    this.deps.sessions.restartHostSession?.(peer);
  }

  /** Vergisst alles, was zur Sitzung gehört: Wartendes, Unbestätigtes, Fristen. */
  private resetSession(record: HostRecord): void {
    record.silenceTimer?.();
    record.silenceTimer = null;
    record.unacked = [];
    record.queue = [];
    record.gateN = null;
    record.lastN = 0;
    record.window = null;
    // Ticket 71: Wartende Eingaben und Mausbewegungen verfallen wie alles andere; nichts wird nachgeschickt.
    record.bundle = null;
    record.bundleTimer?.();
    record.bundleTimer = null;
    record.inputSentAt = Number.NEGATIVE_INFINITY;
    record.mouse = null;
    record.mouseTimer?.();
    record.mouseTimer = null;
    record.mouseSentAt = Number.NEGATIVE_INFINITY;
    record.seen = null;
    record.seenChars = 0;
    record.seenTimer?.();
    record.seenTimer = null;
  }

  /** Verwirft, was von einer grossen Eingabe noch wartet; ohne Kennung alle. */
  private dropParts(record: HostRecord, id: unknown): void {
    record.queue = record.queue.filter((outgoing) => {
      const part = outgoing.body.part as { id?: unknown } | undefined;
      return part === undefined || (typeof id === 'number' && part.id !== id);
    });
    record.gateN = null;
  }

  /** Eine Nachricht des Gastgebers kam: Sie bestätigt, was er mit `ack` nennt. */
  private received(peer: string, record: HostRecord, ack: unknown): void {
    record.lastReceived = this.now();
    if (typeof ack === 'number' && Number.isSafeInteger(ack) && ack <= record.lastN) {
      record.unacked = record.unacked.filter((u) => u.n > ack);
      if (record.gateN !== null && ack >= record.gateN) record.gateN = null;
    }
    this.armSilence(peer, record);
    this.flushQueue(peer, record);
  }

  // ---------- Fenster (Ticket 67) ----------

  /**
   * Meldet einem Gastgeber, ob das Fenster ihn zeigt und im Vordergrund ist, wenn sich das geändert hat; seit Ticket 69
   * auch, ob es sichtbar ist, egal, welchen Rechner es zeigt, und ob hier „Hinweise im Fenster“ an ist.
   */
  private updateWindow(peer: string): void {
    const record = this.records.get(peer);
    if (!record?.open) return;
    const showsHost = this.shown.computerId === peer;
    const window = {
      foreground: showsHost && this.shown.foreground,
      showsHost,
      visible: this.shown.visible,
      notifications: this.notifications,
    };
    const key = JSON.stringify(window);
    if (key === record.window) return;
    record.window = key;
    this.enqueue(peer, record, { body: { type: 'window', ...window }, numbered: false, gate: false });
  }

  // ---------- Stand, Bild, Ausgabe ----------

  private record(peer: string): HostRecord {
    let record = this.records.get(peer);
    if (!record) {
      record = {
        state: null,
        key: '',
        open: false,
        fresh: false,
        watching: null,
        seq: null,
        startedAt: 0,
        lastN: 0,
        unacked: [],
        lastReceived: 0,
        silenceTimer: null,
        gateN: null,
        queue: [],
        window: null,
        toasts: [],
        bundle: null,
        bundleTimer: null,
        bundleSoon: false,
        inputSentAt: Number.NEGATIVE_INFINITY,
        mouse: null,
        mouseTimer: null,
        mouseSoon: false,
        mouseSentAt: Number.NEGATIVE_INFINITY,
        seen: null,
        seenChars: 0,
        seenTimer: null,
      };
      this.records.set(peer, record);
    }
    return record;
  }

  /** Eine Nachricht des Gastgebers: Stand, Bild, Ausgabe, Ereignis, Antwort oder Quittung; nur Brauchbares zählt. */
  private message(peer: string, bytes: Uint8Array): void {
    if (!this.deps.hosts().some((h) => h.id === peer)) return;
    const msg = decodeJson(bytes);
    if (!msg) return;
    const record = this.records.get(peer);
    // Der Gastgeber weist eine grosse Eingabe ab: Ihr Rest verfällt, bevor die Quittung den nächsten Teil losschickt.
    if (record?.open && msg.type === 'refused') this.dropParts(record, msg.part);
    if (record?.open) this.received(peer, record, msg.ack);
    if (msg.type === 'image') this.image(peer, msg);
    else if (msg.type === 'stream') this.stream(peer, msg);
    else if (msg.type === 'state') this.state(peer, msg.state);
    else if (msg.type === 'event') this.hostEvent(peer, msg.event);
    else if (msg.type === 'reply') this.reply(peer, msg);
    else if (msg.type === 'clipboard') this.clipboard(peer, msg.text);
    else if (msg.type === 'toasts') this.toasts(peer, msg.toasts);
  }

  /**
   * Neuer Text aus der Zwischenablage des Gastgebers (Ticket 68): Er kommt in die eigene, aber nur, solange dieser Rechner
   * den Gastgeber steuert und das Fenster ihn im Vordergrund zeigt; sonst gilt er als nicht bestellt. Leer oder über 1 MB:
   * nichts.
   */
  private clipboard(peer: string, text: unknown): void {
    if (typeof text !== 'string' || !clipboardFits(text) || !this.deps.clipboard) return;
    const record = this.records.get(peer);
    if (!record?.open || !record.fresh) return;
    if (this.shown.computerId !== peer || !this.shown.foreground) return;
    const self = this.deps.selfId?.() ?? null;
    const controller = record.state?.controller;
    if (self === null || controller?.side !== 'guest' || controller.guestId !== self) return;
    this.deps.clipboard
      .writeText(text)
      .catch((err: unknown) => console.error('Fernsteuerung: Text liess sich nicht in die Zwischenablage legen:', err));
  }

  /** Die Hinweise eines Gastgebers (Ticket 69): Sie ersetzen die bisherigen; nur aus der laufenden Sitzung. */
  private toasts(peer: string, raw: unknown): void {
    const record = this.records.get(peer);
    const toasts = readGuestToasts(raw);
    if (!record?.open || !toasts) return;
    record.toasts = toasts;
    this.listChanged();
  }

  private state(peer: string, value: unknown): void {
    const state = readGuestState(value);
    if (!state) return;
    const record = this.record(peer);
    record.fresh = record.open;
    if (this.pendingTake === peer) this.takeWhenReady(peer);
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

  /**
   * Ein Ereignis, das nur dieser Gast bekommt, weil er den Befehl gab (Ticket 67): die Rückfrage vor dem Schliessen und
   * eine neue Gruppe zum Umbenennen. Es nennt nur Tabs und Gruppen seines Stands.
   */
  private hostEvent(peer: string, raw: unknown): void {
    const state = this.records.get(peer)?.state;
    if (!state || typeof raw !== 'object' || raw === null) return;
    const event = raw as Record<string, unknown>;
    // Claude hat beim Gastgeber eine Aufgabe erfasst, während dieser Rechner steuert (Ticket 69): nur der Titel.
    if (event.type === 'captured') {
      // Nur, solange dieser Rechner den Gastgeber laut seinem Stand steuert.
      const self = this.deps.selfId?.() ?? null;
      const controlling = self !== null && state.controller.side === 'guest' && state.controller.guestId === self;
      if (controlling && typeof event.title === 'string' && event.title !== '' && event.title.length <= MAX_TEXT) {
        this.emit(peer, { type: 'guestTaskCaptured', title: event.title });
      }
      return;
    }
    if (event.type === 'groupCreated') {
      if (typeof event.groupId === 'string' && state.groups.some((g) => g.id === event.groupId)) {
        this.emit(peer, { type: 'groupCreated', groupId: event.groupId });
      }
      return;
    }
    if (event.type !== 'askClose' || !Array.isArray(event.tabIds) || !Array.isArray(event.busy)) return;
    const known = new Set(state.tabs.map((t) => t.id));
    const tabIds = event.tabIds.filter((id): id is string => typeof id === 'string' && known.has(id));
    if (tabIds.length === 0 || tabIds.length !== event.tabIds.length) return;
    const busy: BusyTab[] = [];
    for (const entry of event.busy.slice(0, MAX_REPLY_ENTRIES)) {
      const tab = readBusy(entry);
      if (tab && known.has(tab.id)) busy.push(tab);
    }
    this.emit(peer, { type: 'askClose', tabIds, busy });
  }

  private reply(peer: string, msg: Record<string, unknown>): void {
    const id = msg.id;
    if (typeof id !== 'number') return;
    const query = this.queries.get(id);
    if (!query || query.peer !== peer) return;
    this.queries.delete(id);
    query.timer();
    query.done(msg);
  }

  /** Ein Bild des gemeldeten Tabs; eines zu einem anderen Tab ist überholt. */
  private image(peer: string, msg: Record<string, unknown>): void {
    const record = this.records.get(peer);
    if (!record || record.watching === null || msg.tabId !== record.watching) return;
    const image = msg.image === null ? null : readTerminalImage(msg.image);
    if (msg.image !== null && !image) return;
    record.seq = image ? image.seq : null;
    const tabId = record.watching;
    this.emit(peer, { type: 'image', tabId, image });
    // Ticket 71: Auch ein Bild bestätigt sie; erst danach geht beim Gastgeber nach einem Rückstau weitere Ausgabe.
    if (image) this.processed(peer, record, tabId, image.seq, image.data.length);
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
    const tabId = record.watching;
    this.emit(peer, { type: 'stream', tabId, items: fresh });
    let chars = 0;
    for (const item of fresh) if ('data' in item) chars += item.data.length;
    this.processed(peer, record, tabId, record.seq, chars);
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

  /** Meldet einen Tab (eine Bildanforderung, mit Quittung) oder keinen. */
  private sendWatch(peer: string, record: HostRecord, tabId: string | null): void {
    record.watching = tabId;
    record.seq = null;
    this.enqueue(peer, record, { body: { type: 'watch', tabId }, numbered: tabId !== null, gate: false });
  }

  /** Ein Rechner ist nicht mehr in der Liste: Sein Stand verschwindet. */
  private hostsChanged(): void {
    const ids = new Set(this.deps.hosts().map((h) => h.id));
    for (const [id, record] of [...this.records]) {
      if (ids.has(id)) continue;
      if (this.pendingTake === id) this.pendingTake = null;
      this.resetSession(record);
      this.endQueries(id);
      this.records.delete(id);
    }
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

// ---------- Antworten lesen, wie Daten von aussen ----------

function shortText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT;
}

function readRecentDirs(reply: unknown): RecentDir[] {
  const list = (reply as { recentDirs?: unknown } | null)?.recentDirs;
  if (!Array.isArray(list)) return [];
  const out: RecentDir[] = [];
  for (const entry of list.slice(0, MAX_REPLY_ENTRIES)) {
    const { path, name } = (entry ?? {}) as Record<string, unknown>;
    if (shortText(path) && path !== '' && shortText(name)) out.push({ path, name });
  }
  return out;
}

function readClosedTabs(reply: unknown): ClosedTabInfo[] {
  const list = (reply as { closedTabs?: unknown } | null)?.closedTabs;
  if (!Array.isArray(list)) return [];
  const out: ClosedTabInfo[] = [];
  for (const entry of list.slice(0, MAX_REPLY_ENTRIES)) {
    const raw = (entry ?? {}) as Record<string, unknown>;
    const { id, name, kind, shellName, cwd, closedAt, groupName } = raw;
    if (!shortText(id) || id === '' || !shortText(name) || !shortText(shellName) || !shortText(cwd)) continue;
    if ((kind !== 'terminal' && kind !== 'claude') || typeof closedAt !== 'number' || !Number.isFinite(closedAt)) continue;
    const info: ClosedTabInfo = { id, name, kind, shellName, cwd, closedAt };
    if (shortText(groupName)) info.groupName = groupName;
    out.push(info);
  }
  return out;
}

/** Vorschläge für Ordner (Ticket 68): höchstens 50 Namen ohne `\` und `/`; ohne Antwort `null`. */
function readFolders(reply: unknown): FolderSuggestions | null {
  if (reply === null || typeof reply !== 'object') return null;
  const { folders, exists } = reply as Record<string, unknown>;
  if (!Array.isArray(folders)) return null;
  const names = folders
    .slice(0, MAX_FOLDER_SUGGESTIONS)
    .filter((name): name is string => shortText(name) && name !== '' && !/[\\/\u0000-\u001f]/.test(name));
  return { folders: names, exists: typeof exists === 'boolean' ? exists : null };
}

const BUSY_REASONS: readonly BusyReason[] = ['waiting', 'working', 'processes'];

function readBusy(raw: unknown): BusyTab | null {
  const { id, name, reason, resumes } = (raw ?? {}) as Record<string, unknown>;
  if (!shortText(id) || !shortText(name) || typeof resumes !== 'boolean') return null;
  if (!BUSY_REASONS.includes(reason as BusyReason)) return null;
  return { id, name, reason: reason as BusyReason, resumes };
}
