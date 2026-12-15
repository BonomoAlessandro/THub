// Gekoppelte Rechner und ihre Sitzungen (Ticket 64, Spezifikation „Koppeln“, „Freigabe“, „Verschlüsselte Sitzung“ und
// „Verbindung“). Ohne Electron; die Fernsteuerung (remoteControl.ts) hält die Verbindung zum Vermittler und reicht
// Anwesenheit, Pakete und Meldungen zum Raum hierher.
//
// - Name dieses Rechners (Vorgabe der Windows-Name), die Freigabe und die beiden Listen: „Dürfen diesen Rechner steuern“
//   (hier „Gäste“) und „Diese Rechner kann ich steuern“ („Gastgeber“). Eine Kopplung gilt für eine Richtung; derselbe
//   Rechner noch einmal in derselben Richtung ersetzt den alten Eintrag.
// - Als Gast baut THub zu jedem anwesenden Gastgeber der Liste eine Sitzung auf (session.ts). Bleibt ein Aufbau ohne
//   Antwort, versucht es der Gast nach 5 Sekunden erneut, dann wachsend bis 60. Sagt der Gastgeber „nicht freigegeben“,
//   „Update nötig“ oder „unbekannt“, wartet der Gast, bis der Gastgeber die Freigabe meldet, neu beim Vermittler
//   erscheint oder die eigene Verbindung neu entsteht.
// - Als Gastgeber nimmt THub eine Sitzung nur an, wenn die Freigabe an ist und der Schlüssel in der Liste steht; sonst
//   sagt es verschlüsselt „nicht freigegeben“ bzw. lehnt einen Unbekannten mit dem Hinweis „unbekannt“ ab. Ein Gast
//   zählt erst nach seiner zweiten gültigen Nachricht als verbunden und ersetzt erst dann eine bestehende Sitzung, weil
//   sich die erste wiederholen lässt. Pakete einer unbekannten oder alten Sitzung übergeht THub; ein Paket der eigenen
//   Sitzung, das nicht passt, beendet sie.
// - Der erste Austausch nennt die Protokollversion samt ältester verstandener, die THub-Version, den Namen und die
//   Fähigkeiten. Überschneiden sich die Versionen nicht, endet es mit „Update nötig“ und dem Rechner, der es braucht.
//   Unbekannte Nachrichten und Felder übergeht jede Seite; Nachrichten, die dieses Modul nicht kennt, gehen an die
//   Abonnenten der Sitzungen (spätere Tickets).
// - Freigabe aus trennt alle Gäste, Entfernen einer Kopplung trennt diesen sofort, beides ohne Mitwirkung der anderen
//   Seite. Einen neuen Namen bekommen verbundene Rechner sofort, andere mit der nächsten Sitzung.
// - Lassen sich die Schlüssel nicht lesen, gelten alle Kopplungen als verloren (`lost`), und der Bereich erklärt das.
// - Ticket 71: Ein Paket der Sitzung trägt eine oder mehrere Nachrichten (`sendSession` mit einer Liste); ab 512 Bytes
//   gehen sie komprimiert (packing.ts), entpackt wird höchstens 16 MiB, und zu viel beendet die Sitzung wie ein Paket,
//   das nicht passt. Die Zählung der Nachrichten (usage.ts) fährt höchstens alle 10 Sekunden in einem Paket an denselben
//   Rechner mit, das ohnehin geht; eine gemeldete geht an die Fernsteuerung, nie an die Abonnenten.

import type { RelaySetup } from './remoteControl';
import type { RoomEvent, RoomRequest } from '../../relay/protocol';
import { CONNECT_PATH, JOIN_PATH } from '../../relay/protocol';
import {
  cleanMachineName,
  type HostState,
  type MachinesCommand,
  type MachinesView,
  type PairingFailure,
} from '../../shared/remoteMachines';
import type { CancelTimer, Clock } from '../workspace/ports';
import type { Identity } from './identity';
import { exportX25519Private, generateX25519, importX25519, type X25519KeyPair } from './noise';
import { FailedPairing, GuestPairing, HostPairing, type OwnPairingKeys, type PairedPeer, type Pairing } from './pairing';
import { codeHash, newPairingCode, normalizeCode } from './pairingCrypto';
import { packMessages, unpackMessages } from './packing';
import type { RelayConnector, Secrets } from './ports';
import { USAGE_REPORT_MS, type UsageReport } from './usage';
import { parseRelayAddress, type RelayAddress } from './relayAddress';
import type { RemoteFile, RemotePeerEntry } from './remoteSchema';
import {
  decodeJson,
  encodeJson,
  parsePacket,
  sameBytes,
  Session,
  sharedNotice,
  unknownNotice,
  type ParsedPacket,
  type SessionKeys,
  type SessionRole,
} from './session';

/** Protokollversion dieser THub; alles aus Ticket 64 bis 72 gehört zu Version 1. */
export const PROTOCOL_VERSION = 1;
/** Die älteste Protokollversion, die diese THub noch versteht. */
export const MIN_PROTOCOL_VERSION = 1;
/** Fähigkeiten dieser THub; die erste Fassung nennt keine. */
export const CAPABILITIES: readonly string[] = [];

/** Abstände, nach denen der Gast einen Aufbau ohne Antwort wiederholt; der letzte gilt danach immer. */
export const SESSION_RETRY_MS: readonly number[] = [5000, 10000, 20000, 40000, 60000];
/** So lange wartet der Gastgeber nach seiner Antwort auf die zweite Nachricht des Gasts. */
export const PENDING_SESSION_MS = 20 * 1000;

/** Was eine Seite im ersten Austausch über sich nennt. */
export interface ProtocolInfo {
  version: number;
  minVersion: number;
  capabilities: readonly string[];
}

/** Was die Gegenseite einer Sitzung im ersten Austausch nannte. */
export interface PeerInfo extends ProtocolInfo {
  /** Ihre THub-Version; `null`, wenn sie keine nannte. */
  app: string | null;
  name: string | null;
}

