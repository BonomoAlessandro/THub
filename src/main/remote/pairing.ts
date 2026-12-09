// Koppeln, der Ablauf (Ticket 64, Spezifikation „Koppeln“ → „Ablauf“): Raum, Austausch, Prüfzahl, „Erlauben“ und
// Speichern, aus Sicht beider Rechner. Ohne Electron; die Kryptografie steht in pairingCrypto.ts und noise.ts, warum sie
// so ist, im Kopf von pairingCrypto.ts.
//
// Der zu steuernde Rechner (hier „Gastgeber“, er öffnet den Raum über seine angemeldete Verbindung) und der andere
// („Gast“, er tritt ohne Zugangsschlüssel über `/join` bei) tauschen Nachrichten als JSON über den Raum:
//
//   Gastgeber                                     Gast
//   ── Raum öffnen, Code zeigen
//                                    ◄── tritt mit dem Hash des Codes bei
//   commit (Festlegung)              ──►
//                                    ◄── keys (Schlüssel und Zufall)
//   reveal (Schlüssel und Zufall)    ──►      prüft die Aufdeckung, sonst Abbruch
//   beide: Prüfzahl aus dem Hash des Austauschs
//                                    ◄── noise: Handshake KK, Nachricht 1 (Name des Gasts)
//   noise: Nachricht 2 (leer)        ──►
//   beide zeigen die Zahl: der Gastgeber „… möchte diesen Rechner steuern“ mit „Erlauben“, der Gast „Zahl stimmt
//   überein“; beide Nutzer bestätigen, in beliebiger Reihenfolge
//   „Erlauben“: speichert den Gast, noise (Name, Zugangsschlüssel) ──►
//                                             speichert Vermittler und Gastgeber erst, wenn auch sein Nutzer bestätigt hat
//   fertig, schliesst den Raum       ◄── noise: gespeichert
//
// Vor „Erlauben“ verlassen weder der Name des Gastgebers noch der Zugangsschlüssel den Rechner, und keine Seite speichert
// etwas. Der Gast speichert nur, wenn sein Nutzer die Zahl bestätigt hat: Ein Vermittler, der ihm einen eigenen Gastgeber
// unterschiebt und sofort „Erlauben“ schickt, kommt so nicht durch. Jede Seite kann abbrechen (`cancel`); der Raum endet
// dann, und die andere Seite zeigt es. Kommt beim Gastgeber nach „Erlauben“, aber vor „gespeichert“ ein Abbruch, nimmt er
// den Gast wieder aus der Liste, damit keine einseitige Kopplung bleibt.

import {
  CLOSE_CODES,
  ROOM_HEADER,
  parseJoinResult,
  type JoinRefusal,
  type RoomEvent,
  type RoomRequest,
} from '../../relay/protocol';
import type { PairingFailure, PairingView } from '../../shared/remoteMachines';
import { cleanMachineName } from '../../shared/remoteMachines';
import type { Clock } from '../workspace/ports';
import { identityId } from './identity';
import { HandshakeKK, type CipherState, type X25519KeyPair } from './noise';
import {
  checkNumber,
  commitment,
  formatCode,
  newPairingNonce,
  pairingPrologue,
  revealMatches,
  transcript,
  type PairingKeys,
} from './pairingCrypto';
import type { RelayConnector, RelayLink } from './ports';
import { decodeJson, encodeJson } from './session';

/** Die eigenen Schlüssel beim Koppeln. */
export interface OwnPairingKeys {
  /** Ed25519, roh; die Kennung ist sein SHA-256. */
  ed: Uint8Array;
  /** Das X25519-Paar für die Sitzungen. */
  x: X25519KeyPair;
}

/** Ein Rechner, wie er nach dem Koppeln gespeichert wird. */
export interface PairedPeer {
  id: string;
  /** Sein X25519-Schlüssel, roh. */
  publicKey: Uint8Array;
  name: string;
}

/** Gemeinsam für beide Seiten. */
interface PairingBase {
  readonly role: 'host' | 'guest';
  view(): PairingView;
  /** Ob das Koppeln vorbei ist (gelungen oder gescheitert) und nur noch der Dialog offen ist. */
  ended(): boolean;
  /** Abbrechen bzw. den Dialog schliessen. */
  cancel(): void;
}

// ---------- Gastgeber: der Rechner, der gesteuert werden soll ----------

