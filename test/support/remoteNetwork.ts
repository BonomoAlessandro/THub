// Test-Gerüst für Teststelle 1 mit mehreren Rechnern (Ticket 64, Spezifikation „Testentscheidungen“ → „Teststelle 1: zwei
// Kerne mit einem Vermittler dazwischen“): Jeder Rechner ist ein Workspace-Kern mit nachgemachten Ports (harness.ts) und
// der echten Fernsteuerung (remoteControl.ts samt machines.ts, Sitzungen und Koppeln). Dazwischen laufen die echten
// Regeln des Vermittlers (rules.ts, rooms.ts, login.ts) im Arbeitsspeicher, so verdrahtet wie im Durable Object
// (worker.ts): Lebenszeichen beantwortet die „Laufzeit“, der Alarm läuft über die Uhr.
//
// - Eine Uhr für alle (`FakeClock`): Zeit läuft nur mit `advance`; dabei kommen auch die Versprechen dazwischen zur Ruhe.
// - Jeder Rechner hat seine Strecke zum Vermittler (`Strand`), die sich in jeder Richtung trennen (`cut`), verzögern
//   (`delay`), stauen (`jam`/`release`) und ohne Schliessen verstummen lassen (`mute`/`unmute`) lässt. Auf einer
//   verstummten Strecke kommt auch kein neuer Aufbau zustande; der Port gibt nach 20 Sekunden auf wie der echte.
// - Ein Neustart ist eine neue Fernsteuerung (und ein neuer Kern) auf demselben Speicher und denselben Geheimnissen.
// - Seit Ticket 67 lässt sich eine Richtung auf eine Bandbreite begrenzen (`bandwidth`): Was gesendet wird, braucht
//   seine Zeit und wartet hinter dem, was vorher ging. Die Seiten eines Rechners messen Dauern mit einer eigenen,
//   monotonen Uhr wie in main.ts, die gegenüber der gemeinsamen schneller oder langsamer gehen kann (`driftPpm`); ihre
//   Wanduhr lässt sich verstellen, ohne dass Zeitgeber springen (`wallOffset`).
//
// Die Tickets 65 bis 71 bauen darauf: `machine.control.machines()` bietet die Sitzungen für Gastgeber- und Gast-Seite.
// Seit Ticket 65 laufen beide Seiten an jedem Rechner mit, angeschlossen wie in main.ts (`machine.sides`).
// Seit Ticket 68 hat jeder Rechner eine Zwischenablage im Speicher unter dem echten Port (`clipboardMemory`, `clipboard`)
// und Ordner für die Vorschläge (`folderTree`).
// Seit Ticket 71 zählt der Vermittler, was jeder Rechner schickt, wie Cloudflare (`counted`, `connects`), kann das
// Tageslimit spielen (`reachLimit`, `dailyLimit`), und `bufferedAmount` zeigt, was auf der Strecke nach oben noch nicht
// angekommen ist, ohne die ersten 448 KiB, die Electron auch nicht zeigt. Für Läufe über Stunden gibt es Spiegel, die
// jedes Stück sofort verarbeiten (`syncMirrors`), und Kerne ohne aufgehobene Ereignisse (`keepEvents: false`).
// Seit Ticket 72 startet ein Rechner auf Wunsch wie main.ts nach `remoteStartup`, etwa wie die installierte THub
// (`startup`).

import * as crypto from 'node:crypto';
import { MemoryClipboard, WatchedClipboard } from '../../src/main/clipboard';
import { FolderSuggester, type FolderEntry, type FolderFs } from '../../src/main/remote/folderSuggestions';
import type { RemoteStartup } from '../../src/main/remote/enabled';
import { createRemoteControl, type RemoteControl } from '../../src/main/remote/remoteControl';
import { startRemoteSides, type RemoteSides } from '../../src/main/remote/remoteSides';
import { utcDay } from '../../src/main/remote/usage';
import type { ProtocolInfo } from '../../src/main/remote/machines';
import type { RelayConnector, RelayEnd, RelayFailure, RelayLink, RelayLinkEvents, RelayTarget } from '../../src/main/remote/ports';
import { checkLogin, type RelayCrypto } from '../../src/relay/login';
import {
  CONNECT_PATH,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  JOIN_PATH,
  ROOM_HEADER,
  ROOM_LIFETIME_MS,
  SILENT_AFTER_MS,
  SILENT_CHECK_MS,
} from '../../src/relay/protocol';
import { RoomRules, type JoinerInfo, type Room, type RoomHost } from '../../src/relay/rooms';
import { isLive, RelayRules, type ConnectionInfo, type RelayHost } from '../../src/relay/rules';
import type { RemoteView } from '../../src/shared/remote';
import type { HostEntryView, GuestEntryView, MachinesCommand, MachinesView, PairingView } from '../../src/shared/remoteMachines';
import type { Clock, ShellInfo } from '../../src/main/workspace/ports';
import { FakeEnergy, FakeSecrets, MemoryRemoteStorage } from '../remote/remoteFakes';
import { FakeClock } from './fakes';
import { startTestApi, TestWorkspace, type RunningApi } from './harness';
import { syncHeadless } from './syncMirror';

