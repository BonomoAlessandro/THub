// Zählen der Nachrichten an den Vermittler (Ticket 71, Spezifikation „Übertragung und Limit“ → Sparstufe), rein und ohne
// Electron.
//
// - Jede THub zählt, was sie selbst an den Vermittler schickt, pro Tag in UTC: Pakete, Lebenszeichen, Text zum Raum,
//   jeden Aufbau einer Verbindung und jede Frage nach dem Grund einer Ablehnung. Das zählt Cloudflare für das Limit von
//   100'000 Anfragen pro Tag; was der Vermittler schickt, ist kostenlos.
// - Die Zahl fährt in Sitzungen mit, in Paketen, die ohnehin gehen (machines.ts), und löst nie selbst eines aus. Jede
//   Seite nennt dabei alle Zahlen des Tages, die sie kennt (je Rechner die eigene und die zuletzt gemeldeten der
//   anderen); so erfahren auch zwei Gäste desselben Gastgebers voneinander. Pro Rechner gilt die grösste gemeldete
//   Zahl, denn innerhalb eines Tages wächst sie nur. Die Summe aller bekannten gilt als Verbrauch.
// - Ab 70 % des Limits gilt die Sparstufe; um 00:00 UTC beginnt die Zählung neu, und die Sparstufe endet.
// - Gespeichert in `fernsteuerung.json` höchstens einmal pro Minute, frühestens eine Minute nach dem Start, und beim
//   geordneten Beenden, was seither dazukam. Nach einem Neustart zählt der Tag weiter, wenn es noch derselbe ist; nur nach
//   einem harten Ende fehlen höchstens die Nachrichten der letzten Minute.
// - Was die Gegenseite meldet, ist Daten von aussen: nur Kennungen, ganze Zahlen in einem sinnvollen Bereich, höchstens
//   32 Rechner, nur für den laufenden Tag.

import { isId } from '../../relay/protocol';
import { roundedUsage, SPARING_FROM, type RemoteUsage } from '../../shared/remoteUsage';
import type { CancelTimer, Clock } from '../workspace/ports';

/** Höchstens so oft schreibt die Zählung `fernsteuerung.json`. */
export const USAGE_SAVE_MS = 60 * 1000;
/** Höchstens so oft fährt die Zählung in einem Paket an denselben Rechner mit. */
export const USAGE_REPORT_MS = 10 * 1000;
/** Höchstens so viele andere Rechner merkt sich die Zählung. */
const MAX_PEERS = 32;
/** Grösste Zahl, die eine Gegenseite melden darf; mehr kann an einem Tag nicht zusammenkommen. */
const MAX_COUNT = 100_000_000;