/** Was die Rechner von der Fernsteuerung brauchen. */
export interface MachinesHost {
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly connector: RelayConnector;
  readonly allowLocalRelay: boolean;
  log(line: string): void;
  /** Der Stand von `fernsteuerung.json`; Änderungen daran speichert {@link save}. */
  file(): RemoteFile;
  save(): void;
  /** Die Ansicht hat sich geändert. */
  changed(): void;
  /** Ob verbunden werden soll ({@link Machines.wanted}), hat sich vielleicht geändert. */
  wantedChanged(): void;
  identity(): Identity | null;
  ensureIdentity(): Promise<Identity>;
  /** Der eingerichtete und lesbare Vermittler. */
  relay(): { target: RelayAddress; accessKey: string; name: string | null } | null;
  /** Ob die Verbindung zum Vermittler steht (nach `hello`). */
  linkReady(): boolean;
  /** Ein Paket an einen Rechner; `false` ohne Verbindung. */
  sendPacket(to: string, payload: Uint8Array): boolean;
  /** Text an den Vermittler (nur für den Raum); `false` ohne Verbindung. */
  sendText(text: string): boolean;
  /** Wie weit die Uhr des Vermittlers der eigenen voraus ist (ms), aus dem letzten `hello` bzw. „Uhr“. */
  relayTimeOffset(): number;
  /** Richtet den Vermittler ein, den das Koppeln mitbrachte (wie Ticket 63); bei anderer Adresse vorher {@link Machines.relayGone}. */
  adoptRelay(setup: RelaySetup): Promise<boolean>;
  /**
   * Ticket 71: die Zählung der Nachrichten des Tages, wie sie in einem Paket mitfährt (usage.ts); ohne Angabe fährt keine
   * mit.
   */
  usageReport?(): UsageReport | null;
  /** Ticket 71: Eine Gegenseite hat ihre Zählung gemeldet (Daten von aussen). */
  usageReceived?(report: unknown): void;
  /** Ticket 71: Was Electron von der Verbindung noch nicht ans Netz gegeben hat (`bufferedAmount`); ohne Angabe 0. */
  bufferedAmount?(): number;
}

export interface MachinesOptions {
  /** Der Windows-Name; Vorgabe für den Namen dieses Rechners. */
  hostName: string;
  /** Die THub-Version. */
  appVersion: string;
  /** Nur für Prüfungen: eine andere Protokollversion und Fähigkeiten (ältere, neuere, erfundene). */
  protocol?: Partial<ProtocolInfo>;
}

/** Ereignisse der Sitzungen für spätere Tickets (Gastgeber- und Gast-Seite); `role` ist die eigene Rolle. */
export interface SessionListener {
  opened?(peerId: string, role: SessionRole): void;
  closed?(peerId: string, role: SessionRole): void;
  /** Eine Nachricht, die dieses Modul nicht selbst behandelt (JSON oder ein anderes Format). */
  message?(peerId: string, role: SessionRole, message: Uint8Array): void;
}

/** Ein Gast aus der eigenen Liste, aus Sicht des Gastgebers. */
interface GuestLink {
  /** Die Sitzung, die zählt: Der Gast gilt als verbunden. */
  session: Session | null;
  /** Ein Aufbau, beantwortet, der auf die zweite Nachricht des Gasts wartet. */
  pending: { session: Session; timer: CancelTimer } | null;
  peer: PeerInfo | null;
}

/** Ein Gastgeber aus der eigenen Liste, aus Sicht des Gasts. */
interface HostLink {
  state: HostState;
  /** Handshake durch; erst mit `welcome` gilt sie (`established`). */
  session: Session | null;
  established: boolean;
  /** Ein Aufbau ohne Antwort. */
  pending: Session | null;
  retries: number;
  /** Der nächste Versuch, falls dieser ohne Antwort bleibt. */
  timer: CancelTimer | null;
  /** Kein Versuch mehr, bis der Gastgeber die Freigabe meldet oder neu erscheint. */
  stopped: boolean;
  peer: PeerInfo | null;
}

const UNREACHABLE: HostState = { kind: 'unreachable' };

export class Machines {
  private sessionKey: X25519KeyPair | null = null;
  private lost = false;
  private readonly guestLinks = new Map<string, GuestLink>();
  private readonly hostLinks = new Map<string, HostLink>();
  /** Die anderen Rechner, die gerade beim Vermittler verbunden sind. */
  private present = new Set<string>();
  private pairing: Pairing | null = null;
  private readonly listeners = new Set<SessionListener>();
  private readonly protocol: ProtocolInfo;
  private stopped = false;
  /** Ticket 71: Wann und für welchen Tag die Zählung zuletzt in einer Sitzung mitfuhr, je Rolle und Rechner. */
  private readonly usageSent = new Map<string, { at: number; day: string }>();

  constructor(
    private readonly host: MachinesHost,
    private readonly options: MachinesOptions,
  ) {
    this.protocol = {
      version: options.protocol?.version ?? PROTOCOL_VERSION,
      minVersion: options.protocol?.minVersion ?? MIN_PROTOCOL_VERSION,
      capabilities: options.protocol?.capabilities ?? CAPABILITIES,
    };
  }

  // ---------- Start, Zustand, Ansicht ----------

  /**
   * Liest beim Start den privaten Schlüssel der Sitzungen. Liessen sich die Geheimnisse der Fernsteuerung oder er selbst
   * nicht lesen, gelten alle Kopplungen als verloren.
   * @param readable ob sich Zugangsschlüssel und Schlüssel der Anmeldung lesen liessen
   */
  async load(readable: boolean): Promise<void> {
    const file = this.host.file();
    if (readable && file.sessionKey) {
      try {
        this.sessionKey = importX25519(await this.host.secrets.open(file.sessionKey.privateKey), file.sessionKey.publicKey);
      } catch {
        this.sessionKey = null;
      }
    }
    if (!readable || (file.sessionKey && !this.sessionKey)) this.loseAll();
    else if (!file.sessionKey && (file.guests?.length || file.hosts?.length)) this.loseAll();
  }

  /** Ob THub mit dem Vermittler verbunden sein soll: Freigabe an, eine Liste nicht leer oder während des Koppelns. */
  wanted(): boolean {
    const file = this.host.file();
    return file.sharing === true || (file.guests?.length ?? 0) > 0 || (file.hosts?.length ?? 0) > 0 || this.pairingRuns();
  }

  view(): MachinesView {
    const file = this.host.file();
    return {
      name: this.name(),
      sharing: file.sharing === true,
      keepAwake: file.keepAwake !== false,
      lost: this.lost,
      guests: (file.guests ?? []).map((e) => ({
        id: e.id,
        name: e.name,
        pairedAt: e.pairedAt,
        lastConnectedAt: e.lastConnectedAt,
        connected: this.guestLinks.get(e.id)?.session != null,
      })),
      hosts: (file.hosts ?? []).map((e) => ({
        id: e.id,
        name: e.name,
        pairedAt: e.pairedAt,
        lastConnectedAt: e.lastConnectedAt,
        state: this.hostLinks.get(e.id)?.state ?? UNREACHABLE,
      })),
      pairing: this.pairing?.view() ?? null,
    };
  }