/** Zeitgrenze für den Aufbau einer Verbindung im echten Port (relayConnection.ts). */
export const SETUP_TIMEOUT_MS = 20 * 1000;
/** Ticket 71: So viel Unterwegs-Sein zeigt `bufferedAmount` von Electron nicht (Ticket 59). */
export const INVISIBLE_BUFFER_BYTES = 448 * 1024;

/** Die Kryptografie der Anmeldung mit `node:crypto`, ohne Umweg über einen Thread: Die Versprechen sind sofort erfüllt. */
const syncCrypto: RelayCrypto = {
  sha256: (data) => Promise.resolve(new Uint8Array(crypto.createHash('sha256').update(data).digest())),
  verifyEd25519(publicKey, signature, data) {
    try {
      const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(publicKey).toString('base64url') }, format: 'jwk' });
      return Promise.resolve(crypto.verify(null, data, key, signature));
    } catch {
      return Promise.resolve(false);
    }
  },
  timingSafeEqual: (a, b) => crypto.timingSafeEqual(a, b),
};

// ---------- Strecke ----------

type Direction = 'up' | 'down';
type Which = Direction | 'both';

/** Eine Richtung einer Strecke: Verzögerung, Bandbreite, gestaut oder verstummt. */
class Lane {
  delayMs = 0;
  /** Bits pro Sekunde; 0 heisst unbegrenzt (Ticket 67). */
  bitsPerSecond = 0;
  mode: 'ok' | 'jammed' | 'muted' = 'ok';
  private queue: { fn: () => void; bytes: number }[] = [];
  /** Bis wann die Leitung mit dem beschäftigt ist, was schon unterwegs ist. */
  private busyUntil = 0;
  /** Ticket 71: Bytes, die geliefert werden sollen und noch nicht angekommen sind (gestaut oder unterwegs). */
  pendingBytes = 0;
  /** Ticket 71: das Höchste davon seit dem Anlegen bzw. `resetMax`. */
  maxPendingBytes = 0;

  constructor(private readonly clock: FakeClock) {}

  /**
   * Liefert etwas über diese Richtung; verstummt geht es verloren, gestaut wartet es auf `release`. Mit Bandbreite
   * braucht es `bytes` entsprechend Zeit, hinter allem, was vorher ging.
   */
  deliver(fn: () => void, bytes = 0): void {
    if (this.mode === 'muted') return;
    this.pendingBytes += bytes;
    if (this.pendingBytes > this.maxPendingBytes) this.maxPendingBytes = this.pendingBytes;
    const arrive = () => {
      this.pendingBytes -= bytes;
      fn();
    };
    if (this.mode === 'jammed') {
      this.queue.push({ fn: arrive, bytes });
      return;
    }
    this.send(arrive, bytes);
  }

  release(): void {
    if (this.mode === 'jammed') this.mode = 'ok';
    const queued = this.queue;
    this.queue = [];
    for (const { fn, bytes } of queued) this.send(fn, bytes);
  }

  resetMax(): void {
    this.maxPendingBytes = this.pendingBytes;
  }

  private send(fn: () => void, bytes: number): void {
    if (this.bitsPerSecond <= 0) {
      this.clock.schedule(this.delayMs, fn);
      return;
    }
    const now = this.clock.now();
    const start = Math.max(now, this.busyUntil);
    this.busyUntil = start + (bytes * 8 * 1000) / this.bitsPerSecond;
    this.clock.schedule(this.busyUntil - now + this.delayMs, fn);
  }

  /** Was gestaut wartet. */
  get waiting(): number {
    return this.queue.length;
  }
}

/**
 * Die Strecke eines Rechners zum Vermittler: `up` zum Vermittler, `down` zurück. Für Gastgeber–Vermittler die Strecke des
 * Gastgebers, für Vermittler–Gast die des Gasts.
 */
export class Strand {
  readonly up: Lane;
  readonly down: Lane;
  /** Die Verbindungen über diese Strecke, auch solche im Aufbau. */
  readonly connections = new Set<Connection>();
  /** Wie viele Verbindungen THub über diese Strecke aufzubauen begann (zum Vermittler und zum Raum). */
  attempts = 0;

  constructor(
    private readonly net: TestNetwork,
    readonly name: string,
  ) {
    this.up = new Lane(net.clock);
    this.down = new Lane(net.clock);
  }

  private lanes(which: Which): Lane[] {
    return which === 'both' ? [this.up, this.down] : [this[which]];
  }

  /** Jede Lieferung braucht so lange. */
  delay(ms: number, which: Which = 'both'): void {
    for (const lane of this.lanes(which)) lane.delayMs = ms;
  }

  /** Begrenzt die Bandbreite (Bits pro Sekunde; 0 unbegrenzt), Ticket 67. */
  bandwidth(bitsPerSecond: number, which: Which = 'both'): void {
    for (const lane of this.lanes(which)) lane.bitsPerSecond = bitsPerSecond;
  }

