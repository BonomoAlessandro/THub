// Port Cloudflare (Ticket 63, Spezifikation „Überblick“ → „Neue Ports“ und „Einrichten bei Cloudflare“): die Aufrufe
// zum Einrichten des Vermittlers. Das Einrichten (relaySetup.ts) hängt nur an dieser Schnittstelle; im Betrieb ist sie
// echt (cloudflare.ts mit `fetch` derselben Session wie die Verbindung), im Testmodus und in den Tests antwortet ein
// nachgemachtes Cloudflare (cloudflareTestMode.ts).
//
// Der Cloudflare-Schlüssel lebt nur in einer Sitzung (`open`), die für einen Versuch gilt und danach verworfen wird. Er
// steht nie in einem Fehler: Meldungen von Cloudflare und Fehler des Netzes gehen vorher durch `scrubKey`.

import type { RelayReply } from '../../relay/protocol';

/** Warum ein Aufruf scheiterte. „Vermittler antwortet nicht“ stellt das Einrichten selbst fest. */
export type CloudflareFailure =
  /** Cloudflare kennt den Schlüssel nicht, er ist abgelaufen, gesperrt oder kein Schlüssel. */
  | { kind: 'invalidKey' }
  /** Der Schlüssel gilt, aber ihm fehlt eine Berechtigung; mit der Meldung von Cloudflare. */
  | { kind: 'permission'; message: string | null }
  /** Keine Antwort: kein Netz, Name nicht auflösbar, Zeitgrenze. */
  | { kind: 'unreachable'; detail: string }
  /** Ein Konto mit dieser Kennung, auf das der Schlüssel Zugriff hat, gibt es nicht; mit der Meldung von Cloudflare. */
  | { kind: 'unknownAccount'; message: string | null }
  /** Eine Antwort, mit der THub nichts anfangen kann, mit der Meldung von Cloudflare. */
  | { kind: 'unexpected'; message: string };

/** Ein Fehler des Ports; nie mit dem Schlüssel. */
export class CloudflareError extends Error {
  constructor(readonly failure: CloudflareFailure) {
    super(`Cloudflare: ${failureSummary(failure)}`);
    this.name = 'CloudflareError';
  }
}

function failureSummary(failure: CloudflareFailure): string {
  switch (failure.kind) {
    case 'invalidKey':
      return 'Schlüssel ungültig';
    case 'permission':
      return `Berechtigung fehlt${failure.message ? ` (${failure.message})` : ''}`;
    case 'unreachable':
      return `nicht erreichbar (${failure.detail})`;
    case 'unknownAccount':
      return `Konto unbekannt${failure.message ? ` (${failure.message})` : ''}`;
    case 'unexpected':
      return `unerwartete Antwort (${failure.message})`;
  }
}

/** Ein Konto, wie Cloudflare es nennt. */
export interface CloudflareAccount {
  /** Kontokennung, 32 Zeichen hex. */
  id: string;
  name: string;
}

/** Ein Vermittler von THub im Konto: ein Worker mit Namen `thub-` und sechs Zeichen. */
export interface RelayScript {
  name: string;
  /** Stand der Migration des Durable Object (`migration_tag`); `null` ohne. */
  migrationTag: string | null;
  /** Zuletzt geändert, wie Cloudflare es nennt; `null` ohne Angabe. */
  modifiedOn: string | null;
}

/** Die Angaben zum Hochladen (`metadata`), wie die Doku sie beschreibt. */
export interface WorkerMetadata {
  main_module: string;
  compatibility_date: string;
  bindings: WorkerBinding[];
  migrations?: WorkerMigration;
}

export type WorkerBinding =
  | { type: 'durable_object_namespace'; name: string; class_name: string }
  | { type: 'secret_text'; name: string; text: string };

/**
 * Eine Migration: `new_tag` ist der Stand danach, `old_tag` der vorhandene (fehlt beim ersten Mal). Ein Schritt steht
 * direkt darin, mehrere in `steps`.
 */
export interface WorkerMigration {
  new_tag: string;
  old_tag?: string;
  new_sqlite_classes?: string[];
  steps?: { new_sqlite_classes?: string[] }[];
}

/** Was hochgeladen wird: Name des Workers, das Programm als ein ES-Modul und die Angaben dazu. */
export interface RelayUpload {
  scriptName: string;
  /** Inhalt von `dist/relay/worker.js`. */
  source: string;
  metadata: WorkerMetadata;
}

/** Die Aufrufe eines Versuchs, alle mit demselben Schlüssel. Jeder wirft bei einem Fehler einen {@link CloudflareError}. */
export interface CloudflareSession {
  /** Die erreichbaren Konten; lehnt Cloudflare das Auflisten ab, ein Fehler `permission`. */
  listAccounts(): Promise<CloudflareAccount[]>;
  /**
   * Prüft, ob der Schlüssel für dieses Konto gilt: als Kontoschlüssel des Kontos, sonst als Benutzerschlüssel mit Zugriff
   * auf das Konto (sonst ein Fehler `unknownAccount`).
   */
  verifyKey(accountId: string): Promise<void>;
  /** Die `workers.dev`-Adresse des Kontos (nur der eigene Teil, etwa `beispiel`); `null`, wenn es keine gibt. */
  readSubdomain(accountId: string): Promise<string | null>;
  /** Legt die `workers.dev`-Adresse an und liefert sie. */
  createSubdomain(accountId: string, name: string): Promise<string>;
  /** Die Vermittler von THub im Konto. */
  listRelays(accountId: string): Promise<RelayScript[]>;
  uploadRelay(accountId: string, upload: RelayUpload): Promise<void>;
  /** Schaltet den Worker auf `workers.dev` frei. */
  enableWorkersDev(accountId: string, scriptName: string): Promise<void>;
}

export interface CloudflarePort {
  /**
   * Eine Sitzung für einen Versuch; der Schlüssel lebt nur in ihr. `signal` bricht laufende Aufrufe ab (Abbrechen);
   * ein abgebrochener Aufruf wirft einen `AbortError`, keinen {@link CloudflareError}.
   */
  open(apiKey: string, signal: AbortSignal): CloudflareSession;
  /**
   * Fragt den Vermittler mit einer gewöhnlichen Anfrage und den Kopfzeilen der Anmeldung nach seinem Zustand, nicht
   * Cloudflare. `null`, wenn keine Antwort des Vermittlers kam (keine Antwort, eine von Cloudflare selbst, Zeitgrenze).
   */
  askRelay(httpUrl: string, headers: Record<string, string>, signal: AbortSignal): Promise<RelayReply | null>;
  /** Die Adresse eines Workers auf `workers.dev`. */
  workersDevAddress(scriptName: string, subdomain: string): string;
}

/** Ersetzt den Schlüssel in einem Text, falls er darin vorkommt (Meldungen von Cloudflare, Fehler des Netzes). */
export function scrubKey(text: string, apiKey: string): string {
  return apiKey.length >= 4 ? text.split(apiKey).join('…') : text;
}
