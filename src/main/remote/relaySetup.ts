// Einrichten des Vermittlers bei Cloudflare (Ticket 63, Spezifikation „Einrichten bei Cloudflare“). Modul ohne Electron;
// Cloudflare kommt über den Port (cloudflarePort.ts), Speichern und Verbinden über die Fernsteuerung (remoteControl.ts),
// die Zeit über die Uhr des Workspace-Kerns.
//
// Ablauf nach den sechs Schritten der Spezifikation, jeder Schritt mit Anzeige:
// 1. „Schlüssel bei Cloudflare erstellen“ öffnet die Vorlagen-Adresse im Browser.
// 2. Mit dem eingefügten Schlüssel die Konten lesen; bei mehreren wählt der Nutzer, lehnt Cloudflare das Auflisten ab
//    (oder nennt kein Konto), gibt er die Kontokennung ein. Dann den Schlüssel für das Konto prüfen.
// 3. Die `workers.dev`-Adresse lesen; fehlt sie, schlägt THub einen Namen vor und legt sie an. Lehnt Cloudflare das ab,
//    legt der Nutzer sie bei Cloudflare an und macht mit „Weiter“ weiter.
// 4. Einen Vermittler von THub im Konto suchen, hochladen (Programm, Bindung, Migration ab dem vorhandenen Stand,
//    Zugangsschlüssel) und auf `workers.dev` freischalten.
// 5. Auf die erste Antwort warten (relayWait.ts): erst DNS über HTTPS, dann der Vermittler, bis zu 45 Minuten.
// 6. Adresse, Name und Zugangsschlüssel über die Fernsteuerung speichern und verbinden.
//
// - Der Cloudflare-Schlüssel lebt nur in der Sitzung eines Versuchs (Port) und geht mit ihm: nach dem Freischalten, einem
//   Fehler oder „Abbrechen“. Er steht nie in einer Ansicht, Ausgabe, Datei oder Fehlermeldung.
// - Ticket 72 (Probelauf): Ab dem Freischalten braucht THub den Cloudflare-Schlüssel nicht mehr. Der Versuch endet dort,
//   und das Warten übernimmt mit Adresse und Zugangsschlüssel. Ändert der neue Vermittler den eingerichteten (erstes
//   Einrichten, Ersetzen, Neu einrichten), speichert THub ihn über die Fernsteuerung als „wartet auf die erste Antwort“,
//   verschlüsselt wie die übrigen Geheimnisse. So übersteht das Warten „Abbrechen“ („Weiter warten“), das Schliessen der
//   Einstellungen und einen Neustart von THub (`resume`), ohne den Schlüssel noch einmal zu verlangen. Ein angehaltenes
//   Warten (abgebrochen oder gescheitert) bleibt nach einem Neustart angehalten; von selbst weiter wartet THub nur, wenn
//   es beim Beenden lief. Beim Aktualisieren steht schon alles gespeichert; dort wartet THub nur im Arbeitsspeicher und
//   vergisst einen älteren wartenden. „Vermittler vergessen“ und ein anderswo eingerichteter Vermittler (etwa beim
//   Koppeln übernommen) beenden das Warten (`onRelayChanged`), auch noch während des Speicherns.
// - Der eigene Vermittler ist der eingerichtete (gleicher Name) oder einer, den dieser Rechner schon hochzuladen begonnen
//   hat („halb eingerichtet“; seit Ticket 72 nach dem Freischalten auch über einen Neustart): Er wird mit demselben Namen
//   und Zugangsschlüssel weiter benutzt, statt einen zweiten anzulegen. Aktualisieren läuft genauso; alle Kopplungen
//   bleiben gültig.
// - Ein anderer Vermittler von THub im Konto ist fremd: Ersetzt wird er nur nach Bestätigung. Seinen bisherigen vergisst
//   dieser Rechner dabei wie mit „Vermittler vergessen“, aber erst, wenn der neue geantwortet hat; scheitert der Versuch
//   vorher, bleibt der bisherige eingerichtet und verbunden. Steht der eigene im Konto, aber sein Zugangsschlüssel lässt
//   sich nicht lesen, erklärt THub das und bietet an, ihn mit neuem Zugangsschlüssel neu einzurichten.
// - Als Antwort zählt nur „bereit“ von der Version des mitgelieferten Programms; eine ältere antwortet womöglich noch
//   kurz nach dem Hochladen. Das Tageslimit beendet das Warten sofort, ein abgelehnter Zugang nach einer Minute; danach
//   bleibt „Weiter warten“.
// - Ab dem Speichern lässt sich nicht mehr abbrechen.
// - Im Testmodus ist der hochgeladene Vermittler `relay:dev`: Adresse und Zugangsschlüssel kommen von dort.