  /** Staut alles, bis `release`; danach kommt es in seiner Reihenfolge. */
  jam(which: Which = 'both'): void {
    for (const lane of this.lanes(which)) lane.mode = 'jammed';
  }

  release(which: Which = 'both'): void {
    for (const lane of this.lanes(which)) lane.release();
  }

  /** Verstummt, ohne zu schliessen: Alles geht verloren, auch ein neuer Aufbau; niemand erfährt etwas. */
  mute(which: Which = 'both'): void {
    for (const lane of this.lanes(which)) lane.mode = 'muted';
  }

  unmute(which: Which = 'both'): void {
    for (const lane of this.lanes(which)) if (lane.mode === 'muted') lane.mode = 'ok';
  }

  /** Trennt jetzt (wie ein Abbruch von TCP): Beide Enden erfahren es sofort, Unterwegs-Gebliebenes geht verloren. */
  cut(): void {
    for (const connection of [...this.connections]) connection.cut();
  }
}

// ---------- Verbindung ----------

/** Eine Verbindung von THub zum Vermittler, wie der Port Vermittler-Verbindung sie liefert. */
export class Connection {
  socket: RelaySocket | null = null;
  private opened = false;
  /** Ereignisse zählen nicht mehr: Ende gemeldet oder vom Besitzer aufgegeben. */
  private done = false;
  private setupTimer: (() => void) | null = null;
  readonly link: RelayLink;

  constructor(
    private readonly net: TestNetwork,
    readonly strand: Strand,
    readonly target: RelayTarget,
    private readonly events: RelayLinkEvents,
  ) {
    strand.connections.add(this);
    strand.attempts++;
    this.setupTimer = net.clock.schedule(SETUP_TIMEOUT_MS, () => {
      this.setupTimer = null;
      if (!this.opened) this.finish({ code: 1006, reason: 'Zeitgrenze für den Aufbau', failure: { kind: 'timeout' } });
    });
    strand.up.deliver(() => void net.relay.arrive(this));
    this.link = {
      send: (data) => {
        if (this.done || !this.opened) return;
        const bytes = typeof data === 'string' ? data : new Uint8Array(data);
        this.strand.up.deliver(() => this.net.relay.fromClient(this, bytes), bytes.length);
      },
      // Ticket 71: wie bei Electron, was noch nicht im Netz ist; die ersten 448 KiB (je `send()` rund 128 KiB und 320 KiB
      // Puffer dahinter, Ticket 59) sieht man nicht.
      bufferedAmount: () => (this.done ? 0 : Math.max(0, this.strand.up.pendingBytes - INVISIBLE_BUFFER_BYTES)),
      close: () => {
        if (this.done) return;
        this.done = true;
        this.clearSetup();
        this.strand.connections.delete(this);
        // Der Vermittler erfährt es über die Strecke, wie über ein Close-Frame; verstummt nie.
        this.strand.up.deliver(() => this.net.relay.closedByClient(this));
      },
    };
  }

  /** Der Vermittler nimmt an (über `down` geliefert). */
  accepted(): void {
    if (this.done) return;
    this.opened = true;
    this.clearSetup();
    this.events.open();
  }

  /**
   * Der Vermittler lehnt ab (über `down` geliefert). Den Grund liest der echte Port mit einer Frage an den Vermittler
   * (`asked`, Ticket 71); ohne Antwort (Zeitgrenze, kein Netz) fragt er nicht.
   */
  refused(failure: RelayFailure): void {
    const asked = failure.kind === 'access' || failure.kind === 'clock' || failure.kind === 'dailyLimit' || failure.kind === 'error';
    this.finish({ code: 1006, reason: '', failure, ...(asked ? { asked } : {}) });
  }

  message(data: string | Uint8Array): void {
    if (this.done || !this.opened) return;
    this.events.message(data);
  }

  /** Der Vermittler hat geschlossen (über `down` geliefert). */
  closedByRelay(code: number, reason: string): void {
    this.finish({ code, reason });
    this.net.relay.dropSocket(this);
  }

  cut(): void {
    this.net.relay.dropSocket(this, true);
    this.finish({ code: 1006, reason: '' });
  }

  private finish(end: RelayEnd): void {
    if (this.done) return;
    this.done = true;
    this.clearSetup();
    this.strand.connections.delete(this);
    this.events.closed(end);
  }

  private clearSetup(): void {
    this.setupTimer?.();
    this.setupTimer = null;
  }
}

// ---------- Vermittler ----------

/** Eine Verbindung im „Durable Object“: Anhang, Tags und Zeit des letzten Lebenszeichens. */
export class RelaySocket {
  info: ConnectionInfo | null = null;
  joiner: JoinerInfo | null = null;
  heartbeat: number | null = null;
  constructor(
    readonly connection: Connection,
    readonly tags: string[],
  ) {}
}

export interface MemoryRelayOptions {
  silentAfterMs?: number;
  checkMs?: number;
  roomMs?: number;
  /** So weit geht die Uhr des Vermittlers anders als die der Rechner (etwa für „Uhr“ und das Ende eines Raums). */
  skewMs?: number;
}

