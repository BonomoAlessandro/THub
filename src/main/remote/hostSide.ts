// Gastgeber-Seite (Ticket 65, Spezifikation „Was der Gast bekommt und darf“ und „Übertragung und Limit“ → Zustand), ohne
// Electron: Sie abonniert den Workspace-Kern und schickt jedem verbundenen Gast den erlaubten Zustand (guestState.ts).
//
// - Ein Gast bekommt den ganzen Stand, sobald seine Sitzung steht, danach bei jeder Änderung wieder den ganzen. So
//   ersetzt nach einem Abbruch der neue Stand den alten vollständig, auch wenn inzwischen Tabs geschlossen wurden.
// - Änderungen gehen gebündelt, höchstens alle 250 ms, und nur, wenn sich für den Gast etwas ändert: Ein Ereignis des
//   Kerns, das den Stand betreffen kann, plant einen Versand; was bis dahin dazukommt, geht mit.
// - Als gesendet gilt ein Stand erst, wenn die Sitzung ihn angenommen hat; sonst versucht es die Gastgeber-Seite nach
//   250 ms wieder, auch wenn sich beim Gastgeber nichts mehr ändert.
// - Terminals (Ticket 66): Ein Gast meldet, welchen Tab er sichtbar zeigt (`watch`). Er bekommt dafür ein neues Bild aus
//   dem Spiegel des Tabs und danach alles ab der nächsten Nummer, gebündelt höchstens alle 250 ms. Für andere Tabs, bei
//   minimiertem oder verdecktem Fenster und wenn er einen anderen Rechner zeigt (dann meldet er keinen Tab), bekommt er
//   nichts. Die Kennung des Aufgaben-Tabs oder eines unbekannten Tabs bleibt ohne Antwort. Hat der Tab keinen Spiegel
//   (pausiert, Shell lief noch nicht), bekommt er „kein Bild“ und ein Bild, sobald es einen gibt.
// - Steuern (Ticket 67): Jeder verbundene Gast ist eine Seite am Kern (`connectGuest`); seine Befehle gehen mit seiner
//   Kennung an den Kern, der entscheidet, was zählt. Was ein Gast schicken darf, steht als Aufzählung in
//   `GUEST_MESSAGES` (unten) und `GUEST_COMMANDS` (guestCommands.ts); jeder Wert wird wie Daten von aussen geprüft, auch das
//   Ziel. Eingaben gehen Stück für Stück an den Kern, wie lokale; eine Eingabe in Teilen (über 64 KB) erst, wenn sie
//   vollständig da ist.
// - Quittungen und alte Eingaben (freshness.ts): Jede Nachricht mit Nummer bestätigt die Gastgeber-Seite mit der nächsten
//   Nachricht an den Gast, sonst nach höchstens 1 Sekunde. War eine Eingabe mehr als 5 Sekunden länger unterwegs als das
//   schnellste Paket der letzten zehn Minuten, endet die Sitzung, und alles Weitere aus ihr verfällt.
// - Die Rückfrage vor dem Schliessen und das Umbenennen einer neuen Gruppe gehen nur an den Gast, der den Befehl gab.
// - Freigabe aus und Kopplung entfernt entziehen dem Gast die Steuerung; ein Abbruch nicht.
// - Zwischenablage und Ordner (Ticket 68): Der steuernde Gast fügt in PowerShell über die Zwischenablage ein (`paste`:
//   der Text kommt in die Zwischenablage, dann `^V` in die Shell). Solange er steuert und diesen Rechner im Vordergrund
//   zeigt, bekommt er jeden neuen Text der Zwischenablage (`clipboard`, höchstens 1 MB, nie Vertrauliches, nie den
//   Inhalt von vorher oder was THub selbst dort abgelegt hat); danach hört das Beobachten sofort auf. Zu einem
//   angefangenen Pfad liefert sie ihm höchstens 50 Unterordner (`folders`), ohne Steuerung keine.
// - Hinweise (Ticket 69): Die Hinweise, die der Kern einem Gast gibt, gehen als eigene Nachricht `toasts`, gleich nach dem
//   ersten Stand und danach bei jeder Änderung, Feld für Feld übernommen (guestToasts.ts). Sein Fenster meldet der Gast mit
//   `window` auch, ob es sichtbar ist und ob er „Hinweise im Fenster“ an hat. Wegklicken und Anhalten gehen ohne
//   Steuerung, Öffnen mit; alles nur für Hinweise, die er bekommen hat. Die Kurzmeldung „Aufgabe erfasst“ bekommt nur der
//   steuernde Gast, nur mit dem Titel.

import { MAX_FOLDER_INPUT, type FolderSuggestions } from '../../shared/folderInput';
import { clipboardFits } from '../../shared/remoteInput';
import { isResize, type ScreenItem, type TerminalImage } from '../../shared/terminalImage';
import type { ToastSnapshot, WorkspaceEvent } from '../../shared/types';
import type { TabMirror } from '../mirror/mirror';
import type { MirrorHub } from '../mirror/mirrors';
import type { CancelTimer, Clock } from '../workspace/ports';
import type { Workspace } from '../workspace/workspace';
import { ACK_DELAY_MS, MAX_INPUT_CHARS, MAX_INPUT_PARTS, STALE_INPUT_MS, TransitWindow, validSentAt } from './freshness';
import { guestTargets, readGuestCommand, type GuestCommandWorkspace } from './guestCommands';
import { guestState } from './guestState';
import { toastsForGuest } from './guestToasts';
import type { SessionListener } from './machines';
import { decodeJson, type SessionRole } from './session';