import {
  RELAY_SETUP_IDLE,
  type RelaySetupCommand,
  type RelaySetupFailure,
  type RelaySetupPhase,
  type RelaySetupStep,
  type RelaySetupView,
  type RelayWaitReason,
} from '../../shared/relaySetup';
import type { Clock } from '../workspace/ports';
import { CloudflareError, scrubKey, type CloudflareAccount, type CloudflarePort, type CloudflareSession, type RelayScript } from './cloudflarePort';
import {
  newAccessKey,
  newRelayName,
  proposeSubdomain,
  relayMetadata,
  relayMigration,
  tokenListUrl,
  tokenTemplateUrl,
  UnknownMigrationError,
  validAccountId,
  validSubdomain,
  workersPageUrl,
} from './relayDeployment';
import { RelayWait, waitReasonLine, type RelayWaitTiming } from './relayWait';
import type { RemoteControl } from './remoteControl';

export interface RelaySetupDeps {
  cloudflare: CloudflarePort;
  remote: Pick<
    RemoteControl,
    'configuredRelay' | 'configure' | 'savePendingRelay' | 'pendingRelay' | 'setPendingRelayPaused' | 'clearPendingRelay' | 'onRelayChanged'
  >;
  /** Das Programm des Vermittlers: der Inhalt von `dist/relay/worker.js`, wie THub ihn mitliefert. */
  workerSource(): Promise<string>;
  clock: Clock;
  /** Öffnet eine Adresse im Browser; im Testmodus nur eine Zeile in der Ausgabe. */
  openBrowser(url: string): void;
  /** Zeilen für die Ausgabe; nie mit einem Schlüssel. */
  log?(line: string): void;
  /** Testmodus: Der hochgeladene Vermittler ist `relay:dev`, mit dessen Adresse und Zugangsschlüssel. */
  testRelay?(): { address: string; accessKey: string } | null;
  /** Zeiten des Wartens auf die erste Antwort (im Testmodus die Frist einstellbar, in den Tests alle). */
  waitTiming?(): Partial<RelayWaitTiming>;
  /** Zufall für Name, Zugangsschlüssel und Vorschlag; in den Tests fest. */
  newRelayName?(): string;
  newAccessKey?(): string;
  proposeSubdomain?(): string;
}

export interface RelaySetupController {
  view(): RelaySetupView;
  /** Meldet jede Änderung von {@link view}. */
  subscribe(listener: (view: RelaySetupView) => void): () => void;
  command(command: RelaySetupCommand): void;
  /**
   * Ticket 72, beim Start von THub: Wartet ein gespeicherter Vermittler noch auf seine erste Antwort, wartet THub weiter,
   * ohne den Cloudflare-Schlüssel.
   */
  resume(): Promise<void>;
  /** Beim Beenden: ein laufender Versuch und ein laufendes Warten enden sofort. */
  shutdown(): void;
}

export function createRelaySetup(deps: RelaySetupDeps): RelaySetupController {
  return new RelaySetupImpl(deps);
}

/** Ein Versuch: von „Einrichten“ bis eingerichtet, gescheitert oder abgebrochen. */
interface Attempt {
  /** Die Sitzung mit dem Cloudflare-Schlüssel; geht mit dem Versuch. */
  session: CloudflareSession;
  abort: AbortController;
  /** Entfernt den Schlüssel aus einem Text, der doch einmal aus einem Fehler stammt. */
  scrub(text: string): string;
  step: RelaySetupStep;
  accounts: CloudflareAccount[];
  accountId: string | null;
  subdomain: string | null;
  /** Der Vermittler im Konto, den „Ersetzen“ bzw. „Neu einrichten“ mit neuem Zugangsschlüssel hochlädt. */
  foreign: RelayScript | null;
  /** Nach „Ersetzen“: Den bisherigen Vermittler vergisst THub erst beim Speichern des neuen. */
  replacing: boolean;
}

/** Was hochgeladen wird. */
interface Target {
  name: string;
  accessKey: string;
  /** Stand der Migration des vorhandenen Workers; `null` ohne. */
  migrationTag: string | null;
}

/**
 * Ein Vermittler, den dieser Rechner hochzuladen begonnen hat und der noch nicht eingerichtet ist; seit Ticket 72 nach
 * dem Freischalten auch über einen Neustart (aus dem gespeicherten wartenden).
 */
interface Pending {
  accountId: string;
  name: string;
  accessKey: string;
  /** Aus „Ersetzen“: Auch ein späterer Versuch vergisst beim Speichern den bisherigen Vermittler dieses Rechners. */
  replacing: boolean;
}

/** Ticket 72: Ein hochgeladener und freigeschalteter Vermittler, auf dessen erste Antwort THub ohne Schlüssel wartet. */
interface WaitTarget {
  address: string;
  name: string;
  accountId: string;
  accessKey: string;
  replacing: boolean;
  mode: RelaySetupView['mode'];
  /** Gespeichert als „wartet auf die erste Antwort“: übersteht einen Neustart. */
  stored: boolean;
  /** Bis das Speichern fertig ist; erst danach richtet THub ihn ein. */
  storing: Promise<void>;
  /** Erst DNS über HTTPS fragen (nicht bei der eingerichteten Adresse). */
  checkDns: boolean;
}