/**
 * Der Vermittler im Arbeitsspeicher: die echten Regeln für Rechner und Räume und die echte Anmeldung, verdrahtet wie in
 * worker.ts. Alles an Rechner geht über deren Strecke.
 */
export class MemoryRelay {
  sockets: RelaySocket[] = [];
  room: Room | null = null;
  private alarmAt: number | null = null;
  private cancelAlarm: (() => void) | null = null;
  /** Alle Pakete, wie sie beim Vermittler ankamen, ältestes zuerst (etwa für „was ging über die Sitzung“). */
  readonly packets: { from: string; to: string; payload: Uint8Array; at: number }[] = [];
  /** Text der Räume in beiden Richtungen. */
  readonly roomTexts: { from: 'owner' | 'joiner'; text: string }[] = [];
  /**
   * Für Prüfungen ein Vermittler, der Pakete verändert, wiederholt oder verwirft: liefert die Inhalte, die er statt des
   * angekommenen weiterleitet (leer: verworfen); `undefined` lässt es unverändert.
   */
  tamperPacket: ((packet: { from: string; to: string; payload: Uint8Array; at: number }) => Uint8Array[] | undefined) | null =
    null;
  /** Für Prüfungen ein Vermittler, der Text im Raum ändert; `null` verwirft ihn. */
  tamperRoom: ((from: 'owner' | 'joiner', text: string) => string | null) | null = null;
  /**
   * Ticket 71: Nachrichten an den Vermittler, wie Cloudflare sie zählt: je angemeldetem Rechner (Kennung) alles, was er
   * schickt (Pakete, Lebenszeichen, Text zum Raum), dazu jeder Aufbau (`connects`, ohne Absender).
   */
  readonly counted = new Map<string, number>();
  /** Ticket 71: davon die Lebenszeichen, je Rechner. */
  readonly pings = new Map<string, number>();
  connects = 0;
  /** Ticket 71: Pakete aufheben (`packets`); für lange Läufe ausschaltbar, dann zählen nur `counted` und `connects`. */
  keepPackets = true;
  /** Ticket 71: Das Tageslimit ist erreicht: Jeder Aufbau wird abgelehnt, wie es der Worker bzw. Cloudflare (1027) tut. */
  dailyLimit = false;

  constructor(
    private readonly net: TestNetwork,
    private readonly options: MemoryRelayOptions = {},
  ) {}

  /** Die Uhr des Vermittlers. */
  now(): number {
    return this.net.clock.now() + (this.options.skewMs ?? 0);
  }

  /** Ein Aufbau ist angekommen: Anmeldung prüfen bzw. dem Raum beitreten. */
  async arrive(connection: Connection): Promise<void> {
    const url = new URL(connection.target.wsUrl);
    const now = this.now();
    this.connects++;
    if (this.dailyLimit) {
      connection.strand.down.deliver(() => connection.refused({ kind: 'dailyLimit' }));
      return;
    }
    if (url.pathname === JOIN_PATH) {
      const socket = new RelaySocket(connection, ['join']);
      connection.socket = socket;
      this.sockets.push(socket);
      connection.strand.down.deliver(() => connection.accepted());
      this.rooms().join(socket, connection.target.headers[ROOM_HEADER] ?? '', now);
      return;
    }
    if (url.pathname !== CONNECT_PATH) {
      connection.strand.down.deliver(() => connection.refused({ kind: 'error', detail: '404' }));
      return;
    }
    const headers = Object.fromEntries(Object.entries(connection.target.headers).map(([k, v]) => [k.toLowerCase(), v]));
    const login = await checkLogin(
      { header: (name) => headers[name.toLowerCase()] ?? null, hostAndPath: `${url.host}${url.pathname}` },
      this.net.accessKey,
      this.now(),
      syncCrypto,
    );
    if (!login.ok) {
      const failure: RelayFailure = login.reason === 'clock' ? { kind: 'clock', relayTime: login.time } : { kind: 'access' };
      connection.strand.down.deliver(() => connection.refused(failure));
      return;
    }
    const { rules, rooms } = this.parts();
    if (rules.alarmWantedFor(login.id, now)) this.alarmBy(now + this.checkMs());
    const socket = new RelaySocket(connection, [login.id]);
    connection.socket = socket;
    this.sockets.push(socket);
    connection.strand.down.deliver(() => connection.accepted());
    rooms.ownerConnected(login.id, now);
    rules.accept(socket, login.id, now);
  }