/** Höchstens so oft geht ein geänderter Stand an die Gäste. */
export const STATE_INTERVAL_MS = 250;
/** Höchstens so oft geht Ausgabe eines Terminals an einen Gast (Ticket 66). */
export const SCREEN_INTERVAL_MS = 250;
/**
 * Sammelt sich für einen Gast mehr Ausgabe an, als in eine Nachricht passen soll, verwirft die Gastgeber-Seite sie und
 * schickt stattdessen ein neues Bild. Als JSON wird jedes Steuerzeichen sechs Zeichen lang; so bleibt eine Nachricht unter
 * den 4 MiB eines Pakets. Feiner regelt das Ticket 71 (Rückstau, Komprimieren).
 */
export const SCREEN_BACKLOG_CHARS = 512 * 1024;
/**
 * Scrollback eines Bilds nach Fehlschlägen beim Senden: zuerst 1000 Zeilen, dann weniger, zuletzt nur der sichtbare Bereich.
 * Ein sehr farbiges Bild aus 1000 Zeilen kann grösser sein als ein Paket (4 MiB).
 */
const IMAGE_SCROLLBACK_STEPS = [1000, 200, 0];

/**
 * Die Nachrichten, die ein Gast schicken darf (Ticket 67), als Aufzählung: Alles andere bleibt ohne Wirkung.
 * - `watch`: der Tab, den er sichtbar zeigt (Bild anfordern, Ticket 66);
 * - `window`: ob sein Fenster im Vordergrund ist und diesen Rechner zeigt (für „angeschaut“), seit Ticket 69 auch, ob es
 *   sichtbar ist und ob er „Hinweise im Fenster“ an hat (für Hinweise und ihren Countdown);
 * - `input`: Eingabe in einen Tab, in Stücken wie getippt, oder ein Teil einer grossen Eingabe;
 * - `cmd`: ein Befehl aus `GUEST_COMMANDS` (guestCommands.ts), auch übernehmen;
 * - `recentDirs`, `closedTabs`: zuletzt benutzte Ordner bzw. geschlossene Tabs abfragen.
 * Seit Ticket 68:
 * - `paste`: Text für die Zwischenablage dieses Rechners, danach `^V` in den Tab (PowerShell ohne Bracketed Paste), wie
 *   `input` auch in Teilen; nur vom steuernden Gast und höchstens 1 MB;
 * - `folders`: Unterordner zu einem angefangenen Pfad; nur mit Steuerung.
 */
export const GUEST_MESSAGES: readonly string[] = [
  'watch',
  'window',
  'input',
  'cmd',
  'recentDirs',
  'closedTabs',
  // Ticket 68
  'paste',
  'folders',
];

/** Höchstens so viele Stücke hat eine Nachricht `input`, höchstens so lang ist ein Stück. */
const MAX_INPUT_PIECES = 1000;
const MAX_PIECE_CHARS = 64 * 1024;

/** Was die Gastgeber-Seite von den Sitzungen braucht (machines.ts). */
export interface SessionHub {
  subscribeSessions(listener: SessionListener): () => void;
  sendSession(peerId: string, role: SessionRole, message: Uint8Array | Record<string, unknown>): boolean;
  /** Beendet die Sitzung eines Gasts mit diesem Grund (Ticket 67: eine Eingabe war zu alt). */
  endGuestSession?(peerId: string, reason: string): void;
}

/**
 * Was die Gastgeber-Seite vom Kern braucht. Die Teile fürs Steuern (Ticket 67) sind freiwillig: Ohne sie bleiben Befehle
 * ohne Wirkung, und die Seite taugt nur zum Ansehen.
 */
export type HostWorkspace = Pick<Workspace, 'snapshot' | 'subscribe'> &
  Partial<
    Pick<
      Workspace,
      | 'connectGuest'
      | 'renameGuest'
      | 'disconnectGuest'
      | 'guestWindow'
      | 'guestToasts'
      | 'revokeControl'
      | 'controller'
      | 'writeToTab'
      | 'recentDirs'
      | 'closedTabs'
    > &
      GuestCommandWorkspace
  >;

export interface HostSideDeps {
  workspace: HostWorkspace;
  sessions: SessionHub;
  clock: Clock;
  /** Die Spiegel der Terminals (Ticket 66); ohne sie bekommt ein Gast kein Bild. */
  mirrors?: Pick<MirrorHub, 'watch'>;
  /**
   * Ob dieser Gast steuern darf: Die Freigabe ist an, und er steht in „Dürfen diesen Rechner steuern“ (Ticket 67). Ohne
   * Angabe jeder verbundene.
   */
  allowed?(peer: string): boolean;
  /** Der Name eines Gasts, unter dem ihn die anderen Seiten sehen; ohne Angabe seine Kennung. */
  guestName?(peer: string): string;
  /** Meldet, wenn sich Freigabe, Liste oder Namen geändert haben könnten. */
  subscribeGuests?(listener: () => void): () => void;
  /**
   * Millisekunden einer monotonen Uhr, für alles, was Dauern misst (Laufzeiten, Abstände). Im Betrieb
   * `performance.now()`: Eine korrigierte Wanduhr darf keine Eingabe alt machen. Ohne Angabe `clock.now()`.
   */
  elapsed?(): number;
  /**
   * Die Zwischenablage dieses Rechners (Ticket 68): Einfügen über `^V` und neuer Text für den steuernden Gast. Ohne sie
   * bleibt `paste` ohne Wirkung, und der Gast bekommt nichts zurück.
   */
  clipboard?: { writeText(text: string): Promise<void>; watch(listener: (text: string) => void): () => void };
  /** Vorschläge für Ordner (Ticket 68); ohne sie keine. */
  folders?: { suggest(input: string): Promise<FolderSuggestions> };
}