export interface HostPairingDeps {
  log(line: string): void;
  /** Die Ansicht hat sich geändert. */
  changed(): void;
  sendRoom(request: RoomRequest): boolean;
  /** Adresse des Vermittlers, die der Code-Dialog zeigt. */
  address: string;
  myName(): string;
  /** Nach „Erlauben“: was der Gast bekommt. `null`, wenn es den Vermittler nicht mehr gibt. */
  grant(): { accessKey: string; relayName: string | null } | null;
  /** Speichert den Gast in „Dürfen diesen Rechner steuern“; `false`, wenn es scheiterte. */
  saveGuest(peer: PairedPeer): boolean;
  /** Nimmt den eben gespeicherten Gast wieder heraus: Er hat vor „gespeichert“ abgebrochen. */
  removeGuest(id: string): void;
  /** Das Ende des Raums (Zeit des Vermittlers) auf der eigenen Uhr. */
  toLocalTime(relayTime: number): number;
}

type HostStage =
  | { stage: 'opening' }
  | { stage: 'code'; expiresAt: number }
  | { stage: 'exchanging'; nonce: Uint8Array; commit: Buffer; handshake: HandshakeKK | null; number: string | null; guest: { keys: PairingKeys } | null }
  | { stage: 'confirm'; number: string; guest: PairedPeer; send: CipherState; receive: CipherState }
  /** Erlaubt und gespeichert; wartet, bis der Gast bestätigt und gespeichert hat. */
  | { stage: 'waiting'; guest: PairedPeer; receive: CipherState }
  | { stage: 'done'; guestName: string }
  | { stage: 'failed'; reason: PairingFailure };

export class HostPairing implements PairingBase {
  readonly role = 'host';
  private state: HostStage = { stage: 'opening' };
  private keys: OwnPairingKeys | null = null;

  constructor(
    private readonly deps: HostPairingDeps,
    /** Der Code (acht Zeichen) und sein Hash (hex), den der Vermittler kennt. */
    private readonly code: string,
    private readonly room: string,
  ) {}

  /** Öffnet den Raum, sobald die eigenen Schlüssel bereit sind; ohne Verbindung zum Vermittler scheitert es. */
  start(keys: OwnPairingKeys): void {
    if (this.ended()) return;
    this.keys = keys;
    if (!this.deps.sendRoom({ type: 'room', op: 'open', codeHash: this.room })) this.fail('notConnected');
  }

  /** Scheitert von aussen, etwa weil die Schlüssel nicht gespeichert werden konnten. */
  stop(reason: PairingFailure): void {
    if (!this.ended()) this.abort(reason);
  }

  view(): PairingView {
    const s = this.state;
    switch (s.stage) {
      case 'opening':
        return { role: 'host', stage: 'opening' };
      case 'code':
        return {
          role: 'host',
          stage: 'code',
          code: formatCode(this.code),
          address: this.deps.address,
          expiresAt: this.deps.toLocalTime(s.expiresAt),
        };
      case 'exchanging':
        return { role: 'host', stage: 'exchanging' };
      case 'confirm':
        return { role: 'host', stage: 'confirm', guestName: s.guest.name, number: s.number };
      case 'waiting':
        return { role: 'host', stage: 'waiting', guestName: s.guest.name };
      case 'done':
        return { role: 'host', stage: 'done', guestName: s.guestName };
      case 'failed':
        return { role: 'host', stage: 'failed', reason: s.reason };
    }
  }

  ended(): boolean {
    return this.state.stage === 'done' || this.state.stage === 'failed';
  }

  /** Eine Meldung des Vermittlers zum Raum. */
  event(event: RoomEvent): void {
    const s = this.state;
    switch (event.event) {
      case 'opened':
        if (s.stage === 'opening') this.set({ stage: 'code', expiresAt: event.expiresAt });
        return;
      case 'joined':
        if (s.stage === 'code') this.joined();
        return;
      case 'data':
        this.data(event.data);
        return;
      case 'left':
        if (!this.ended()) this.abort('cancelled');
        return;
      case 'closed':
        if (!this.ended()) this.fail(event.reason);
        return;
    }
  }

  /** Die Verbindung zum Vermittler ist weg; der Raum mit ihr. */
  linkLost(): void {
    if (!this.ended()) this.fail('notConnected');
  }