  /** Eine Nachricht eines Rechners oder Beitretenden; das Lebenszeichen beantwortet die „Laufzeit“. */
  fromClient(connection: Connection, data: string | Uint8Array): void {
    const socket = connection.socket;
    if (!socket || !this.sockets.includes(socket)) return;
    const now = this.now();
    const sender = socket.info?.id ?? 'join';
    this.counted.set(sender, (this.counted.get(sender) ?? 0) + 1);
    if (data === HEARTBEAT_REQUEST) this.pings.set(sender, (this.pings.get(sender) ?? 0) + 1);
    if (data === HEARTBEAT_REQUEST) {
      socket.heartbeat = now;
      this.toClient(socket, HEARTBEAT_RESPONSE);
      return;
    }
    const { rules, rooms } = this.parts();
    if (socket.joiner) {
      if (typeof data !== 'string') {
        rooms.joinerMessage(socket, data, now);
        return;
      }
      this.roomTexts.push({ from: 'joiner', text: data });
      const text = this.tamperRoom ? this.tamperRoom('joiner', data) : data;
      if (text !== null) rooms.joinerMessage(socket, text, now);
      return;
    }
    if (typeof data === 'string') {
      this.roomTexts.push({ from: 'owner', text: data });
      const text = this.tamperRoom ? this.tamperRoom('owner', data) : data;
      if (text !== null && isLive(socket.info) && rooms.ownerMessage(socket.info.id, text, now)) this.alarmBy(rooms.nextAlarm());
      return;
    }
    if (!isLive(socket.info) || data.length < 32) {
      rules.message(socket, data, now);
      return;
    }
    const packet = {
      from: socket.info.id,
      to: Buffer.from(data.subarray(0, 32)).toString('hex'),
      payload: data.slice(32),
      at: now,
    };
    if (this.keepPackets) this.packets.push(packet);
    const replaced = this.tamperPacket?.(packet);
    if (!replaced) {
      rules.message(socket, data, now);
      return;
    }
    for (const payload of replaced) this.inject(packet.from, packet.to, payload);
  }

  /** Für Prüfungen: Text an alle Beigetretenen, als käme er vom Rechner des Raums (ein Vermittler, der etwas unterschiebt). */
  sendToJoiners(text: string): void {
    for (const s of this.sockets) if (s.joiner && s.joiner.endedAt === undefined) this.toClient(s, text);
  }

  /** Leitet einen Inhalt weiter, als hätte ihn dieser Rechner geschickt (etwa ein wiederholtes altes Paket). */
  inject(from: string, to: string, payload: Uint8Array): void {
    const socket = this.sockets.find((s) => isLive(s.info) && s.info!.id === from);
    if (!socket) return;
    const data = new Uint8Array(32 + payload.length);
    data.set(Buffer.from(to, 'hex'), 0);
    data.set(payload, 32);
    this.rules().message(socket, data, this.now());
  }

  /** Ein Rechner hat geschlossen (Close-Frame kam an). */
  closedByClient(connection: Connection): void {
    this.dropSocket(connection, true);
  }

  /** Die Verbindung ist weg (geschlossen oder abgebrochen); bei `notify` erfahren es die Regeln. */
  dropSocket(connection: Connection, notify = false): void {
    const socket = connection.socket;
    if (!socket || !this.sockets.includes(socket)) return;
    if (notify) this.gone(socket);
    this.sockets = this.sockets.filter((s) => s !== socket);
  }

  private gone(socket: RelaySocket): void {
    const now = this.now();
    const { rules, rooms } = this.parts();
    if (socket.joiner) {
      rooms.joinerGone(socket, now);
      return;
    }
    const info = socket.info;
    rules.disconnected(socket, now);
    if (info && rules.liveSockets(info.id).length === 0) rooms.ownerGone(info.id, now);
  }

  private toClient(socket: RelaySocket, data: string | Uint8Array): void {
    socket.connection.strand.down.deliver(() => socket.connection.message(data), data.length);
  }

  private host(): RelayHost<RelaySocket> {
    return {
      sockets: (id) => (id === undefined ? [...this.sockets] : this.sockets.filter((s) => s.tags.includes(id))),
      info: (s) => (s.info ? { ...s.info } : null),
      setInfo: (s, info) => {
        s.info = { ...info };
      },
      lastHeartbeat: (s) => s.heartbeat,
      send: (s, data) => {
        if (!this.sockets.includes(s)) return false;
        this.toClient(s, typeof data === 'string' ? data : new Uint8Array(data));
        return true;
      },
      close: (s, code, reason) => {
        s.connection.strand.down.deliver(() => s.connection.closedByRelay(code, reason));
      },
    };
  }

  rules(): RelayRules<RelaySocket> {
    return new RelayRules(this.host(), { silentAfterMs: this.options.silentAfterMs ?? SILENT_AFTER_MS });
  }

  private parts(): { rules: RelayRules<RelaySocket>; rooms: RoomRules<RelaySocket> } {
    const rules = this.rules();
    return { rules, rooms: this.roomsWith(rules) };
  }

  private rooms(): RoomRules<RelaySocket> {
    return this.roomsWith(this.rules());
  }

  private roomsWith(rules: RelayRules<RelaySocket>): RoomRules<RelaySocket> {
    const machines = this.host();
    const host: RoomHost<RelaySocket> = {
      joiners: () => this.sockets.filter((s) => s.tags.includes('join')),
      joinerInfo: (s) => (s.joiner ? { ...s.joiner } : null),
      setJoinerInfo: (s, info) => {
        s.joiner = { ...info };
      },
      owners: (id) => rules.liveSockets(id),
      send: (s, data) => machines.send(s, data),
      close: (s, code, reason) => machines.close(s, code, reason),
    };
    return new RoomRules(
      host,
      {
        load: () => (this.room ? { ...this.room } : null),
        save: (room) => {
          this.room = room ? { ...room } : null;
        },
      },
      { lifetimeMs: this.options.roomMs ?? ROOM_LIFETIME_MS },
    );
  }