/** Was die Gastgeber-Seite über einen verbundenen Gast weiss, je Sitzung neu. */
interface GuestRecord {
  /** Der Stand, den er zuletzt bekommen hat, als Text; `null` noch keiner. */
  lastState: string | null;
  /** Der Name, unter dem er am Kern angemeldet ist. */
  name: string;
  /** Laufzeiten seiner Nachrichten (alte Eingaben). */
  transit: TransitWindow;
  /** Die höchste Nummer, die er noch bestätigt bekommen soll; `null` keine. */
  ack: number | null;
  ackTimer: CancelTimer | null;
  /** Eine Eingabe in Teilen, die noch nicht vollständig ist; `paste` eine Einfügung über die Zwischenablage (Ticket 68). */
  parts: { tabId: string; id: number; count: number; pieces: string[]; chars: number; paste?: boolean } | null;
  /** Ob sein Fenster im Vordergrund ist und diesen Rechner zeigt, wie zuletzt gemeldet (Ticket 68). */
  window?: { foreground: boolean; showsHost: boolean };
  /**
   * Eine Einfügung über die Zwischenablage läuft (Ticket 68): Bis der Text dort liegt und `^V` hinaus ist, warten seine
   * weiteren Eingaben hier, damit sie in ihrer Reihenfolge ankommen.
   */
  held?: (() => void)[];
  /** Ticket 69: Seine Hinweise, wie der Kern sie zuletzt gemeldet hat, und wann (Uhr für Dauern). */
  toasts: { list: ToastSnapshot[]; at: number };
  /** Was er davon bekommen hat, als Text; ohne Hinweise `[]`, wie zu Beginn jeder Sitzung. */
  sentToasts: string;
}

/** Was ein Gast gerade zeigt und was er davon schon hat. */
interface Screen {
  tabId: string;
  stopWatch: () => void;
  stopItems: (() => void) | null;
  mirror: TabMirror | null;
  /** Zählt die Bilder; ein Rückruf eines älteren zählt nicht mehr. */
  attempt: number;
  /** Wie oft ein Bild oder Stücke nacheinander nicht gesendet werden konnten; das nächste Bild hat weniger Scrollback. */
  failures: number;
  /** Das Bild ist gesendet; was danach verarbeitet wird, geht mit. */
  live: boolean;
  pending: ScreenItem[];
  pendingChars: number;
  timer: CancelTimer | null;
  lastSent: number;
}

export class HostSide {
  /** Die verbundenen Gäste. */
  private readonly guests = new Map<string, GuestRecord>();
  /** Was jeder Gast gerade zeigt (Ticket 66). */
  private readonly screens = new Map<string, Screen>();
  private timer: CancelTimer | null = null;
  private lastSent = Number.NEGATIVE_INFINITY;
  private readonly stops: (() => void)[] = [];
  /** Der Gast, für den die Zwischenablage beobachtet wird, und wie das Beobachten endet (Ticket 68). */
  private clipboardPeer: string | null = null;
  private stopClipboard: (() => void) | null = null;

  constructor(private readonly deps: HostSideDeps) {}

  /** Jetzt, nach der Uhr für Dauern. */
  private now(): number {
    return this.deps.elapsed?.() ?? this.deps.clock.now();
  }

  start(): void {
    this.stops.push(
      this.deps.sessions.subscribeSessions({
        opened: (peer, role) => {
          if (role === 'host') this.opened(peer);
        },
        closed: (peer, role) => {
          if (role === 'host') this.closed(peer);
        },
        // Nachrichten eines Gasts (`GUEST_MESSAGES`).
        message: (peer, role, bytes) => {
          if (role === 'host') this.guestMessage(peer, bytes);
        },
      }),
    );
    this.stops.push(
      this.deps.workspace.subscribe((event) => {
        if (affectsGuests(event)) this.changed();
        // Wer steuert, entscheidet, wem die Zwischenablage gilt (Ticket 68).
        if (event.type === 'control') this.updateClipboard();
      }),
    );
    if (this.deps.subscribeGuests) this.stops.push(this.deps.subscribeGuests(() => this.guestsChanged()));
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.timer?.();
    this.timer = null;
    for (const peer of [...this.screens.keys()]) this.stopScreen(peer);
    for (const peer of [...this.guests.keys()]) this.forget(peer);
    this.stopClipboard?.();
    this.stopClipboard = null;
    this.clipboardPeer = null;
  }

  /**
   * Eine Sitzung steht: Der Gast ist eine Seite am Kern und bekommt sofort den ganzen Stand. Ein Wiederverbinden übernimmt
   * nie; steuerte er vorher, steuert er weiter.
   */
  private opened(peer: string): void {
    this.forget(peer);
    const record: GuestRecord = {
      lastState: null,
      name: this.nameOf(peer),
      transit: new TransitWindow(),
      ack: null,
      ackTimer: null,
      parts: null,
      toasts: { list: [], at: this.now() },
      sentToasts: '[]',
    };
    this.guests.set(peer, record);
    this.deps.workspace.connectGuest?.({ id: peer, name: record.name }, (event) => this.kernelEvent(peer, event));
    const state = this.stateText();
    if (this.sendState(peer, record, state)) {
      record.lastState = state;
      // Hinweise, die schon stehen, nach dem Stand: So kennt der Gast ihre Tabs schon (Ticket 69).
      this.sendToasts(peer, record);
    } else this.retry();
  }