  command(command: MachinesCommand): void {
    switch (command.type) {
      case 'setMachineName':
        this.setName(command.name);
        return;
      case 'setSharing':
        this.setSharing(command.on === true);
        return;
      case 'setSharingKeepAwake':
        this.setSharingKeepAwake(command.on === true);
        return;
      case 'startPairing':
        void this.startPairing();
        return;
      case 'joinPairing':
        void this.joinPairing(String(command.address ?? ''), String(command.code ?? ''), command.switchRelay === true);
        return;
      case 'answerPairing':
        this.answerPairing(command.allow === true);
        return;
      case 'cancelPairing':
        this.cancelPairing();
        return;
      case 'removeMachine':
        if (command.list === 'guests' || command.list === 'hosts') this.remove(command.list, String(command.id));
        return;
    }
  }

  /**
   * Der Vermittler ist weg („Vermittler vergessen“) oder ein anderer gilt: Alle Sitzungen enden, beide Listen sind leer,
   * die Freigabe ist aus. Ein Koppeln als Gast läuft weiter, es hat seine eigene Verbindung.
   */
  relayGone(): void {
    for (const id of [...this.guestLinks.keys()]) this.dropGuest(id, null);
    for (const id of [...this.hostLinks.keys()]) this.dropHost(id, UNREACHABLE);
    this.guestLinks.clear();
    this.hostLinks.clear();
    if (this.pairing instanceof HostPairing) {
      this.pairing.cancel();
      this.pairing = null;
    }
    const file = this.host.file();
    const had = file.sharing !== undefined || file.guests !== undefined || file.hosts !== undefined;
    delete file.guests;
    delete file.hosts;
    if (file.sharing) file.sharing = false;
    this.lost = false;
    if (had) this.host.save();
    this.host.changed();
  }

  shutdown(): void {
    this.stopped = true;
    for (const link of this.hostLinks.values()) link.timer?.();
    for (const link of this.guestLinks.values()) link.pending?.timer();
  }

  // ---------- Verbindung zum Vermittler ----------

  /** Die Verbindung steht (`hello`) mit diesen Anwesenden. */
  linkUp(present: readonly string[]): void {
    this.present = new Set(present);
    // Ein Raum aus einer früheren Verbindung gehört zu keinem laufenden Koppeln mehr: schliessen (der Vermittler beendet
    // ihn beim Neuverbinden ohnehin; das hier gilt auch für einen älteren Vermittler).
    if (!(this.pairing instanceof HostPairing && !this.pairing.ended())) {
      this.host.sendText(JSON.stringify({ type: 'room', op: 'close' } satisfies RoomRequest));
    }
    for (const entry of this.hosts()) {
      if (!this.present.has(entry.id)) continue;
      const link = this.hostLink(entry.id);
      link.stopped = false;
      link.retries = 0;
      this.connectHost(entry.id);
    }
    this.host.changed();
  }

  /** Die Verbindung ist weg: alle Sitzungen enden, niemand ist mehr anwesend. */
  linkDown(): void {
    this.present.clear();
    for (const id of [...this.guestLinks.keys()]) this.dropGuest(id, null);
    for (const id of [...this.hostLinks.keys()]) this.dropHost(id, UNREACHABLE);
    if (this.pairing instanceof HostPairing) this.pairing.linkLost();
    this.host.changed();
  }

  /** Ein anderer Rechner hat sich verbunden, auch einer, der eine alte Verbindung ersetzt (etwa nach dem Aufwachen). */
  joined(id: string): void {
    this.present.add(id);
    // Seine alte Sitzung zählt nicht mehr; er hat sie mit seiner Verbindung verloren.
    if (this.guestLinks.has(id)) this.dropGuest(id, null);
    if (this.hostEntry(id)) {
      this.dropHost(id, UNREACHABLE);
      const link = this.hostLink(id);
      link.stopped = false;
      link.retries = 0;
      this.connectHost(id);
    }
    this.host.changed();
  }

  /** Ein anderer Rechner ist weg, oder ein Paket an ihn kam nicht an. */
  left(id: string): void {
    this.present.delete(id);
    if (this.guestLinks.has(id)) this.dropGuest(id, null);
    if (this.hostLinks.has(id)) this.dropHost(id, UNREACHABLE);
    this.host.changed();
  }

  /** Eine Meldung des Vermittlers zum Raum. */
  roomEvent(event: RoomEvent): void {
    if (this.pairing instanceof HostPairing) this.pairing.event(event);
  }

  /** Ein Paket eines anderen Rechners (der Vermittler hat den Absender eingesetzt). */
  packet(from: string, payload: Uint8Array): void {
    if (this.stopped) return;
    const packet = parsePacket(payload);
    if (!packet) return;
    switch (packet.kind) {
      case 'init':
        if (packet.sender === 'guest') this.hostInit(from, packet);
        return;
      case 'reply':
        if (packet.sender === 'host') this.guestReply(from, packet);
        return;
      case 'data':
        if (packet.sender === 'guest') this.hostData(from, packet);
        else this.guestData(from, packet);
        return;
      case 'unknown':
        this.guestUnknown(from, packet.sessionId);
        return;
      case 'shared':
        this.guestShared(from);
        return;
    }
  }

  // ---------- Sitzungen für spätere Tickets ----------

  /**
   * Schickt eine oder mehrere Nachrichten in einem Paket über die bestehende Sitzung mit diesem Rechner; `false` ohne
   * Sitzung oder wenn das Paket zu gross wäre. Ist die Zählung fällig, fährt sie mit (Ticket 71).
   */
  sendSession(
    peerId: string,
    role: SessionRole,
    message: Uint8Array | Record<string, unknown> | readonly (Uint8Array | Record<string, unknown>)[],
  ): boolean {
    const session = this.openSession(peerId, role);
    if (!session) return false;
    const list = Array.isArray(message) ? message : [message];
    if (list.length === 0) return true;
    const bytes = list.map((m: Uint8Array | Record<string, unknown>) => (m instanceof Uint8Array ? m : encodeJson(m)));
    const usage = this.usageDue(peerId, role);
    if (usage) bytes.push(encodeJson({ type: 'usage', day: usage.day, counts: usage.counts }));
    if (!this.sendOn(peerId, session, bytes)) return false;
    if (usage) this.usageSent.set(`${role}:${peerId}`, { at: this.host.clock.now(), day: usage.day });
    return true;
  }