  /** „Erlauben“ oder „Ablehnen“. */
  answer(allow: boolean): void {
    const s = this.state;
    if (s.stage !== 'confirm') return;
    if (!allow) {
      this.sendNoise(s.send.encrypt(encodeJson({ type: 'reject' })));
      this.closeRoom();
      this.deps.log('Fernsteuerung: Koppeln abgelehnt.');
      this.fail('cancelled', false);
      return;
    }
    const grant = this.deps.grant();
    if (!grant) {
      this.abort('notConnected');
      return;
    }
    if (!this.deps.saveGuest(s.guest)) {
      this.abort('storage');
      return;
    }
    // Erst jetzt verlassen Name und Zugangsschlüssel diesen Rechner, über den verschlüsselten Weg.
    this.sendNoise(
      s.send.encrypt(encodeJson({ type: 'allow', name: this.deps.myName(), accessKey: grant.accessKey, relayName: grant.relayName })),
    );
    this.set({ stage: 'waiting', guest: s.guest, receive: s.receive });
  }

  cancel(): void {
    if (!this.ended()) this.sendData({ t: 'cancel' });
    this.closeRoom();
    if (!this.ended()) {
      this.undoGuest();
      this.state = { stage: 'failed', reason: 'cancelled' };
    }
  }

  private joined(): void {
    const nonce = newPairingNonce();
    const commit = commitment(this.room, this.ownKeys(), nonce);
    this.set({ stage: 'exchanging', nonce, commit, handshake: null, number: null, guest: null });
    this.sendData({ t: 'commit', c: b64(commit) });
  }

  private data(text: string): void {
    const s = this.state;
    const msg = parse(text);
    if (!msg || this.ended() || s.stage === 'opening' || s.stage === 'code') return;
    if (msg.t === 'cancel') {
      this.closeRoom();
      this.fail('cancelled');
      return;
    }
    try {
      if (s.stage === 'exchanging' && msg.t === 'keys' && !s.guest) {
        const keys = { ed: bytes(msg.ed, 32), x: bytes(msg.x, 32) };
        const guestNonce = bytes(msg.n, 32);
        const own = this.ownKeys();
        this.sendData({ t: 'reveal', ed: b64(own.ed), x: b64(own.x), n: b64(s.nonce) });
        const exchange = transcript(this.room, s.commit, { keys: own, nonce: s.nonce }, { keys, nonce: guestNonce });
        s.guest = { keys };
        s.number = checkNumber(exchange);
        s.handshake = new HandshakeKK({ initiator: false, prologue: pairingPrologue(exchange), s: this.own().x, rs: keys.x });
        return;
      }
      if (s.stage === 'exchanging' && msg.t === 'noise' && s.handshake && s.guest && s.number) {
        const hello = decodeJson(s.handshake.readMessage(bytes(msg.m)));
        const name = cleanMachineName(hello?.name);
        if (!name) throw new Error('Kein Name.');
        this.sendNoise(s.handshake.writeMessage(encodeJson({})));
        if (!s.handshake.send || !s.handshake.receive) throw new Error('Handshake nicht fertig.');
        const guest: PairedPeer = { id: identityId(s.guest.keys.ed), publicKey: s.guest.keys.x, name };
        this.set({ stage: 'confirm', number: s.number, guest, send: s.handshake.send, receive: s.handshake.receive });
        return;
      }
      if (s.stage === 'waiting' && msg.t === 'noise') {
        const reply = decodeJson(s.receive.decrypt(bytes(msg.m)));
        if (reply?.type !== 'saved') throw new Error('Nicht gespeichert.');
        // Beide haben gespeichert: Die Kopplung gilt, der Raum ist fertig.
        this.closeRoom();
        this.deps.log(`Fernsteuerung: „${s.guest.name}“ darf diesen Rechner steuern.`);
        this.set({ stage: 'done', guestName: s.guest.name });
        return;
      }
    } catch (err) {
      this.deps.log(`Fernsteuerung: Koppeln abgebrochen, unbrauchbare Nachricht (${err instanceof Error ? err.message : String(err)}).`);
    }
    this.abort('protocol');
  }

  private own(): OwnPairingKeys {
    if (!this.keys) throw new Error('Schlüssel fehlen.');
    return this.keys;
  }

  private ownKeys(): PairingKeys {
    const own = this.own();
    return { ed: own.ed, x: own.x.publicKey };
  }