  /** Die Sitzung ist weg. Freigabe aus oder Kopplung entfernt entziehen die Steuerung; ein Abbruch nicht. */
  private closed(peer: string): void {
    this.forget(peer);
    this.stopScreen(peer);
    this.checkControl();
  }

  /** Vergisst einen Gast: Er ist keine Seite mehr am Kern, eine angefangene Eingabe in Teilen verfällt. */
  private forget(peer: string): void {
    const record = this.guests.get(peer);
    if (!record) return;
    record.ackTimer?.();
    this.guests.delete(peer);
    this.deps.workspace.disconnectGuest?.(peer);
    this.updateClipboard();
  }

  /** Freigabe, Liste oder Namen haben sich vielleicht geändert. */
  private guestsChanged(): void {
    this.checkControl();
    for (const [peer, record] of this.guests) {
      const name = this.nameOf(peer);
      if (name === record.name) continue;
      record.name = name;
      // Nur der Name: Vordergrund und „zeigt diesen Rechner“ bleiben, der Gast meldet sie nicht von sich aus neu.
      this.deps.workspace.renameGuest?.(peer, name);
    }
  }

  /** Steuert ein Gast, der nicht mehr darf (Freigabe aus, Kopplung entfernt), steuert wieder der eigene Rechner. */
  private checkControl(): void {
    const controller = this.deps.workspace.controller?.();
    if (controller?.side !== 'guest' || !this.deps.allowed) return;
    if (!this.deps.allowed(controller.guestId)) this.deps.workspace.revokeControl?.(controller.guestId);
  }

  private nameOf(peer: string): string {
    return this.deps.guestName?.(peer) ?? peer;
  }

  /**
   * Ein Ereignis des Kerns an diesen Gast: Rückfrage und neue Gruppe kommen nur zu ihm, wenn er den Befehl gab. Vorher
   * geht der neue Stand, damit der Gast die Tabs und Gruppen schon kennt, die es nennt.
   */
  private kernelEvent(peer: string, event: WorkspaceEvent): void {
    if (event.type === 'toasts' || event.type === 'guestTaskCaptured') {
      this.toastEvent(peer, event);
      return;
    }
    if (event.type !== 'askClose' && event.type !== 'groupCreated') return;
    this.timer?.();
    this.timer = null;
    this.flush();
    if (event.type === 'askClose') {
      this.sendTo(peer, { type: 'event', event: { type: 'askClose', tabIds: event.tabIds, busy: event.busy } });
    } else if (event.type === 'groupCreated') {
      this.sendTo(peer, { type: 'event', event: { type: 'groupCreated', groupId: event.groupId } });
    }
  }

  // ---------- Hinweise (Ticket 69) ----------

  /**
   * Die Hinweise dieses Gasts haben sich geändert (der Kern meldet nur dann), oder Claude hat eine Aufgabe erfasst, während
   * er steuert: Beides geht sofort hinaus, die Hinweise erst nach dem ersten Stand.
   */
  private toastEvent(peer: string, event: Extract<WorkspaceEvent, { type: 'toasts' | 'guestTaskCaptured' }>): void {
    const record = this.guests.get(peer);
    if (!record) return;
    if (event.type === 'guestTaskCaptured') {
      if (typeof event.title !== 'string') return;
      // Vorher der neue Stand: Der Gast zeigt sie nur, wenn er laut seinem Stand steuert.
      this.timer?.();
      this.timer = null;
      this.flush();
      this.sendTo(peer, { type: 'event', event: { type: 'captured', title: event.title } });
      return;
    }
    record.toasts = { list: event.toasts, at: this.now() };
    if (!this.sendToasts(peer, record)) this.retry();
  }

  /**
   * Schickt dem Gast seine Hinweise, wenn sie anders sind als die, die er hat, und er den ersten Stand schon hat. Ein
   * laufender Countdown geht mit der Restzeit beim Senden. Liefert, ob nichts mehr aussteht; sonst kommt ein neuer Versuch
   * mit dem nächsten Versand des Stands.
   */
  private sendToasts(peer: string, record: GuestRecord): boolean {
    if (record.lastState === null) return true;
    const toasts = toastsForGuest(record.toasts.list, this.now() - record.toasts.at);
    // Verglichen ohne die Restzeit, die ohnehin bei jedem Senden anders ist.
    const key = JSON.stringify(toastsForGuest(record.toasts.list));
    if (key === record.sentToasts) return true;
    if (!this.sendTo(peer, { type: 'toasts', toasts })) return false;
    record.sentToasts = key;
    return true;
  }

  /** Die Kennungen der Hinweise, die der Gast bekommt: nur zu ihnen darf er etwas schicken. Der Kern prüft es noch einmal. */
  private toastIds(record: GuestRecord): string[] {
    return record.toasts.list.map((t) => t.id);
  }

  /** Der Stand kann sich geändert haben: Versand planen, frühestens 250 ms nach dem letzten. */
  private changed(): void {
    if (this.timer || this.guests.size === 0) return;
    const delay = Math.max(0, this.lastSent + STATE_INTERVAL_MS - this.now());
    this.timer = this.deps.clock.schedule(delay, () => this.flush());
  }

  private flush(): void {
    this.timer = null;
    if (this.guests.size === 0) return;
    const state = this.stateText();
    let sent = false;
    let failed = false;
    for (const [peer, record] of this.guests) {
      if (record.lastState !== state) {
        if (this.sendState(peer, record, state)) {
          record.lastState = state;
          sent = true;
        } else failed = true;
      }
      // Hinweise, die nicht durchgingen oder auf den ersten Stand warteten (Ticket 69).
      if (!this.sendToasts(peer, record)) failed = true;
    }
    if (sent) this.lastSent = this.now();
    if (failed) this.retry();
  }

