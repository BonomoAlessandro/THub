// Warten auf die erste Antwort eines hochgeladenen Vermittlers (Ticket 72, Probelauf mit echtem Cloudflare). Modul ohne
// Electron; Cloudflare über den Port (cloudflarePort.ts), die Zeit über die Uhr des Workspace-Kerns. Den
// Cloudflare-Schlüssel kennt das Warten nicht: Es braucht nur Adresse und Zugangsschlüssel des Vermittlers.
//
// Der Probelauf zeigte: Eine Adresse unter einer frisch angelegten `workers.dev`-Adresse kannte der öffentliche DNS von
// Cloudflare erst nach rund 7 Minuten, mit Aussetzern bis rund 23 Minuten. Der DNS des lokalen Netzes, den THub vom
// ersten Augenblick an alle 3 s fragte, merkte sich „gibt es nicht“ bis rund 30 Minuten nach dem Hochladen (negatives
// Caching; das SOA von `workers.dev` nennt 1800 s). Deshalb:
// 1. Bei einem Namen (nicht bei einer IP-Adresse) fragt THub zuerst DNS über HTTPS bei Cloudflare, alle 10 s, bis der
//    Name drei Mal hintereinander auflöst. Erst dann fragt es den Vermittler selbst und damit den DNS dieses Netzes.
//    Nicht bei einer Adresse, die schon eingerichtet ist (Aktualisieren): Die kennt der DNS schon.
// 2. Bleibt DNS über HTTPS zwei Minuten lang unerreichbar (etwa durch einen Proxy gesperrt), fragt THub den Vermittler
//    direkt, aber nur jede Minute.
// 3. Den Vermittler fragt THub alle 3 s; kennt der DNS dieses Netzes die Adresse noch nicht, nur jede Minute.
// 4. Als Antwort zählt nur „bereit“ von der Version des mitgelieferten Programms; kurz nach dem Hochladen antwortet
//    womöglich noch der bisherige. Das Tageslimit beendet das Warten sofort, ein Zugang, der eine Minute lang abgelehnt
//    bleibt, ebenso; nach 45 Minuten heisst es „Vermittler antwortet nicht“.
// 5. Jeder neue Grund kommt in die Ausgabe, mit dem Fehler des Netzes bzw. dem Status von DNS, und in die Ansicht; nie
//    mit dem Zugangsschlüssel.

import { isIP } from 'node:net';
import { RELAY_VERSION, type RelayReply } from '../../relay/protocol';
import type { RelaySetupFailure, RelayWaitReason } from '../../shared/relaySetup';
import type { CancelTimer, Clock } from '../workspace/ports';
import type { CloudflarePort, RelayAsk } from './cloudflarePort';
import { loginHeaders, newIdentity } from './identity';
import { parseRelayAddress } from './relayAddress';

/** Die Zeiten des Wartens; in den Tests einzeln einstellbar. */
export interface RelayWaitTiming {
  /** So lange wartet THub: Bei einem neuen Konto dauerte es im Probelauf rund 30 Minuten. */
  limitMs: number;
  /** Abstand der Fragen an den Vermittler. */
  pollMs: number;
  /** Abstand der Fragen an DNS über HTTPS. */
  dnsPollMs: number;
  /** So oft hintereinander muss der Name auflösen, bevor THub den Vermittler fragt. */
  dnsStableAnswers: number;
  /** So lange darf DNS über HTTPS unerreichbar sein, bevor THub den Vermittler direkt fragt. */
  dnsGiveUpMs: number;
  /** Abstand der Fragen ohne DNS über HTTPS und solange der DNS dieses Netzes die Adresse nicht kennt. */
  slowPollMs: number;
  /**
   * So lange darf der Vermittler den Zugang ablehnen: Direkt nach dem Hochladen antwortet womöglich noch der bisherige
   * mit seinem Zugangsschlüssel (etwa beim Ersetzen).
   */
  accessGraceMs: number;
}

export const WAIT_TIMING: Readonly<RelayWaitTiming> = {
  limitMs: 45 * 60 * 1000,
  pollMs: 3 * 1000,
  dnsPollMs: 10 * 1000,
  dnsStableAnswers: 3,
  dnsGiveUpMs: 2 * 60 * 1000,
  slowPollMs: 60 * 1000,
  accessGraceMs: 60 * 1000,
};

/** Was gewartet wird: Adresse und Zugangsschlüssel des Vermittlers. */
export interface RelayWaitTarget {
  address: string;
  accessKey: string;
  /** Erst DNS über HTTPS fragen; nicht bei einer Adresse, die schon eingerichtet ist. */
  checkDns: boolean;
}