/** Ein laufendes Warten. */
interface WaitRun {
  wait: RelayWait;
  /** Ab dem Speichern lässt sich nicht mehr abbrechen. */
  saving: boolean;
}

/** Ein abgebrochener oder ersetzter Versuch: Was danach noch ankommt, zählt nicht. */
const STALE = Symbol('veralteter Versuch');

class RelaySetupImpl implements RelaySetupController {
  private mode: RelaySetupView['mode'] = 'setup';
  private phase: RelaySetupPhase = { kind: 'idle' };
  private done: RelaySetupStep[] = [];
  private attempt: Attempt | null = null;
  private pending: Pending | null = null;
  /** Ticket 72: der Vermittler, auf den THub ohne Schlüssel wartet bzw. warten kann. */
  private target: WaitTarget | null = null;
  /** Ticket 72: das laufende Warten. */
  private run: WaitRun | null = null;
  /** Ticket 72: warum der Vermittler zuletzt nicht antwortete. */
  private reason: RelayWaitReason | null = null;
  /** Nacharbeit nach dem Review: zählt, wie oft anderswo ein Vermittler eingerichtet oder vergessen wurde. */
  private relayEvents = 0;
  private stopped = false;
  /** Konto des letzten Versuchs, für die Links zu Cloudflare danach. */
  private lastAccountId: string | null = null;
  private readonly listeners = new Set<(view: RelaySetupView) => void>();
  private lastEmitted = JSON.stringify(RELAY_SETUP_IDLE);
  private readonly log: (line: string) => void;

  constructor(private readonly deps: RelaySetupDeps) {
    this.log = deps.log ?? ((line) => console.log(line));
    deps.remote.onRelayChanged(() => this.relayChanged());
  }

  view(): RelaySetupView {
    const view: RelaySetupView = { mode: this.mode, phase: this.phase, done: [...this.done] };
    const target = this.target;
    if (target) view.waiting = { address: target.address, active: this.run !== null, reason: this.reason, stored: target.stored };
    return view;
  }

  subscribe(listener: (view: RelaySetupView) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  command(command: RelaySetupCommand): void {
    switch (command?.type) {
      case 'openTokenPage':
        this.deps.openBrowser(tokenTemplateUrl());
        return;
      case 'openTokenList':
        this.deps.openBrowser(tokenListUrl(this.lastAccountId));
        return;
      case 'openSubdomainPage':
        this.deps.openBrowser(workersPageUrl(this.attempt?.accountId ?? this.lastAccountId));
        return;
      case 'start':
        if (typeof command.key === 'string') this.start(command.key);
        return;
      case 'chooseAccount':
        this.chooseAccount(command.accountId);
        return;
      case 'enterAccountId':
        this.enterAccountId(command.accountId);
        return;
      case 'createSubdomain':
        this.createSubdomain(command.name);
        return;
      case 'continue':
        this.continueAfterHand();
        return;
      case 'replaceRelay':
        this.replaceRelay();
        return;
      case 'cancel':
        this.cancel();
        return;
      case 'keepWaiting':
        this.keepWaiting();
        return;
      case 'dismiss':
        if (this.phase.kind === 'done' || this.phase.kind === 'failed') this.reset();
        return;
      default:
        return;
    }
  }

  async resume(): Promise<void> {
    // Erst der eingerichtete, dann der wartende: Dazwischen wartet nichts mehr, ein Vergessen kommt nicht dazwischen.
    const configured = await this.deps.remote.configuredRelay();
    const stored = await this.deps.remote.pendingRelay();
    if (!stored || this.stopped || this.target || this.attempt || this.run) return;
    const { address, name, accountId, accessKey, replacing, paused } = stored;
    this.pending = { accountId, name, accessKey, replacing };
    this.lastAccountId = accountId;
    const target: WaitTarget = {
      address,
      name,
      accountId,
      accessKey,
      replacing,
      mode: 'setup',
      stored: true,
      storing: Promise.resolve(),
      checkDns: configured?.address !== address,
    };
    this.target = target;
    if (paused) {
      // Nacharbeit nach dem Review: abgebrochen oder gescheitert; erst „Weiter warten“ wartet wieder. Sonst könnte ein
      // wartender aus „Ersetzen“ später ohne Zutun den eingerichteten samt Kopplungen ersetzen.
      this.log(`Fernsteuerung: Der Vermittler ${address} hat noch nie geantwortet; das Warten ist angehalten („Weiter warten“).`);
      this.emit();
      return;
    }
    this.log(`Fernsteuerung: Der Vermittler ${address} hat noch nie geantwortet; THub wartet weiter, ohne Schlüssel von Cloudflare.`);
    this.startRun(target, false);
  }

  shutdown(): void {
    this.stopped = true;
    if (this.attempt) this.endAttempt();
    const run = this.run;
    this.run = null;
    run?.wait.stop();
  }

  // ---------- Befehle ----------

  private start(input: string): void {
    // Ein Versuch läuft schon oder wartet auf den Nutzer, oder THub wartet auf den Vermittler.
    if (this.attempt || this.run) return;
    const key = input.trim();
    this.done = [];
    // Etwas, das kein Schlüssel sein kann, geht gar nicht erst an Cloudflare (und nie in eine Kopfzeile).
    if (!/^[\x21-\x7e]{10,500}$/.test(key)) {
      this.mode = 'setup';
      this.setPhase({ kind: 'failed', step: 'verify', failure: { kind: 'invalidKey' } });
      this.log('Fernsteuerung: Einrichten gescheitert (Schritt verify): Schlüssel ungültig.');
      return;
    }
    const abort = new AbortController();
    const attempt: Attempt = {
      session: this.deps.cloudflare.open(key, abort.signal),
      abort,
      scrub: (text) => scrubKey(text, key),
      step: 'verify',
      accounts: [],
      accountId: null,
      subdomain: null,
      foreign: null,
      replacing: false,
    };
    this.attempt = attempt;
    void this.proceed(attempt, async () => {
      this.running(attempt, 'verify');
      const configured = await this.deps.remote.configuredRelay();
      this.check(attempt);
      this.mode = configured?.name ? 'update' : 'setup';
      this.emit();
      this.log(`Fernsteuerung: ${this.mode === 'update' ? 'Aktualisieren' : 'Einrichten'} bei Cloudflare beginnt.`);
      let accounts: CloudflareAccount[];
      try {
        accounts = await attempt.session.listAccounts();
      } catch (err) {
        if (err instanceof CloudflareError && err.failure.kind === 'permission') {
          this.check(attempt);
          this.setPhase({ kind: 'enterAccountId', reason: 'refused', invalid: false });
          return;
        }
        throw err;
      }
      this.check(attempt);
      attempt.accounts = accounts;
      if (accounts.length === 0) this.setPhase({ kind: 'enterAccountId', reason: 'none', invalid: false });
      else if (accounts.length === 1) await this.withAccount(attempt, accounts[0].id);
      else this.setPhase({ kind: 'chooseAccount', accounts: accounts.map(({ id, name }) => ({ id, name })) });
    });
  }

  private chooseAccount(accountId: unknown): void {
    const attempt = this.attempt;
    if (!attempt || this.phase.kind !== 'chooseAccount') return;
    if (!attempt.accounts.some((a) => a.id === accountId)) return;
    void this.proceed(attempt, () => this.withAccount(attempt, accountId as string));
  }

  private enterAccountId(input: unknown): void {
    const attempt = this.attempt;
    if (!attempt || this.phase.kind !== 'enterAccountId') return;
    const accountId = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!validAccountId(accountId)) {
      this.setPhase({ ...this.phase, invalid: true });
      return;
    }
    void this.proceed(attempt, () => this.withAccount(attempt, accountId));
  }