  /** Ein Stand liess sich nicht senden: in 250 ms noch einmal, bis die Sitzung ihn annimmt oder endet. */
  private retry(): void {
    if (this.timer) return;
    this.timer = this.deps.clock.schedule(STATE_INTERVAL_MS, () => this.flush());
  }

  /** Der Stand als Text, wie ein Gast ihn bekommt. */
  private stateText(): string {
    return JSON.stringify(guestState(this.deps.workspace.snapshot()));
  }

  /** Schickt den Stand, mit der Quittung, falls eine aussteht; ob die Sitzung ihn angenommen hat. */
  private sendState(peer: string, record: GuestRecord, state: string): boolean {
    const ack = record.ack;
    const text = ack === null ? `{"type":"state","state":${state}}` : `{"type":"state","state":${state},"ack":${ack}}`;
    if (!this.deps.sessions.sendSession(peer, 'host', new TextEncoder().encode(text))) return false;
    if (ack !== null) this.acked(record);
    return true;
  }

  /**
   * Schickt einem Gast eine Nachricht, mit der Quittung für alles, was er bis dahin geschickt hat. Liefert, ob die Sitzung
   * sie angenommen hat.
   */
  private sendTo(peer: string, message: Record<string, unknown>): boolean {
    const record = this.guests.get(peer);
    const ack = record?.ack ?? null;
    const body = ack === null ? message : { ...message, ack };
    if (!this.deps.sessions.sendSession(peer, 'host', new TextEncoder().encode(JSON.stringify(body)))) return false;
    if (record && ack !== null) this.acked(record);
    return true;
  }

  // ---------- Nachrichten eines Gasts (Ticket 67) ----------

  /** Eine Nachricht eines verbundenen Gasts; nur, was in `GUEST_MESSAGES` steht, hat eine Wirkung. */
  private guestMessage(peer: string, bytes: Uint8Array): void {
    const record = this.guests.get(peer);
    if (!record) return;
    const msg = decodeJson(bytes);
    const type = msg?.type;
    if (!msg || typeof type !== 'string' || !GUEST_MESSAGES.includes(type)) return;
    // Jede Nachricht mit Zeit zählt für das schnellste Paket. Eine Eingabe, die zu lange unterwegs war oder keine
    // brauchbare Zeit nennt, beendet die Sitzung, bevor sie wirkt.
    const lateness = validSentAt(msg.t) ? record.transit.observe(msg.t, this.now()) : null;
    if (actsOnTabs(msg) && (lateness === null || lateness > STALE_INPUT_MS)) {
      this.endSession(peer);
      return;
    }
    this.noteAck(peer, record, msg.n);
    switch (type) {
      case 'watch': {
        const tabId = msg.tabId;
        if (tabId !== null && (typeof tabId !== 'string' || tabId.length > 200)) return;
        this.watch(peer, tabId);
        return;
      }
      case 'window':
        if (typeof msg.foreground === 'boolean' && typeof msg.showsHost === 'boolean') {
          this.deps.workspace.guestWindow?.(peer, { foreground: msg.foreground, showsHost: msg.showsHost });
          record.window = { foreground: msg.foreground, showsHost: msg.showsHost };
          this.updateClipboard();
        }
        // Ticket 69: ob sein Fenster sichtbar ist und ob er „Hinweise im Fenster“ an hat.
        if (typeof msg.visible === 'boolean' && typeof msg.notifications === 'boolean') {
          this.deps.workspace.guestToasts?.(peer, { notifications: msg.notifications, visible: msg.visible });
        }
        return;
      case 'input':
      case 'paste':
        this.input(peer, record, msg);
        return;
      case 'cmd':
        // Läuft eine Einfügung über die Zwischenablage, wartet ein Befehl zu den Tabs dahinter (Ticket 68): So gilt die
        // Reihenfolge des Gasts auch für `^V` und die Tasten danach.
        if (record.held && actsOnTabs(msg)) record.held.push(() => this.command(peer, record, msg.command));
        else this.command(peer, record, msg.command);
        return;
      case 'recentDirs':
      case 'closedTabs':
        this.query(peer, type, msg.id);
        return;
      case 'folders':
        this.folders(peer, record, msg.id, msg.path);
        return;
    }
  }

  /** Eine Eingabe war zu alt: Die Sitzung endet, alles Weitere aus ihr verfällt und wird nie bestätigt. */
  private endSession(peer: string): void {
    this.forget(peer);
    this.stopScreen(peer);
    this.deps.sessions.endGuestSession?.(peer, 'stale');
  }