export type RelayWaitResult =
  /** Der Vermittler antwortet mit „bereit“ in der Version des mitgelieferten Programms. */
  | { kind: 'ready' }
  /** Mit `stop` beendet. */
  | { kind: 'stopped' }
  | { kind: 'failed'; failure: RelaySetupFailure };

export interface RelayWaitDeps {
  cloudflare: Pick<CloudflarePort, 'askRelay' | 'lookupName'>;
  clock: Clock;
  /** Zeilen für die Ausgabe; nie mit einem Schlüssel. */
  log(line: string): void;
  /** Meldet jeden neuen Grund, warum der Vermittler noch nicht antwortet. */
  reason(reason: RelayWaitReason): void;
  timing?: Partial<RelayWaitTiming>;
}

const STOPPED: RelayWaitResult = { kind: 'stopped' };

/** Ein Warten, von `run` bis zur Antwort, zum Scheitern oder bis `stop`. */
export class RelayWait {
  private readonly abort = new AbortController();
  private readonly timing: RelayWaitTiming;
  private stopped = false;
  private cancelTimer: CancelTimer | null = null;
  private wake: (() => void) | null = null;
  private lastKey: string | null = null;
  private lastReason: RelayWaitReason | null = null;

  constructor(
    private readonly target: RelayWaitTarget,
    private readonly deps: RelayWaitDeps,
  ) {
    this.timing = { ...WAIT_TIMING, ...deps.timing };
  }

  /** Der zuletzt festgestellte Grund; `null`, solange THub noch nichts weiss. */
  reason(): RelayWaitReason | null {
    return this.lastReason;
  }

  /** Beendet das Warten sofort; `run` liefert dann `stopped`. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.abort.abort();
    this.cancelTimer?.();
    this.cancelTimer = null;
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }

  async run(): Promise<RelayWaitResult> {
    const relay = parseRelayAddress(this.target.address, true);
    if (!relay) return { kind: 'failed', failure: { kind: 'unexpected', message: `Die Adresse ${this.target.address} taugt nicht.` } };
    const timing = this.timing;
    const host = new URL(relay.httpUrl).hostname.replace(/^\[|\]$/g, '');
    let stage: 'dns' | 'relay' | 'direct' = this.target.checkDns && isName(host) ? 'dns' : 'relay';
    // Angemeldet wird mit einem eigenen Schlüsselpaar nur für diese Fragen; der Vermittler kennt keine Rechner im Voraus.
    const identity = newIdentity();
    const deadline = this.deps.clock.now() + timing.limitMs;
    let found = 0;
    let dnsDownSince: number | null = null;
    let clockOffset = 0;
    /** Seit wann der Vermittler ohne Unterbruch den Zugang ablehnt. */
    let deniedSince: number | null = null;

