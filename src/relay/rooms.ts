// Räume zum Koppeln (Ticket 64, Spezifikation „Koppeln“ → „Ablauf“ und „Schutz“): Der zu steuernde Rechner öffnet über
// seine angemeldete Verbindung einen Raum, der andere tritt ohne Zugangsschlüssel mit dem Hash des Codes bei. Reines
// Modul ohne Cloudflare und ohne Node, wie die Regeln (rules.ts).
//
// - Höchstens ein Raum ist offen; ein neuer ersetzt den alten. Er gilt zehn Minuten und für einen Teilnehmer, der Code
//   einmal. Ein falscher Code zählt gegen den offenen Raum; nach zwanzig falschen schliesst ihn der Vermittler.
// - Wer beitritt, erreicht nur den offenen Raum, mit Nachrichten bis 4 KB, sieht keine Anwesenheit, kann keine Pakete an
//   Rechner schicken, und seine Verbindung endet mit dem Raum. Vor dem Vermittler schützt der Code nicht (er sieht seinen
//   Hash); dagegen schützt die Prüfzahl (src/main/remote/pairingCrypto.ts).
// - Der Raum steht im Speicher des Durable Object ({@link RoomStore}), nicht im Arbeitsspeicher, weil der das Ruhen nicht
//   übersteht. Er läuft über den Alarm ab, der das Ruhen nicht verhindert; zusätzlich prüft jeder Zugriff den Ablauf.
//   Er endet auch, wenn sein Rechner geht oder sich neu verbindet (dann hat THub das Koppeln schon aufgegeben).
//   Geschrieben wird nur beim Öffnen, Beitreten, bei einem falschen Code und beim Schliessen, nie im Weg eines Pakets.

import {
  CLOSE_CODES,
  ROOM_LIFETIME_MS,
  ROOM_MAX_MESSAGE_BYTES,
  ROOM_MAX_WRONG,
  isCodeHash,
  parseRoomRequest,
  utf8Length,
  type JoinResult,
  type RoomClosedReason,
  type RoomEvent,
} from './protocol';

/** Der offene Raum, wie er im Speicher steht. */
export interface Room {
  /** Kennung des Rechners, der ihn geöffnet hat. */
  owner: string;
  /** Hash des Codes (hex). */
  codeHash: string;
  expiresAt: number;
  /** Falsche Codes bisher. */
  wrong: number;
  /** Jemand ist beigetreten; der Code gilt danach nicht mehr. */
  used: boolean;
}

/** Was an der Verbindung eines Beitretenden steht (im Durable Object als Anhang). */
export interface JoinerInfo {
  connectedAt: number;
  /** Beendet: abgelehnt, mit dem Raum zu oder selbst getrennt; die Verbindung zählt nicht mehr. */
  endedAt?: number;
}

/** Wo der Raum steht. */
export interface RoomStore {
  load(): Room | null;
  /** `null` löscht ihn. */
  save(room: Room | null): void;
}

/** Die Verbindungen, wie die Laufzeit sie hält; `S` ist eine Verbindung. */
export interface RoomHost<S> {
  /** Alle Verbindungen von Beitretenden, auch beendete. */
  joiners(): S[];
  joinerInfo(socket: S): JoinerInfo | null;
  setJoinerInfo(socket: S, info: JoinerInfo): void;
  /** Die Verbindungen eines angemeldeten Rechners, die zählen (aus den Regeln). */
  owners(id: string): S[];
  send(socket: S, data: string): boolean;
  close(socket: S, code: number, reason: string): void;
}

export interface RoomRulesOptions {
  /** Wie lange ein Raum offen ist; Vorgabe {@link ROOM_LIFETIME_MS}. */
  lifetimeMs?: number;
}

export class RoomRules<S> {
  private readonly lifetimeMs: number;