  /** Merkt sich die Nummer einer Nachricht zum Bestätigen: mit der nächsten Nachricht, spätestens nach 1 Sekunde. */
  private noteAck(peer: string, record: GuestRecord, n: unknown): void {
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) return;
    record.ack = Math.max(record.ack ?? 0, n);
    if (record.ackTimer) return;
    record.ackTimer = this.deps.clock.schedule(ACK_DELAY_MS, () => {
      record.ackTimer = null;
      if (this.guests.get(peer) === record && record.ack !== null) this.sendTo(peer, { type: 'ack' });
    });
  }

  private acked(record: GuestRecord): void {
    record.ack = null;
    record.ackTimer?.();
    record.ackTimer = null;
  }

  /**
   * Eine Eingabe in einen Tab des Gasts. Stücke gehen einzeln an den Kern, wie lokale, damit der Claude-Status aus jeder
   * Taste folgt. Eine Eingabe in Teilen gibt die Gastgeber-Seite erst weiter, wenn sie vollständig ist, und bestätigt
   * jeden Teil davor sofort: Erst dann schickt der Gast den nächsten.
   */
  private input(peer: string, record: GuestRecord, msg: Record<string, unknown>): void {
    const ws = this.deps.workspace;
    const tabId = msg.tabId;
    const data = msg.data;
    // Eine Einfügung über die Zwischenablage (Ticket 68) ist ein einziger Text, auch in Teilen.
    const paste = msg.type === 'paste';
    if (!ws.writeToTab || typeof tabId !== 'string') return;
    if (!this.visibleTab(tabId)) {
      // Der Tab ist inzwischen weg: Der Rest einer grossen Eingabe in ihn braucht nicht mehr zu kommen.
      if (msg.part !== undefined) this.refuseParts(peer, record, msg.part);
      return;
    }
    if (!Array.isArray(data) || data.length === 0 || data.length > MAX_INPUT_PIECES) return;
    if (!data.every((piece) => typeof piece === 'string' && piece.length <= MAX_PIECE_CHARS)) return;
    const pieces = data as string[];
    if (msg.part === undefined) {
      if (paste) {
        if (pieces.length === 1) this.pasteText(peer, record, tabId, pieces[0]);
        return;
      }
      for (const piece of pieces) this.write(peer, record, tabId, piece);
      return;
    }
    const part = readPart(msg.part);
    if (!part || pieces.length !== 1) {
      this.refuseParts(peer, record, msg.part);
      return;
    }
    if (part.index === 0) record.parts = { tabId, id: part.id, count: part.count, pieces: [], chars: 0, paste };
    const parts = record.parts;
    // Nur der nächste Teil derselben Eingabe zählt; alles andere verwirft die angefangene.
    const next =
      parts !== null &&
      parts.id === part.id &&
      parts.tabId === tabId &&
      parts.count === part.count &&
      parts.pieces.length === part.index &&
      (parts.paste === true) === paste;
    if (!next || parts.chars + pieces[0].length > MAX_INPUT_CHARS) {
      this.refuseParts(peer, record, msg.part);
      return;
    }
    parts.pieces.push(pieces[0]);
    parts.chars += pieces[0].length;
    if (parts.pieces.length < parts.count) {
      this.sendTo(peer, { type: 'ack' });
      return;
    }
    record.parts = null;
    if (paste) this.pasteText(peer, record, tabId, parts.pieces.join(''));
    else this.write(peer, record, tabId, parts.pieces.join(''));
  }

  /** Eine Eingabe an den Kern; läuft gerade eine Einfügung über die Zwischenablage, danach (Ticket 68). */
  private write(peer: string, record: GuestRecord, tabId: string, data: string): void {
    if (record.held) record.held.push(() => this.deps.workspace.writeToTab?.(tabId, data, peer));
    else this.deps.workspace.writeToTab?.(tabId, data, peer);
  }

  // ---------- Zwischenablage und Ordner (Ticket 68) ----------

  /**
   * Einfügen in PowerShell ohne Bracketed Paste: Der Text kommt in die Zwischenablage dieses Rechners, danach `^V` in den
   * Tab, und PSReadLine fügt ihn als Ganzes ein. Nur vom steuernden Gast, nur Text bis 1 MB; die Zwischenablage ersetzt
   * THub dabei (entschieden, siehe Ticket 68), und was es so hineinlegt, geht nie an einen Gast zurück.
   */
  private pasteText(peer: string, record: GuestRecord, tabId: string, text: string): void {
    const clipboard = this.deps.clipboard;
    if (!clipboard || !clipboardFits(text) || !this.controls(peer)) return;
    const send = () => {
      // Ab jetzt warten weitere Eingaben, bis `^V` hinaus ist.
      record.held = [];
      // Endet die Sitzung inzwischen, verfällt alles, auch `^V` (Eingaben werden nie nachgeschickt).
      const current = () => this.guests.get(peer) === record;
      void clipboard
        .writeText(text)
        .then(
          () => {
            if (current()) this.deps.workspace.writeToTab?.(tabId, '\x16', peer);
          },
          (err: unknown) => console.error('Fernsteuerung: Text liess sich nicht in die Zwischenablage legen:', err),
        )
        .finally(() => {
          // Was inzwischen kam, geht jetzt, in seiner Reihenfolge; eine weitere Einfügung darin hält den Rest wieder an.
          const waiting = current() ? (record.held ?? []) : [];
          record.held = undefined;
          // `held` setzt erst eine weitere Einfügung unter den Wartenden wieder.
          const holding = (): (() => void)[] | undefined => record.held;
          while (waiting.length > 0 && !holding()) waiting.shift()!();
          holding()?.push(...waiting);
        });
    };
    if (record.held) record.held.push(send);
    else send();
  }

  /** Ob dieser Gast steuert. */
  private controls(peer: string): boolean {
    const controller = this.deps.workspace.controller?.();
    return controller?.side === 'guest' && controller.guestId === peer;
  }

  /**
   * Beobachtet die Zwischenablage für den steuernden Gast, solange er diesen Rechner im Vordergrund zeigt, und hört sonst
   * sofort auf. Jedes neue Beobachten beginnt beim jetzigen Inhalt: Was vorher darin stand, bekommt er nie.
   */
  private updateClipboard(): void {
    const controller = this.deps.workspace.controller?.();
    const peer = controller?.side === 'guest' ? controller.guestId : null;
    const window = peer !== null ? this.guests.get(peer)?.window : undefined;
    const wanted = peer !== null && window?.foreground === true && window.showsHost ? peer : null;
    if (wanted === this.clipboardPeer) return;
    this.stopClipboard?.();
    this.stopClipboard = null;
    this.clipboardPeer = wanted;
    if (wanted === null || !this.deps.clipboard) return;
    this.stopClipboard = this.deps.clipboard.watch((text) => {
      if (this.clipboardPeer !== wanted || !clipboardFits(text)) return;
      this.sendTo(wanted, { type: 'clipboard', text });
    });
  }

  /** Unterordner zu einem angefangenen Pfad, nur für den steuernden Gast; ohne Steuerung keine Vorschläge. */
  private folders(peer: string, record: GuestRecord, id: unknown, input: unknown): void {
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    const reply = (result: FolderSuggestions) => {
      if (this.guests.get(peer) === record) this.sendTo(peer, { type: 'reply', id, ...result });
    };
    const folders = this.deps.folders;
    if (!folders || typeof input !== 'string' || input.length > MAX_FOLDER_INPUT || !this.controls(peer)) {
      reply({ folders: [], exists: null });
      return;
    }
    void folders.suggest(input).then(reply, () => reply({ folders: [], exists: null }));
  }

  /**
   * Ein Teil einer grossen Eingabe passt nicht (zu gross, aus der Reihe, Tab nicht mehr da): Die angefangene Eingabe
   * verfällt, und der Gast erfährt es sofort, damit er den Rest gar nicht erst schickt.
   */
  private refuseParts(peer: string, record: GuestRecord, raw: unknown): void {
    record.parts = null;
    const id = (raw as { id?: unknown } | null)?.id;
    this.sendTo(peer, { type: 'refused', ...(typeof id === 'number' && Number.isSafeInteger(id) ? { part: id } : {}) });
  }

  /** Ein Befehl aus der Aufzählung (`GUEST_COMMANDS`); einer, der die Steuerung braucht, nur vom steuernden Gast. */
  private command(peer: string, record: GuestRecord, raw: unknown): void {
    const ws = this.deps.workspace;
    if (!hasCommands(ws)) return;
    const state = guestState(ws.snapshot());
    const closed = ws.closedTabs?.().map((t) => t.id) ?? [];
    const command = readGuestCommand(raw, guestTargets(state, closed, this.toastIds(record)));
    if (!command) return;
    if (command.control) {
      const controller = ws.controller?.();
      if (controller?.side !== 'guest' || controller.guestId !== peer) return;
    }
    command.run(ws, peer);
  }

  /** Zuletzt benutzte Ordner oder geschlossene Tabs; geht ohne Steuerung. */
  private query(peer: string, type: 'recentDirs' | 'closedTabs', id: unknown): void {
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    const ws = this.deps.workspace;
    if (type === 'recentDirs') {
      const recentDirs = (ws.recentDirs?.() ?? []).map(({ path, name }) => ({ path, name }));
      this.sendTo(peer, { type: 'reply', id, recentDirs });
      return;
    }
    const closedTabs = (ws.closedTabs?.() ?? []).map((tab) => ({
      id: tab.id,
      name: tab.name,
      kind: tab.kind,
      shellName: tab.shellName,
      cwd: tab.cwd,
      closedAt: tab.closedAt,
      ...(tab.groupName !== undefined ? { groupName: tab.groupName } : {}),
    }));
    this.sendTo(peer, { type: 'reply', id, closedTabs });
  }

  /** Ob ein Gast diesen Tab bekommt: offen, nie der Aufgaben-Tab. */
  private visibleTab(tabId: string): boolean {
    const tab = this.deps.workspace.snapshot().tabs.find((t) => t.id === tabId);
    return tab !== undefined && !tab.special;
  }

  // ---------- Terminals (Ticket 66) ----------

  /** Der Gast zeigt diesen Tab (`null`: keinen): Jede Meldung ergibt ein neues Bild, auch für denselben Tab. */
  private watch(peer: string, tabId: string | null): void {
    this.stopScreen(peer);
    if (tabId === null || !this.deps.mirrors || !this.watchable(tabId)) return;
    const screen: Screen = {
      tabId,
      stopWatch: () => undefined,
      stopItems: null,
      mirror: null,
      attempt: 0,
      failures: 0,
      live: false,
      pending: [],
      pendingChars: 0,
      timer: null,
      lastSent: Number.NEGATIVE_INFINITY,
    };
    this.screens.set(peer, screen);
    const stop = this.deps.mirrors.watch(tabId, (mirror) => this.attach(peer, screen, mirror));
    if (this.screens.get(peer) === screen) screen.stopWatch = stop;
    else stop();
  }

  /** Ob ein Gast diesen Tab zu sehen bekommt: einen offenen, nie den Aufgaben-Tab. */
  private watchable(tabId: string): boolean {
    return this.visibleTab(tabId);
  }

  /** Der Spiegel des gezeigten Tabs ist da, neu (nach einem Überlauf) oder weg: neues Bild bzw. „kein Bild“. */
  private attach(peer: string, screen: Screen, mirror: TabMirror | null): void {
    if (this.screens.get(peer) !== screen) return;
    screen.stopItems?.();
    screen.stopItems = null;
    screen.timer?.();
    screen.timer = null;
    screen.pending = [];
    screen.pendingChars = 0;
    screen.live = false;
    screen.mirror = mirror;
    const attempt = ++screen.attempt;
    if (!mirror) {
      // Der Tab ist geschlossen: Der Gast zeigt bald einen anderen. Sonst hat er (noch) kein Bild.
      if (!this.watchable(screen.tabId)) {
        this.stopScreen(peer);
        return;
      }
      if (!this.sendScreen(peer, { type: 'image', tabId: screen.tabId, image: null })) this.retryImage(peer, screen);
      return;
    }
    screen.stopItems = mirror.onScreen({
      item: (item) => {
        if (screen.attempt === attempt) this.queueItem(peer, screen, item);
      },
    });
    // Der Rückruf kommt mitten in der Verarbeitung: Alles danach Verarbeitete gehört nicht mehr ins Bild.
    const scrollback = IMAGE_SCROLLBACK_STEPS[Math.min(screen.failures, IMAGE_SCROLLBACK_STEPS.length - 1)];
    mirror.requestImage((image: TerminalImage) => {
      if (this.screens.get(peer) !== screen || screen.attempt !== attempt) return;
      if (this.sendScreen(peer, { type: 'image', tabId: screen.tabId, image })) {
        screen.live = true;
        screen.failures = 0;
      } else {
        this.retryImage(peer, screen);
      }
    }, scrollback);
  }

  /**
   * Nach 250 ms ein neues Bild, bis die Sitzung es annimmt oder endet.
   * @param imageFailed das Bild selbst ging nicht durch: Das nächste hat weniger Scrollback. Nach einem Stück Ausgabe, das
   *   nicht durchging, nicht; das Bild ist dann nicht zu gross.
   */
  private retryImage(peer: string, screen: Screen, imageFailed = true): void {
    if (imageFailed) screen.failures++;
    screen.timer?.();
    screen.timer = this.deps.clock.schedule(SCREEN_INTERVAL_MS, () => {
      screen.timer = null;
      this.attach(peer, screen, screen.mirror);
    });
  }

  private queueItem(peer: string, screen: Screen, item: ScreenItem): void {
    if (!screen.live) return;
    screen.pending.push(item);
    if (!isResize(item)) screen.pendingChars += item.data.length;
    if (screen.pendingChars > SCREEN_BACKLOG_CHARS) {
      this.attach(peer, screen, screen.mirror);
      return;
    }
    if (screen.timer) return;
    const delay = Math.max(0, screen.lastSent + SCREEN_INTERVAL_MS - this.now());
    screen.timer = this.deps.clock.schedule(delay, () => this.flushScreen(peer, screen));
  }

  private flushScreen(peer: string, screen: Screen): void {
    screen.timer = null;
    if (this.screens.get(peer) !== screen || screen.pending.length === 0) return;
    const items = screen.pending;
    screen.pending = [];
    screen.pendingChars = 0;
    if (this.sendScreen(peer, { type: 'stream', tabId: screen.tabId, items })) {
      screen.lastSent = this.now();
      return;
    }
    // Ohne diese Stücke passte, was der Gast zeigt, nicht mehr: neues Bild, so gross wie sonst.
    this.retryImage(peer, screen, false);
  }

  private sendScreen(peer: string, message: Record<string, unknown>): boolean {
    return this.sendTo(peer, message);
  }

  private stopScreen(peer: string): void {
    const screen = this.screens.get(peer);
    if (!screen) return;
    this.screens.delete(peer);
    screen.stopWatch();
    screen.stopItems?.();
    screen.timer?.();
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
    // Ob und warum der Rechner wach gehalten wird (Ticket 70).
    case 'keepAwake':
      return true;
    case 'groupCreated':
    // Hinweise gehen als eigene Nachricht (Ticket 69), eine erfasste Aufgabe als Ereignis an den steuernden Gast.
    case 'toasts':
    case 'guestTaskCaptured':
    case 'tasks':
    case 'showTask':
    case 'taskCaptured':
    case 'output':
    case 'exit':
    case 'notice':
    case 'restoreHistory':
    case 'restart':
    case 'mirror':
    case 'requestHistory':
    case 'askClose':
    case 'resize':
      return false;
  }
}

