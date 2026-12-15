// Fernsteuerung (Ticket 62, Spezifikation „Verbindung“ und „Vermittler“): hält die eine Verbindung zum Vermittler.
// Modul ohne Electron; alles nach aussen geht über die Ports (ports.ts), die Zeit über die Uhr des Workspace-Kerns.
//
// - Verbunden wird, wenn ein Vermittler eingerichtet ist und die Freigabe an ist, eine der beiden Listen nicht leer ist
//   oder gerade gekoppelt wird (Ticket 64, machines.ts); sonst steht der Zustand auf „bereit, noch kein Rechner
//   gekoppelt“. Eingerichtet wird der Vermittler im Testmodus (`THUB_TEST_RELAY`), beim Koppeln und bei Cloudflare
//   (Ticket 63). Anwesenheit, Pakete und Meldungen zum Raum gehen an die gekoppelten Rechner (machines.ts).
// - Lebenszeichen alle 60 Sekunden; bleiben zwei ohne Antwort, gilt die Verbindung als unterbrochen. Chromium schickt
//   selbst keine, und eine stumme Verbindung meldet nichts (Ticket 59).
// - Neu verbinden nach 1 Sekunde, dann wachsend bis 30 Sekunden; nach dem Aufwachen und bei wiederkehrendem Netz sofort.
//   Ob es ein Netz gibt, fragt THub nur während eines Unterbruchs ab, alle 5 Sekunden.
// - „Zugang abgelehnt“ und „Vermittler zu alt“ bleiben stehen, bis sich die Einrichtung ändert: kein Dauerversuch.
//   Ebenso „ersetzt“: Eine andere THub mit derselben Kennung hat sich verbunden; die beiden verdrängten sich sonst
//   gegenseitig. Nach dem Aufwachen versucht es THub wieder.
// - Beim Grund „Uhr“ rechnet THub die Abweichung zur Zeit des Vermittlers ein, unterschreibt neu und versucht es einmal
//   sofort, danach mit den üblichen Abständen. Die Uhr von Windows ändert es nie. Die Abweichung kommt auch mit jedem
//   `hello`; stellt sich die Uhr später richtig, scheitert der nächste Aufbau einmal mit „Uhr“ und rechnet neu.
// - Eine aufgegebene Verbindung gilt sofort als beendet; auf ihr `close` wartet die Fernsteuerung nie.
// - Ticket 71: Jede Nachricht an den Vermittler zählt (usage.ts): jeder Aufbau, jede Frage nach dem Grund, jedes Paket,
//   Lebenszeichen und jeder Text. Gezählt wird an einer Stelle, dem Port, den die Fernsteuerung und das Koppeln benutzen.
//   Ab 70 % des Limits gilt die Sparstufe. Lehnt der Vermittler oder Cloudflare (Fehler 1027) wegen des Tageslimits ab,
//   versucht es THub erst nach 00:00 UTC wieder, dazu einmal auf „Erneut versuchen“; auch nach dem Aufwachen und bei
//   wiederkehrendem Netz nicht vorher.
// - Ticket 72 (Probelauf mit echtem Cloudflare): Ein hochgeladener Vermittler, der noch nie geantwortet hat, steht als
//   `pendingRelay` in der Datei, sein Zugangsschlüssel verschlüsselt wie die übrigen Geheimnisse. Das Einrichten wartet
//   auf ihn ohne den Cloudflare-Schlüssel, auch nach einem Neustart. Jedes Einrichten eines Vermittlers (`configure`) und
//   „Vermittler vergessen“ entfernen ihn und melden es über `onRelayChanged`.

import {
  CLOSE_CODES,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  ID_BYTES,
  MIN_RELAY_VERSION,
  parseRelayMessage,
  parseRoomEvent,
} from '../../relay/protocol';
import type { RemoteCommand, RemoteInterruption, RemoteStatus, RemoteView } from '../../shared/remote';
import type { MachinesCommand } from '../../shared/remoteMachines';
import { roundedUsage, type RemoteUsage } from '../../shared/remoteUsage';
import type { CancelTimer, Clock } from '../workspace/ports';
import { exportPrivateKey, importIdentity, loginHeaders, newIdentity, type Identity } from './identity';
import { Machines, type ProtocolInfo } from './machines';
import type { Energy, RelayConnector, RelayEnd, RelayFailure, RelayLink, RemoteStorage, Secrets } from './ports';
import { parseRelayAddress, type RelayAddress } from './relayAddress';
import { emptyRemoteFile, readRemoteFile, type RemoteFile } from './remoteSchema';
import { MessageCounter, nextUtcMidnight } from './usage';

/** Abstand der Lebenszeichen. */
export const HEARTBEAT_INTERVAL_MS = 60 * 1000;
/** So viele Lebenszeichen ohne Antwort, und die Verbindung gilt als unterbrochen. */
export const MISSED_HEARTBEATS = 2;
/** Abstände beim Wiederholen, der letzte gilt danach immer. */
export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];
/** Wie oft THub während eines Unterbruchs fragt, ob es ein Netz gibt. */
export const ONLINE_POLL_MS = 5 * 1000;

/** Ein Vermittler zum Einrichten (Ticket 63) bzw. aus `THUB_TEST_RELAY` und `THUB_TEST_RELAY_KEY`. */
export interface RelaySetup {
  address: string;
  accessKey: string;
  /** Name des Workers bei Cloudflare; aus `THUB_TEST_RELAY` keiner. */
  name?: string | null;
  /**
   * Ticket 72, Nacharbeit nach dem Review: Ersetzen. Was dieser Rechner bisher eingerichtet hatte, vergisst THub wie mit
   * „Vermittler vergessen“, aber erst, wenn der neue verschlüsselt ist; scheitert das, bleibt alles, wie es war.
   */
  replace?: boolean;
}