  private sendNoise(message: Uint8Array): void {
    this.sendData({ t: 'noise', m: b64(message) });
  }

  private sendData(message: Record<string, unknown>): void {
    this.deps.sendRoom({ type: 'room', op: 'send', data: JSON.stringify(message) });
  }

  private closeRoom(): void {
    this.deps.sendRoom({ type: 'room', op: 'close' });
  }

  /** Bricht ab: sagt es der anderen Seite, schliesst den Raum und zeigt den Grund. */
  private abort(reason: PairingFailure): void {
    this.sendData({ t: 'cancel' });
    this.closeRoom();
    this.fail(reason);
  }

  private fail(reason: PairingFailure, notify = true): void {
    this.undoGuest();
    this.state = { stage: 'failed', reason };
    if (notify) this.deps.log(`Fernsteuerung: Koppeln gescheitert (${reason}).`);
    this.deps.changed();
  }

  /** Scheitert es nach „Erlauben“, aber vor „gespeichert“, gilt die Kopplung nicht: Der Gast kommt wieder heraus. */
  private undoGuest(): void {
    if (this.state.stage !== 'waiting') return;
    this.deps.removeGuest(this.state.guest.id);
    this.deps.log(`Fernsteuerung: „${this.state.guest.name}“ hat nicht gespeichert; die Kopplung gilt nicht.`);
  }

  private set(state: HostStage): void {
    this.state = state;
    this.deps.changed();
  }
}

// ---------- Gast: der Rechner, der steuern will ----------

export interface GuestPairingDeps {
  log(line: string): void;
  changed(): void;
  connector: RelayConnector;
  /** `ws://…/join` bzw. `wss://…/join` und dieselbe Adresse mit `http(s)`. */
  wsUrl: string;
  httpUrl: string;
  myName(): string;
  /**
   * Speichert nach „Erlauben“ und der eigenen Bestätigung den Vermittler und den Gastgeber in „Diese Rechner kann ich
   * steuern“; `false`, wenn es scheiterte. Liefert `active` vor dem Aufnehmen des Gastgebers `false` (abgebrochen),
   * nimmt es ihn nicht auf.
   */
  saveHost(peer: PairedPeer, relay: { accessKey: string; relayName: string | null }, active: () => boolean): Promise<boolean>;
}

/** Was „Erlauben“ des Gastgebers mitbrachte. */
interface Allowed {
  host: PairedPeer;
  accessKey: string;
  relayName: string | null;
}

type GuestStage =
  | { stage: 'joining' }
  | { stage: 'exchanging'; commit: Buffer | null; nonce: Uint8Array | null; number: string | null; handshake: HandshakeKK | null; host: PairingKeys | null }
  /**
   * Beide zeigen die Zahl. Gespeichert wird erst, wenn der eigene Nutzer bestätigt hat (`confirmed`) und „Erlauben“ des
   * Gastgebers da ist (`allowed`), in beliebiger Reihenfolge.
   */
  | {
      stage: 'compare';
      number: string;
      host: PairingKeys;
      send: CipherState;
      receive: CipherState;
      confirmed: boolean;
      allowed: Allowed | null;
    }
  | { stage: 'saving'; number: string }
  | { stage: 'done'; hostName: string }
  | { stage: 'failed'; reason: PairingFailure };

export class GuestPairing implements PairingBase {
  readonly role = 'guest';
  private state: GuestStage = { stage: 'joining' };
  private link: RelayLink | null = null;
  private keys: OwnPairingKeys | null = null;

  constructor(
    private readonly deps: GuestPairingDeps,
    /** Hash des Codes (hex). */
    private readonly room: string,
  ) {}

  /**
   * Tritt dem Raum bei, sobald die eigenen Schlüssel bereit sind: eine eigene Verbindung über `/join`, nur mit dem Hash
   * des Codes.
   */
  start(keys: OwnPairingKeys): void {
    if (this.ended()) return;
    this.keys = keys;
    let closed = false;
    const link = this.deps.connector.open(
      { wsUrl: this.deps.wsUrl, httpUrl: this.deps.httpUrl, headers: { [ROOM_HEADER]: this.room } },
      {
        open: () => {},
        message: (data) => {
          if (typeof data === 'string') this.message(data);
        },
        closed: (end) => {
          closed = true;
          this.link = null;
          if (this.ended() || this.state.stage === 'saving') return;
          if (end.failure) this.fail('unreachable');
          else this.fail(end.code === CLOSE_CODES.roomEnded && end.reason === 'abgelaufen' ? 'expired' : 'cancelled');
        },
      },
    );
    // Hat der Port das Ende schon während `open` gemeldet, gibt es keine Verbindung mehr.
    if (!closed) this.link = link;
  }