/**
 * Ob eine Nachricht etwas an den Tabs ändern kann und deshalb nie zu alt sein darf: Eingaben und Befehle ausser der Grösse
 * der eigenen Ansicht und, seit Ticket 69, ausser Wegklicken und Anhalten eines Hinweises; auch übernehmen.
 */
function actsOnTabs(msg: Record<string, unknown>): boolean {
  if (msg.type === 'input' || msg.type === 'paste') return true;
  if (msg.type !== 'cmd') return false;
  const command = msg.command;
  const type = typeof command === 'object' && command !== null ? (command as Record<string, unknown>).type : undefined;
  // Wegklicken und Anhalten eines Hinweises (Ticket 69) ändern weder Tabs noch Terminals; Öffnen zeigt einen Tab und zählt.
  return type !== 'viewReady' && type !== 'resizeTab' && type !== 'dismissToast' && type !== 'holdToast';
}

/** Ein Teil einer grossen Eingabe: Kennung, Stelle, Zahl der Teile; `null`, wenn etwas nicht passt. */
function readPart(raw: unknown): { id: number; index: number; count: number } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, index, count } = raw as Record<string, unknown>;
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) return null;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 2 || count > MAX_INPUT_PARTS) return null;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count) return null;
  return { id, index, count };
}

/** Ob der Kern alle Befehle hat, die ein Gast geben darf; ein Kern nur zum Ansehen hat sie nicht. */
function hasCommands(ws: HostWorkspace): ws is HostWorkspace & GuestCommandWorkspace {
  return typeof ws.createTab === 'function' && typeof ws.takeControl === 'function';
}