/** Ticket 72: ein hochgeladener Vermittler, der noch auf seine erste Antwort wartet, mit lesbarem Zugangsschlüssel. */
export interface PendingRelay {
  address: string;
  /** Name des Workers bei Cloudflare. */
  name: string;
  /** Kontokennung bei Cloudflare. */
  accountId: string;
  accessKey: string;
  /** Aus „Ersetzen“ bzw. „Neu einrichten“: Mit der ersten Antwort vergisst THub den bisherigen Vermittler. */
  replacing: boolean;
  /** Hochgeladen und freigeschaltet am (ms seit 1970). */
  since: number;
  /**
   * Nacharbeit nach dem Review: Das Warten ist angehalten (abgebrochen oder gescheitert). Nach einem Neustart wartet THub
   * dann nicht von selbst weiter, sondern bietet „Weiter warten“ an.
   */
  paused: boolean;
}

/** Der gespeicherte Vermittler, wie das Einrichten bei Cloudflare ihn braucht (Ticket 63). */
export interface ConfiguredRelay {
  address: string;
  /** Name des Workers bei Cloudflare; aus `THUB_TEST_RELAY` keiner. */
  name: string | null;
  /** Zugangsschlüssel; `null`, wenn er sich nicht lesen lässt (etwa unter einem anderen Windows-Konto). */
  accessKey: string | null;
}

export interface RemoteControlDeps {
  connector: RelayConnector;
  clock: Clock;
  storage: RemoteStorage;
  secrets: Secrets;
  energy?: Energy;
  /** Ob ein Vermittler auf `127.0.0.1` ohne TLS gilt (Testmodus und Entwicklungsstart). */
  allowLocalRelay: boolean;
  /** Zeilen für die Ausgabe; nie mit einem Schlüssel. */
  log?: (line: string) => void;
  /** Ticket 64: der Windows-Name, Vorgabe für den Namen dieses Rechners. */
  hostName?: string;
  /** Ticket 64: die THub-Version, die der erste Austausch einer Sitzung nennt. */
  appVersion?: string;
  /** Ticket 64, nur für Prüfungen: eine andere Protokollversion und Fähigkeiten. */
  protocol?: Partial<ProtocolInfo>;
}

export interface RemoteControl {
  /**
   * Lädt `fernsteuerung.json`, liest die Geheimnisse und verbindet sich, wenn ein Vermittler eingerichtet ist. Ein
   * Vermittler aus dem Testmodus gilt wie neu eingerichtet.
   */
  start(testRelay?: RelaySetup | null): Promise<void>;
  /** Adresse und Zustand der Verbindung. */
  view(): RemoteView;
  /** Ticket 64: dazu die gekoppelten Rechner, wie sie die Oberfläche bekommt. */
  fullView(): RemoteView;
  /** Meldet jede Änderung von {@link fullView} (mit {@link view}). */
  subscribe(listener: (view: RemoteView) => void): () => void;
  command(command: RemoteCommand): void;
  /** Richtet einen Vermittler ein und verbindet sich; `false`, wenn die Adresse nicht taugt oder das Speichern scheitert. */
  configure(setup: RelaySetup): Promise<boolean>;
  /**
   * „Vermittler vergessen“: Adresse, Name und Zugangsschlüssel verschwinden, die Verbindung endet; seit Ticket 72 auch ein
   * Vermittler, der noch auf seine erste Antwort wartet.
   */
  forget(): void;
  /**
   * Ticket 72: Merkt sich einen hochgeladenen Vermittler, der noch nicht geantwortet hat, mit verschlüsseltem
   * Zugangsschlüssel; ersetzt einen bisher gemerkten. `false`, wenn das Verschlüsseln scheitert oder währenddessen ein
   * Vermittler eingerichtet bzw. vergessen wurde.
   */
  savePendingRelay(pending: PendingRelay): Promise<boolean>;
  /** Ticket 72: der gemerkte, sobald der Start die Geheimnisse gelesen hat; `null` ohne. */
  pendingRelay(): Promise<PendingRelay | null>;
  /** Nacharbeit nach dem Review: Merkt, ob das Warten auf den gemerkten mit dieser Adresse angehalten ist. */
  setPendingRelayPaused(address: string, paused: boolean): void;
  /**
   * Nacharbeit nach dem Review: Vergisst den gemerkten, mit `address` nur diesen (etwa wenn das Einrichten auf einen
   * anderen wartet oder nicht mehr wartet).
   */
  clearPendingRelay(address?: string): void;
  /** Ticket 72: Meldet, dass ein Vermittler eingerichtet (`configure`) oder vergessen wurde. */
  onRelayChanged(listener: () => void): () => void;
  /** Kennung dieses Rechners, sobald es sie gibt. */
  identityId(): string | null;
  /**
   * Der gespeicherte Vermittler mit Namen bei Cloudflare und, wenn er sich lesen lässt, Zugangsschlüssel, für das
   * Aktualisieren und das Erkennen des eigenen Vermittlers (Ticket 63). Wartet, bis der Start die Geheimnisse gelesen
   * hat; `null` ohne gespeicherten.
   */
  configuredRelay(): Promise<ConfiguredRelay | null>;
  /** Ticket 64: die gekoppelten Rechner und ihre Sitzungen (für die Gastgeber- und Gast-Seite späterer Tickets). */
  machines(): Machines;
  /** Ticket 71: die Nachrichten des Tages, wie dieser Rechner sie kennt, und ob die Sparstufe gilt. */
  usage(): RemoteUsage;
  /** Ticket 71: die eigenen Nachrichten des Tages. */
  ownMessages(): number;
  /** Beim Beenden: Verbindung aufgeben, Zeitgeber anhalten, Datei schreiben. */
  shutdown(): void;
}

export function createRemoteControl(deps: RemoteControlDeps): RemoteControl {
  return new RemoteControlImpl(deps);
}

/** Der eingerichtete und lesbare Vermittler. */
interface ActiveRelay {
  target: RelayAddress;
  accessKey: string;
}

