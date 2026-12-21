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
// - Sparsam übertragen (Ticket 71): Was an einen Gast geht, sammelt ein Postfach je Gast und schickt es zusammen in einem
//   Paket (machines.ts packt und komprimiert es):
//   - Ausgabe höchstens alle 250 ms, in der Sparstufe jede Sekunde, auch nach einer Ruhepause: Das erste Stück wartet.
//     Nur die erste Ausgabe nach einer Eingabe des Gasts in den gezeigten Tab geht sofort (Echo); Mausbewegungen ohne
//     Taste zählen dafür nicht.
//   - Stand, Hinweise und Quittungen fahren mit der Ausgabe mit. Ohne Ausgabe gehen Stand und Hinweise höchstens alle
//     250 ms, eine Quittung spätestens nach 1 Sekunde. Ereignisse, Antworten, Zwischenablage und Bilder gehen sofort und
//     nehmen mit, was wartet.
//   - Rückstau: Der Gast bestätigt die Nummer der Ausgabe, die er verarbeitet hat (`seen`). Sind mehr als 256 KB Ausgabe
//     unbestätigt, verwirft die Gastgeber-Seite die aufgelaufene und schickt ein neues Bild, sobald der Gast alles
//     Gesendete bestätigt hat. Ab 1 MiB im Sendepuffer (`bufferedAmount`) geht keine Ausgabe mehr, nur Stand, Hinweise,
//     Quittungen und Ereignisse; sie gehen vor und gehen nie verloren. Die Shell läuft dabei ungebremst weiter.

import { MAX_FOLDER_INPUT, type FolderSuggestions } from '../../shared/folderInput';
import { clipboardFits, isMouseMove, MAX_INPUT_PIECES } from '../../shared/remoteInput';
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
/** Ticket 71: in der Sparstufe höchstens so oft, ausser dem Echo nach einer Eingabe. */
export const SPARING_SCREEN_INTERVAL_MS = 1000;
/**
 * Sammelt sich für einen Gast mehr Ausgabe an, als in eine Nachricht passen soll, verwirft die Gastgeber-Seite sie und
 * schickt stattdessen ein neues Bild. Als JSON wird jedes Steuerzeichen sechs Zeichen lang; so bleibt eine Nachricht unter
 * den 4 MiB eines Pakets.
 */
export const SCREEN_BACKLOG_CHARS = 512 * 1024;
/**
 * Ticket 71: Sind mehr als so viele Zeichen Ausgabe beim Gast unbestätigt, verwirft die Gastgeber-Seite die aufgelaufene
 * und schickt ein neues Bild, sobald er alles Gesendete bestätigt hat. Der Sendepuffer allein genügt nicht: Er zeigt nur,
 * was Electron noch nicht ans Netz gegeben hat, nicht den Weg bis Cloudflare und schon gar nicht eine langsame Leitung des
 * Gasts.
 */
export const UNCONFIRMED_LIMIT_CHARS = 256 * 1024;
/** Ticket 71: Ab so viel im Sendepuffer (`bufferedAmount`) geht keine Ausgabe mehr; ab 8 MiB gibt der Port auf. */
export const OUTPUT_HOLD_BYTES = 1024 * 1024;
/**
 * Ticket 71, Nacharbeit nach dem Review: Nur Ausgabe, die so bald nach einer Eingabe kommt, gilt als ihr Echo und geht
 * sofort. Gemessen kommt es nach 3 bis 4 ms (Claude) bzw. im 95. Perzentil nach 54 ms (PowerShell, Ticket 59); eine
 * Taste ohne Echo (Passwort, übergangene Taste) lässt so nicht Minuten später fremde Ausgabe sofort hinaus.
 */
export const ECHO_WINDOW_MS = 500;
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
 * Seit Ticket 71:
 * - `seen`: die Nummer der Ausgabe des gezeigten Tabs, die er zuletzt verarbeitet hat (Rückstau); ohne Steuerung, ohne
 *   Quittung.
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
  // Ticket 71
  'seen',
];