  view(): PairingView {
    const s = this.state;
    switch (s.stage) {
      case 'joining':
        return { role: 'guest', stage: 'joining' };
      case 'exchanging':
        return { role: 'guest', stage: 'exchanging' };
      case 'compare':
        return { role: 'guest', stage: 'compare', number: s.number, confirmed: s.confirmed };
      case 'saving':
        return { role: 'guest', stage: 'compare', number: s.number, confirmed: true };
      case 'done':
        return { role: 'guest', stage: 'done', hostName: s.hostName };
      case 'failed':
        return { role: 'guest', stage: 'failed', reason: s.reason };
    }
  }

  ended(): boolean {
    return this.state.stage === 'done' || this.state.stage === 'failed';
  }

  cancel(): void {
    if (!this.ended()) this.send({ t: 'cancel' });
    this.dropLink();
    if (!this.ended()) this.state = { stage: 'failed', reason: 'cancelled' };
  }

  /** Scheitert von aussen, etwa weil die Schlüssel nicht gespeichert werden konnten. */
  stop(reason: PairingFailure): void {
    if (!this.ended()) this.abort(reason);
  }

  /** „Zahl stimmt überein“: Ist „Erlauben“ schon da, wird gespeichert, sonst sobald es kommt. */
  confirm(): void {
    const s = this.state;
    if (s.stage !== 'compare' || s.confirmed) return;
    s.confirmed = true;
    this.deps.changed();
    if (s.allowed) void this.save(s, s.allowed);
  }

  private message(text: string): void {
    const s = this.state;
    if (s.stage === 'joining') {
      const result = parseJoinResult(text);
      if (!result) return this.abort('protocol');
      if (!result.ok) {
        this.dropLink();
        this.fail(refusal(result.reason));
        return;
      }
      this.set({ stage: 'exchanging', commit: null, nonce: null, number: null, handshake: null, host: null });
      return;
    }
    const msg = parse(text);
    if (!msg || this.ended()) return;
    if (msg.t === 'cancel') {
      this.dropLink();
      this.fail('cancelled');
      return;
    }
    try {
      const keys = this.keys;
      if (!keys) throw new Error('Schlüssel fehlen.');
      if (s.stage === 'exchanging' && msg.t === 'commit' && !s.commit) {
        s.commit = bytes(msg.c, 32);
        s.nonce = newPairingNonce();
        this.send({ t: 'keys', ed: b64(keys.ed), x: b64(keys.x.publicKey), n: b64(s.nonce) });
        return;
      }
      if (s.stage === 'exchanging' && msg.t === 'reveal' && s.commit && s.nonce && !s.host) {
        const host = { ed: bytes(msg.ed, 32), x: bytes(msg.x, 32) };
        const hostNonce = bytes(msg.n, 32);
        if (!revealMatches(s.commit, this.room, host, hostNonce)) {
          this.deps.log('Fernsteuerung: Koppeln abgebrochen, die Aufdeckung passt nicht zur Festlegung.');
          this.abort('mismatch');
          return;
        }
        const own = { ed: keys.ed, x: keys.x.publicKey };
        const exchange = transcript(this.room, s.commit, { keys: host, nonce: hostNonce }, { keys: own, nonce: s.nonce });
        s.host = host;
        s.number = checkNumber(exchange);
        s.handshake = new HandshakeKK({ initiator: true, prologue: pairingPrologue(exchange), s: keys.x, rs: host.x });
        this.sendNoise(s.handshake.writeMessage(encodeJson({ name: this.deps.myName() })));
        return;
      }
      if (s.stage === 'exchanging' && msg.t === 'noise' && s.handshake && s.host && s.number) {
        s.handshake.readMessage(bytes(msg.m));
        if (!s.handshake.send || !s.handshake.receive) throw new Error('Handshake nicht fertig.');
        this.set({
          stage: 'compare',
          number: s.number,
          host: s.host,
          send: s.handshake.send,
          receive: s.handshake.receive,
          confirmed: false,
          allowed: null,
        });
        return;
      }
      if (s.stage === 'compare' && msg.t === 'noise' && !s.allowed) {
        const answer = decodeJson(s.receive.decrypt(bytes(msg.m)));
        if (answer?.type === 'reject') {
          this.dropLink();
          this.fail('rejected');
          return;
        }
        const name = cleanMachineName(answer?.name);
        if (answer?.type !== 'allow' || !name || typeof answer.accessKey !== 'string' || answer.accessKey === '') {
          throw new Error('Keine Erlaubnis.');
        }
        const relayName = typeof answer.relayName === 'string' && answer.relayName !== '' ? answer.relayName : null;
        s.allowed = { host: { id: identityId(s.host.ed), publicKey: s.host.x, name }, accessKey: answer.accessKey, relayName };
        // Gespeichert wird nur, wenn der eigene Nutzer die Zahl bestätigt hat; ein „Erlauben“ allein genügt nie.
        if (s.confirmed) void this.save(s, s.allowed);
        return;
      }
    } catch (err) {
      this.deps.log(`Fernsteuerung: Koppeln abgebrochen, unbrauchbare Nachricht (${err instanceof Error ? err.message : String(err)}).`);
    }
    this.abort('protocol');
  }