/** Was beim Start aus der Datei gelesen wurde. */
interface StoredSecrets {
  /** Beide Geheimnisse, soweit vorhanden, liessen sich lesen. */
  readable: boolean;
  relay: ActiveRelay | null;
  identity: Identity | null;
  /** Ticket 72: der wartende Vermittler; `unreadable`, wenn sich sein Zugangsschlüssel nicht lesen lässt. */
  pending: PendingRelay | 'unreadable' | null;
}

const NOT_CONFIGURED: RemoteStatus = { kind: 'notConfigured', unreadable: false };

class RemoteControlImpl implements RemoteControl {
  private file: RemoteFile = emptyRemoteFile();
  private relay: ActiveRelay | null = null;
  private identity: Identity | null = null;
  private status: RemoteStatus = NOT_CONFIGURED;
  /** Adresse, solange die Geheimnisse beim Start noch gelesen werden. */
  private loadingAddress: string | null = null;
  private link: RelayLink | null = null;
  /** Zählt jede Verbindung; Ereignisse einer aufgegebenen kommen mit einer alten Nummer und zählen nicht. */
  private linkSeq = 0;
  private linkOpen = false;
  /** Fehlversuche seit der letzten guten Verbindung; bestimmt den Abstand. */
  private attempt = 0;
  /** Abweichung der Uhr des Vermittlers zur eigenen (ms), eingerechnet beim Unterschreiben. */
  private clockOffset = 0;
  /** Der sofortige zweite Versuch nach „Uhr“ ist verbraucht. */
  private clockRetried = false;
  private awaitingPong = false;
  private missedPongs = 0;
  private retryTimer: CancelTimer | null = null;
  private heartbeatTimer: CancelTimer | null = null;
  private onlineTimer: CancelTimer | null = null;
  private lastOnline = true;
  /** Die anderen Rechner, die gerade beim Vermittler verbunden sind (für Ticket 64). */
  private readonly present = new Set<string>();
  private readonly listeners = new Set<(view: RemoteView) => void>();
  private lastEmitted = '';
  private stopEnergy: (() => void) | null = null;
  /** Zählt Einrichten und Vergessen; ein älteres, noch laufendes Einrichten gibt danach auf. */
  private generation = 0;
  /** Zählt nur „Vergessen“: Was der Start vorher gelesen hat, gilt danach nicht mehr. */
  private forgets = 0;
  /** Solange der Start die Geheimnisse liest; ein Einrichten wartet darauf, damit es kein zweites Schlüsselpaar anlegt. */
  private secretsLoaded: Promise<unknown> = Promise.resolve();
  /** Bis der Start fertig ist (Geheimnisse gelesen, gespeicherter Vermittler übernommen oder verworfen). */
  private started: Promise<void> = Promise.resolve();
  private stopped = false;
  private readonly log: (line: string) => void;
  /** Ticket 64: Die Verbindung hat `hello` gemeldet; Anwesenheit und Pakete zählen. */
  private ready = false;
  /** Ticket 64: Name, Freigabe, Kopplungen und Sitzungen. */
  private readonly rechner: Machines;
  /** Ticket 71: Zählung der Nachrichten an den Vermittler. */
  private readonly counter: MessageCounter;
  /** Ticket 71: Der Port, über den alles läuft, mit Zählung jeder Nachricht. */
  private readonly connector: RelayConnector;
  /** Ticket 71: Tageslimit erreicht; bis dahin (00:00 UTC) kein Versuch ausser „Erneut versuchen“. */
  private limitUntil: number | null = null;
  /** Ticket 72: der wartende Vermittler mit lesbarem Zugangsschlüssel. */
  private pending: PendingRelay | null = null;
  private readonly relayListeners = new Set<() => void>();

  constructor(private readonly deps: RemoteControlDeps) {
    this.log = deps.log ?? ((line) => console.log(line));
    this.counter = new MessageCounter({
      clock: deps.clock,
      selfId: () => this.identity?.id ?? null,
      save: (entry) => {
        this.file.usage = entry;
        this.deps.storage.save(this.file);
      },
      changed: () => this.emit(),
    });
    this.connector = countingConnector(deps.connector, (n) => this.counter.count(n));
    this.rechner = new Machines(
      {
        clock: deps.clock,
        secrets: deps.secrets,
        connector: this.connector,
        allowLocalRelay: deps.allowLocalRelay,
        log: (line) => this.log(line),
        file: () => this.file,
        save: () => this.deps.storage.save(this.file),
        changed: () => this.emit(),
        wantedChanged: () => this.refresh(),
        identity: () => this.identity,
        ensureIdentity: async () => {
          await this.secretsLoaded;
          await this.ensureIdentity();
          if (!this.identity) throw new Error('Kein Schlüsselpaar.');
          return this.identity;
        },
        relay: () =>
          this.relay ? { target: this.relay.target, accessKey: this.relay.accessKey, name: this.file.relay?.name ?? null } : null,
        linkReady: () => this.ready && this.link !== null,
        sendPacket: (to, payload) => this.sendPacket(to, payload),
        sendText: (text) => {
          if (!this.ready || !this.link) return false;
          this.link.send(text);
          return true;
        },
        adoptRelay: (setup) => this.configure(setup),
        relayTimeOffset: () => this.clockOffset,
        // Ticket 71: Zählung in beide Richtungen und der Rückstau beim Senden.
        usageReport: () => this.counter.report(),
        usageReceived: (report) => this.counter.merge(report),
        bufferedAmount: () => this.link?.bufferedAmount() ?? 0,
      },
      { hostName: deps.hostName ?? 'Dieser Rechner', appVersion: deps.appVersion ?? '0.0.0', protocol: deps.protocol },
    );
  }

  start(testRelay?: RelaySetup | null): Promise<void> {
    const run = this.startUp(testRelay);
    this.started = run.catch(() => {});
    return run;
  }