/** Höchstens so lang ist ein Stück einer Nachricht `input`; wie viele es höchstens sind, sagt `MAX_INPUT_PIECES`. */
const MAX_PIECE_CHARS = 64 * 1024;

/** Eine Nachricht an die Gegenseite einer Sitzung: als Objekt oder schon als JSON in UTF-8. */
export type SessionMessage = Uint8Array | Record<string, unknown>;

/** Was die Gastgeber-Seite von den Sitzungen braucht (machines.ts). */
export interface SessionHub {
  subscribeSessions(listener: SessionListener): () => void;
  /** Schickt eine oder (Ticket 71) mehrere Nachrichten in einem Paket; `false`, wenn die Sitzung es nicht annimmt. */
  sendSession(peerId: string, role: SessionRole, message: SessionMessage | readonly SessionMessage[]): boolean;
  /** Beendet die Sitzung eines Gasts mit diesem Grund (Ticket 67: eine Eingabe war zu alt). */
  endGuestSession?(peerId: string, reason: string): void;
  /** Ticket 71: Was Electron noch nicht ans Netz gegeben hat (`bufferedAmount`); ohne Angabe 0. */
  backlog?(): number;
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
  /** Ticket 71: Ob die Sparstufe gilt (ab 70 % des Tageslimits); dann geht Ausgabe höchstens jede Sekunde. */
  sparing?(): boolean;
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
  /** Ticket 71: Seit wann eine Quittung aussteht (Uhr für Dauern); sie geht spätestens 1 Sekunde danach. */
  ackSince: number | null;
  /** Ticket 71: Die Quittung soll sofort gehen (ein Teil einer grossen Eingabe; erst danach kommt der nächste). */
  ackNow: boolean;
  // ---------- Postfach (Ticket 71) ----------
  /** Ereignisse, Antworten, Zwischenablage und Abweisungen in ihrer Reihenfolge; sie gehen sofort. */
  queue: Record<string, unknown>[];
  /** Der Stand hat sich vielleicht geändert. */
  stateDirty: boolean;
  /** Seine Hinweise haben sich geändert. */
  toastsDirty: boolean;
  /** Wann zuletzt ein Stand oder Hinweise an ihn gingen (Uhr für Dauern): höchstens alle 250 ms. */
  stateSentAt: number;
  /** Ein Paket liess sich nicht senden: neuer Versuch zu dieser Zeit, mit allem, was wartet. */
  retryAt: number | null;
  /** Der geplante Versand und seine Zeit. */
  timer: CancelTimer | null;
  timerAt: number;
  /** Ein Versand läuft gerade; was dabei fällig wird, geht gleich danach. */
  flushing: boolean;
  again: boolean;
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
  /** Ein neues Bild nach einem Fehlschlag kommt nach 250 ms. */
  retryTimer: CancelTimer | null;
  // ---------- Ticket 71 ----------
  /** Ein Bild wartet auf den Versand (`null`: „kein Bild“); `undefined` keines. */
  image: TerminalImage | null | undefined;
  /** Seit wann Ausgabe wartet (Uhr für Dauern). */
  pendingSince: number;
  /** Wann zuletzt Ausgabe oder ein Bild an ihn ging. */
  lastOutputSent: number;
  /** Der Gast hat in diesen Tab getippt: Die nächste Ausgabe geht sofort (Echo), wenn sie bis `ECHO_WINDOW_MS` danach kommt. */
  echo: boolean;
  /** Wann (Uhr für Dauern). */
  echoAt: number;
  /** Die Ausgabe nach einer Eingabe wartet: Sie geht sofort. */
  echoNow: boolean;
  /** Gesendet und vom Gast noch nicht bestätigt: letzte Nummer und Zeichen je Nachricht. */
  unconfirmed: { seq: number; chars: number; image: boolean }[];
  /** Die höchste Nummer, die der Gast bestätigt hat, und die höchste gesendete. */
  confirmedSeq: number;
  sentSeq: number;
  /** Rückstau: Ausgabe wird verworfen, bis der Gast alles Gesendete bestätigt hat; dann kommt ein neues Bild. */
  stalled: boolean;
}

