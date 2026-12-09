// Regeln des Vermittlers (Ticket 62, Spezifikation „Vermittler“): Verbinden und Ersetzen, Weiterleiten mit eingesetztem
// Absender, Anwesenheit, verschwundene Rechner und die Version. Reines Modul ohne Cloudflare und ohne Node.
//
// Die Regeln halten keinen eigenen Zustand. Alles über eine Verbindung steht an ihr selbst (im Durable Object
// `serializeAttachment` und der Tag mit der Kennung), weil der Arbeitsspeicher das Ruhen nicht übersteht; das Programm
// für Cloudflare (worker.ts) reicht die Verbindungen über {@link RelayHost} herein. Im Weg eines Pakets und einer
// Meldung zur Anwesenheit schreibt nichts in den Speicher des Durable Object: Ein Schreibvorgang hielte jedes Paket bis
// zur Bestätigung auf (Ticket 59).

import { fromHex, toHex } from './login';
import {
  CLOSE_CODES,
  ID_BYTES,
  MAX_PAYLOAD_BYTES,
  RELAY_VERSION,
  SILENT_AFTER_MS,
  type RelayMessage,
} from './protocol';

/** Was an einer Verbindung steht. */
export interface ConnectionInfo {
  /** Kennung des Rechners (hex). */
  id: string;
  /** Zeit des Verbindens; gilt, solange es noch kein beantwortetes Lebenszeichen gab. */
  connectedAt: number;
  /**
   * Der Vermittler hat die Verbindung aufgegeben: verstummt (kein Lebenszeichen) oder durch eine neue mit derselben
   * Kennung ersetzt. Sie bleibt bis zum Abbruch von TCP bei ihm; er übergeht sie bei Anwesenheit, Weiterleiten, Ersetzen
   * und der Bedingung für den Alarm.
   */
  silentAt?: number;
  replacedAt?: number;
  /** Mit `webSocketClose` oder `webSocketError` gemeldet; verhindert, dass ein Rechner zweimal als getrennt erscheint. */
  endedAt?: number;
}

/** Die Verbindungen, wie die Laufzeit sie hält; `S` ist eine Verbindung (im Durable Object ein `WebSocket`). */
export interface RelayHost<S> {
  /** Alle angenommenen Verbindungen, mit Kennung nur die mit diesem Tag; auch schliessende. */
  sockets(id?: string): S[];
  info(socket: S): ConnectionInfo | null;
  setInfo(socket: S, info: ConnectionInfo): void;
  /** Zeit des letzten Lebenszeichens, das die Laufzeit beantwortet hat; `null` vor dem ersten. */
  lastHeartbeat(socket: S): number | null;
  /** Sendet; scheitert es, liefert es `false` statt eines Fehlers. */
  send(socket: S, data: string | Uint8Array): boolean;
  close(socket: S, code: number, reason: string): void;
}

export interface RelayRulesOptions {
  /** Ab wann ein Rechner ohne Lebenszeichen als verschwunden gilt; Vorgabe {@link SILENT_AFTER_MS}. */
  silentAfterMs?: number;
  /** Die Version, die der Vermittler beim Verbinden nennt; Vorgabe {@link RELAY_VERSION}. */
  version?: number;
}

/** Ob eine Verbindung noch zählt: angenommen, nicht verstummt, nicht ersetzt, nicht beendet. */
export function isLive(info: ConnectionInfo | null): info is ConnectionInfo {
  return info !== null && info.silentAt === undefined && info.replacedAt === undefined && info.endedAt === undefined;
}

export class RelayRules<S> {
  private readonly silentAfterMs: number;
  private readonly version: number;

  constructor(
    private readonly host: RelayHost<S>,
    options: RelayRulesOptions = {},
  ) {
    this.silentAfterMs = options.silentAfterMs ?? SILENT_AFTER_MS;
    this.version = options.version ?? RELAY_VERSION;
  }

  /**
   * Ob der Alarm für verschwundene Rechner laufen soll, sobald eine Verbindung mit dieser Kennung dazukommt: dann sind
   * mindestens zwei verbunden. Vorher sucht der Vermittler verschwundene Rechner; eine Verbindung mit derselben Kennung
   * zählt nicht, sie weicht der neuen. Das Durable Object fragt das vor dem Annehmen, damit ein scheiternder Alarm keine
   * angenommene Verbindung zurücklässt.
   */
  alarmWantedFor(id: string, now: number): boolean {
    this.checkSilent(now);
    return this.live().some((c) => c.info.id !== id);
  }