  private async save(s: Extract<GuestStage, { stage: 'compare' }>, allowed: Allowed): Promise<void> {
    const { host, accessKey, relayName } = allowed;
    const saving: GuestStage = { stage: 'saving', number: s.number };
    this.set(saving);
    // Bricht der Nutzer währenddessen ab, nimmt das Speichern den Gastgeber nicht mehr auf.
    const saved = await this.deps.saveHost(host, { accessKey, relayName }, () => this.state === saving).catch(() => false);
    if (this.state !== saving) return;
    if (!saved) {
      this.abort('storage');
      return;
    }
    this.sendNoise(s.send.encrypt(encodeJson({ type: 'saved' })));
    this.deps.log(`Fernsteuerung: gekoppelt mit „${host.name}“.`);
    this.dropLink();
    this.set({ stage: 'done', hostName: host.name });
  }

  private sendNoise(message: Uint8Array): void {
    this.send({ t: 'noise', m: b64(message) });
  }

  private send(message: Record<string, unknown>): void {
    this.link?.send(JSON.stringify(message));
  }

  private dropLink(): void {
    const link = this.link;
    this.link = null;
    link?.close(CLOSE_CODES.normal, 'Koppeln beendet');
  }

  private abort(reason: PairingFailure): void {
    this.send({ t: 'cancel' });
    this.dropLink();
    this.fail(reason);
  }

  private fail(reason: PairingFailure): void {
    this.state = { stage: 'failed', reason };
    this.deps.log(`Fernsteuerung: Koppeln gescheitert (${reason}).`);
    this.deps.changed();
  }

  private set(state: GuestStage): void {
    this.state = state;
    this.deps.changed();
  }
}

/** Ein Koppeln, das scheiterte, bevor es begann (etwa ein Code mit falschen Zeichen); nur der Dialog zeigt den Grund. */
export class FailedPairing implements PairingBase {
  constructor(
    readonly role: 'host' | 'guest',
    private readonly reason: PairingFailure,
  ) {}

  view(): PairingView {
    return { role: this.role, stage: 'failed', reason: this.reason };
  }

  ended(): boolean {
    return true;
  }

  cancel(): void {}

  stop(): void {}
}

export type Pairing = HostPairing | GuestPairing | FailedPairing;

function refusal(reason: JoinRefusal): PairingFailure {
  return reason;
}

/** Eine Nachricht im Raum; `null` für alles ohne Art. */
function parse(text: string): (Record<string, unknown> & { t: string }) | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    return typeof record.t === 'string' ? (record as Record<string, unknown> & { t: string }) : null;
  } catch {
    return null;
  }
}

function b64(data: Uint8Array): string {
  return Buffer.from(data).toString('base64');
}

/** base64 als Bytes, mit der erwarteten Länge; wirft sonst. */
function bytes(value: unknown, length?: number): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('Kein base64.');
  const out = Buffer.from(value, 'base64');
  if (length !== undefined && out.length !== length) throw new Error('Falsche Länge.');
  return out;
}