  private async startUp(testRelay?: RelaySetup | null): Promise<void> {
    const loaded = this.deps.storage.load();
    if (loaded.kind === 'loaded') this.file = readRemoteFile(loaded.content);
    if (loaded.kind === 'corrupt') {
      this.log(
        loaded.backup
          ? `Fernsteuerung: Datei unlesbar, beiseitegelegt als ${loaded.backup}.`
          : 'Fernsteuerung: Datei unlesbar; sie liess sich nicht beiseitelegen und wird beim nächsten Speichern ersetzt.',
      );
    }
    // Ticket 71: Die Zählung des Tages zählt nach einem Neustart weiter.
    this.counter.load(this.file.usage);
    this.counter.start();
    if (this.file.relay) {
      // Bis die Geheimnisse gelesen sind, steht der gespeicherte Vermittler als „wird verbunden“ da.
      this.loadingAddress = this.file.relay.address;
      this.setStatus({ kind: 'connecting' });
    }
    this.stopEnergy =
      this.deps.energy?.subscribe({ suspend: () => this.suspend(), resume: () => this.resume() }) ?? null;

    const forgets = this.forgets;
    const reading = this.readSecrets();
    this.secretsLoaded = reading;
    const stored = await reading;
    this.loadingAddress = null;
    if (this.stopped) return;
    // Das Schlüsselpaar gilt auch nach einem „Vergessen“ während des Lesens; das lässt es stehen.
    if (stored.readable && !this.identity) this.identity = stored.identity;
    if (forgets !== this.forgets) {
      // Während des Lesens vergessen: Der gelesene Vermittler kommt nicht zurück.
      this.setStatus(NOT_CONFIGURED);
      return;
    }
    // Ticket 72: Ein wartender Vermittler, dessen Zugangsschlüssel sich nicht lesen lässt, taugt nicht mehr zum Warten.
    if (stored.pending === 'unreadable') {
      this.log('Fernsteuerung: Der Zugangsschlüssel des wartenden Vermittlers lässt sich nicht lesen; THub vergisst ihn.');
      delete this.file.pendingRelay;
      this.deps.storage.save(this.file);
      this.emit();
    } else {
      this.pending = stored.pending;
    }
    // Ticket 64: Schlüssel der Sitzungen; liessen sich die Geheimnisse nicht lesen, gelten die Kopplungen als verloren.
    await this.rechner.load(stored.readable);
    if (this.stopped || forgets !== this.forgets) return;
    if (testRelay) {
      if (await this.configure(testRelay)) return;
      this.log('Fernsteuerung: THUB_TEST_RELAY taugt nicht als Vermittler; es gilt, was gespeichert ist.');
      if (this.stopped || forgets !== this.forgets) return;
    }
    await this.useStored(stored, forgets);
  }

  /**
   * Verbindet sich mit dem gespeicherten Vermittler, wenn er sich lesen lässt; sonst gilt er als nicht eingerichtet. Der
   * Zustand passt danach immer zum Vermittler, den die Fernsteuerung hält.
   */
  private async useStored(stored: StoredSecrets, forgets: number): Promise<void> {
    if (!stored.readable) {
      this.log('Fernsteuerung: Die gespeicherten Schlüssel lassen sich nicht lesen; der Vermittler gilt als nicht eingerichtet.');
      this.relay = null;
      this.setStatus({ kind: 'notConfigured', unreadable: true });
      return;
    }
    if (!stored.relay) {
      this.relay = null;
      this.setStatus(NOT_CONFIGURED);
      return;
    }
    try {
      await this.ensureIdentity();
    } catch (err) {
      this.log(`Fernsteuerung: Schlüssel dieses Rechners nicht gespeichert: ${errorText(err)}`);
      this.relay = null;
      this.setStatus(NOT_CONFIGURED);
      return;
    }
    if (this.stopped || forgets !== this.forgets) return;
    this.relay = stored.relay;
    this.connectNow();
  }

  view(): RemoteView {
    const waiting = this.file.pendingRelay?.address;
    return { address: this.relay?.target.address ?? this.loadingAddress, status: this.status, ...(waiting ? { waiting } : {}) };
  }

  usage(): RemoteUsage {
    return this.counter.view();
  }

  ownMessages(): number {
    return this.counter.own();
  }

  fullView(): RemoteView {
    // Ticket 71: dazu die Nachrichten des Tages (gerundet) für die Zeile im Bereich „Fernsteuerung“.
    const usage = this.counter.view();
    return { ...this.view(), machines: this.rechner.view(), usage: { approx: roundedUsage(usage.total), sparing: usage.sparing } };
  }