  /**
   * Eine neue, angemeldete Verbindung (schon mit ihrer Kennung als Tag angenommen). Zuerst sucht der Vermittler
   * verschwundene Rechner, damit `hello` keinen längst verstummten als anwesend nennt; der Alarm läuft ja nur bei
   * mindestens zwei Verbundenen. Eine bestehende Verbindung mit derselben Kennung weicht mit „ersetzt“, etwa nach dem
   * Aufwachen. Die neue bekommt `hello`, die anderen `joined`.
   */
  accept(socket: S, id: string, now: number): void {
    this.checkSilent(now);
    for (const old of this.host.sockets(id)) {
      const info = this.host.info(old);
      if (old === socket || !isLive(info)) continue;
      this.host.close(old, CLOSE_CODES.replaced, 'ersetzt');
      this.host.setInfo(old, { ...info, replacedAt: now });
    }
    this.host.setInfo(socket, { id, connectedAt: now });
    const others = this.live().filter((c) => c.socket !== socket);
    const present = [...new Set(others.map((c) => c.info.id).filter((other) => other !== id))];
    this.sendMessage(socket, { type: 'hello', version: this.version, time: now, present });
    for (const other of others) this.sendMessage(other.socket, { type: 'joined', id });
  }

  /**
   * Eine Nachricht eines Rechners. Pakete (binär: 32 Bytes Kennung des Empfängers, dann der Inhalt) gehen mit der
   * Kennung des Absenders an derselben Stelle weiter; vorher sucht der Vermittler verschwundene Rechner. Text ausser dem
   * Lebenszeichen übergeht er, ebenso alles von einer aufgegebenen Verbindung.
   */
  message(socket: S, data: string | ArrayBuffer | Uint8Array, now: number): void {
    const from = this.host.info(socket);
    if (!isLive(from) || typeof data === 'string') return;
    this.checkSilent(now);
    // Die Suche kann den Absender selbst aufgeben, wenn sein letztes Lebenszeichen zu alt ist.
    if (!isLive(this.host.info(socket))) return;
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.length < ID_BYTES) return;
    const to = toHex(bytes.subarray(0, ID_BYTES));
    const size = bytes.length - ID_BYTES;
    if (size > MAX_PAYLOAD_BYTES) {
      this.sendMessage(socket, { type: 'tooLarge', to, size });
      return;
    }
    const targets = this.live(to);
    if (targets.length === 0) {
      this.sendMessage(socket, { type: 'absent', to });
      return;
    }
    const out = new Uint8Array(bytes.length);
    out.set(fromHex(from.id) ?? new Uint8Array(ID_BYTES), 0);
    out.set(bytes.subarray(ID_BYTES), ID_BYTES);
    for (const target of targets) {
      if (!this.host.send(target.socket, out)) this.sendMessage(socket, { type: 'absent', to });
    }
  }

  /**
   * Eine Verbindung ist zu: geschlossen (`webSocketClose`) oder mit einem Fehler beendet (`webSocketError`; so endet lokal
   * ein hart beendeter Rechner). Die anderen erfahren es, ausser die Verbindung war schon aufgegeben oder gemeldet.
   */
  disconnected(socket: S, now: number): void {
    const info = this.host.info(socket);
    if (!isLive(info)) return;
    this.host.setInfo(socket, { ...info, endedAt: now });
    if (this.live(info.id).length > 0) return;
    for (const other of this.live()) this.sendMessage(other.socket, { type: 'left', id: info.id, reason: 'closed' });
  }

  /**
   * Der Alarm: sucht verschwundene Rechner.
   * @returns ob er wieder laufen soll (mindestens zwei verbunden)
   */
  alarm(now: number): { again: boolean } {
    this.checkSilent(now);
    return { again: this.liveCount() >= 2 };
  }

  /** Zahl der Verbindungen, die zählen. */
  liveCount(): number {
    return this.live().length;
  }

  /** Die Verbindungen eines Rechners, die zählen; an sie gehen die Meldungen zum Raum (Ticket 64). */
  liveSockets(id: string): S[] {
    return this.live(id).map((c) => c.socket);
  }

  /**
   * Verschwundene Rechner: Nach {@link SILENT_AFTER_MS} ohne beantwortetes Lebenszeichen, gerechnet ab dem letzten oder,
   * solange es keines gab, ab dem Verbinden, schliesst der Vermittler die Verbindung, vermerkt das an ihr und meldet den
   * Rechner als getrennt. `send` an eine stumme Verbindung scheitert nie; erkennen lässt sie sich nur so (Ticket 59).
   */
  checkSilent(now: number): void {
    for (const { socket, info } of this.live()) {
      const last = this.host.lastHeartbeat(socket) ?? info.connectedAt;
      if (now - last <= this.silentAfterMs) continue;
      this.host.close(socket, CLOSE_CODES.silent, 'verstummt');
      this.host.setInfo(socket, { ...info, silentAt: now });
      if (this.live(info.id).length > 0) continue;
      for (const other of this.live()) this.sendMessage(other.socket, { type: 'left', id: info.id, reason: 'silent' });
    }
  }

  private live(id?: string): { socket: S; info: ConnectionInfo }[] {
    const out: { socket: S; info: ConnectionInfo }[] = [];
    for (const socket of this.host.sockets(id)) {
      const info = this.host.info(socket);
      if (isLive(info) && (id === undefined || info.id === id)) out.push({ socket, info });
    }
    return out;
  }

  private sendMessage(socket: S, message: RelayMessage): void {
    this.host.send(socket, JSON.stringify(message));
  }
}
