// Einrichten des Vermittlers bei Cloudflare, wie die Oberfläche es sieht (Ticket 63, Spezifikation „Einrichten bei
// Cloudflare“): welcher Schritt läuft, was der Nutzer wählen oder bestätigen muss, und die Befehle dazu. Eigene Kanäle
// neben denen der Fernsteuerung (siehe `IPC.relaySetup*` in types.ts); ohne Fernsteuerung liefert der Hauptprozess
// `null`. Der Cloudflare-Schlüssel steht nie in einer Ansicht, nur einmal im Befehl `start`.

/** Ein Schritt, der ohne Zutun des Nutzers läuft, in der Reihenfolge des Ablaufs. */
export type RelaySetupStep =
  /** Schlüssel prüfen und die erreichbaren Konten lesen. */
  | 'verify'
  /** Die `workers.dev`-Adresse des Kontos lesen. */
  | 'subdomain'
  /** Die `workers.dev`-Adresse des Kontos anlegen. */
  | 'createSubdomain'
  /** Einen vorhandenen Vermittler von THub im Konto suchen. */
  | 'inspect'
  /** Programm, Bindungen, Migration und Zugangsschlüssel hochladen. */
  | 'upload'
  /** Auf `workers.dev` freischalten. */
  | 'enable'
  /** Bis zu zwei Minuten auf die erste Antwort des Vermittlers warten. */
  | 'wait'
  /** Adresse und Zugangsschlüssel speichern und verbinden. */
  | 'save';

/** Warum das Einrichten scheiterte; jeder Grund hat einen eigenen Text. */
export type RelaySetupFailure =
  | { kind: 'invalidKey' }
  /** Dem Schlüssel fehlt eine Berechtigung; `message` ist die Meldung von Cloudflare. */
  | { kind: 'permission'; message: string | null }
  | { kind: 'unreachable' }
  /** Cloudflare kennt kein Konto mit dieser Kennung, auf das der Schlüssel Zugriff hat; mit der Meldung von Cloudflare. */
  | { kind: 'unknownAccount'; message: string | null }
  /** Hochgeladen, aber nach zwei Minuten noch keine Antwort der neuen Version. */
  | { kind: 'relayNotResponding' }
  /** Der hochgeladene Vermittler lehnt den Zugangsschlüssel auch nach einer Minute noch ab. */
  | { kind: 'relayAccessDenied' }
  /** Der hochgeladene Vermittler meldet das Tageslimit von Cloudflare. */
  | { kind: 'dailyLimit' }
  /** Eine unerwartete Antwort, mit der Meldung von Cloudflare. */
  | { kind: 'unexpected'; message: string };

/** Ein Cloudflare-Konto zur Wahl. */
export interface CloudflareAccountChoice {
  id: string;
  name: string;
}

/** Wo das Einrichten steht. */
export type RelaySetupPhase =
  /** Nichts läuft; der Bereich zeigt das Formular bzw. „Erneut hochladen“. */
  | { kind: 'idle' }
  | { kind: 'running'; step: RelaySetupStep }
  /** Mehrere Konten: Der Nutzer wählt eines. */
  | { kind: 'chooseAccount'; accounts: CloudflareAccountChoice[] }
  /**
   * Cloudflare lehnt das Auflisten ab (`refused`) oder nennt kein Konto (`none`): Der Nutzer gibt die Kontokennung ein.
   * `invalid`, wenn die letzte Eingabe keine Kennung war.
   */
  | { kind: 'enterAccountId'; reason: 'refused' | 'none'; invalid: boolean }
  /** Das Konto hat keine `workers.dev`-Adresse: THub schlägt einen Namen vor. `invalid`: Die Eingabe taugt nicht. */
  | { kind: 'nameSubdomain'; proposal: string; invalid: boolean }
  /**
   * Cloudflare lehnt das Anlegen der `workers.dev`-Adresse ab: Der Nutzer legt sie bei Cloudflare an und macht mit
   * „Weiter“ weiter. `message` ist die Meldung von Cloudflare; `stillMissing` nach einem „Weiter“ ohne Adresse.
   */
  | { kind: 'subdomainByHand'; message: string | null; stillMissing: boolean }
  /** Im Konto ist schon ein Vermittler von THub, dessen Zugangsschlüssel dieser Rechner nicht kennt. */
  | { kind: 'foreignRelay'; name: string }
  /**
   * Im Konto steht der Vermittler dieses Rechners (gleicher Name wie gespeichert), aber sein Zugangsschlüssel lässt sich
   * hier nicht lesen: Aktualisieren geht nicht, nur neu einrichten mit neuem Zugangsschlüssel.
   */
  | { kind: 'ownUnreadable'; name: string }
  | { kind: 'failed'; step: RelaySetupStep; failure: RelaySetupFailure }
  | { kind: 'done'; address: string };

/** Was der Bereich „Fernsteuerung“ zum Einrichten zeigt. */
export interface RelaySetupView {
  /** `update`: derselbe Name und derselbe Zugangsschlüssel wie bisher; alle Kopplungen bleiben gültig. */
  mode: 'setup' | 'update';
  phase: RelaySetupPhase;
  /** Die Schritte dieses Versuchs, die schon gelungen sind, in ihrer Reihenfolge. */
  done: RelaySetupStep[];
}

/** Befehle aus dem Bereich „Fernsteuerung“ an das Einrichten. */
export type RelaySetupCommand =
  /** Öffnet im Browser das Formular für einen Schlüssel, mit Name und Berechtigungen ausgefüllt. */
  | { type: 'openTokenPage' }
  /** Beginnt mit dem eingefügten Schlüssel; läuft schon ein Versuch, wird der Befehl übergangen. */
  | { type: 'start'; key: string }
  | { type: 'chooseAccount'; accountId: string }
  | { type: 'enterAccountId'; accountId: string }
  | { type: 'createSubdomain'; name: string }
  /** Öffnet die Seite von Cloudflare, auf der man die `workers.dev`-Adresse anlegt. */
  | { type: 'openSubdomainPage' }
  /** Nach dem Anlegen der `workers.dev`-Adresse von Hand. */
  | { type: 'continue' }
  /**
   * Den Vermittler im Konto mit einem neuen Zugangsschlüssel hochladen: einen fremden oder den eigenen mit unlesbarem
   * Zugangsschlüssel. Die Oberfläche hat vorher nachgefragt.
   */
  | { type: 'replaceRelay' }
  | { type: 'cancel' }
  /** Öffnet nach dem Einrichten die Liste der Schlüssel bei Cloudflare, um den benutzten zu löschen. */
  | { type: 'openTokenList' }
  /** Schliesst „eingerichtet“ bzw. den Fehler. */
  | { type: 'dismiss' };

export const RELAY_SETUP_IDLE: RelaySetupView = { mode: 'setup', phase: { kind: 'idle' }, done: [] };
