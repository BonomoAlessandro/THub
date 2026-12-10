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
// - Sonst nur ansehen: Befehle eines Gasts nimmt die Gastgeber-Seite noch keine an (Ticket 67).

import { isResize, type ScreenItem, type TerminalImage } from '../../shared/terminalImage';
import type { WorkspaceEvent } from '../../shared/types';
import type { TabMirror } from '../mirror/mirror';
import type { MirrorHub } from '../mirror/mirrors';
import type { CancelTimer, Clock } from '../workspace/ports';
import type { Workspace } from '../workspace/workspace';
import { guestState } from './guestState';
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

/** Was die Gastgeber-Seite von den Sitzungen braucht (machines.ts). */
export interface SessionHub {
  subscribeSessions(listener: SessionListener): () => void;
  sendSession(peerId: string, role: SessionRole, message: Uint8Array | Record<string, unknown>): boolean;
}

export interface HostSideDeps {
  workspace: Pick<Workspace, 'snapshot' | 'subscribe'>;
  sessions: SessionHub;
  clock: Clock;
  /** Die Spiegel der Terminals (Ticket 66); ohne sie bekommt ein Gast kein Bild. */
  mirrors?: Pick<MirrorHub, 'watch'>;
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
  /** Die verbundenen Gäste und was jeder zuletzt bekommen hat (die Nachricht als Text; `null` noch nichts). */
  private readonly guests = new Map<string, string | null>();
  /** Was jeder Gast gerade zeigt (Ticket 66). */
  private readonly screens = new Map<string, Screen>();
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
          if (role !== 'host') return;
          this.guests.delete(peer);
          this.stopScreen(peer);
        },
        // Nachrichten eines Gasts: welchen Tab er zeigt (Ticket 66). Befehle zu Tabs nimmt die Gastgeber-Seite noch
        // keine an (Ticket 67).
        message: (peer, role, bytes) => {
          if (role === 'host') this.guestMessage(peer, bytes);
        },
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
    for (const peer of [...this.screens.keys()]) this.stopScreen(peer);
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

  // ---------- Terminals (Ticket 66) ----------

  /** Eine Nachricht eines verbundenen Gasts; nur, was hier steht, hat eine Wirkung. */
  private guestMessage(peer: string, bytes: Uint8Array): void {
    if (!this.guests.has(peer)) return;
    const msg = decodeJson(bytes);
    if (msg?.type !== 'watch') return;
    const tabId = msg.tabId;
    if (tabId !== null && (typeof tabId !== 'string' || tabId.length > 200)) return;
    this.watch(peer, tabId);
  }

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
    const tab = this.deps.workspace.snapshot().tabs.find((t) => t.id === tabId);
    return tab !== undefined && !tab.special;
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
    const delay = Math.max(0, screen.lastSent + SCREEN_INTERVAL_MS - this.deps.clock.now());
    screen.timer = this.deps.clock.schedule(delay, () => this.flushScreen(peer, screen));
  }

  private flushScreen(peer: string, screen: Screen): void {
    screen.timer = null;
    if (this.screens.get(peer) !== screen || screen.pending.length === 0) return;
    const items = screen.pending;
    screen.pending = [];
    screen.pendingChars = 0;
    if (this.sendScreen(peer, { type: 'stream', tabId: screen.tabId, items })) {
      screen.lastSent = this.deps.clock.now();
      return;
    }
    // Ohne diese Stücke passte, was der Gast zeigt, nicht mehr: neues Bild, so gross wie sonst.
    this.retryImage(peer, screen, false);
  }

  private sendScreen(peer: string, message: Record<string, unknown>): boolean {
    return this.deps.sessions.sendSession(peer, 'host', new TextEncoder().encode(JSON.stringify(message)));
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
    case 'restart':
    case 'mirror':
    case 'requestHistory':
    case 'askClose':
      return false;
  }
}