  private createSubdomain(input: unknown): void {
    const attempt = this.attempt;
    if (!attempt || this.phase.kind !== 'nameSubdomain') return;
    const name = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!validSubdomain(name)) {
      this.setPhase({ kind: 'nameSubdomain', proposal: typeof input === 'string' ? input.trim() : '', invalid: true });
      return;
    }
    void this.proceed(attempt, async () => {
      const accountId = this.accountOf(attempt);
      this.running(attempt, 'createSubdomain');
      let subdomain: string;
      try {
        subdomain = await attempt.session.createSubdomain(accountId, name);
      } catch (err) {
        // Abgelehnt (vergeben, nicht erlaubt …): Der Nutzer legt die Adresse bei Cloudflare an.
        if (err instanceof CloudflareError && (err.failure.kind === 'permission' || err.failure.kind === 'unexpected')) {
          this.check(attempt);
          const message = err.failure.message ? attempt.scrub(err.failure.message) : null;
          this.log(`Fernsteuerung: Cloudflare lehnt die workers.dev-Adresse ab${message ? `: ${message}` : ''}.`);
          this.setPhase({ kind: 'subdomainByHand', message, stillMissing: false });
          return;
        }
        throw err;
      }
      this.check(attempt);
      this.finished(attempt, 'createSubdomain');
      attempt.subdomain = subdomain;
      await this.inspect(attempt);
    });
  }

  private continueAfterHand(): void {
    const attempt = this.attempt;
    if (!attempt || this.phase.kind !== 'subdomainByHand') return;
    void this.proceed(attempt, () => this.readSubdomain(attempt, true));
  }

  /** „Ersetzen“ bzw. „Neu einrichten“: der Vermittler im Konto mit einem neuen Zugangsschlüssel. */
  private replaceRelay(): void {
    const attempt = this.attempt;
    const foreign = attempt?.foreign;
    if (!attempt || !foreign || (this.phase.kind !== 'foreignRelay' && this.phase.kind !== 'ownUnreadable')) return;
    // Was dieser Rechner bisher eingerichtet hatte, vergisst er wie mit „Vermittler vergessen“, aber erst beim Speichern.
    this.log(`Fernsteuerung: Der Vermittler ${foreign.name} wird mit neuem Zugangsschlüssel hochgeladen.`);
    attempt.replacing = true;
    this.mode = 'setup';
    const target: Target = { name: foreign.name, accessKey: this.newAccessKey(), migrationTag: foreign.migrationTag };
    void this.proceed(attempt, () => this.upload(attempt, target));
  }

  private cancel(): void {
    if (this.attempt) {
      this.log('Fernsteuerung: Einrichten abgebrochen.');
      this.endAttempt();
      this.reset();
      return;
    }
    // Ab dem Speichern nicht mehr: Der Vermittler ist dann womöglich schon eingerichtet und verbunden.
    const run = this.run;
    if (!run || run.saving) return;
    this.log('Fernsteuerung: Warten auf den Vermittler abgebrochen; „Weiter warten“ braucht keinen Schlüssel von Cloudflare.');
    this.run = null;
    run.wait.stop();
    this.pause();
    this.reset();
  }

  /** Nacharbeit nach dem Review: Das Warten ist angehalten, auch über einen Neustart. */
  private pause(): void {
    const target = this.target;
    if (target?.stored) this.deps.remote.setPendingRelayPaused(target.address, true);
  }

  /** Ticket 72: „Weiter warten“, ohne Cloudflare-Schlüssel. */
  private keepWaiting(): void {
    const target = this.target;
    if (!target || this.attempt || this.run || this.stopped) return;
    this.log(`Fernsteuerung: THub wartet weiter auf ${target.address}.`);
    this.startRun(target, false);
  }

  /**
   * Ticket 72: Ein Vermittler wurde eingerichtet oder vergessen, nicht vom Einrichten selbst: „Vermittler vergessen“
   * entfernt auch den wartenden, und ein anderswo eingerichteter (etwa beim Koppeln übernommen) gilt statt seiner.
   */
  private relayChanged(): void {
    this.relayEvents++;
    // Beim Speichern prüft das Speichern selbst (auch das eigene `configure` meldet sich).
    if (!this.target || this.run?.saving) return;
    this.dropTarget();
  }

  /** Der Vermittler wurde vergessen oder ein anderer eingerichtet: THub wartet nicht mehr auf diesen. */
  private dropTarget(): void {
    const target = this.target;
    if (!target) return;
    this.log(`Fernsteuerung: THub wartet nicht mehr auf ${target.address}; der Vermittler wurde vergessen oder ein anderer eingerichtet.`);
    this.target = null;
    // Meist schon entfernt; ein Speichern, das erst danach fertig wurde, hätte ihn wieder in die Datei gelegt.
    this.deps.remote.clearPendingRelay(target.address);
    this.pending = null;
    this.reason = null;
    const run = this.run;
    this.run = null;
    run?.wait.stop();
    const phase = this.phase;
    const waitStep = (phase.kind === 'failed' || phase.kind === 'running') && (phase.step === 'wait' || phase.step === 'save');
    if (run || waitStep) this.reset();
    else this.emit();
  }

  // ---------- Ablauf ----------

  /** Schlüssel für das Konto prüfen, dann die `workers.dev`-Adresse lesen. */
  private async withAccount(attempt: Attempt, accountId: string): Promise<void> {
    attempt.accountId = accountId;
    this.lastAccountId = accountId;
    this.running(attempt, 'verify');
    await attempt.session.verifyKey(accountId);
    this.check(attempt);
    this.finished(attempt, 'verify');
    await this.readSubdomain(attempt, false);
  }

  /** Liest die `workers.dev`-Adresse; ohne schlägt THub einen Namen vor bzw. bleibt beim Anlegen von Hand. */
  private async readSubdomain(attempt: Attempt, afterHand: boolean): Promise<void> {
    const accountId = this.accountOf(attempt);
    this.running(attempt, 'subdomain');
    const subdomain = await attempt.session.readSubdomain(accountId);
    this.check(attempt);
    if (!subdomain) {
      if (afterHand) this.setPhase({ kind: 'subdomainByHand', message: null, stillMissing: true });
      else this.setPhase({ kind: 'nameSubdomain', proposal: this.proposeSubdomain(), invalid: false });
      return;
    }
    attempt.subdomain = subdomain;
    this.finished(attempt, 'subdomain');
    await this.inspect(attempt);
  }

  /** Sucht Vermittler von THub im Konto und entscheidet, was hochgeladen wird. */
  private async inspect(attempt: Attempt): Promise<void> {
    const accountId = this.accountOf(attempt);
    this.running(attempt, 'inspect');
    const relays = await attempt.session.listRelays(accountId);
    this.check(attempt);
    // Der gespeicherte Vermittler, erst nachdem der Start die Geheimnisse gelesen hat.
    const configured = await this.deps.remote.configuredRelay();
    this.check(attempt);
    const pending = this.pending?.accountId === accountId ? this.pending : null;
    const configuredScript = configured?.name ? relays.find((r) => r.name === configured.name) : undefined;
    const pendingScript = pending ? relays.find((r) => r.name === pending.name) : undefined;

    let target: Target;
    if (configuredScript && configured?.accessKey) {
      // Der eingerichtete hat Vorrang vor einem halb eingerichteten.
      target = { name: configuredScript.name, accessKey: configured.accessKey, migrationTag: configuredScript.migrationTag };
    } else if (pendingScript && pending) {
      target = { name: pendingScript.name, accessKey: pending.accessKey, migrationTag: pendingScript.migrationTag };
      this.resumePending(attempt, pending);
    } else if (configuredScript) {
      // Der eigene, aber sein Zugangsschlüssel lässt sich hier nicht lesen: erklären, nicht als fremd behandeln.
      attempt.foreign = configuredScript;
      this.finished(attempt, 'inspect');
      this.log(`Fernsteuerung: Der Vermittler ${configuredScript.name} dieses Rechners steht im Konto, sein Zugangsschlüssel lässt sich nicht lesen.`);
      this.setPhase({ kind: 'ownUnreadable', name: configuredScript.name });
      return;
    } else if (relays.length > 0) {
      // Ein fremder: der zuletzt geänderte, wenn es mehrere gibt.
      const foreign = [...relays].sort((a, b) => (b.modifiedOn ?? '').localeCompare(a.modifiedOn ?? ''))[0];
      attempt.foreign = foreign;
      this.finished(attempt, 'inspect');
      this.log(`Fernsteuerung: Im Konto ist schon ein fremder Vermittler (${foreign.name}); THub fragt nach.`);
      this.setPhase({ kind: 'foreignRelay', name: foreign.name });
      return;
    } else if (configured?.name && configured.accessKey) {
      // Der eigene fehlt im Konto (etwa bei Cloudflare gelöscht): neu, mit demselben Namen und Zugangsschlüssel.
      target = { name: configured.name, accessKey: configured.accessKey, migrationTag: null };
    } else if (pending) {
      target = { name: pending.name, accessKey: pending.accessKey, migrationTag: null };
      this.resumePending(attempt, pending);
    } else {
      target = { name: this.newRelayName(), accessKey: this.newAccessKey(), migrationTag: null };
    }
    this.finished(attempt, 'inspect');
    await this.upload(attempt, target);
  }

  /** Ein halb eingerichteter aus „Ersetzen“ ersetzt beim Speichern weiterhin den bisherigen. */
  private resumePending(attempt: Attempt, pending: Pending): void {
    if (!pending.replacing) return;
    attempt.replacing = true;
    this.mode = 'setup';
  }

  /** Hochladen und freischalten; danach übernimmt das Warten ohne Schlüssel (Ticket 72). */
  private async upload(attempt: Attempt, target: Target): Promise<void> {
    const accountId = this.accountOf(attempt);
    const subdomain = attempt.subdomain;
    if (!subdomain) throw new Error('Die workers.dev-Adresse fehlt.');
    const testRelay = this.deps.testRelay?.() ?? null;
    const accessKey = testRelay?.accessKey ?? target.accessKey;
    let migration;
    try {
      migration = relayMigration(target.migrationTag);
    } catch (err) {
      if (err instanceof UnknownMigrationError) {
        this.running(attempt, 'upload');
        throw new CloudflareError({
          kind: 'unexpected',
          message: `Der Vermittler ${target.name} hat einen Stand der Migration, den diese THub nicht kennt (${err.tag}).`,
        });
      }
      throw err;
    }
    // Ab hier kann es den Worker bei Cloudflare geben: Ein erneuter Versuch benutzt ihn weiter.
    this.pending = { accountId, name: target.name, accessKey, replacing: attempt.replacing };

    this.running(attempt, 'upload');
    // Der eingerichtete, um zu sehen, ob der neue ihn ändert (dann wird der neue gespeichert, solange er wartet).
    const configured = await this.deps.remote.configuredRelay();
    this.check(attempt);
    const source = await this.deps.workerSource();
    this.check(attempt);
    await attempt.session.uploadRelay(accountId, { scriptName: target.name, source, metadata: relayMetadata(accessKey, migration) });
    this.check(attempt);
    this.finished(attempt, 'upload');
    this.log(`Fernsteuerung: Vermittler ${target.name} hochgeladen (Migration ${migration ? migration.new_tag : 'keine'}).`);

    this.running(attempt, 'enable');
    await attempt.session.enableWorkersDev(accountId, target.name);
    this.check(attempt);
    this.finished(attempt, 'enable');

    // Ticket 72: Ab hier braucht THub den Cloudflare-Schlüssel nicht mehr. Der Versuch endet, die Sitzung mit dem
    // Schlüssel geht; das Warten übernimmt mit Adresse und Zugangsschlüssel.
    const address = testRelay?.address ?? this.deps.cloudflare.workersDevAddress(target.name, subdomain);
    const wait: WaitTarget = {
      address,
      name: target.name,
      accountId,
      accessKey,
      replacing: attempt.replacing,
      mode: this.mode,
      stored: false,
      storing: Promise.resolve(),
      checkDns: configured?.address !== address,
    };
    this.target = wait;
    this.endAttempt();
    this.log(`Fernsteuerung: Den Schlüssel von Cloudflare braucht THub nicht mehr; es wartet auf die erste Antwort von ${address}.`);
    // Ändert der neue den eingerichteten, wird er gespeichert; beim Aktualisieren steht schon alles da, und ein älterer
    // wartender (etwa aus einem abgebrochenen Ersetzen) gilt nicht mehr: Er ersetzte sonst nach einem Neustart diesen.
    if (configured?.address !== address || configured.accessKey !== accessKey) wait.storing = this.store(wait, this.deps.clock.now());
    else this.deps.remote.clearPendingRelay();
    this.startRun(wait, true);
  }

  /** Ticket 72: speichert den wartenden Vermittler über die Fernsteuerung, verschlüsselt. */
  private async store(target: WaitTarget, since: number): Promise<void> {
    const { address, name, accountId, accessKey, replacing } = target;
    const saved = await this.deps.remote.savePendingRelay({ address, name, accountId, accessKey, replacing, since, paused: false });
    if (this.target !== target) {
      // Inzwischen vergessen oder ein anderer eingerichtet: Gespeichert bliebe er sonst und wartete nach einem Neustart.
      if (saved && this.target?.address !== address) this.deps.remote.clearPendingRelay(address);
      return;
    }
    if (!saved) {
      this.log('Fernsteuerung: Der wartende Vermittler liess sich nicht speichern; THub wartet nur, bis es beendet wird.');
      return;
    }
    target.stored = true;
    // Inzwischen abgebrochen oder gescheitert: angehalten speichern.
    if (!this.run) this.pause();
    this.emit();
  }

  /** Ticket 72: Wartet auf die erste Antwort und richtet den Vermittler danach ein. */
  private startRun(target: WaitTarget, keepDone: boolean): void {
    if (!keepDone) this.done = [];
    this.mode = target.mode;
    this.reason = null;
    if (target.stored) this.deps.remote.setPendingRelayPaused(target.address, false);
    const run: WaitRun = {
      wait: new RelayWait(
        { address: target.address, accessKey: target.accessKey, checkDns: target.checkDns },
        {
          cloudflare: this.deps.cloudflare,
          clock: this.deps.clock,
          log: (line) => this.log(line),
          timing: this.deps.waitTiming?.(),
          reason: (reason) => {
            if (this.run !== run) return;
            this.reason = reason;
            this.emit();
          },
        },
      ),
      saving: false,
    };
    this.run = run;
    this.setPhase({ kind: 'running', step: 'wait' });
    void this.awaitRun(run, target);
  }

  private async awaitRun(run: WaitRun, target: WaitTarget): Promise<void> {
    const result = await run.wait.run();
    if (this.run !== run || result.kind === 'stopped') return;
    if (result.kind === 'failed') {
      this.run = null;
      this.pause();
      this.log(`Fernsteuerung: Einrichten gescheitert (Schritt wait): ${failureLine(result.failure)}.`);
      this.setPhase({ kind: 'failed', step: 'wait', failure: result.failure });
      return;
    }
    if (!this.done.includes('wait')) this.done.push('wait');
    // Ab hier kein Abbrechen mehr: Gibt `configure` true zurück, ist der Vermittler eingerichtet und verbunden.
    run.saving = true;
    const events = this.relayEvents;
    this.setPhase({ kind: 'running', step: 'save' });
    let saved = false;
    try {
      await target.storing;
      if (this.run !== run) return;
      // Nacharbeit nach dem Review: Hat inzwischen etwas anderes einen Vermittler eingerichtet oder vergessen (etwa
      // beim Koppeln übernommen), gilt das; der gewartete ersetzte ihn sonst.
      if (this.relayEvents !== events) {
        this.dropTarget();
        return;
      }
      // Beim Ersetzen vergisst `configure` den bisherigen erst, wenn der neue verschlüsselt ist.
      saved = await this.deps.remote.configure({
        address: target.address,
        accessKey: target.accessKey,
        name: target.name,
        replace: target.replacing,
      });
    } catch (err) {
      this.log(`Fernsteuerung: Vermittler nicht gespeichert: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (saved) {
      this.pending = null;
      if (this.target === target) this.target = null;
    }
    // Nur beim Beenden von THub ist das Warten jetzt schon vorbei.
    if (this.run !== run) return;
    this.run = null;
    if (!saved) {
      if (this.relayEvents !== events) {
        this.dropTarget();
        return;
      }
      // Was jetzt noch gespeichert ist, sagt die Fernsteuerung; die Ansicht verspricht nur das.
      const stored = await this.deps.remote.pendingRelay();
      target.stored = stored?.address === target.address;
      this.pause();
      const failure: RelaySetupFailure = { kind: 'unexpected', message: 'THub konnte den Vermittler nicht speichern.' };
      this.log(`Fernsteuerung: Einrichten gescheitert (Schritt save): ${failureLine(failure)}.`);
      this.setPhase({ kind: 'failed', step: 'save', failure });
      return;
    }
    this.reason = null;
    if (!this.done.includes('save')) this.done.push('save');
    this.log(`Fernsteuerung: Vermittler ${target.address} ${this.mode === 'update' ? 'aktualisiert' : 'eingerichtet'}; den Schlüssel bei Cloudflare braucht THub nicht mehr.`);
    this.setPhase({ kind: 'done', address: target.address });
  }

  // ---------- Hilfen ----------

  /** Führt einen Abschnitt aus; ein Fehler beendet den Versuch beim laufenden Schritt. */
  private async proceed(attempt: Attempt, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (err) {
      if (err === STALE || this.attempt !== attempt) return;
      const failure = this.failureOf(attempt, err);
      this.log(`Fernsteuerung: Einrichten gescheitert (Schritt ${attempt.step}): ${failureLine(failure)}.`);
      this.endAttempt();
      this.setPhase({ kind: 'failed', step: attempt.step, failure });
    }
  }

  private failureOf(attempt: Attempt, err: unknown): RelaySetupFailure {
    if (err instanceof SetupFailure) return err.failure;
    if (err instanceof CloudflareError) {
      const failure = err.failure;
      switch (failure.kind) {
        case 'invalidKey':
          return { kind: 'invalidKey' };
        case 'permission':
          return { kind: 'permission', message: failure.message ? attempt.scrub(failure.message) : null };
        case 'unreachable':
          this.log(`Fernsteuerung: Cloudflare nicht erreichbar: ${attempt.scrub(failure.detail)}`);
          return { kind: 'unreachable' };
        case 'unknownAccount':
          return { kind: 'unknownAccount', message: failure.message ? attempt.scrub(failure.message) : null };
        case 'unexpected':
          return { kind: 'unexpected', message: attempt.scrub(failure.message) };
      }
    }
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'unexpected', message: attempt.scrub(message) };
  }

  /** Wirft {@link STALE}, wenn der Versuch inzwischen abgebrochen oder beendet ist. */
  private check(attempt: Attempt): void {
    if (this.attempt !== attempt) throw STALE;
  }

  private running(attempt: Attempt, step: RelaySetupStep): void {
    this.check(attempt);
    attempt.step = step;
    this.setPhase({ kind: 'running', step });
  }

  private finished(attempt: Attempt, step: RelaySetupStep): void {
    this.check(attempt);
    if (!this.done.includes(step)) this.done.push(step);
    this.emit();
  }

  private accountOf(attempt: Attempt): string {
    if (!attempt.accountId) throw new Error('Kein Konto gewählt.');
    return attempt.accountId;
  }

  /** Beendet den Versuch: Laufende Aufrufe brechen ab, die Sitzung mit dem Schlüssel geht. */
  private endAttempt(): void {
    const attempt = this.attempt;
    if (!attempt) return;
    this.attempt = null;
    attempt.abort.abort();
  }

  private reset(): void {
    this.done = [];
    this.setPhase({ kind: 'idle' });
  }

  private newRelayName(): string {
    return (this.deps.newRelayName ?? newRelayName)();
  }

  private newAccessKey(): string {
    return (this.deps.newAccessKey ?? newAccessKey)();
  }

  private proposeSubdomain(): string {
    return (this.deps.proposeSubdomain ?? proposeSubdomain)();
  }

  private setPhase(phase: RelaySetupPhase): void {
    this.phase = phase;
    this.emit();
  }

  private emit(): void {
    const view = this.view();
    const key = JSON.stringify(view);
    if (key === this.lastEmitted) return;
    this.lastEmitted = key;
    for (const listener of this.listeners) listener(view);
  }
}

/** Ein Fehler, den das Einrichten selbst feststellt. */
class SetupFailure extends Error {
  constructor(readonly failure: RelaySetupFailure) {
    super(failureLine(failure));
  }
}

/** Ein Fehler in einer Zeile für die Ausgabe. */
function failureLine(failure: RelaySetupFailure): string {
  switch (failure.kind) {
    case 'invalidKey':
      return 'Schlüssel ungültig';
    case 'permission':
      return `Berechtigung fehlt${failure.message ? ` (${failure.message})` : ''}`;
    case 'unreachable':
      return 'Cloudflare nicht erreichbar';
    case 'unknownAccount':
      return `Konto unbekannt${failure.message ? ` (${failure.message})` : ''}`;
    case 'relayNotResponding':
      return `Vermittler antwortet nicht${failure.reason ? ` (zuletzt: ${waitReasonLine(failure.reason)})` : ''}`;
    case 'relayAccessDenied':
      return 'Vermittler lehnt den Zugang ab';
    case 'dailyLimit':
      return 'Tageslimit erreicht';
    case 'unexpected':
      return `unerwartete Antwort (${failure.message})`;
  }
}