  private checkMs(): number {
    return this.options.checkMs ?? SILENT_CHECK_MS;
  }

  /** Wie `alarmBy` im Durable Object: Ein früherer Alarm bleibt. */
  private alarmBy(due: number | null): void {
    if (due === null || (this.alarmAt !== null && this.alarmAt <= due)) return;
    this.setAlarm(due);
  }

  private setAlarm(due: number): void {
    this.cancelAlarm?.();
    this.alarmAt = due;
    this.cancelAlarm = this.net.clock.schedule(due - this.now(), () => this.alarm());
  }

  private alarm(): void {
    this.alarmAt = null;
    this.cancelAlarm = null;
    const now = this.now();
    const { rules, rooms } = this.parts();
    const again = rules.alarm(now).again;
    rooms.alarm(now);
    const roomDue = rooms.nextAlarm();
    const next = again ? Math.min(now + this.checkMs(), roomDue ?? Infinity) : roomDue;
    if (next !== null && next !== Infinity) this.setAlarm(next);
  }

  /** Die Kennungen der Rechner, die gerade zählen. */
  present(): string[] {
    return this.sockets.filter((s) => isLive(s.info)).map((s) => s.info!.id);
  }

  /**
   * Ticket 71: Das Tageslimit wird erreicht: Bestehende Verbindungen brechen ab, und jeder neue Aufbau wird abgelehnt, bis
   * `dailyLimit` wieder aus ist.
   */
  reachLimit(): void {
    this.dailyLimit = true;
    for (const socket of [...this.sockets]) socket.connection.cut();
  }

  /** Ticket 71: Wie viele Nachrichten dieser Rechner geschickt hat, wie Cloudflare sie zählt (ohne den Aufbau). */
  countOf(id: string): number {
    return this.counted.get(id) ?? 0;
  }
}

// ---------- Rechner ----------

export interface TestMachineOptions {
  /** Der Windows-Name; Vorgabe der Name des Rechners im Test. */
  hostName?: string;
  /** Mit eingerichtetem Vermittler starten (wie `THUB_TEST_RELAY`). */
  relay?: boolean;
  appVersion?: string;
  protocol?: Partial<ProtocolInfo>;
  /**
   * Ticket 65: Der Kern bekommt die echte lokale Schnittstelle auf 127.0.0.1 (Starter, Hooks, MCP), etwa für Claude-Tabs
   * und Aufgaben.
   */
  api?: boolean;
  /**
   * Ticket 67: Die monotone Uhr der Gastgeber- und Gast-Seite (Dauern, Sendezeiten von Eingaben) geht gegenüber der
   * gemeinsamen um so viele Millionstel schneller (positiv) oder langsamer. Zeitgeber laufen mit der gemeinsamen Uhr.
   */
  driftPpm?: number;
  /** Ticket 68: die Shells dieses Rechners; ohne Angabe die des Gerüsts (PowerShell 7, Windows PowerShell, cmd). */
  shells?: ShellInfo[];
  /** Ticket 71: Spiegel, die jedes Stück sofort verarbeiten (syncMirror.ts), für lange Läufe mit nachgemachter Zeit. */
  syncMirrors?: boolean;
  /** Ticket 71: Ereignisse des Kerns nicht aufheben, für sehr viel Ausgabe. */
  keepEvents?: boolean;
  /** Ticket 71: So viele eigene Nachrichten hat dieser Rechner heute (UTC) schon gezählt, wie aus der Datei. */
  usage?: number;
  /**
   * Ticket 72: Start wie in main.ts nach `remoteStartup` (`remote/enabled.ts`), etwa wie die installierte THub: ob ein
   * Vermittler ohne TLS gilt und welcher aus der Umgebung eingerichtet ist. Ersetzt `relay`; ohne Angabe gelten
   * Vermittler ohne TLS wie im Testmodus.
   */
  startup?: Pick<RemoteStartup, 'allowLocalRelay' | 'testRelay'>;
}

/** Ein Rechner: Workspace-Kern mit nachgemachten Ports und echte Fernsteuerung, über seine Strecke am Vermittler. */
export class TestMachine {
  readonly storage = new MemoryRemoteStorage();
  readonly secrets = new FakeSecrets();
  readonly energy = new FakeEnergy();
  readonly strand: Strand;
  readonly workspace: TestWorkspace;
  readonly logs: string[] = [];
  control!: RemoteControl;
  /** Ticket 65: Gastgeber- und Gast-Seite, nach einem Neustart neu. */
  sides!: RemoteSides;
  /** Was die Oberfläche bekommen hat, ältestes zuerst; nach einem Neustart weiter. */
  readonly views: RemoteView[] = [];
  /**
   * Ticket 67: So weit geht die Wanduhr der Seiten anders als die gemeinsame Uhr, etwa nach einer Korrektur der Uhrzeit;
   * jederzeit änderbar. Zeitgeber und die monotone Uhr berührt es nicht.
   */
  wallOffset = 0;
  /**
   * Ticket 68: die Zwischenablage dieses Rechners (wie im Testmodus der App im Speicher; `put` spielt ein anderes
   * Programm) und darüber der echte Port mit der gemeinsamen Uhr. Sie überdauert einen Neustart, wie die von Windows.
   */
  readonly clipboardMemory = new MemoryClipboard(undefined, () => undefined);
  readonly clipboard: WatchedClipboard;
  /** Ticket 68: Ordner dieses Rechners für die Vorschläge: Ordner in Kleinbuchstaben mit `\` am Ende → Einträge. */
  readonly folderTree: Record<string, FolderEntry[]> = {};