/** Der Tag in UTC als `JJJJ-MM-TT`. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Der Beginn des nächsten Tags in UTC (00:00 UTC), in ms seit 1970. */
export function nextUtcMidnight(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** Die Zählung in `fernsteuerung.json`. */
export interface UsageEntry {
  /** Der Tag in UTC. */
  day: string;
  /** Eigene gesendete Nachrichten an diesem Tag. */
  sent: number;
  /** Zuletzt gemeldete Zahlen der anderen Rechner an diesem Tag, nach Kennung. */
  peers: Record<string, number>;
}

/** Was in einer Sitzung mitfährt: alle bekannten Zahlen des Tages nach Kennung, die eigene eingeschlossen. */
export interface UsageReport {
  day: string;
  counts: Record<string, number>;
}

export interface MessageCounterDeps {
  /** Wanduhr: Tag und Tageswechsel in UTC. */
  clock: Clock;
  /** Die eigene Kennung beim Vermittler; ohne sie fährt die eigene Zahl nicht mit. */
  selfId(): string | null;
  /** Schreibt die Zählung in die Datei (höchstens einmal pro Minute aufgerufen). */
  save(entry: UsageEntry): void;
  /** Was die Oberfläche zeigt, hat sich geändert (gerundete Zahl, Sparstufe, neuer Tag). */
  changed(): void;
}

export class MessageCounter {
  private day: string;
  private sent = 0;
  private readonly peers = new Map<string, number>();
  /** Zuletzt gespeichert; anfangs der Start, damit auch das erste Speichern erst nach einer Minute kommt. */
  private lastSaveAt: number;
  private saveTimer: CancelTimer | null = null;
  private dayTimer: CancelTimer | null = null;
  private lastShown: string;
  private stopped = false;
  /** Seit dem letzten Speichern hat sich etwas geändert. */
  private dirty = false;

  constructor(private readonly deps: MessageCounterDeps) {
    this.day = utcDay(deps.clock.now());
    this.lastSaveAt = deps.clock.now();
    this.lastShown = this.shownKey();
  }

  /** Übernimmt die gespeicherte Zählung, wenn sie vom laufenden Tag ist; sonst beginnt der Tag bei 0. */
  load(raw: unknown): void {
    const entry = readUsageEntry(raw);
    this.day = utcDay(this.deps.clock.now());
    if (!entry || entry.day !== this.day) return;
    this.sent = Math.max(this.sent, entry.sent);
    for (const [id, n] of Object.entries(entry.peers)) this.remember(id, n);
    this.lastShown = this.shownKey();
  }

  /**
   * Ab jetzt zählt der Tageswechsel um 00:00 UTC auch ohne Verkehr (die Sparstufe endet, die Anzeige beginnt bei 0),
   * solange es etwas gezählt hat; ohne Zählung läuft kein Zeitgeber.
   */
  start(): void {
    this.stopped = false;
    this.lastSaveAt = this.deps.clock.now();
    if (this.hasCounts()) this.armDay();
  }

  /**
   * Beim Beenden: die Zeitgeber anhalten. Liefert, was seit dem letzten Speichern dazukam und in die Datei gehört; `null`,
   * wenn nichts (Nacharbeit nach dem Review: so fehlt nach einem geordneten Neustart nichts).
   */
  stop(): UsageEntry | null {
    this.stopped = true;
    this.dayTimer?.();
    this.dayTimer = null;
    this.saveTimer?.();
    this.saveTimer = null;
    if (!this.dirty) return null;
    this.dirty = false;
    return this.entry();
  }

  /** Eine (oder mehrere) eigene Nachrichten an den Vermittler. */
  count(n = 1): void {
    this.roll();
    this.sent += n;
    this.touched();
  }

  /** Die eigene Zahl des Tages. */
  own(): number {
    this.roll();
    return this.sent;
  }

  /** Die Summe aller bekannten Zahlen des Tages. */
  total(): number {
    this.roll();
    let sum = this.sent;
    for (const n of this.peers.values()) sum += n;
    return sum;
  }

  /** Ob die Sparstufe gilt: ab 70 % des Limits, bis 00:00 UTC. */
  sparing(): boolean {
    return this.total() >= SPARING_FROM;
  }

  view(): RemoteUsage {
    const total = this.total();
    return { total, sparing: total >= SPARING_FROM };
  }

  /** Was in einer Sitzung mitfährt; ohne eigene Kennung nur die Zahlen der anderen. */
  report(): UsageReport {
    this.roll();
    const counts: Record<string, number> = {};
    for (const [id, n] of this.peers) counts[id] = n;
    const self = this.deps.selfId();
    if (self) counts[self] = this.sent;
    return { day: this.day, counts };
  }

  /**
   * Zahlen, die eine Gegenseite gemeldet hat; wie Daten von aussen gelesen. Zählt nur für den laufenden Tag; die eigene
   * Zahl kennt dieser Rechner selbst am besten.
   */
  merge(raw: unknown): void {
    this.roll();
    if (typeof raw !== 'object' || raw === null) return;
    const { day, counts } = raw as Record<string, unknown>;
    if (day !== this.day || typeof counts !== 'object' || counts === null || Array.isArray(counts)) return;
    const self = this.deps.selfId();
    let changed = false;
    for (const [id, n] of Object.entries(counts as Record<string, unknown>)) {
      if (id === self || !validCount(n)) continue;
      if (this.remember(id, n)) changed = true;
    }
    if (changed) this.touched();
  }

  /** Der Stand für die Datei. */
  entry(): UsageEntry {
    this.roll();
    return { day: this.day, sent: this.sent, peers: Object.fromEntries(this.peers) };
  }

  /** Merkt sich die Zahl eines anderen Rechners, wenn sie grösser ist; `true`, wenn sie sich geändert hat. */
  private remember(id: string, n: number): boolean {
    if (!isId(id)) return false;
    const known = this.peers.get(id);
    if (known !== undefined && known >= n) return false;
    if (known === undefined && this.peers.size >= MAX_PEERS) return false;
    this.peers.set(id, n);
    return true;
  }

  /** Ein neuer Tag in UTC: Die Zählung beginnt bei 0, die Sparstufe endet. */
  private roll(): void {
    const today = utcDay(this.deps.clock.now());
    if (today === this.day) return;
    // Ohne Zählung (etwa ohne Vermittler) bleibt es still: keine Datei, keine Meldung.
    const had = this.sent > 0 || this.peers.size > 0;
    this.day = today;
    this.sent = 0;
    this.peers.clear();
    if (had) this.touched();
  }

  /** Etwas hat sich geändert: speichern (höchstens einmal pro Minute) und, wenn sich die Anzeige ändert, melden. */
  private touched(): void {
    if (!this.stopped) {
      this.dirty = true;
      if (!this.saveTimer) {
        const delay = Math.max(0, this.lastSaveAt + USAGE_SAVE_MS - this.deps.clock.now());
        this.saveTimer = this.deps.clock.schedule(delay, () => {
          this.saveTimer = null;
          this.lastSaveAt = this.deps.clock.now();
          this.dirty = false;
          this.deps.save(this.entry());
        });
      }
      if (!this.dayTimer && this.hasCounts()) this.armDay();
    }
    const key = this.shownKey();
    if (key === this.lastShown) return;
    this.lastShown = key;
    this.deps.changed();
  }

  private hasCounts(): boolean {
    return this.sent > 0 || this.peers.size > 0;
  }

  /** Was die Oberfläche zeigt: Tag, gerundete Zahl und Sparstufe. */
  private shownKey(): string {
    let sum = this.sent;
    for (const n of this.peers.values()) sum += n;
    return `${this.day}|${roundedUsage(sum)}|${sum >= SPARING_FROM}`;
  }

  private armDay(): void {
    this.dayTimer?.();
    if (this.stopped) return;
    const now = this.deps.clock.now();
    this.dayTimer = this.deps.clock.schedule(Math.max(1, nextUtcMidnight(now) - now), () => {
      this.dayTimer = null;
      this.roll();
      // Mit der neuen Zählung (0) braucht es keinen Zeitgeber mehr, bis wieder etwas zählt.
      if (this.hasCounts()) this.armDay();
    });
  }
}

function validCount(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= MAX_COUNT;
}

/** Liest die Zählung aus der Datei tolerant; `null`, wenn sie nicht taugt. */
export function readUsageEntry(raw: unknown): UsageEntry | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { day, sent, peers } = raw as Record<string, unknown>;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !validCount(sent)) return null;
  const out: Record<string, number> = {};
  if (typeof peers === 'object' && peers !== null && !Array.isArray(peers)) {
    for (const [id, n] of Object.entries(peers as Record<string, unknown>).slice(0, MAX_PEERS)) {
      if (isId(id) && validCount(n)) out[id] = n;
    }
  }
  return { day, sent, peers: out };
}