    for (;;) {
      if (this.stopped) return STOPPED;
      let delay: number;
      if (stage === 'dns') {
        const lookup = await this.deps.cloudflare.lookupName(host, this.abort.signal);
        if (this.stopped) return STOPPED;
        const now = this.deps.clock.now();
        if (lookup.kind === 'found') {
          found++;
          dnsDownSince = null;
          if (found >= timing.dnsStableAnswers) {
            this.deps.log(`Fernsteuerung: Die Adresse ist im DNS bekannt (${found} Mal hintereinander); THub fragt jetzt den Vermittler.`);
            stage = 'relay';
            continue;
          }
          this.report({ kind: 'dnsSettling' }, 'DNS über HTTPS findet sie');
        } else if (lookup.kind === 'missing') {
          found = 0;
          dnsDownSince = null;
          this.report({ kind: 'dnsUnknown' }, `DNS über HTTPS: ${dnsStatusName(lookup.status)}`);
        } else {
          found = 0;
          dnsDownSince ??= now;
          if (now - dnsDownSince >= timing.dnsGiveUpMs) {
            this.deps.log('Fernsteuerung: DNS über HTTPS bleibt unerreichbar; THub fragt den Vermittler jetzt direkt, jede Minute.');
            stage = 'direct';
            continue;
          }
          this.report({ kind: 'dnsUnchecked' }, `DNS über HTTPS nicht erreichbar: ${lookup.detail}`);
        }
        delay = timing.dnsPollMs;
      } else {
        const headers = loginHeaders(identity, this.target.accessKey, relay.wsUrl, this.deps.clock.now() + clockOffset);
        const ask = await this.deps.cloudflare.askRelay(relay.httpUrl, headers, this.abort.signal);
        if (this.stopped) return STOPPED;
        const now = this.deps.clock.now();
        if (ask.kind === 'reply') {
          const { reply } = ask;
          if (reply.reason === 'ready' && reply.version === RELAY_VERSION) {
            this.deps.log('Fernsteuerung: Der Vermittler antwortet.');
            return { kind: 'ready' };
          }
          if (reply.reason === 'dailyLimit') return { kind: 'failed', failure: { kind: 'dailyLimit' } };
          if (reply.reason === 'access') {
            deniedSince ??= now;
            if (now - deniedSince >= timing.accessGraceMs) return { kind: 'failed', failure: { kind: 'relayAccessDenied' } };
          } else {
            deniedSince = null;
          }
          // Geht die Uhr dieses Rechners falsch, nennt der Vermittler seine Zeit (Ticket 62).
          if (reply.reason === 'clock' && reply.time !== undefined) clockOffset = reply.time - now;
          this.report(replyReason(reply));
        } else {
          deniedSince = null;
          this.report(askReason(ask), ask.kind === 'http' ? undefined : ask.detail);
        }
        delay = stage === 'direct' || (ask.kind === 'dns') ? timing.slowPollMs : timing.pollMs;
      }
      if (this.deps.clock.now() + delay > deadline) {
        return { kind: 'failed', failure: { kind: 'relayNotResponding', reason: this.lastReason } };
      }
      await this.sleep(delay);
    }
  }

  /** Ein neuer Grund kommt in die Ausgabe und in die Ansicht; derselbe noch einmal nicht. */
  private report(reason: RelayWaitReason, detail?: string): void {
    const key = JSON.stringify(reason);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.lastReason = reason;
    this.deps.log(`Fernsteuerung: Warten auf den Vermittler: ${waitReasonLine(reason)}${detail ? ` (${detail})` : ''}.`);
    this.deps.reason(reason);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      this.cancelTimer = this.deps.clock.schedule(ms, () => {
        this.cancelTimer = null;
        this.wake = null;
        resolve();
      });
      this.wake = resolve;
    });
  }
}

/** Ein Grund in einer Zeile für die Ausgabe. */
export function waitReasonLine(reason: RelayWaitReason): string {
  switch (reason.kind) {
    case 'dnsUnknown':
      return 'Adresse im DNS noch nicht bekannt';
    case 'dnsSettling':
      return 'Adresse im DNS gefunden, noch nicht mehrmals hintereinander';
    case 'dnsUnchecked':
      return 'DNS über HTTPS nicht erreichbar';
    case 'localDns':
      return 'Adresse im DNS dieses Netzes noch nicht bekannt';
    case 'connection':
      return 'keine Verbindung';
    case 'tls':
      return 'TLS scheitert';
    case 'http':
      return `HTTP ${reason.status} ohne Antwort des Vermittlers`;
    case 'otherVersion':
      return `Antwort einer anderen Version (${reason.version} statt ${RELAY_VERSION})`;
    case 'access':
      return 'Zugang abgelehnt';
    case 'clock':
      return 'Uhr weicht ab';
    case 'relayError':
      return 'der Vermittler meldet einen Fehler';
  }
}

function replyReason(reply: RelayReply): RelayWaitReason {
  switch (reply.reason) {
    case 'access':
      return { kind: 'access' };
    case 'clock':
      return { kind: 'clock' };
    case 'ready':
      return { kind: 'otherVersion', version: reply.version };
    default:
      return { kind: 'relayError' };
  }
}

function askReason(ask: Exclude<RelayAsk, { kind: 'reply' }>): RelayWaitReason {
  switch (ask.kind) {
    case 'dns':
      return { kind: 'localDns' };
    case 'connection':
      return { kind: 'connection' };
    case 'tls':
      return { kind: 'tls' };
    case 'http':
      return { kind: 'http', status: ask.status };
  }
}

/** Ein Name statt einer IP-Adresse; nur ihn fragt THub über DNS über HTTPS. */
export function isName(host: string): boolean {
  return host !== '' && isIP(host) === 0 && host.toLowerCase() !== 'localhost';
}

/** Der Status einer DNS-Antwort in Worten, wie DNS ihn nennt. */
function dnsStatusName(status: number): string {
  switch (status) {
    case 0:
      return 'NOERROR ohne A-Eintrag';
    case 2:
      return 'SERVFAIL';
    case 3:
      return 'NXDOMAIN';
    default:
      return `Status ${status}`;
  }
}