  subscribe(listener: (view: RemoteView) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  command(command: RemoteCommand): void {
    if (typeof command !== 'object' || command === null) return;
    if (command.type === 'forgetRelay') this.forget();
    else if (command.type === 'retryRelay') this.retryNow();
    else this.rechner.command(command as MachinesCommand);
  }

  /**
   * Ticket 71: „Erneut versuchen“ nach dem Tageslimit: genau ein Versuch jetzt. Scheitert er wieder am Limit, wartet THub
   * bis 00:00 UTC.
   */
  private retryNow(): void {
    if (this.limitUntil === null || !this.relay || this.stopped) return;
    this.log('Fernsteuerung: neuer Versuch trotz Tageslimit.');
    this.connectNow();
  }

  async configure(setup: RelaySetup): Promise<boolean> {
    const target = parseRelayAddress(setup.address, this.deps.allowLocalRelay);
    if (!target || setup.accessKey === '') return false;
    await this.secretsLoaded;
    const generation = ++this.generation;
    let sealedKey: string;
    try {
      sealedKey = await this.deps.secrets.seal(setup.accessKey);
      await this.ensureIdentity();
    } catch (err) {
      this.log(`Fernsteuerung: Vermittler nicht eingerichtet: ${errorText(err)}`);
      return false;
    }
    if (this.stopped || generation !== this.generation) return false;
    // Ticket 72, Nacharbeit nach dem Review: Beim Ersetzen vergisst THub den bisherigen erst jetzt, wo der neue
    // verschlüsselt ist; scheiterte das Verschlüsseln, blieben bisheriger und wartender stehen.
    if (setup.replace && this.file.relay) this.forget();
    const previous = this.file.relay;
    // Ticket 64: Ein anderer Vermittler trennt alle Sitzungen und Kopplungen dieses Rechners, die Freigabe geht aus.
    if (previous && previous.address !== target.address) this.rechner.relayGone();
    this.file.relay = {
      address: target.address,
      name: setup.name ?? null,
      version: previous?.address === target.address ? previous.version : null,
      accessKey: sealedKey,
    };
    // Ticket 72: Ein wartender Vermittler ist jetzt eingerichtet oder, wenn es ein anderer ist (etwa beim Koppeln
    // übernommen), überholt; er würde sonst später diesen ersetzen.
    delete this.file.pendingRelay;
    this.pending = null;
    this.deps.storage.save(this.file);
    this.relay = { target, accessKey: setup.accessKey };
    this.attempt = 0;
    this.clockRetried = false;
    // Ticket 71: Ein neu eingerichteter Vermittler (vielleicht in einem anderen Konto) versucht es sofort.
    this.limitUntil = null;
    this.log(`Fernsteuerung: Vermittler ${target.address} eingerichtet.`);
    this.connectNow();
    this.relayChanged();
    return true;
  }

  async savePendingRelay(pending: PendingRelay): Promise<boolean> {
    if (!parseRelayAddress(pending.address, this.deps.allowLocalRelay) || pending.accessKey === '') return false;
    await this.started;
    const generation = this.generation;
    let sealedKey: string;
    try {
      sealedKey = await this.deps.secrets.seal(pending.accessKey);
    } catch (err) {
      this.log(`Fernsteuerung: Wartender Vermittler nicht gespeichert: ${errorText(err)}`);
      return false;
    }
    if (this.stopped || generation !== this.generation) return false;
    const { address, name, accountId, replacing, since, paused } = pending;
    this.file.pendingRelay = { address, name, accountId, accessKey: sealedKey, replacing, since, paused };
    this.pending = { ...pending };
    this.deps.storage.save(this.file);
    this.log(`Fernsteuerung: Vermittler ${address} gespeichert; er wartet auf seine erste Antwort.`);
    this.emit();
    return true;
  }

  async pendingRelay(): Promise<PendingRelay | null> {
    await this.started;
    return this.pending ? { ...this.pending } : null;
  }

  setPendingRelayPaused(address: string, paused: boolean): void {
    const stored = this.file.pendingRelay;
    if (!stored || stored.address !== address || stored.paused === paused) return;
    stored.paused = paused;
    if (this.pending?.address === address) this.pending.paused = paused;
    this.deps.storage.save(this.file);
  }

  clearPendingRelay(address?: string): void {
    const stored = this.file.pendingRelay;
    if (address !== undefined && stored?.address !== address) return;
    this.pending = null;
    if (!stored) return;
    this.log(`Fernsteuerung: Der wartende Vermittler ${stored.address} ist vergessen.`);
    delete this.file.pendingRelay;
    this.deps.storage.save(this.file);
    this.emit();
  }

  onRelayChanged(listener: () => void): () => void {
    this.relayListeners.add(listener);
    return () => this.relayListeners.delete(listener);
  }

  private relayChanged(): void {
    for (const listener of [...this.relayListeners]) listener();
  }

  forget(): void {
    this.generation++;
    this.forgets++;
    this.cancelRetry();
    this.stopOnlinePoll();
    this.dropLink('Vermittler vergessen');
    this.relay = null;
    this.loadingAddress = null;
    this.limitUntil = null;
    // Ticket 64: auch alle Sitzungen und Kopplungen; die Freigabe geht aus.
    this.rechner.relayGone();
    // Ticket 72: auch ein Vermittler, der noch auf seine erste Antwort wartet.
    this.pending = null;
    if (this.file.relay || this.file.pendingRelay) {
      delete this.file.relay;
      delete this.file.pendingRelay;
      this.deps.storage.save(this.file);
    }
    this.log('Fernsteuerung: Vermittler vergessen.');
    this.setStatus(NOT_CONFIGURED);
    this.relayChanged();
  }

  identityId(): string | null {
    return this.identity?.id ?? null;
  }

  async configuredRelay(): Promise<ConfiguredRelay | null> {
    await this.started;
    const stored = this.file.relay;
    if (!stored) return null;
    const readable = this.relay !== null && this.relay.target.address === stored.address;
    return { address: stored.address, name: stored.name, accessKey: readable ? this.relay!.accessKey : null };
  }

  machines(): Machines {
    return this.rechner;
  }

  shutdown(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.cancelRetry();
    this.stopOnlinePoll();
    this.rechner.shutdown();
    this.dropLink('THub endet');
    this.stopEnergy?.();
    this.stopEnergy = null;
    // Ticket 71: Die Zählung kommt sofort in die Datei, nicht erst nach der Minute (Nacharbeit nach dem Review).
    const usage = this.counter.stop();
    if (usage) {
      this.file.usage = usage;
      this.deps.storage.save(this.file);
    }
    try {
      this.deps.storage.flush();
    } catch (err) {
      this.log(`Fernsteuerung: Datei konnte nicht gespeichert werden: ${errorText(err)}`);
    }
  }

  // ---------- Geheimnisse und Schlüssel ----------

  /**
   * Liest Zugangsschlüssel und privaten Schlüssel, ohne etwas zu übernehmen: Was gilt, entscheidet `start` danach, weil
   * während des Lesens vergessen oder neu eingerichtet werden kann.
   */
  private async readSecrets(): Promise<StoredSecrets> {
    let readable = true;
    let relay: ActiveRelay | null = null;
    let identity: Identity | null = null;
    const stored = this.file.relay;
    if (stored) {
      const target = parseRelayAddress(stored.address, this.deps.allowLocalRelay);
      try {
        const accessKey = await this.deps.secrets.open(stored.accessKey);
        if (target) relay = { target, accessKey };
        else this.log(`Fernsteuerung: Die gespeicherte Adresse ${stored.address} gilt hier nicht.`);
      } catch {
        readable = false;
      }
    }
    if (this.file.identity) {
      try {
        identity = importIdentity(await this.deps.secrets.open(this.file.identity.privateKey), this.file.identity.publicKey);
      } catch {
        identity = null;
      }
      if (!identity) readable = false;
    }
    // Ticket 72: Der wartende Vermittler zählt nicht zu „lesbar“; lässt er sich nicht lesen, fällt nur er weg.
    let pending: StoredSecrets['pending'] = null;
    const waiting = this.file.pendingRelay;
    if (waiting) {
      try {
        const accessKey = await this.deps.secrets.open(waiting.accessKey);
        const { address, name, accountId, replacing, since, paused } = waiting;
        pending = parseRelayAddress(address, this.deps.allowLocalRelay)
          ? { address, name, accountId, accessKey, replacing, since, paused }
          : 'unreadable';
      } catch {
        pending = 'unreadable';
      }
    }
    // Lässt sich eines nicht lesen, gilt der Vermittler als nicht eingerichtet; ein neues Einrichten ersetzt beides.
    return readable ? { readable, relay, identity, pending } : { readable, relay: null, identity: null, pending };
  }

  /** Erzeugt das Schlüsselpaar beim ersten Gebrauch und speichert den privaten Schlüssel verschlüsselt. */
  private async ensureIdentity(): Promise<void> {
    if (this.identity) return;
    const identity = newIdentity();
    const privateKey = await this.deps.secrets.seal(exportPrivateKey(identity));
    if (this.identity) return;
    this.identity = identity;
    this.file.identity = { publicKey: Buffer.from(identity.publicKey).toString('base64url'), privateKey };
    this.deps.storage.save(this.file);
  }

  // ---------- Verbindung ----------

  private connectNow(): void {
    const { relay, identity } = this;
    if (!relay || !identity || this.stopped) return;
    this.cancelRetry();
    this.stopOnlinePoll();
    this.dropLink('neu verbinden');
    if (!this.rechner.wanted()) {
      // Ticket 64: ohne Freigabe, Kopplung und Koppeln keine Verbindung.
      this.setStatus({ kind: 'idle' });
      return;
    }
    const headers = loginHeaders(identity, relay.accessKey, relay.target.wsUrl, this.deps.clock.now() + this.clockOffset);
    const seq = ++this.linkSeq;
    this.linkOpen = false;
    this.setStatus({ kind: 'connecting' });
    const link = this.connector.open(
      { wsUrl: relay.target.wsUrl, httpUrl: relay.target.httpUrl, headers },
      {
        open: () => seq === this.linkSeq && this.onOpen(),
        message: (data) => seq === this.linkSeq && this.onMessage(data),
        closed: (end) => seq === this.linkSeq && this.onClosed(end),
      },
    );
    // Hat der Port schon während `open` das Ende gemeldet, zählt die Verbindung nicht mehr.
    if (seq === this.linkSeq) this.link = link;
  }

  private onOpen(): void {
    this.linkOpen = true;
    this.awaitingPong = false;
    this.missedPongs = 0;
    this.scheduleHeartbeat();
  }

  private onMessage(data: string | Uint8Array): void {
    if (typeof data !== 'string') {
      // Ticket 64: ein Paket eines anderen Rechners, mit der Kennung des Absenders vorne.
      if (this.ready && data.length > ID_BYTES) {
        this.rechner.packet(Buffer.from(data.subarray(0, ID_BYTES)).toString('hex'), data.subarray(ID_BYTES));
      }
      return;
    }
    if (data === HEARTBEAT_RESPONSE) {
      this.awaitingPong = false;
      this.missedPongs = 0;
      return;
    }
    const room = parseRoomEvent(data);
    if (room) {
      this.rechner.roomEvent(room);
      return;
    }
    const message = parseRelayMessage(data);
    if (!message) return;
    switch (message.type) {
      case 'hello':
        this.onHello(message.version, message.time, message.present);
        return;
      case 'joined':
        this.present.add(message.id);
        if (this.ready) this.rechner.joined(message.id);
        return;
      case 'left':
        this.present.delete(message.id);
        if (this.ready) this.rechner.left(message.id);
        return;
      case 'absent':
        if (this.ready) this.rechner.left(message.to);
        return;
      case 'tooLarge':
        this.log(`Fernsteuerung: Ein Paket war zu gross für den Vermittler (${message.size} Bytes).`);
        return;
    }
  }

  /** Ticket 64: ein Paket an einen anderen Rechner; `false` ohne Verbindung. */
  private sendPacket(to: string, payload: Uint8Array): boolean {
    if (!this.ready || !this.link || !/^[0-9a-f]{64}$/.test(to)) return false;
    const out = new Uint8Array(ID_BYTES + payload.length);
    out.set(Buffer.from(to, 'hex'), 0);
    out.set(payload, ID_BYTES);
    this.link.send(out);
    return true;
  }

  /**
   * Ticket 64: Ob verbunden werden soll, hat sich vielleicht geändert (Freigabe, Listen, Koppeln). Gibt es einen Grund und
   * steht THub auf „bereit“, verbindet es sich; gibt es keinen mehr, trennt es sich.
   */
  private refresh(): void {
    if (!this.relay || !this.identity || this.stopped) return;
    const kind = this.status.kind;
    if (this.rechner.wanted()) {
      if (kind !== 'idle') return;
      // Ticket 71, Nacharbeit nach dem Review: Gilt noch das Tageslimit (etwa Freigabe aus und wieder an), vor 00:00 UTC
      // kein Versuch; es steht wieder da, und der Zeitgeber bis Mitternacht läuft.
      const until = this.limitUntil;
      if (until !== null && this.limitWaits()) {
        this.armLimit();
        this.setStatus({ kind: 'interrupted', reason: 'dailyLimit', retryAt: until });
        return;
      }
      this.connectNow();
      return;
    }
    if (kind === 'connected' || kind === 'connecting' || kind === 'interrupted') {
      this.cancelRetry();
      this.stopOnlinePoll();
      this.dropLink('nichts mehr gekoppelt');
      this.log('Fernsteuerung: keine Freigabe und keine Kopplung mehr; getrennt.');
      this.setStatus({ kind: 'idle' });
    }
  }

  private onHello(version: number, relayTime: number, present: string[]): void {
    this.rememberVersion(version);
    if (version < MIN_RELAY_VERSION) {
      this.dropLink('Vermittler zu alt');
      this.log(`Fernsteuerung: Vermittler zu alt (Version ${version}, gebraucht ${MIN_RELAY_VERSION}).`);
      this.setStatus({ kind: 'relayTooOld', version, required: MIN_RELAY_VERSION });
      return;
    }
    this.clockOffset = relayTime - this.deps.clock.now();
    this.attempt = 0;
    this.clockRetried = false;
    this.limitUntil = null;
    this.present.clear();
    for (const id of present) this.present.add(id);
    if (this.status.kind !== 'connected') this.log(`Fernsteuerung: verbunden mit ${this.relay?.target.address}.`);
    this.setStatus({ kind: 'connected' });
    // Ticket 64: Sitzungen zu den anwesenden Rechnern.
    this.ready = true;
    this.rechner.linkUp(present);
  }

  private onClosed(end: RelayEnd): void {
    this.endLink();
    if (end.failure) {
      this.onFailure(end.failure);
      return;
    }
    if (end.code === CLOSE_CODES.replaced) {
      this.log('Fernsteuerung: ersetzt durch eine andere Verbindung mit derselben Kennung; kein neuer Versuch.');
      this.setStatus({ kind: 'interrupted', reason: 'replaced', retryAt: null });
      return;
    }
    this.interrupt('closed', `Verbindung geschlossen, Code ${end.code}${end.reason ? `, ${end.reason}` : ''}`);
  }

  private onFailure(failure: RelayFailure): void {
    switch (failure.kind) {
      case 'access':
        this.log('Fernsteuerung: Zugang abgelehnt; kein weiterer Versuch, bis der Vermittler neu eingerichtet ist.');
        this.setStatus({ kind: 'accessDenied' });
        return;
      case 'clock':
        this.clockOffset = failure.relayTime - this.deps.clock.now();
        if (!this.clockRetried) {
          this.clockRetried = true;
          this.log(`Fernsteuerung: Uhr weicht um ${Math.round(this.clockOffset / 1000)} s ab; neu unterschrieben.`);
          this.connectNow();
          return;
        }
        this.interrupt('clock', 'Uhr weicht ab');
        return;
      case 'timeout':
        this.interrupt('timeout', 'keine Antwort');
        return;
      case 'dailyLimit':
        this.waitForLimit();
        return;
      default:
        this.interrupt(failure.kind, failure.detail);
    }
  }

  /**
   * Ticket 71: Das Tageslimit bei Cloudflare ist erreicht. Bis 00:00 UTC kein Versuch, auch nicht nach dem Aufwachen oder
   * bei wiederkehrendem Netz; danach sofort, dazu einmal auf „Erneut versuchen“.
   */
  private waitForLimit(): void {
    this.cancelRetry();
    this.stopOnlinePoll();
    const until = nextUtcMidnight(this.deps.clock.now());
    this.limitUntil = until;
    this.armLimit();
    this.log('Fernsteuerung: Tageslimit bei Cloudflare erreicht; neuer Versuch nach 00:00 UTC.');
    this.setStatus({ kind: 'interrupted', reason: 'dailyLimit', retryAt: until });
  }

  /** Wartet bis zum Ende des Tageslimits; geht die Uhr danach noch nicht so weit (verstellt), wartet er den Rest. */
  private armLimit(): void {
    const until = this.limitUntil;
    if (until === null) return;
    this.cancelRetry();
    this.retryTimer = this.deps.clock.schedule(Math.max(0, until - this.deps.clock.now()), () => {
      this.retryTimer = null;
      if (this.limitUntil !== until) return;
      if (this.deps.clock.now() < until) {
        this.armLimit();
        return;
      }
      this.limitUntil = null;
      this.attempt = 0;
      this.connectNow();
    });
  }

  /** Ticket 71: Ob das Tageslimit noch gilt (bis 00:00 UTC des Tages, an dem es kam). */
  private limitWaits(): boolean {
    if (this.limitUntil === null) return false;
    if (this.deps.clock.now() < this.limitUntil) return true;
    this.limitUntil = null;
    return false;
  }

  /** Unterbrochen: nächster Versuch nach dem Abstand, und bis dahin fragen, ob das Netz wiederkommt. */
  private interrupt(reason: RemoteInterruption, detail: string): void {
    // Ticket 71: Ein anderer Grund als das Tageslimit (etwa nach „Erneut versuchen“ ohne Netz) gilt mit den üblichen
    // Abständen.
    this.limitUntil = null;
    this.cancelRetry();
    const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)];
    this.attempt++;
    this.retryTimer = this.deps.clock.schedule(delay, () => {
      this.retryTimer = null;
      this.connectNow();
    });
    this.log(`Fernsteuerung: unterbrochen (${detail}); neuer Versuch in ${Math.round(delay / 1000)} s.`);
    this.setStatus({ kind: 'interrupted', reason, retryAt: this.deps.clock.now() + delay });
    this.startOnlinePoll();
  }

  private scheduleHeartbeat(): void {
    this.heartbeatTimer = this.deps.clock.schedule(HEARTBEAT_INTERVAL_MS, () => {
      this.heartbeatTimer = null;
      this.heartbeat();
    });
  }

  private heartbeat(): void {
    if (!this.link || !this.linkOpen) return;
    if (this.awaitingPong) {
      this.missedPongs++;
      if (this.missedPongs >= MISSED_HEARTBEATS) {
        this.dropLink('Lebenszeichen fehlt');
        this.interrupt('heartbeat', `${MISSED_HEARTBEATS} Lebenszeichen ohne Antwort`);
        return;
      }
    }
    this.link.send(HEARTBEAT_REQUEST);
    this.awaitingPong = true;
    this.scheduleHeartbeat();
  }

  private startOnlinePoll(): void {
    if (this.onlineTimer) return;
    this.lastOnline = this.deps.connector.online();
    const poll = (): void => {
      this.onlineTimer = null;
      if (this.status.kind !== 'interrupted' || !this.retryTimer) return;
      const online = this.deps.connector.online();
      const back = online && !this.lastOnline;
      this.lastOnline = online;
      if (back) {
        this.log('Fernsteuerung: Netz wieder da; verbinde sofort.');
        this.attempt = 0;
        this.connectNow();
        return;
      }
      this.onlineTimer = this.deps.clock.schedule(ONLINE_POLL_MS, poll);
    };
    this.onlineTimer = this.deps.clock.schedule(ONLINE_POLL_MS, poll);
  }

  // ---------- Energie ----------

  /** Vor dem Einschlafen trennt sich THub. Wartet es auf das Ende des Tageslimits, bleibt das stehen (Ticket 71). */
  private suspend(): void {
    if (!this.relay || !this.reconnects() || this.limitWaits()) return;
    this.cancelRetry();
    this.stopOnlinePoll();
    this.dropLink('Einschlafen');
    this.setStatus({ kind: 'interrupted', reason: 'sleep', retryAt: null });
  }

  /**
   * Nach dem Aufwachen sofort neu, auch wenn die Verbindung noch offen scheint: Sie starb womöglich im Schlaf. Nur nicht,
   * solange das Tageslimit gilt (Ticket 71); ist es inzwischen vorbei, sofort.
   */
  private resume(): void {
    if (!this.relay || !this.reconnects()) return;
    if (this.limitWaits()) {
      // Der Zeitgeber lief im Schlaf womöglich nicht mit: neu stellen.
      this.armLimit();
      return;
    }
    this.attempt = 0;
    this.clockRetried = false;
    this.connectNow();
  }

  /** Ob der Zustand noch Versuche zulässt; „Zugang abgelehnt“ und „zu alt“ warten auf eine neue Einrichtung. */
  private reconnects(): boolean {
    return this.status.kind === 'connecting' || this.status.kind === 'connected' || this.status.kind === 'interrupted';
  }

  // ---------- Hilfen ----------

  /** Gibt die Verbindung auf, ohne auf ihr Ende zu warten. */
  private dropLink(reason: string): void {
    const link = this.link;
    this.endLink();
    link?.close(CLOSE_CODES.normal, reason);
  }

  /** Die Verbindung zählt nicht mehr: spätere Ereignisse kommen mit einer alten Nummer. */
  private endLink(): void {
    this.link = null;
    this.linkSeq++;
    this.linkOpen = false;
    this.awaitingPong = false;
    this.missedPongs = 0;
    this.present.clear();
    this.heartbeatTimer?.();
    this.heartbeatTimer = null;
    // Ticket 64: Mit der Verbindung enden alle Sitzungen.
    if (this.ready) {
      this.ready = false;
      this.rechner.linkDown();
    }
  }

  private cancelRetry(): void {
    this.retryTimer?.();
    this.retryTimer = null;
  }

  private stopOnlinePoll(): void {
    this.onlineTimer?.();
    this.onlineTimer = null;
  }

  private rememberVersion(version: number): void {
    const stored = this.file.relay;
    if (!stored || stored.version === version) return;
    stored.version = version;
    this.deps.storage.save(this.file);
  }

  private setStatus(status: RemoteStatus): void {
    this.status = status;
    this.emit();
  }

  /** Meldet die Ansicht, wenn sie sich geändert hat (Zustand der Verbindung oder, seit Ticket 64, der Rechner). */
  private emit(): void {
    const view = this.view();
    const key = JSON.stringify(this.fullView());
    if (key === this.lastEmitted) return;
    this.lastEmitted = key;
    for (const listener of this.listeners) listener(view);
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Ticket 71: der Port Vermittler-Verbindung mit Zählung jeder Nachricht, die Cloudflare erreicht: ein Aufbau, der
 * zustande kam oder eine Antwort bekam, dazu die Frage nach dem Grund (`asked`, Ticket 62: gefragt wird nur nach einer
 * Antwort), und alles, was über eine offene Verbindung geht, auch Lebenszeichen und Text zum Raum. Ein Aufbau ohne
 * Antwort (kein Netz, Proxy, Zeitgrenze) und Gesendetes vor dem Öffnen oder nach dem Ende zählen nicht (Nacharbeit nach
 * dem Review). Was der Vermittler schickt, ist kostenlos und zählt nicht.
 */
export function countingConnector(inner: RelayConnector, count: (n: number) => void): RelayConnector {
  return {
    online: () => inner.online(),
    open(target, events) {
      let open = false;
      let ended = false;
      const link = inner.open(target, {
        open: () => {
          if (ended) return;
          open = true;
          count(1);
          events.open();
        },
        message: (data) => events.message(data),
        closed: (end) => {
          // Abgelehnt mit Antwort: der Aufbau und die Frage nach dem Grund.
          if (!open && end.asked) count(2);
          open = false;
          ended = true;
          events.closed(end);
        },
      });
      return {
        send(data) {
          if (open && !ended) count(1);
          link.send(data);
        },
        bufferedAmount: () => link.bufferedAmount(),
        close: (code, reason) => {
          open = false;
          ended = true;
          link.close(code, reason);
        },
      };
    },
  };
}