  constructor(
    private readonly net: TestNetwork,
    readonly name: string,
    private options: TestMachineOptions = {},
    api: RunningApi | null = null,
  ) {
    this.strand = new Strand(net, name);
    // Seit Ticket 70 mit demselben Port Energie wie die Fernsteuerung, wie in main.ts.
    this.workspace = new TestWorkspace(
      {
        clock: net.clock,
        energy: this.energy,
        shells: options.shells,
        // Ticket 71: Spiegel, die sofort verarbeiten, und ohne aufgehobene Ereignisse für lange Läufe.
        ...(options.syncMirrors ? { mirrorLoad: syncHeadless } : {}),
        ...(options.keepEvents === false ? { keepEvents: false } : {}),
      },
      api,
    );
    // Ticket 71: eine Zählung vom heutigen Tag, wie sie in `fernsteuerung.json` stünde.
    if (options.usage !== undefined) {
      this.storage.file = { version: 1, usage: { day: utcDay(net.clock.now()), sent: options.usage, peers: {} } };
    }
    this.clipboard = new WatchedClipboard(this.clipboardMemory, () => Promise.resolve(this.clipboardMemory), net.clock);
  }

  /** Ticket 68: das Dateisystem für die Vorschläge, aus `folderTree`. */
  private folderFs(): FolderFs {
    return {
      list: (dir) => {
        const entries = this.folderTree[dir.toLowerCase()];
        return entries ? Promise.resolve(entries) : Promise.reject(new Error('ENOENT'));
      },
      isDirectory: (dir) => {
        const key = dir.toLowerCase();
        return Promise.resolve(key in this.folderTree || `${key}\\` in this.folderTree);
      },
    };
  }

  private connector(): RelayConnector {
    return {
      open: (target, events) => new Connection(this.net, this.strand, target, events).link,
      online: () => this.strand.up.mode !== 'muted',
    };
  }

  /**
   * Startet die Fernsteuerung; mit `relay` wie mit `THUB_TEST_RELAY` und `THUB_TEST_RELAY_KEY`, mit `startup` wie main.ts
   * nach `remoteStartup`.
   */
  async start(): Promise<void> {
    const { startup } = this.options;
    this.control = createRemoteControl({
      connector: this.connector(),
      clock: this.net.clock,
      storage: this.storage,
      secrets: this.secrets,
      energy: this.energy,
      allowLocalRelay: startup ? startup.allowLocalRelay : true,
      log: (line) => this.logs.push(line),
      hostName: this.options.hostName ?? this.name,
      appVersion: this.options.appVersion ?? '0.9.1',
      protocol: this.options.protocol,
    });
    const control = this.control;
    control.subscribe(() => this.views.push(control.fullView()));
    // Seit Ticket 66 mit den echten Spiegeln des Kerns, wie in main.ts.
    this.sides = startRemoteSides(
      this.workspace.workspace,
      control,
      this.wallClock(),
      this.workspace.mirrors,
      this.elapsed(),
      // Ticket 68: Zwischenablage und Vorschläge für Ordner, wie in main.ts.
      { clipboard: this.clipboard, folders: new FolderSuggester(this.folderFs(), this.net.clock) },
    );
    const relay = this.options.relay ? { address: this.net.address, accessKey: this.net.accessKey } : null;
    await control.start(startup ? startup.testRelay : relay);
    await this.net.settle();
  }

  /** Die Wanduhr der Seiten: die gemeinsame, verstellt um `wallOffset`; Zeitgeber mit der gemeinsamen. */
  private wallClock(): Clock {
    const clock = this.net.clock;
    return {
      now: () => clock.now() + this.wallOffset,
      schedule: (ms, callback) => clock.schedule(ms, callback),
    };
  }

  /** Die monotone Uhr der Seiten (wie `performance.now()` in main.ts): mit `driftPpm` schneller oder langsamer. */
  private elapsed(): () => number {
    const ppm = this.options.driftPpm ?? 0;
    const clock = this.net.clock;
    const base = clock.now();
    return () => (clock.now() - base) * (1 + ppm / 1e6);
  }

  /** Ein Neustart von THub: geordnet beendet, dann neu auf demselben Speicher; optional mit anderen Angaben. */
  async restart(options: Partial<TestMachineOptions> = {}): Promise<void> {
    this.stop();
    await this.net.settle();
    await this.workspace.restart();
    this.options = { ...this.options, ...options };
    await this.start();
  }