export class HostSide {
  /** Die verbundenen Gäste. */
  private readonly guests = new Map<string, GuestRecord>();
  /** Was jeder Gast gerade zeigt (Ticket 66). */
  private readonly screens = new Map<string, Screen>();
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
      ackSince: null,
      ackNow: false,
      queue: [],
      // Der erste Stand geht sofort, mit den Hinweisen, die schon stehen (nach dem Stand: So kennt der Gast ihre Tabs).
      stateDirty: true,
      toastsDirty: true,
      stateSentAt: Number.NEGATIVE_INFINITY,
      retryAt: null,
      timer: null,
      timerAt: Number.POSITIVE_INFINITY,
      flushing: false,
      again: false,
      parts: null,
      toasts: { list: [], at: this.now() },
      sentToasts: '[]',
    };
    this.guests.set(peer, record);
    this.deps.workspace.connectGuest?.({ id: peer, name: record.name }, (event) => this.kernelEvent(peer, event));
    this.plan(peer, record);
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
    record.timer?.();
    record.timer = null;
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
    // Der Stand geht im selben Paket davor (flushGuest), sofort.
    if (event.type === 'askClose') {
      this.post(peer, { type: 'event', event: { type: 'askClose', tabIds: event.tabIds, busy: event.busy } }, true);
    } else if (event.type === 'groupCreated') {
      this.post(peer, { type: 'event', event: { type: 'groupCreated', groupId: event.groupId } }, true);
    }
  }

  // ---------- Hinweise (Ticket 69) ----------

  /**
   * Die Hinweise dieses Gasts haben sich geändert (der Kern meldet nur dann), oder Claude hat eine Aufgabe erfasst, während
   * er steuert. Wartet Ausgabe für ihn, fahren die Hinweise mit ihr mit (Ticket 71); sonst gehen sie sofort wie in Ticket
   * 69, immer nach dem ersten Stand. Die Kurzmeldung geht sofort.
   */
  private toastEvent(peer: string, event: Extract<WorkspaceEvent, { type: 'toasts' | 'guestTaskCaptured' }>): void {
    const record = this.guests.get(peer);
    if (!record) return;
    if (event.type === 'guestTaskCaptured') {
      if (typeof event.title !== 'string') return;
      // Der neue Stand geht im selben Paket davor: Der Gast zeigt sie nur, wenn er laut seinem Stand steuert.
      this.post(peer, { type: 'event', event: { type: 'captured', title: event.title } }, true);
      return;
    }
    record.toasts = { list: event.toasts, at: this.now() };
    record.toastsDirty = true;
    // Wie der Stand nie mitten im Ereignis des Kerns: Was der Kern im selben Zug noch ändert, geht im selben Paket.
    this.plan(peer, record, false);
  }

  /**
   * Die Hinweise des Gasts, wenn sie anders sind als die, die er hat; sonst `null`. Ein laufender Countdown geht mit der
   * Restzeit beim Senden; verglichen wird ohne sie, weil sie ohnehin bei jedem Senden anders ist.
   */
  private toastsMessage(record: GuestRecord): { message: Record<string, unknown>; key: string } | null {
    const key = JSON.stringify(toastsForGuest(record.toasts.list));
    if (key === record.sentToasts) return null;
    return { message: { type: 'toasts', toasts: toastsForGuest(record.toasts.list, this.now() - record.toasts.at) }, key };
  }

  /** Die Kennungen der Hinweise, die der Gast bekommt: nur zu ihnen darf er etwas schicken. Der Kern prüft es noch einmal. */
  private toastIds(record: GuestRecord): string[] {
    return record.toasts.list.map((t) => t.id);
  }

  /**
   * Der Stand kann sich geändert haben: Versand planen, frühestens 250 ms nach dem letzten an diesen Gast. Auch sofort nie
   * mitten im Ereignis des Kerns, sondern über den Zeitgeber, wenn der Kern damit fertig ist.
   */
  private changed(): void {
    for (const [peer, record] of this.guests) {
      record.stateDirty = true;
      this.plan(peer, record, false);
    }
  }

  /** Der Stand als Text, wie ein Gast ihn bekommt. */
  private stateText(): string {
    return JSON.stringify(guestState(this.deps.workspace.snapshot()));
  }

  // ---------- Postfach je Gast (Ticket 71) ----------

  /**
   * Eine Nachricht an den Gast, die sofort geht (Ereignis, Antwort, Zwischenablage, Abweisung), zusammen mit allem, was
   * gerade wartet. Mit `state` geht ein geänderter Stand im selben Paket davor, damit der Gast die Tabs und Gruppen schon
   * kennt, die sie nennt.
   */
  private post(peer: string, message: Record<string, unknown>, state = false): void {
    const record = this.guests.get(peer);
    if (!record) return;
    record.queue.push(message);
    if (state) record.stateDirty = true;
    this.plan(peer, record);
  }

  /**
   * Plant den nächsten Versand an diesen Gast: zur frühesten Zeit, zu der etwas fällig wird. Ist es schon fällig, geht es
   * gleich (`now`), sonst über den Zeitgeber ohne Wartezeit.
   */
  private plan(peer: string, record: GuestRecord, now = true): void {
    if (this.guests.get(peer) !== record) return;
    let due = Number.POSITIVE_INFINITY;
    const at = this.now();
    if (record.retryAt !== null && at < record.retryAt) {
      // Nach einem Fehlschlag erst zum neuen Versuch, mit allem, was bis dahin dazukommt.
      due = record.retryAt;
    } else {
      if (record.queue.length > 0 || record.ackNow || record.retryAt !== null) due = at;
      if (record.stateDirty) due = Math.min(due, Math.max(at, record.stateSentAt + STATE_INTERVAL_MS));
      if (record.ackSince !== null) due = Math.min(due, record.ackSince + ACK_DELAY_MS);
      const screen = this.screens.get(peer);
      const screenDue = screen ? this.screenDue(screen, at) : Number.POSITIVE_INFINITY;
      // Hinweise fahren mit wartender Ausgabe mit, sonst gehen sie sofort.
      if (record.toastsDirty) due = Math.min(due, screen && this.outputWaits(screen) ? screenDue : at);
      due = Math.min(due, screenDue);
    }
    if (due === Number.POSITIVE_INFINITY) {
      record.timer?.();
      record.timer = null;
      return;
    }
    if (due <= at && now) {
      // Läuft gerade ein Versand an ihn, geht es gleich danach.
      if (record.flushing) record.again = true;
      else this.flushGuest(peer, record);
      return;
    }
    if (record.timer && record.timerAt <= due) return;
    record.timer?.();
    record.timerAt = due;
    record.timer = this.deps.clock.schedule(Math.max(0, due - at), () => {
      record.timer = null;
      this.flushGuest(peer, record);
    });
  }

  /**
   * Schickt, was fällig ist, und nimmt alles mit, was sonst wartet: Stand, Hinweise, Ereignisse, Ausgabe bzw. Bild und die
   * Quittung, in dieser Reihenfolge, in einem Paket. Ist nichts fällig (etwa ein Kern-Ereignis ohne Änderung für den Gast),
   * geht nichts, auch keine Ausgabe vor ihrer Zeit.
   */
  private flushGuest(peer: string, record: GuestRecord): void {
    if (this.guests.get(peer) !== record || record.flushing) return;
    record.timer?.();
    record.timer = null;
    record.flushing = true;
    try {
      this.sendDue(peer, record);
    } finally {
      record.flushing = false;
    }
    // Was dabei fällig wurde (etwa ein Bild nach einem Rückstau), geht gleich; sonst zur nächsten Zeit.
    const again = record.again;
    record.again = false;
    this.plan(peer, record, again);
  }

  private sendDue(peer: string, record: GuestRecord): void {
    const now = this.now();
    if (record.retryAt !== null && now < record.retryAt) return;
    // Stand und Hinweise, wenn sie sich für diesen Gast geändert haben.
    let state: string | null = null;
    let toasts: { message: Record<string, unknown>; key: string } | null = null;
    if (record.stateDirty) {
      const text = this.stateText();
      if (text !== record.lastState) state = text;
      else record.stateDirty = false;
    }
    // Hinweise nur nach dem ersten Stand oder mit ihm (Ticket 69).
    if ((record.toastsDirty || state !== null) && (state !== null || record.lastState !== null)) {
      toasts = this.toastsMessage(record);
    }
    if (toasts === null) record.toastsDirty = false;
    const screen = this.screens.get(peer) ?? null;
    const outputWaits = screen !== null && this.outputWaits(screen);
    const output = screen ? this.screenMessage(peer, screen, now) : null;
    const due =
      record.queue.length > 0 ||
      record.ackNow ||
      record.retryAt !== null ||
      (state !== null && now >= record.stateSentAt + STATE_INTERVAL_MS) ||
      (toasts !== null && record.toastsDirty && !outputWaits) ||
      (record.ackSince !== null && now >= record.ackSince + ACK_DELAY_MS) ||
      output?.due === true;
    if (!due) return;
    const messages: SessionMessage[] = [];
    if (state !== null) messages.push(new TextEncoder().encode(`{"type":"state","state":${state}}`));
    if (toasts) messages.push(toasts.message);
    messages.push(...record.queue);
    const ack = record.ack;
    if (ack !== null) messages.push({ type: 'ack', ack });
    // Jede Nachricht als JSON in UTF-8; eine einzelne geht wie bisher allein, mehrere als Liste in einem Paket.
    const sent = (list: SessionMessage[]) => {
      if (list.length === 0) return true;
      const encoded = list.map((m) => (m instanceof Uint8Array ? m : new TextEncoder().encode(JSON.stringify(m))));
      return this.deps.sessions.sendSession(peer, 'host', encoded.length === 1 ? encoded[0] : encoded);
    };
    let ok: boolean;
    if (output && screen) {
      if (sent([...messages, output.message])) {
        this.outputSent(screen, output, now);
        ok = true;
      } else {
        // Ohne die Ausgabe passte es vielleicht; ein neues Bild kommt nach 250 ms, nach einem Bild kleiner.
        ok = sent(messages);
        screen.live = false;
        screen.image = undefined;
        screen.pending = [];
        screen.pendingChars = 0;
        screen.echoNow = false;
        this.retryImage(peer, screen, output.kind === 'image');
      }
    } else {
      ok = sent(messages);
    }
    if (ok) {
      if (state !== null) {
        // Der erste Stand einer Sitzung zählt für den Abstand nicht (wie seit Ticket 65): Eine Änderung gleich danach
        // geht sofort.
        if (record.lastState !== null) record.stateSentAt = now;
        record.lastState = state;
      }
      if (toasts) record.sentToasts = toasts.key;
      record.stateDirty = false;
      record.toastsDirty = false;
      record.queue = [];
      record.ackNow = false;
      if (ack !== null) {
        record.ack = null;
        record.ackSince = null;
      }
      record.retryAt = null;
    } else {
      // Die Sitzung nimmt nichts an: in 250 ms noch einmal, mit allem, bis sie es annimmt oder endet.
      record.retryAt = now + STATE_INTERVAL_MS;
    }
  }

  /**
   * Was vom gezeigten Tab mitgehen kann: ein wartendes Bild oder die aufgelaufene Ausgabe, und ob sie fällig ist. Sind
   * mehr als 256 KB Ausgabe unbestätigt, verwirft sie die aufgelaufene; ein neues Bild kommt, sobald der Gast alles
   * Gesendete bestätigt hat. Ab 1 MiB im Sendepuffer geht keine Ausgabe.
   */
  private screenMessage(
    peer: string,
    screen: Screen,
    now: number,
  ): { message: Record<string, unknown>; due: boolean; kind: 'image' | 'stream' } | null {
    if (screen.image !== undefined) {
      if (screen.image !== null && !this.outputAllowed()) return null;
      return { message: { type: 'image', tabId: screen.tabId, image: screen.image }, due: true, kind: 'image' };
    }
    if (!screen.live || screen.stalled || screen.pending.length === 0 || !this.outputAllowed()) return null;
    if (unconfirmedOutput(screen) > UNCONFIRMED_LIMIT_CHARS) {
      this.stall(peer, screen);
      return null;
    }
    const interval = this.screenInterval();
    const due = screen.echoNow || now >= Math.max(screen.pendingSince + interval, screen.lastOutputSent + interval);
    return { message: { type: 'stream', tabId: screen.tabId, items: screen.pending }, due, kind: 'stream' };
  }

  /** Ausgabe bzw. Bild ist beim Gast unterwegs: merken, was er bestätigen soll. */
  private outputSent(screen: Screen, output: { message: Record<string, unknown>; kind: 'image' | 'stream' }, now: number): void {
    screen.lastOutputSent = now;
    screen.failures = 0;
    if (output.kind === 'image') {
      const image = screen.image;
      screen.image = undefined;
      if (!image) return;
      screen.unconfirmed.push({ seq: image.seq, chars: image.data.length, image: true });
      screen.sentSeq = Math.max(screen.sentSeq, image.seq);
      return;
    }
    const items = screen.pending;
    screen.unconfirmed.push({ seq: items[items.length - 1].seq, chars: screen.pendingChars, image: false });
    screen.sentSeq = items[items.length - 1].seq;
    screen.pending = [];
    screen.pendingChars = 0;
    screen.echoNow = false;
  }

  /** Wann vom gezeigten Tab etwas fällig wird. */
  private screenDue(screen: Screen, now: number): number {
    if (screen.image !== undefined) return screen.image === null || this.outputAllowed() ? now : now + SCREEN_INTERVAL_MS;
    if (!screen.live || screen.stalled || screen.pending.length === 0) return Number.POSITIVE_INFINITY;
    // Voller Sendepuffer: Es gibt kein Ereignis, wenn er sich leert; nachsehen.
    if (!this.outputAllowed()) return now + SCREEN_INTERVAL_MS;
    if (screen.echoNow) return now;
    const interval = this.screenInterval();
    return Math.max(screen.pendingSince + interval, screen.lastOutputSent + interval);
  }

  /** Ob Ausgabe des gezeigten Tabs auf ihren Versand wartet (dann fahren Hinweise mit ihr mit). */
  private outputWaits(screen: Screen): boolean {
    return screen.live && !screen.stalled && screen.pending.length > 0 && this.outputAllowed();
  }

  /** Abstand der Ausgabe: 250 ms, in der Sparstufe 1 Sekunde. */
  private screenInterval(): number {
    return this.deps.sparing?.() ? SPARING_SCREEN_INTERVAL_MS : SCREEN_INTERVAL_MS;
  }

  /** Ob Ausgabe gehen darf: unter 1 MiB im Sendepuffer. */
  private outputAllowed(): boolean {
    return (this.deps.sessions.backlog?.() ?? 0) < OUTPUT_HOLD_BYTES;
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
      case 'seen':
        this.seen(peer, msg.tabId, msg.seq);
        return;
    }
  }

  // ---------- Rückstau (Ticket 71) ----------

  /**
   * Der Gast hat die Ausgabe des gezeigten Tabs bis zu dieser Nummer verarbeitet. Wartet die Gastgeber-Seite wegen
   * Rückstau und ist jetzt alles Gesendete bestätigt, kommt ein neues Bild.
   */
  private seen(peer: string, tabId: unknown, seq: unknown): void {
    const screen = this.screens.get(peer);
    if (!screen || screen.tabId !== tabId || typeof seq !== 'number' || !Number.isSafeInteger(seq)) return;
    if (seq > screen.confirmedSeq) screen.confirmedSeq = seq;
    screen.unconfirmed = screen.unconfirmed.filter((u) => u.seq > screen.confirmedSeq);
    if (screen.stalled && screen.confirmedSeq >= screen.sentSeq) this.attach(peer, screen, screen.mirror);
  }

  /**
   * Zu viel Ausgabe ist beim Gast unbestätigt: Die aufgelaufene verfällt, weitere nimmt die Gastgeber-Seite nicht mehr an,
   * bis der Gast alles Gesendete bestätigt hat; dann bekommt er ein neues Bild. Die Shell läuft dabei ungebremst weiter.
   */
  private stall(peer: string, screen: Screen): void {
    screen.stalled = true;
    screen.pending = [];
    screen.pendingChars = 0;
    screen.echoNow = false;
    if (screen.confirmedSeq >= screen.sentSeq) this.attach(peer, screen, screen.mirror);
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
    if (record.ackSince === null) record.ackSince = this.now();
    this.plan(peer, record);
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
    // Ticket 71: Die erste Ausgabe danach geht sofort (Echo); Mausbewegungen ohne Taste zählen dafür nicht.
    const screen = this.screens.get(peer);
    if (screen && screen.tabId === tabId && !pieces.every((piece) => isMouseMove(piece))) {
      screen.echo = true;
      screen.echoAt = this.now();
    }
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
      // Erst mit der Quittung schickt der Gast den nächsten Teil: sofort.
      record.ackNow = true;
      this.plan(peer, record);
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
      this.post(wanted, { type: 'clipboard', text });
    });
  }

  /** Unterordner zu einem angefangenen Pfad, nur für den steuernden Gast; ohne Steuerung keine Vorschläge. */
  private folders(peer: string, record: GuestRecord, id: unknown, input: unknown): void {
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    const reply = (result: FolderSuggestions) => {
      if (this.guests.get(peer) === record) this.post(peer, { type: 'reply', id, ...result });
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
    this.post(peer, { type: 'refused', ...(typeof id === 'number' && Number.isSafeInteger(id) ? { part: id } : {}) });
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
      this.post(peer, { type: 'reply', id, recentDirs });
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
    this.post(peer, { type: 'reply', id, closedTabs });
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
      retryTimer: null,
      image: undefined,
      pendingSince: 0,
      lastOutputSent: Number.NEGATIVE_INFINITY,
      echo: false,
      echoAt: 0,
      echoNow: false,
      unconfirmed: [],
      confirmedSeq: 0,
      sentSeq: 0,
      stalled: false,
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

  /**
   * Der Spiegel des gezeigten Tabs ist da, neu (nach einem Überlauf oder Rückstau) oder weg: neues Bild bzw. „kein Bild“.
   * Was bisher aufgelaufen und unbestätigt war, zählt nicht mehr; das Bild geht mit dem nächsten Paket, sofort.
   */
  private attach(peer: string, screen: Screen, mirror: TabMirror | null): void {
    if (this.screens.get(peer) !== screen) return;
    screen.stopItems?.();
    screen.stopItems = null;
    screen.retryTimer?.();
    screen.retryTimer = null;
    screen.pending = [];
    screen.pendingChars = 0;
    screen.live = false;
    screen.image = undefined;
    screen.echo = false;
    screen.echoNow = false;
    screen.stalled = false;
    // Was schon unterwegs und unbestätigt ist, zählt weiter, auch nach einem neuen Bild wegen Überlauf oder Fehlschlag
    // (Nacharbeit nach dem Review); nach einem aufgelösten Rückstau ist ohnehin alles bestätigt.
    screen.unconfirmed = screen.unconfirmed.filter((u) => u.seq > screen.confirmedSeq);
    screen.mirror = mirror;
    const attempt = ++screen.attempt;
    if (!mirror) {
      // Der Tab ist geschlossen: Der Gast zeigt bald einen anderen. Sonst hat er (noch) kein Bild.
      if (!this.watchable(screen.tabId)) {
        this.stopScreen(peer);
        return;
      }
      screen.image = null;
      this.planScreen(peer);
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
      screen.image = image;
      // Was ab jetzt verarbeitet wird, gehört nicht mehr ins Bild: Es wartet und geht nach dem Bild.
      screen.live = true;
      this.planScreen(peer);
    }, scrollback);
  }

  /** Plant den Versand an den Gast, dem dieser Bildschirm gehört. */
  private planScreen(peer: string): void {
    const record = this.guests.get(peer);
    if (record) this.plan(peer, record);
  }

  /**
   * Nach 250 ms ein neues Bild, bis die Sitzung es annimmt oder endet.
   * @param imageFailed das Bild selbst ging nicht durch: Das nächste hat weniger Scrollback. Nach einem Stück Ausgabe, das
   *   nicht durchging, nicht; das Bild ist dann nicht zu gross.
   */
  private retryImage(peer: string, screen: Screen, imageFailed = true): void {
    if (imageFailed) screen.failures++;
    screen.retryTimer?.();
    screen.retryTimer = this.deps.clock.schedule(SCREEN_INTERVAL_MS, () => {
      screen.retryTimer = null;
      this.attach(peer, screen, screen.mirror);
    });
  }

  /**
   * Ein verarbeitetes Stück des gezeigten Tabs (nach dem Bild): Es wartet auf den nächsten Versand. Kam vorher eine Eingabe
   * des Gasts in diesen Tab, geht es sofort (Echo). Im Rückstau verfällt es.
   */
  private queueItem(peer: string, screen: Screen, item: ScreenItem): void {
    if (!screen.live || screen.stalled) return;
    if (screen.pending.length === 0) screen.pendingSince = this.now();
    screen.pending.push(item);
    if (!isResize(item)) screen.pendingChars += item.data.length;
    if (screen.echo) {
      screen.echo = false;
      // Nur kurz nach der Eingabe ist es ihr Echo (Nacharbeit nach dem Review).
      if (this.now() - screen.echoAt <= ECHO_WINDOW_MS) screen.echoNow = true;
    }
    if (screen.pendingChars > SCREEN_BACKLOG_CHARS) {
      this.attach(peer, screen, screen.mirror);
      return;
    }
    this.planScreen(peer);
  }

  private stopScreen(peer: string): void {
    const screen = this.screens.get(peer);
    if (!screen) return;
    this.screens.delete(peer);
    screen.stopWatch();
    screen.stopItems?.();
    screen.retryTimer?.();
  }
}

/** Zeichen Ausgabe, die beim Gast unterwegs und noch unbestätigt sind, ohne Bilder (Ticket 71). */
function unconfirmedOutput(screen: Screen): number {
  let chars = 0;
  for (const u of screen.unconfirmed) if (!u.image) chars += u.chars;
  return chars;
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
    // Der Sprach-Knopf (Ticket 81) und seine Taste (Ticket 83) gehören dem eigenen Rechner: Claude hört auf dessen
    // Mikrofon.
    case 'dictation':
    case 'voiceKey':
    case 'dictationMissed':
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