  /** Ticket 71: Was Electron von der Verbindung noch nicht ans Netz gegeben hat; die Gastgeber-Seite hält Ausgabe ab 1 MiB zurück. */
  backlog(): number {
    return this.host.bufferedAmount?.() ?? 0;
  }

  /** Ticket 71: Die Zählung, wenn sie in einem Paket an diesen Rechner fällig ist; `null` sonst. */
  private usageDue(peerId: string, role: SessionRole): UsageReport | null {
    const report = this.host.usageReport?.() ?? null;
    if (!report) return null;
    const last = this.usageSent.get(`${role}:${peerId}`);
    if (last && last.day === report.day && this.host.clock.now() - last.at < USAGE_REPORT_MS) return null;
    return report;
  }

  subscribeSessions(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Der Gastgeber beendet die Sitzung eines Gasts (Ticket 67: eine Eingabe war zu alt). Der Gast erfährt es mit `bye` und
   * baut sofort neu auf; was aus der alten Sitzung noch ankommt, gehört zu keiner mehr und bleibt ohne Wirkung.
   */
  endGuestSession(peerId: string, reason: string): void {
    if (!this.guestLinks.get(peerId)?.session) return;
    this.host.log(`Fernsteuerung: Sitzung mit ${this.guestEntry(peerId)?.name ?? peerId.slice(0, 8)} beendet (${reason}).`);
    this.dropGuest(peerId, reason);
    this.host.changed();
  }

  /**
   * Der Gast hält seine Sitzung zu einem Gastgeber für unterbrochen (Ticket 67: etwas ist unbestätigt, und 5 Sekunden kam
   * nichts): Sie endet, und er baut sofort eine neue auf, danach mit den üblichen Abständen.
   */
  restartHostSession(peerId: string): void {
    const link = this.hostLinks.get(peerId);
    if (!link?.session) return;
    this.host.log(`Fernsteuerung: Verbindung mit ${this.hostEntry(peerId)?.name ?? peerId.slice(0, 8)} unterbrochen.`);
    this.dropHost(peerId, UNREACHABLE);
    link.retries = 0;
    this.connectHost(peerId);
    this.host.changed();
  }

  /** Was die Gegenseite einer bestehenden Sitzung im ersten Austausch nannte. */
  peerInfo(peerId: string, role: SessionRole): PeerInfo | null {
    if (!this.openSession(peerId, role)) return null;
    return (role === 'host' ? this.guestLinks.get(peerId)?.peer : this.hostLinks.get(peerId)?.peer) ?? null;
  }

  // ---------- Name, Freigabe, Listen ----------

  private name(): string {
    return this.host.file().name ?? cleanMachineName(this.options.hostName) ?? 'Dieser Rechner';
  }

  private setName(input: string): void {
    const name = cleanMachineName(input);
    if (!name || name === this.name()) return;
    this.host.file().name = name;
    this.host.save();
    this.host.log(`Fernsteuerung: Dieser Rechner heisst jetzt „${name}“.`);
    // Verbundene Rechner bekommen ihn sofort, andere mit der nächsten Sitzung.
    for (const [id, link] of this.guestLinks) if (link.session) this.sendOn(id, link.session, encodeJson({ type: 'name', name }));
    for (const [id, link] of this.hostLinks) {
      if (link.session && link.established) this.sendOn(id, link.session, encodeJson({ type: 'name', name }));
    }
    this.host.changed();
  }

  private setSharing(on: boolean): void {
    const file = this.host.file();
    if (on === (file.sharing === true)) return;
    if (on && !this.host.relay()) return;
    file.sharing = on;
    this.host.save();
    this.host.log(`Fernsteuerung: Freigabe ${on ? 'an' : 'aus'}.`);
    if (on) {
      // Alle anwesenden Gäste erfahren es und bauen eine Sitzung auf.
      for (const entry of this.guests()) if (this.present.has(entry.id)) this.host.sendPacket(entry.id, sharedNotice());
    } else {
      for (const id of [...this.guestLinks.keys()]) this.dropGuest(id, 'notShared');
      // Ein laufendes „Rechner koppeln“ endet mit: Ohne Freigabe gäbe „Erlauben“ sonst noch den Zugangsschlüssel heraus.
      if (this.pairing instanceof HostPairing) this.pairing.stop('notShared');
    }
    this.host.changed();
    this.host.wantedChanged();
  }

  /** Ticket 70: „Rechner wach halten, solange die Freigabe an ist“; gespeichert wird nur eine Abweichung von „an“. */
  private setSharingKeepAwake(on: boolean): void {
    const file = this.host.file();
    if (on === (file.keepAwake !== false)) return;
    if (on) delete file.keepAwake;
    else file.keepAwake = false;
    this.host.save();
    this.host.changed();
  }

  private remove(list: 'guests' | 'hosts', id: string): void {
    const file = this.host.file();
    const entries = file[list] ?? [];
    if (!entries.some((e) => e.id === id)) return;
    if (list === 'guests') {
      this.dropGuest(id, 'removed');
      this.guestLinks.delete(id);
    } else {
      this.dropHost(id, UNREACHABLE, 'removed');
      this.hostLinks.get(id)?.timer?.();
      this.hostLinks.delete(id);
    }
    file[list] = entries.filter((e) => e.id !== id);
    this.host.save();
    this.host.log(`Fernsteuerung: Kopplung entfernt (${list === 'guests' ? 'darf diesen Rechner steuern' : 'kann ich steuern'}).`);
    this.host.changed();
    this.host.wantedChanged();
  }

  private guests(): RemotePeerEntry[] {
    return this.host.file().guests ?? [];
  }

  private hosts(): RemotePeerEntry[] {
    return this.host.file().hosts ?? [];
  }

  private guestEntry(id: string): RemotePeerEntry | undefined {
    return this.guests().find((e) => e.id === id);
  }

  private hostEntry(id: string): RemotePeerEntry | undefined {
    return this.hosts().find((e) => e.id === id);
  }

  /** Nimmt einen Rechner in eine Liste auf; derselbe noch einmal ersetzt den alten Eintrag. */
  private upsert(list: 'guests' | 'hosts', peer: PairedPeer): void {
    const file = this.host.file();
    const entry: RemotePeerEntry = {
      id: peer.id,
      publicKey: Buffer.from(peer.publicKey).toString('base64url'),
      name: peer.name,
      pairedAt: this.host.clock.now(),
      lastConnectedAt: null,
    };
    file[list] = [...(file[list] ?? []).filter((e) => e.id !== peer.id), entry];
    this.lost = false;
    this.host.save();
  }

  /** Merkt sich, wann ein Rechner zuletzt verbunden war. */
  private touch(list: 'guests' | 'hosts', id: string): void {
    const entry = (this.host.file()[list] ?? []).find((e) => e.id === id);
    if (!entry) return;
    entry.lastConnectedAt = this.host.clock.now();
    this.host.save();
  }

  /** Übernimmt einen gemeldeten Namen. */
  private rename(list: 'guests' | 'hosts', id: string, raw: unknown): void {
    const name = cleanMachineName(raw);
    const entry = (this.host.file()[list] ?? []).find((e) => e.id === id);
    if (!name || !entry || entry.name === name) return;
    entry.name = name;
    this.host.save();
    this.host.changed();
  }

  private loseAll(): void {
    const file = this.host.file();
    const had = (file.guests?.length ?? 0) > 0 || (file.hosts?.length ?? 0) > 0;
    if (!had && !file.sessionKey) return;
    delete file.guests;
    delete file.hosts;
    delete file.sessionKey;
    this.sessionKey = null;
    this.lost = had;
    this.host.save();
    if (had) this.host.log('Fernsteuerung: Die Schlüssel liessen sich nicht lesen; die Kopplungen gelten als verloren.');
  }

  // ---------- Koppeln ----------

  private pairingRuns(): boolean {
    return this.pairing !== null && !this.pairing.ended();
  }

  private async startPairing(): Promise<void> {
    if (this.pairingRuns()) return;
    const relay = this.host.relay();
    if (!relay || this.host.file().sharing !== true) {
      this.setPairing(new FailedPairing('host', relay ? 'notShared' : 'notConnected'));
      return;
    }
    const code = newPairingCode();
    const pairing = new HostPairing(
      {
        log: (line) => this.host.log(line),
        changed: () => this.pairingChanged(),
        sendRoom: (request: RoomRequest) => this.host.sendText(JSON.stringify(request)),
        address: relay.target.address,
        myName: () => this.name(),
        grant: () => {
          const current = this.host.relay();
          return current ? { accessKey: current.accessKey, relayName: current.name } : null;
        },
        saveGuest: (peer) => this.saveGuest(peer),
        removeGuest: (id) => this.removeGuestQuietly(id),
        // Das Ende des Raums nennt der Vermittler nach seiner Uhr; die Oberfläche rechnet mit der eigenen.
        toLocalTime: (relayTime) => relayTime - this.host.relayTimeOffset(),
      },
      code,
      codeHash(code),
    );
    this.setPairing(pairing);
    const keys = await this.pairingKeys();
    if (this.pairing !== pairing) return;
    if (!keys) pairing.stop('storage');
    else if (!this.host.linkReady()) pairing.stop('notConnected');
    else pairing.start(keys);
  }

  private async joinPairing(address: string, code: string, switchRelay: boolean): Promise<void> {
    if (this.pairingRuns()) return;
    const target = parseRelayAddress(address, this.host.allowLocalRelay);
    const normalized = normalizeCode(code);
    // Verglichen wird mit dem gespeicherten Vermittler: Den im Arbeitsspeicher gibt es erst, wenn der Start die
    // Geheimnisse gelesen hat, und ohne Rückfrage verschwänden sonst alle Kopplungen.
    const stored = this.host.file().relay?.address ?? null;
    let failure: PairingFailure | null = null;
    if (!target) failure = 'invalidAddress';
    else if (!normalized) failure = 'invalidCode';
    else if (stored !== null && stored !== target.address && !switchRelay) failure = 'needsSwitch';
    if (failure || !target || !normalized) {
      this.setPairing(new FailedPairing('guest', failure ?? 'protocol'));
      return;
    }
    const pairing = new GuestPairing(
      {
        log: (line) => this.host.log(line),
        changed: () => this.pairingChanged(),
        connector: this.host.connector,
        wsUrl: target.wsUrl.replace(new RegExp(`${CONNECT_PATH}$`), JOIN_PATH),
        httpUrl: target.httpUrl.replace(new RegExp(`${CONNECT_PATH}$`), JOIN_PATH),
        myName: () => this.name(),
        saveHost: (peer, relay, active) =>
          this.saveHost(peer, { address: target.address, accessKey: relay.accessKey, name: relay.relayName }, active),
      },
      codeHash(normalized),
    );
    this.setPairing(pairing);
    const keys = await this.pairingKeys();
    if (this.pairing !== pairing) return;
    if (!keys) pairing.stop('storage');
    else pairing.start(keys);
  }

  /** Am Gastgeber „Erlauben“ bzw. „Ablehnen“, am Gast „Zahl stimmt überein“ bzw. „Abbrechen“. */
  private answerPairing(allow: boolean): void {
    const pairing = this.pairing;
    if (pairing instanceof HostPairing) {
      pairing.answer(allow);
      if (!allow) this.setPairing(null);
    } else if (pairing instanceof GuestPairing) {
      if (allow) pairing.confirm();
      else this.cancelPairing();
    }
  }

  private cancelPairing(): void {
    this.pairing?.cancel();
    this.setPairing(null);
  }

  private setPairing(pairing: Pairing | null): void {
    this.pairing = pairing;
    this.host.changed();
    this.host.wantedChanged();
  }

  private pairingChanged(): void {
    this.host.changed();
    this.host.wantedChanged();
  }

  /** Die eigenen Schlüssel fürs Koppeln; erzeugt sie beim ersten Gebrauch. `null`, wenn das Speichern scheitert. */
  private async pairingKeys(): Promise<OwnPairingKeys | null> {
    try {
      const identity = await this.host.ensureIdentity();
      const x = await this.ensureSessionKey();
      return { ed: identity.publicKey, x };
    } catch (err) {
      this.host.log(`Fernsteuerung: Schlüssel nicht gespeichert: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  private async ensureSessionKey(): Promise<X25519KeyPair> {
    if (this.sessionKey) return this.sessionKey;
    const pair = generateX25519();
    const privateKey = await this.host.secrets.seal(exportX25519Private(pair));
    if (this.sessionKey) return this.sessionKey;
    this.sessionKey = pair;
    this.host.file().sessionKey = { publicKey: Buffer.from(pair.publicKey).toString('base64url'), privateKey };
    this.host.save();
    return pair;
  }

  /** Nach „Erlauben“ am Gastgeber: Der Gast kommt in „Dürfen diesen Rechner steuern“. */
  private saveGuest(peer: PairedPeer): boolean {
    this.dropGuest(peer.id, null);
    this.upsert('guests', peer);
    this.host.changed();
    this.host.wantedChanged();
    return true;
  }

  /** Der Gastgeber kam heraus, weil der Gast vor „gespeichert“ abbrach (siehe pairing.ts). */
  private removeGuestQuietly(id: string): void {
    const file = this.host.file();
    if (!(file.guests ?? []).some((e) => e.id === id)) return;
    this.dropGuest(id, null);
    this.guestLinks.delete(id);
    file.guests = (file.guests ?? []).filter((e) => e.id !== id);
    this.host.save();
    this.host.changed();
    this.host.wantedChanged();
  }

  /**
   * Beim Gast nach „Erlauben“ und der eigenen Bestätigung: Vermittler einrichten (eine andere Adresse trennt vorher alle
   * bisherigen Kopplungen) und den Gastgeber in „Diese Rechner kann ich steuern“ aufnehmen. Danach baut THub die Sitzung
   * von selbst auf. Derselbe Vermittler mit demselben Zugangsschlüssel bleibt verbunden; ein anderer Name des Workers
   * kommt nur in die Datei. Wurde inzwischen abgebrochen (`active`), kommt der Gastgeber nicht in die Liste.
   */
  private async saveHost(peer: PairedPeer, relay: RelaySetup, active: () => boolean): Promise<boolean> {
    const current = this.host.relay();
    const same =
      current !== null &&
      current.target.address === parseRelayAddress(relay.address, this.host.allowLocalRelay)?.address &&
      current.accessKey === relay.accessKey;
    if (!same && !(await this.host.adoptRelay(relay))) return false;
    if (!active()) return false;
    const stored = this.host.file().relay;
    if (same && stored && stored.name !== (relay.name ?? null)) {
      stored.name = relay.name ?? null;
      this.host.save();
    }
    this.dropHost(peer.id, UNREACHABLE);
    this.upsert('hosts', peer);
    const link = this.hostLink(peer.id);
    link.stopped = false;
    link.retries = 0;
    this.host.changed();
    this.host.wantedChanged();
    this.connectHost(peer.id);
    return true;
  }

  // ---------- Gast: Sitzungen zu den Gastgebern ----------

  private hostLink(id: string): HostLink {
    let link = this.hostLinks.get(id);
    if (!link) {
      link = { state: UNREACHABLE, session: null, established: false, pending: null, retries: 0, timer: null, stopped: false, peer: null };
      this.hostLinks.set(id, link);
    }
    return link;
  }

  /** Baut eine Sitzung zu einem anwesenden Gastgeber auf, wenn es keine gibt und kein Aufbau läuft. */
  private connectHost(id: string): void {
    const entry = this.hostEntry(id);
    const identity = this.host.identity();
    if (this.stopped || !entry || !identity || !this.sessionKey || !this.host.linkReady() || !this.present.has(id)) return;
    const link = this.hostLink(id);
    if (link.stopped || link.session || link.pending) return;
    const keys: SessionKeys = {
      local: this.sessionKey,
      remote: Buffer.from(entry.publicKey, 'base64url'),
      guestId: identity.id,
      hostId: id,
    };
    const { session, packet } = Session.initiate(keys, encodeJson(this.hello()));
    link.pending = session;
    link.timer?.();
    const delay = SESSION_RETRY_MS[Math.min(link.retries, SESSION_RETRY_MS.length - 1)];
    link.retries++;
    link.timer = this.host.clock.schedule(delay, () => {
      link.timer = null;
      if (link.established || this.hostLinks.get(id) !== link) return;
      // Ohne Antwort (oder ohne Bestätigung): neuer Versuch mit neuer Sitzung.
      link.pending = null;
      link.session = null;
      this.connectHost(id);
    });
    this.host.sendPacket(id, packet);
  }

  /** Die Antwort eines Gastgebers auf den Aufbau. */
  private guestReply(from: string, packet: ParsedPacket): void {
    const link = this.hostLinks.get(from);
    const session = link?.pending;
    if (!link || !session || packet.kind !== 'reply' || !sameBytes(packet.sessionId, session.id)) return;
    let helloBytes: Uint8Array;
    try {
      helloBytes = session.complete(packet);
    } catch {
      // Passt nicht: übergehen; der nächste Versuch kommt mit dem Zeitgeber.
      return;
    }
    link.pending = null;
    const hello = decodeJson(helloBytes);
    const peer = readHello(hello);
    if (peer?.name) this.rename('hosts', from, peer.name);
    if (!peer || hello?.refused === 'version' || !this.compatible(peer)) {
      this.stopHost(link, this.updateState(peer));
      this.host.log(`Fernsteuerung: Update nötig für die Verbindung mit ${this.hostEntry(from)?.name ?? from.slice(0, 8)}.`);
      return;
    }
    if (hello?.refused === 'notShared') {
      this.stopHost(link, { kind: 'notShared' });
      return;
    }
    if (hello?.refused !== undefined) {
      this.stopHost(link, UNREACHABLE);
      return;
    }
    link.session = session;
    link.established = false;
    link.peer = peer;
    this.sendOn(from, session, encodeJson({ type: 'ready' }));
  }

  /** Daten eines Gastgebers. */
  private guestData(from: string, packet: ParsedPacket): void {
    const link = this.hostLinks.get(from);
    if (!link?.session || packet.kind !== 'data' || !sameBytes(packet.sessionId, link.session.id)) return;
    const messages = this.readPacket(from, 'guest', link.session, packet);
    if (!messages) return;
    for (const message of messages) {
      if (this.hostLinks.get(from)?.session !== link.session) return;
      const msg = decodeJson(message);
      if (msg?.type === 'welcome') {
        this.welcomed(from, link);
      } else if (msg?.type === 'name') {
        this.rename('hosts', from, msg.name);
      } else if (msg?.type === 'bye') {
        this.hostSaidBye(from, link, msg.reason);
        return;
      } else if (msg?.type === 'usage') {
        // Ticket 71: die Zählung des Gastgebers; sie geht an die Fernsteuerung, nicht an die Abonnenten.
        if (link.established) this.host.usageReceived?.(msg);
      } else if (link.established) {
        for (const l of this.listeners) l.message?.(from, 'guest', message);
      }
    }
  }

  /** Der Gastgeber bestätigt: Die Sitzung gilt, er ist erreichbar. */
  private welcomed(id: string, link: HostLink): void {
    if (link.established) return;
    link.established = true;
    // Ticket 71: Eine neue Sitzung bekommt die Zählung mit dem ersten Paket.
    this.usageSent.delete(`guest:${id}`);
    link.state = { kind: 'reachable' };
    link.retries = 0;
    link.timer?.();
    link.timer = null;
    this.touch('hosts', id);
    this.host.log(`Fernsteuerung: verbunden mit ${this.hostEntry(id)?.name ?? id.slice(0, 8)}.`);
    this.host.changed();
    for (const l of this.listeners) l.opened?.(id, 'guest');
  }

  private hostSaidBye(id: string, link: HostLink, reason: unknown): void {
    if (reason === 'notShared') this.dropHost(id, { kind: 'notShared' }, null, true);
    else if (reason === 'removed') this.dropHost(id, { kind: 'notPaired' }, null, true);
    else if (reason === 'stale') {
      // Eine Eingabe war zu alt (Ticket 67): sofort eine neue Sitzung, danach mit den üblichen Abständen.
      this.dropHost(id, UNREACHABLE);
      link.retries = 0;
      this.connectHost(id);
    } else {
      this.dropHost(id, UNREACHABLE);
      // Etwa ein Paket, das beim Gastgeber nicht passte: neu aufbauen, mit den üblichen Abständen.
      if (this.present.has(id)) this.retryHost(id, link);
    }
    this.host.changed();
  }

  /** „unbekannt“ als Antwort auf den eigenen Aufbau: nur Anzeige, nichts wird gelöscht. */
  private guestUnknown(from: string, sessionId: Uint8Array): void {
    const link = this.hostLinks.get(from);
    if (!link?.pending || !sameBytes(link.pending.id, sessionId)) return;
    link.pending = null;
    this.stopHost(link, { kind: 'notPaired' });
  }

  /** Ein Gastgeber hat die Freigabe eingeschaltet: neu aufbauen. */
  private guestShared(from: string): void {
    if (!this.hostEntry(from)) return;
    const link = this.hostLink(from);
    if (link.session && link.established) return;
    link.stopped = false;
    link.retries = 0;
    if (!link.pending && !link.session) this.connectHost(from);
  }

  private retryHost(id: string, link: HostLink): void {
    link.timer?.();
    const delay = SESSION_RETRY_MS[Math.min(link.retries, SESSION_RETRY_MS.length - 1)];
    link.timer = this.host.clock.schedule(delay, () => {
      link.timer = null;
      if (this.hostLinks.get(id) === link) this.connectHost(id);
    });
  }

  private stopHost(link: HostLink, state: HostState): void {
    link.state = state;
    link.stopped = true;
    link.timer?.();
    link.timer = null;
    this.host.changed();
  }

  /**
   * Beendet die Sitzung zu einem Gastgeber.
   * @param bye Grund, den der Gastgeber noch erfährt (etwa „entfernt“)
   * @param stop kein weiterer Versuch, bis er die Freigabe meldet oder neu erscheint
   */
  private dropHost(id: string, state: HostState, bye: string | null = null, stop = false): void {
    const link = this.hostLinks.get(id);
    if (!link) return;
    const wasOpen = link.session !== null && link.established;
    if (bye && link.session && link.established) this.sendOn(id, link.session, encodeJson({ type: 'bye', reason: bye }));
    link.session = null;
    link.pending = null;
    link.established = false;
    link.state = state;
    link.peer = null;
    link.timer?.();
    link.timer = null;
    if (stop) link.stopped = true;
    if (wasOpen) {
      this.touch('hosts', id);
      for (const l of this.listeners) l.closed?.(id, 'guest');
    }
  }

  // ---------- Gastgeber: Sitzungen der Gäste ----------

  private guestLink(id: string): GuestLink {
    let link = this.guestLinks.get(id);
    if (!link) {
      link = { session: null, pending: null, peer: null };
      this.guestLinks.set(id, link);
    }
    return link;
  }

  /** Ein Aufbau eines Gasts. */
  private hostInit(from: string, packet: ParsedPacket): void {
    if (packet.kind !== 'init') return;
    const entry = this.guestEntry(from);
    if (!entry) {
      // Ein Unbekannter: abgelehnt, ohne Verschlüsselung (sein Schlüssel ist hier nicht bekannt).
      this.host.sendPacket(from, unknownNotice(packet.sessionId));
      return;
    }
    const identity = this.host.identity();
    if (!identity || !this.sessionKey) return;
    const link = this.guestLink(from);
    // Eine Wiederholung des Aufbaus einer bestehenden oder wartenden Sitzung ändert nichts.
    if (link.session && sameBytes(link.session.id, packet.sessionId)) return;
    if (link.pending && sameBytes(link.pending.session.id, packet.sessionId)) return;
    let accepted: { session: Session; hello: Uint8Array };
    try {
      accepted = Session.respond(
        { local: this.sessionKey, remote: Buffer.from(entry.publicKey, 'base64url'), guestId: from, hostId: identity.id },
        packet,
      );
    } catch {
      return;
    }
    const hello = decodeJson(accepted.hello);
    const peer = readHello(hello);
    if (peer?.name) this.rename('guests', from, peer.name);
    let refused: 'version' | 'notShared' | null = null;
    if (!peer || !this.compatible(peer)) refused = 'version';
    else if (this.host.file().sharing !== true) refused = 'notShared';
    const reply = accepted.session.reply(encodeJson(refused ? { ...this.hello(), refused } : this.hello()));
    this.host.sendPacket(from, reply);
    if (refused) {
      this.host.log(`Fernsteuerung: ${entry.name} abgewiesen (${refused === 'version' ? 'Update nötig' : 'nicht freigegeben'}).`);
      return;
    }
    link.pending?.timer();
    const session = accepted.session;
    link.pending = {
      session,
      timer: this.host.clock.schedule(PENDING_SESSION_MS, () => {
        if (link.pending?.session === session) link.pending = null;
      }),
    };
    link.peer = peer;
  }

  /** Daten eines Gasts: zur bestehenden Sitzung oder die zweite Nachricht einer wartenden. */
  private hostData(from: string, packet: ParsedPacket): void {
    if (packet.kind !== 'data') return;
    const link = this.guestLinks.get(from);
    if (!link) return;
    if (link.session && sameBytes(link.session.id, packet.sessionId)) {
      const messages = this.readPacket(from, 'host', link.session, packet);
      if (messages) this.guestMessages(from, link, messages);
      return;
    }
    const pending = link.pending;
    if (!pending || !sameBytes(pending.session.id, packet.sessionId)) return;
    let messages: Uint8Array[];
    try {
      messages = unpackMessages(pending.session.openPacket(packet));
    } catch {
      pending.timer();
      link.pending = null;
      return;
    }
    // Die zweite gültige Nachricht: Erst jetzt zählt der Gast als verbunden und ersetzt eine bestehende Sitzung.
    pending.timer();
    link.pending = null;
    const replaced = link.session !== null;
    link.session = pending.session;
    // Ticket 71: Eine neue Sitzung bekommt die Zählung mit dem ersten Paket.
    this.usageSent.delete(`host:${from}`);
    if (replaced) for (const l of this.listeners) l.closed?.(from, 'host');
    this.touch('guests', from);
    this.sendOn(from, link.session, encodeJson({ type: 'welcome' }));
    this.host.log(`Fernsteuerung: ${this.guestEntry(from)?.name ?? from.slice(0, 8)} ist verbunden.`);
    this.host.changed();
    for (const l of this.listeners) l.opened?.(from, 'host');
    this.guestMessages(from, link, messages);
  }

  private guestMessages(from: string, link: GuestLink, messages: Uint8Array[]): void {
    for (const message of messages) {
      if (this.guestLinks.get(from)?.session !== link.session || !link.session) return;
      const msg = decodeJson(message);
      if (msg?.type === 'ready') continue;
      if (msg?.type === 'name') {
        this.rename('guests', from, msg.name);
      } else if (msg?.type === 'bye') {
        this.dropGuest(from, null);
        this.host.changed();
        return;
      } else if (msg?.type === 'usage') {
        // Ticket 71: die Zählung des Gasts; sie geht an die Fernsteuerung, nicht an die Abonnenten.
        this.host.usageReceived?.(msg);
      } else {
        for (const l of this.listeners) l.message?.(from, 'host', message);
      }
    }
  }

  /**
   * Beendet die Sitzung eines Gasts, ohne seine Mitwirkung.
   * @param bye Grund, den der Gast noch erfährt („nicht freigegeben“, „entfernt“)
   */
  private dropGuest(id: string, bye: string | null): void {
    const link = this.guestLinks.get(id);
    if (!link) return;
    link.pending?.timer();
    link.pending = null;
    const session = link.session;
    link.session = null;
    link.peer = null;
    if (!session) return;
    if (bye) this.sendOn(id, session, encodeJson({ type: 'bye', reason: bye }));
    this.touch('guests', id);
    for (const l of this.listeners) l.closed?.(id, 'host');
  }

  // ---------- Gemeinsam ----------

  /**
   * Entschlüsselt ein Paket der eigenen Sitzung und entpackt, was gepackt ist (Ticket 71). Passt es nicht (verändert,
   * wiederholt, vertauscht, ausgelassen, entpackt zu gross oder kaputt), endet die Sitzung; die Gegenseite erfährt es noch
   * und baut, wenn sie Gast ist, neu auf.
   */
  private readPacket(peer: string, role: SessionRole, session: Session, packet: ParsedPacket): Uint8Array[] | null {
    try {
      return unpackMessages(session.openPacket(packet));
    } catch {
      this.host.log('Fernsteuerung: Ein Paket der Sitzung passte nicht; die Sitzung endet.');
      this.sendOn(peer, session, encodeJson({ type: 'bye', reason: 'invalid' }));
      if (role === 'host') {
        this.dropGuest(peer, null);
      } else {
        const link = this.hostLinks.get(peer);
        this.dropHost(peer, UNREACHABLE);
        if (link && this.present.has(peer)) this.retryHost(peer, link);
      }
      this.host.changed();
      return null;
    }
  }

  private openSession(peerId: string, role: SessionRole): Session | null {
    if (role === 'host') return this.guestLinks.get(peerId)?.session ?? null;
    const link = this.hostLinks.get(peerId);
    return link?.established ? link.session : null;
  }

  /** Verschlüsselt Nachrichten in ein Paket, ab 512 Bytes komprimiert (Ticket 71), und schickt es. */
  private sendOn(peer: string, session: Session, message: Uint8Array | readonly Uint8Array[]): boolean {
    try {
      const messages = message instanceof Uint8Array ? [message] : message;
      return this.host.sendPacket(peer, session.seal(packMessages(messages)));
    } catch (err) {
      this.host.log(`Fernsteuerung: Nachricht nicht gesendet: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  /** Was diese THub im ersten Austausch nennt. */
  private hello(): Record<string, unknown> {
    return {
      type: 'hello',
      protocol: this.protocol.version,
      minProtocol: this.protocol.minVersion,
      app: this.options.appVersion,
      name: this.name(),
      capabilities: [...this.protocol.capabilities],
    };
  }

  /** Ob sich die Protokollversionen überschneiden. */
  private compatible(peer: ProtocolInfo): boolean {
    return Math.max(this.protocol.minVersion, peer.minVersion) <= Math.min(this.protocol.version, peer.version);
  }

  /** Wer das Update braucht: der andere, wenn er älter ist, als diese THub versteht, sonst diese. */
  private updateState(peer: PeerInfo | null): HostState {
    if (!peer) return { kind: 'updateRequired', who: 'peer', peerVersion: null };
    const who = peer.version < this.protocol.minVersion ? 'peer' : 'self';
    return { kind: 'updateRequired', who, peerVersion: peer.app };
  }
}

/** Liest den ersten Austausch der Gegenseite tolerant; `null` ohne Protokollversion. */
function readHello(raw: Record<string, unknown> | null): PeerInfo | null {
  if (!raw || typeof raw.protocol !== 'number' || !Number.isInteger(raw.protocol)) return null;
  const version = raw.protocol;
  const minVersion = typeof raw.minProtocol === 'number' && Number.isInteger(raw.minProtocol) ? raw.minProtocol : version;
  return {
    version,
    minVersion: Math.min(minVersion, version),
    app: typeof raw.app === 'string' ? raw.app.slice(0, 40) : null,
    name: cleanMachineName(raw.name),
    capabilities: Array.isArray(raw.capabilities)
      ? raw.capabilities.filter((c): c is string => typeof c === 'string' && c.length <= 64).slice(0, 64)
      : [],
  };
}