  /** THub endet (ohne Neustart). */
  stop(): void {
    this.sides.stop();
    this.control.shutdown();
  }

  get id(): string {
    const id = this.control.identityId();
    if (!id) throw new Error(`${this.name} hat noch keine Kennung`);
    return id;
  }

  view(): RemoteView {
    return this.control.fullView();
  }

  get machines(): MachinesView {
    const machines = this.control.fullView().machines;
    if (!machines) throw new Error('Keine Rechner in der Ansicht');
    return machines;
  }

  get pairing(): PairingView | null {
    return this.machines.pairing;
  }

  command(command: MachinesCommand | { type: 'forgetRelay' }): void {
    this.control.command(command);
  }

  /** Ein Eintrag aus „Diese Rechner kann ich steuern“. */
  host(machine: TestMachine): HostEntryView | undefined {
    return this.machines.hosts.find((h) => h.id === machine.id);
  }

  /** Ein Eintrag aus „Dürfen diesen Rechner steuern“. */
  guest(machine: TestMachine): GuestEntryView | undefined {
    return this.machines.guests.find((g) => g.id === machine.id);
  }

  /** Zustand des Rechners `machine` in „Diese Rechner kann ich steuern“, als Wort. */
  stateOf(machine: TestMachine): string | undefined {
    return this.host(machine)?.state.kind;
  }
}

// ---------- Netz ----------

export interface TestNetworkOptions extends MemoryRelayOptions {
  /** Startzeit der Uhr. */
  now?: number;
}

/** Ein Vermittler, mehrere Rechner, eine Uhr. */
export class TestNetwork {
  readonly clock: FakeClock;
  readonly relay: MemoryRelay;
  readonly address = 'http://127.0.0.1:8787';
  readonly accessKey = `zugang-${crypto.randomBytes(16).toString('hex')}`;
  readonly machines: TestMachine[] = [];

  constructor(options: TestNetworkOptions = {}) {
    this.clock = new FakeClock(options.now ?? Date.UTC(2026, 11, 9, 10, 0, 0));
    this.relay = new MemoryRelay(this, options);
  }

  /** Ein neuer, gestarteter Rechner. */
  async machine(name: string, options: TestMachineOptions = {}): Promise<TestMachine> {
    const machine = new TestMachine(this, name, options, options.api ? await startTestApi() : null);
    this.machines.push(machine);
    await machine.start();
    return machine;
  }

  /** Bis nichts mehr ansteht: erfüllte Versprechen und Lieferungen ohne Verzögerung. */
  async settle(): Promise<void> {
    for (let i = 0; i < 2000; i++) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (this.clock.pendingDelays().some((d) => d <= 0)) {
        this.clock.advance(0);
        continue;
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (!this.clock.pendingDelays().some((d) => d <= 0)) return;
    }
    throw new Error('Das Netz kommt nicht zur Ruhe');
  }

  /** Lässt die Zeit laufen, Zeitgeber für Zeitgeber, und dazwischen alles zur Ruhe kommen. */
  async advance(ms: number): Promise<void> {
    const end = this.clock.now() + ms;
    await this.settle();
    for (;;) {
      const next = Math.min(...this.clock.pendingDelays().filter((d) => d > 0), Infinity);
      const remaining = end - this.clock.now();
      if (remaining <= 0) break;
      this.clock.advance(Math.min(next, remaining));
      await this.settle();
    }
  }

  /**
   * Koppelt: `host` öffnet den Raum (die Freigabe muss an sein), `guest` tritt mit dem Code bei, `host` erlaubt, `guest`
   * bestätigt die Zahl (mit `guestFirst` in umgekehrter Reihenfolge); danach schliessen beide den Dialog. Liefert die
   * beiden Prüfzahlen.
   */
  async pair(
    host: TestMachine,
    guest: TestMachine,
    options: { allow?: boolean; guestFirst?: boolean } = {},
  ): Promise<{ host: string; guest: string }> {
    host.command({ type: 'startPairing' });
    await this.settle();
    const code = host.pairing;
    if (code?.stage !== 'code') throw new Error(`Kein Code: ${JSON.stringify(code)}`);
    guest.command({ type: 'joinPairing', address: this.address, code: code.code });
    await this.settle();
    const atHost = host.pairing;
    const atGuest = guest.pairing;
    if (atHost?.stage !== 'confirm' || atGuest?.stage !== 'compare') {
      throw new Error(`Keine Prüfzahl: ${JSON.stringify(atHost)} / ${JSON.stringify(atGuest)}`);
    }
    const answers = [
      () => host.command({ type: 'answerPairing', allow: options.allow ?? true }),
      () => guest.command({ type: 'answerPairing', allow: true }),
    ];
    if (options.guestFirst) answers.reverse();
    for (const answer of answers) {
      answer();
      await this.settle();
    }
    host.command({ type: 'cancelPairing' });
    guest.command({ type: 'cancelPairing' });
    await this.settle();
    return { host: atHost.number, guest: atGuest.number };
  }
}