  constructor(
    private readonly host: RoomHost<S>,
    private readonly store: RoomStore,
    options: RoomRulesOptions = {},
  ) {
    this.lifetimeMs = options.lifetimeMs ?? ROOM_LIFETIME_MS;
  }

  /**
   * Text eines angemeldeten Rechners: öffnen, schliessen oder eine Nachricht an den Beigetretenen. Anderes übergeht der
   * Vermittler.
   * @returns ob sich der Ablauf des Raums geändert hat (dann setzt die Laufzeit den Alarm neu)
   */
  ownerMessage(ownerId: string, text: string, now: number): boolean {
    const request = parseRoomRequest(text);
    if (!request) return false;
    const room = this.current(now);
    switch (request.op) {
      case 'open': {
        if (room) this.end(room, room.owner === ownerId ? null : 'replaced', 'ersetzt', now);
        const opened: Room = { owner: ownerId, codeHash: request.codeHash, expiresAt: now + this.lifetimeMs, wrong: 0, used: false };
        this.store.save(opened);
        this.toOwner(ownerId, { type: 'room', event: 'opened', expiresAt: opened.expiresAt });
        return true;
      }
      case 'close':
        if (room?.owner === ownerId) this.end(room, null, 'geschlossen', now);
        return false;
      case 'send':
        if (room?.owner !== ownerId || utf8Length(request.data) > ROOM_MAX_MESSAGE_BYTES) return false;
        for (const joiner of this.liveJoiners()) this.host.send(joiner, request.data);
        return false;
    }
  }

  /**
   * Eine neue Verbindung zum Beitreten (schon angenommen). Ohne offenen Raum, mit schon benutztem Code oder falschem Code
   * bekommt sie den Grund und endet; ein falscher Code zählt gegen den Raum. Sonst gilt der Code als benutzt, und der
   * Rechner, der den Raum geöffnet hat, erfährt es.
   */
  join(socket: S, codeHash: string, now: number): void {
    // Erst den Raum prüfen, dann die Verbindung als beigetreten führen: Läuft dabei ein abgelaufener oder verwaister Raum
    // ab, endete sie sonst mit ihm, bevor sie ihren Grund bekommt.
    const room = this.current(now);
    this.host.setJoinerInfo(socket, { connectedAt: now });
    if (!room) return this.refuse(socket, 'noRoom', now);
    if (room.used) return this.refuse(socket, 'used', now);
    if (!isCodeHash(codeHash) || !sameText(codeHash, room.codeHash)) {
      // Erst die Antwort an diesen Versuch, dann (beim zwanzigsten) der Raum: Sonst endete er mit ihm ohne Grund.
      this.refuse(socket, 'wrongCode', now);
      const wrong = room.wrong + 1;
      if (wrong >= ROOM_MAX_WRONG) this.end(room, 'wrongCodes', 'zu viele falsche Codes', now);
      else this.store.save({ ...room, wrong });
      return;
    }
    this.store.save({ ...room, used: true });
    this.sendJoin(socket, { type: 'join', ok: true, expiresAt: room.expiresAt });
    this.toOwner(room.owner, { type: 'room', event: 'joined' });
  }

  /** Text eines Beigetretenen geht an den Rechner des Raums; Binäres und zu Grosses beenden die Verbindung. */
  joinerMessage(socket: S, data: string | ArrayBuffer | Uint8Array, now: number): void {
    if (!this.isLiveJoiner(socket)) return;
    const room = this.current(now);
    if (!room) {
      this.endJoiner(socket, CLOSE_CODES.roomEnded, 'kein Raum', now);
      return;
    }
    if (typeof data !== 'string' || utf8Length(data) > ROOM_MAX_MESSAGE_BYTES) {
      this.endJoiner(socket, CLOSE_CODES.roomTooLarge, 'zu gross', now);
      this.toOwner(room.owner, { type: 'room', event: 'left' });
      return;
    }
    this.toOwner(room.owner, { type: 'room', event: 'data', data });
  }

