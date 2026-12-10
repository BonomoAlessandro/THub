// Nachgemachte Ports der Fernsteuerung (Ticket 62): Verbindung, Geheimnisse, Energie und Speicher im Arbeitsspeicher.

import type {
  Energy,
  EnergyListener,
  PowerSource,
  RelayConnector,
  RelayEnd,
  RelayFailure,
  RelayLink,
  RelayLinkEvents,
  RelayTarget,
  RemoteFileLoad,
  RemoteStorage,
  Secrets,
} from '../../src/main/remote/ports';
import type { RemoteFile } from '../../src/main/remote/remoteSchema';

/** Eine nachgemachte Verbindung: zeichnet auf, was gesendet wird, und spielt die Seite des Vermittlers. */
export class FakeLink implements RelayLink {
  readonly sent: (string | Uint8Array)[] = [];
  closedBy: { code: number; reason: string } | null = null;
  buffered = 0;

  constructor(
    readonly target: RelayTarget,
    readonly events: RelayLinkEvents,
  ) {}

  send(data: string | Uint8Array): void {
    this.sent.push(data);
  }

  bufferedAmount(): number {
    return this.buffered;
  }

  close(code: number, reason: string): void {
    this.closedBy = { code, reason };
  }

  /** Der Vermittler nimmt an: offen, dann `hello`. */
  accept(relayTime: number, version = 1, present: string[] = []): void {
    this.events.open();
    this.events.message(JSON.stringify({ type: 'hello', version, time: relayTime, present }));
  }

  fail(failure: RelayFailure): void {
    this.events.closed({ code: 1006, reason: '', failure });
  }

  drop(code = 1006, reason = ''): void {
    const end: RelayEnd = { code, reason };
    this.events.closed(end);
  }

  pong(): void {
    this.events.message('pong');
  }

  /** Wie oft das Lebenszeichen gesendet wurde. */
  pings(): number {
    return this.sent.filter((d) => d === 'ping').length;
  }

  header(name: string): string | undefined {
    return this.target.headers[name];
  }
}

export class FakeConnector implements RelayConnector {
  readonly links: FakeLink[] = [];
  onlineNow = true;
  onlineCalls = 0;

  open(target: RelayTarget, events: RelayLinkEvents): RelayLink {
    const link = new FakeLink(target, events);
    this.links.push(link);
    return link;
  }

  online(): boolean {
    this.onlineCalls++;
    return this.onlineNow;
  }

  get last(): FakeLink {
    const link = this.links.at(-1);
    if (!link) throw new Error('Keine Verbindung');
    return link;
  }
}

/**
 * Nachgemachte Geheimnisse: „verschlüsselt“ mit XOR und base64, damit der Klartext nie in der Datei steht. Mit `broken`
 * lässt sich nichts mehr lesen, wie unter einem anderen Windows-Konto.
 */
export class FakeSecrets implements Secrets {
  broken = false;
  sealFails = false;
  private gate: Promise<void> | null = null;

  /** Hält das Lesen an, bis die gelieferte Funktion es freigibt (etwa um während des Starts zu vergessen). */
  hold(): () => void {
    let release: () => void = () => {};
    this.gate = new Promise((resolve) => (release = resolve));
    return () => {
      this.gate = null;
      release();
    };
  }

  private sealGate: Promise<void> | null = null;

  /** Hält das Verschlüsseln an, bis die gelieferte Funktion es freigibt (Ticket 64: Abbrechen beim Speichern). */
  holdSeal(): () => void {
    let release: () => void = () => {};
    this.sealGate = new Promise((resolve) => (release = resolve));
    return () => {
      this.sealGate = null;
      release();
    };
  }

  async seal(text: string): Promise<string> {
    if (this.sealGate) await this.sealGate;
    if (this.sealFails) throw new Error('Die Verschlüsselung von Windows ist nicht verfügbar.');
    return Buffer.from(Buffer.from(text, 'utf8').map((b) => b ^ 0x5a)).toString('base64');
  }

  async open(sealed: string): Promise<string> {
    if (this.gate) await this.gate;
    if (this.broken) throw new Error('Das Geheimnis lässt sich nicht lesen.');
    return Buffer.from(Buffer.from(sealed, 'base64').map((b) => b ^ 0x5a)).toString('utf8');
  }
}

/**
 * Nachgemachter Port Energie: Einschlafen und Aufwachen auf Abruf, seit Ticket 70 auch Netzteil oder Akku (`setPower`)
 * und ob nach dem Aufwachen jemand den Rechner benutzt hat (`used`). Mehrere Empfänger, wie im Betrieb Fernsteuerung und
 * Kern.
 */
export class FakeEnergy implements Energy {
  private readonly listeners = new Set<EnergyListener>();
  /** Woher der Rechner Strom hat; `setPower` meldet einen Wechsel. */
  source: PowerSource = 'ac';
  /** Ticket 70: Seit dem letzten Aufwachen hat jemand den Rechner benutzt; jedes Aufwachen setzt es zurück. */
  used = false;
  /** Wie oft gefragt wurde, ob jemand den Rechner benutzt hat. */
  inputChecks = 0;

  subscribe(listener: EnergyListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  power(): PowerSource {
    return this.source;
  }

  usedSinceResume(): boolean {
    this.inputChecks++;
    return this.used;
  }

  suspend(): void {
    for (const listener of [...this.listeners]) listener.suspend?.();
  }

  /** Der Rechner wacht auf, ohne dass jemand ihn benutzt hat; `used` gilt danach erst wieder, wenn der Test es setzt. */
  resume(): void {
    this.used = false;
    for (const listener of [...this.listeners]) listener.resume?.();
  }

  /** Netzteil eingesteckt oder abgezogen. */
  setPower(source: PowerSource): void {
    if (source === this.source) return;
    this.source = source;
    for (const listener of [...this.listeners]) listener.power?.(source);
  }

  get subscribed(): boolean {
    return this.listeners.size > 0;
  }
}

/** Speicher im Arbeitsspeicher; `file` ist der Stand der Datei, `null` ohne Datei. */
export class MemoryRemoteStorage implements RemoteStorage {
  corrupt = false;
  saves = 0;
  flushes = 0;

  constructor(public file: RemoteFile | null = null) {}

  load(): RemoteFileLoad {
    if (this.corrupt) return { kind: 'corrupt', backup: 'fernsteuerung.json.corrupt-1' };
    return this.file ? { kind: 'loaded', content: structuredClone(this.file) } : { kind: 'missing' };
  }

  save(file: RemoteFile): void {
    this.saves++;
    this.file = structuredClone(file);
  }

  flush(): void {
    this.flushes++;
  }
}

/**
 * Ein Speicher mit eingeschalteter Freigabe (Ticket 64): Ohne Freigabe, Kopplung und Koppeln verbindet sich die
 * Fernsteuerung nicht mit dem Vermittler. Die Tests der Verbindung aus Ticket 62 brauchen einen Grund dafür.
 */
export function sharedStorage(): MemoryRemoteStorage {
  return new MemoryRemoteStorage({ version: 1, sharing: true });
}