  /** Die Verbindung eines Beigetretenen ist zu (auch mit einem Fehler); der Rechner des Raums erfährt es. */
  joinerGone(socket: S, now: number): void {
    if (!this.isLiveJoiner(socket)) return;
    const info = this.host.joinerInfo(socket);
    if (info) this.host.setJoinerInfo(socket, { ...info, endedAt: now });
    const room = this.current(now);
    if (room) this.toOwner(room.owner, { type: 'room', event: 'left' });
  }

  /** Der Rechner, der den Raum geöffnet hat, ist nicht mehr verbunden: Der Raum endet ohne Meldung. */
  ownerGone(ownerId: string, now: number): void {
    const room = this.current(now);
    if (room?.owner === ownerId) this.end(room, null, 'geschlossen', now);
  }

  /**
   * Ein Rechner verbindet sich (neu), etwa nach einem Unterbruch: Sein Raum endet ohne Meldung. THub hat das Koppeln mit
   * der alten Verbindung aufgegeben; ein Beigetretener bliebe sonst in einem Raum, zu dem niemand mehr gehört.
   */
  ownerConnected(ownerId: string, now: number): void {
    const room = this.store.load();
    if (room?.owner === ownerId) this.end(room, null, 'geschlossen', now);
  }

  /** Der Alarm: lässt einen abgelaufenen Raum ablaufen. */
  alarm(now: number): void {
    this.current(now);
  }

  /** Wann der Alarm für den Raum laufen soll: an seinem Ablauf; `null` ohne Raum. */
  nextAlarm(): number | null {
    return this.store.load()?.expiresAt ?? null;
  }

  /**
   * Der offene Raum; ein abgelaufener läuft dabei ab. Einer, dessen Rechner nicht mehr verbunden ist (verstummt oder
   * getrennt), endet ebenso.
   */
  private current(now: number): Room | null {
    const room = this.store.load();
    if (!room) return null;
    if (now >= room.expiresAt) {
      this.end(room, 'expired', 'abgelaufen', now);
      return null;
    }
    if (this.host.owners(room.owner).length === 0) {
      this.end(room, null, 'geschlossen', now);
      return null;
    }
    return room;
  }

  /** Schliesst den Raum: Beigetretene enden, der Rechner des Raums erfährt den Grund (ausser `null`). */
  private end(room: Room, reason: RoomClosedReason | null, text: string, now: number): void {
    this.store.save(null);
    for (const joiner of this.liveJoiners()) this.endJoiner(joiner, CLOSE_CODES.roomEnded, text, now);
    if (reason) this.toOwner(room.owner, { type: 'room', event: 'closed', reason });
  }

  private refuse(socket: S, reason: 'noRoom' | 'wrongCode' | 'used', now: number): void {
    this.sendJoin(socket, { type: 'join', ok: false, reason });
    this.endJoiner(socket, CLOSE_CODES.roomEnded, 'abgelehnt', now);
  }

  private endJoiner(socket: S, code: number, reason: string, now: number): void {
    const info = this.host.joinerInfo(socket);
    this.host.setJoinerInfo(socket, { connectedAt: info?.connectedAt ?? now, endedAt: now });
    this.host.close(socket, code, reason);
  }

  private liveJoiners(): S[] {
    return this.host.joiners().filter((s) => this.isLiveJoiner(s));
  }

  private isLiveJoiner(socket: S): boolean {
    const info = this.host.joinerInfo(socket);
    return info !== null && info.endedAt === undefined;
  }

  private sendJoin(socket: S, result: JoinResult): void {
    this.host.send(socket, JSON.stringify(result));
  }

  private toOwner(ownerId: string, event: RoomEvent): void {
    for (const socket of this.host.owners(ownerId)) this.host.send(socket, JSON.stringify(event));
  }
}

/** Vergleich zweier gleich langer Hashes ohne frühen Abbruch. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
